package uz.hanyu.vocab;

import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import uz.hanyu.common.ApiException;
import uz.hanyu.common.ErrorCode;
import uz.hanyu.common.NotFoundException;
import uz.hanyu.vocab.VocabDtos.DictionaryWord;
import uz.hanyu.vocab.VocabDtos.Queue;
import uz.hanyu.vocab.VocabDtos.QueueCard;
import uz.hanyu.vocab.VocabDtos.QueueCounts;
import uz.hanyu.vocab.VocabDtos.ReviewRequest;
import uz.hanyu.vocab.VocabDtos.ReviewResult;
import uz.hanyu.vocab.VocabDtos.SessionDto;
import uz.hanyu.vocab.VocabDtos.WordProgress;
import uz.hanyu.vocab.srs.Fsrs;
import uz.hanyu.vocab.srs.Fsrs.Card;
import uz.hanyu.vocab.srs.Fsrs.Rating;
import uz.hanyu.vocab.srs.Fsrs.State;
import uz.hanyu.vocab.srs.LearningDay;

/**
 * Daily queue, reviews and sessions. All rows are scoped by the authenticated user; every timestamp
 * comes from the injectable clock and every "today" from the learner's own time zone.
 */
@Service
public class ReviewService {

    private static final Logger log = LoggerFactory.getLogger(ReviewService.class);
    static final int MAX_QUEUE = 200;

    private final JdbcClient jdbc;
    private final Fsrs fsrs;
    private final ActivityService activity;
    private final VocabularyService dictionary;
    private final SrsProperties props;

    public ReviewService(JdbcClient jdbc, Fsrs fsrs, ActivityService activity, VocabularyService dictionary,
                         SrsProperties props) {
        this.jdbc = jdbc;
        this.fsrs = fsrs;
        this.activity = activity;
        this.dictionary = dictionary;
        this.props = props;
    }

    // ---- progress rows -----------------------------------------------------------------------

    record Row(UUID vocabularyId, State state, Integer step, double stability, double difficulty, Instant dueAt,
               Instant lastReviewAt, int reps, int lapses, boolean flagged, LocalDate introducedOn) {
        Card card() {
            return new Card(state, step, stability, difficulty, dueAt, lastReviewAt);
        }
    }

    private static Row row(ResultSet rs, int n) throws SQLException {
        return new Row(rs.getObject("vocabulary_id", UUID.class), State.valueOf(rs.getString("state")),
            (Integer) rs.getObject("step", Integer.class), rs.getDouble("stability"), rs.getDouble("difficulty"),
            rs.getTimestamp("due_at").toInstant(), rs.getTimestamp("last_review_at").toInstant(), rs.getInt("reps"),
            rs.getInt("lapses"), rs.getBoolean("flagged_difficult"), rs.getDate("introduced_local_date").toLocalDate());
    }

    boolean isDifficult(Row r) {
        return r.flagged() || r.lapses() >= props.difficultLapses() || r.difficulty() >= props.difficultDifficulty();
    }

    @Transactional(readOnly = true)
    public List<WordProgress> progress(UUID userId) {
        Instant now = activity.now();
        return jdbc.sql("SELECT * FROM user_vocabulary_progress WHERE user_id = :u ORDER BY due_at")
            .param("u", userId).query(ReviewService::row).list().stream()
            .map(r -> new WordProgress(r.vocabularyId(), r.state().name(), r.dueAt(), r.lastReviewAt(), r.reps(),
                r.lapses(), r.stability(), r.difficulty(), fsrs.retrievability(r.card(), now), r.flagged(),
                isDifficult(r), r.introducedOn()))
            .toList();
    }

    // ---- queue -------------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public Queue queue(UUID userId, String mode, int limit) {
        Instant now = activity.now();
        LearningDay day = activity.day(userId);
        LocalDate today = day.dateOf(now);
        Instant dayEnd = day.end(today);
        int newPerDay = jdbc.sql("SELECT new_words_per_day FROM daily_goals WHERE user_id = :u").param("u", userId)
            .query(Integer.class).optional().orElse(10);
        int introducedToday = jdbc.sql("""
                SELECT count(*) FROM user_vocabulary_progress WHERE user_id = :u AND introduced_local_date = :d""")
            .param("u", userId).param("d", Date.valueOf(today)).query(Integer.class).single();
        int cap = Math.min(Math.max(limit, 1), MAX_QUEUE);

        List<Row> rows;
        List<UUID> fresh = List.of();
        int learningCount;
        int reviewCount;
        if ("DIFFICULT".equals(mode)) {
            rows = jdbc.sql("""
                    SELECT * FROM user_vocabulary_progress WHERE user_id = :u
                      AND (flagged_difficult OR lapses >= :lapses OR difficulty >= :difficulty)
                    ORDER BY difficulty DESC, lapses DESC LIMIT :n""")
                .param("u", userId).param("lapses", props.difficultLapses())
                .param("difficulty", props.difficultDifficulty()).param("n", cap)
                .query(ReviewService::row).list();
            learningCount = (int) rows.stream().filter(r -> r.state() != State.REVIEW).count();
            reviewCount = rows.size() - learningCount;
        } else {
            List<Row> learning = jdbc.sql("""
                    SELECT * FROM user_vocabulary_progress WHERE user_id = :u AND state <> 'REVIEW' AND due_at <= :ahead
                    ORDER BY due_at""")
                .param("u", userId).param("ahead", Timestamp.from(now.plus(props.learnAhead())))
                .query(ReviewService::row).list();
            List<Row> reviews = jdbc.sql("""
                    SELECT * FROM user_vocabulary_progress WHERE user_id = :u AND state = 'REVIEW' AND due_at < :end
                    ORDER BY due_at""")
                .param("u", userId).param("end", Timestamp.from(dayEnd))
                .query(ReviewService::row).list();
            learningCount = learning.size();
            reviewCount = reviews.size();
            rows = new ArrayList<>(learning);
            rows.addAll(reviews);
            int allowance = Math.max(0, newPerDay - introducedToday);
            if (allowance > 0) fresh = newCandidates(userId, allowance);
        }

        List<UUID> ids = new ArrayList<>();
        rows.forEach(r -> ids.add(r.vocabularyId()));
        ids.addAll(fresh);
        Map<UUID, DictionaryWord> words = new LinkedHashMap<>();
        dictionary.words(ids.subList(0, Math.min(ids.size(), cap))).forEach(w -> words.put(w.id(), w));

        List<QueueCard> cards = new ArrayList<>();
        for (Row r : rows) {
            if (cards.size() >= cap) break;
            cards.add(new QueueCard(r.vocabularyId(), r.state().name(), r.dueAt(), words.get(r.vocabularyId()),
                previews(r.card(), now), r.flagged()));
        }
        for (UUID id : fresh) {
            if (cards.size() >= cap) break;
            cards.add(new QueueCard(id, "NEW", null, words.get(id), previews(Card.fresh(now), now), false));
        }
        Instant nextDue = cards.isEmpty()
            ? jdbc.sql("SELECT min(due_at) FROM user_vocabulary_progress WHERE user_id = :u AND due_at > :now")
                .param("u", userId).param("now", Timestamp.from(now))
                .query((rs, n) -> rs.getTimestamp(1) == null ? null : rs.getTimestamp(1).toInstant()).optional().orElse(null)
            : null;
        return new Queue(mode, today, day.zone().getId(), dayEnd,
            new QueueCounts(learningCount, reviewCount, fresh.size(), introducedToday, newPerDay), cards, nextDue);
    }

    /** Specific words (from the dictionary or the difficult list), new or not. */
    @Transactional(readOnly = true)
    public Queue cards(UUID userId, List<UUID> ids) {
        Instant now = activity.now();
        LearningDay day = activity.day(userId);
        Map<UUID, Row> rows = new LinkedHashMap<>();
        if (!ids.isEmpty()) {
            jdbc.sql("SELECT * FROM user_vocabulary_progress WHERE user_id = :u AND vocabulary_id IN (:ids)")
                .param("u", userId).param("ids", ids).query(ReviewService::row).list()
                .forEach(r -> rows.put(r.vocabularyId(), r));
        }
        List<QueueCard> cards = new ArrayList<>();
        for (DictionaryWord w : dictionary.words(ids)) {
            Row r = rows.get(w.id());
            cards.add(r == null
                ? new QueueCard(w.id(), "NEW", null, w, previews(Card.fresh(now), now), false)
                : new QueueCard(w.id(), r.state().name(), r.dueAt(), w, previews(r.card(), now), r.flagged()));
        }
        LocalDate today = day.dateOf(now);
        return new Queue("EXTRA", today, day.zone().getId(), day.end(today),
            new QueueCounts(0, 0, 0, 0, 0), cards, null);
    }

    /** Words the user has not started: words of completed lessons first, then course order. */
    private List<UUID> newCandidates(UUID userId, int n) {
        return jdbc.sql("""
                SELECT v.id FROM vocabulary v
                LEFT JOIN (SELECT lv.vocabulary_id, min(l.position * 1000 + lv.position) AS ord,
                                  bool_or(lp.status = 'COMPLETED') AS done
                           FROM lesson_vocabulary lv JOIN lessons l ON l.id = lv.lesson_id
                           LEFT JOIN lesson_progress lp ON lp.lesson_id = l.id AND lp.user_id = :u
                           GROUP BY lv.vocabulary_id) o ON o.vocabulary_id = v.id
                WHERE NOT EXISTS (SELECT 1 FROM user_vocabulary_progress p WHERE p.user_id = :u AND p.vocabulary_id = v.id)
                ORDER BY coalesce(o.done, false) DESC, o.ord NULLS LAST, v.hanzi
                LIMIT :n""")
            .param("u", userId).param("n", n).query(UUID.class).list();
    }

    private Map<String, Long> previews(Card card, Instant now) {
        Map<String, Long> out = new LinkedHashMap<>();
        fsrs.preview(card, now).forEach((rating, d) -> out.put(rating.name(), d.toSeconds()));
        return out;
    }

    // ---- sessions ----------------------------------------------------------------------------

    @Transactional
    public SessionDto startSession(UUID userId, String mode) {
        Instant now = activity.now();
        LearningDay day = activity.day(userId);
        UUID id = jdbc.sql("""
                INSERT INTO vocabulary_learning_sessions (user_id, mode, local_date, timezone, started_at)
                VALUES (:u, :m, :d, :tz, :now) RETURNING id""")
            .param("u", userId).param("m", mode).param("d", Date.valueOf(day.dateOf(now)))
            .param("tz", day.zone().getId()).param("now", Timestamp.from(now))
            .query(UUID.class).single();
        return session(userId, id);
    }

    @Transactional
    public SessionDto finishSession(UUID userId, UUID sessionId, int activeSeconds) {
        SessionRow s = lockSession(userId, sessionId);
        if (s.ended()) throw new ApiException(HttpStatus.CONFLICT, ErrorCode.SESSION_CLOSED, "Session already finished");
        Instant now = activity.now();
        // Active time can never exceed the session's wall-clock length.
        long ceiling = Math.max(0, Duration.between(s.startedAt(), now).toSeconds() + 5);
        int active = (int) Math.min(activeSeconds, Math.min(ceiling, 4 * 3600));
        jdbc.sql("UPDATE vocabulary_learning_sessions SET ended_at = :now, active_seconds = :a WHERE id = :id")
            .param("now", Timestamp.from(now)).param("a", active).param("id", sessionId).update();
        jdbc.sql("""
                UPDATE user_daily_activity SET active_seconds = active_seconds + :a
                WHERE user_id = :u AND local_date = :d""")
            .param("a", active).param("u", userId).param("d", Date.valueOf(s.localDate())).update();
        return session(userId, sessionId);
    }

    private record SessionRow(UUID id, boolean ended, Instant startedAt, LocalDate localDate) {
    }

    private SessionRow lockSession(UUID userId, UUID sessionId) {
        return jdbc.sql("""
                SELECT id, ended_at IS NOT NULL AS ended, started_at, local_date FROM vocabulary_learning_sessions
                WHERE id = :id AND user_id = :u FOR UPDATE""")
            .param("id", sessionId).param("u", userId)
            .query((rs, n) -> new SessionRow(rs.getObject("id", UUID.class), rs.getBoolean("ended"),
                rs.getTimestamp("started_at").toInstant(), rs.getDate("local_date").toLocalDate()))
            .optional().orElseThrow(() -> new NotFoundException("Session not found"));
    }

    @Transactional(readOnly = true)
    public SessionDto session(UUID userId, UUID id) {
        return jdbc.sql("SELECT * FROM vocabulary_learning_sessions WHERE id = :id AND user_id = :u")
            .param("id", id).param("u", userId)
            .query((rs, n) -> new SessionDto(rs.getObject("id", UUID.class), rs.getString("mode"),
                rs.getDate("local_date").toLocalDate(), rs.getTimestamp("started_at").toInstant(),
                rs.getTimestamp("ended_at") == null ? null : rs.getTimestamp("ended_at").toInstant(),
                rs.getInt("new_count"), rs.getInt("review_count"), rs.getInt("again_count"), rs.getInt("hard_count"),
                rs.getInt("good_count"), rs.getInt("easy_count"), rs.getInt("active_seconds")))
            .optional().orElseThrow(() -> new NotFoundException("Session not found"));
    }

    // ---- review ------------------------------------------------------------------------------

    @Transactional
    public ReviewResult review(UUID userId, ReviewRequest req) {
        UUID vocabularyId = req.vocabularyId();
        // Serialise concurrent ratings of the same word by the same user (also covers never-seen words).
        jdbc.sql("SELECT pg_advisory_xact_lock(hashtextextended(:k, 0))")
            .param("k", userId + ":" + vocabularyId).query((rs, n) -> 1).single();

        ReviewResult replay = replay(userId, req.clientReviewId());
        if (replay != null) return replay;

        Boolean exists = jdbc.sql("SELECT EXISTS (SELECT 1 FROM vocabulary WHERE id = :v)").param("v", vocabularyId)
            .query(Boolean.class).single();
        if (!exists) throw new NotFoundException("Word not found");
        if (req.sessionId() != null) {
            SessionRow s = lockSession(userId, req.sessionId());
            if (s.ended()) throw new ApiException(HttpStatus.CONFLICT, ErrorCode.SESSION_CLOSED, "Session already finished");
        }

        Instant now = activity.now();
        LearningDay day = activity.day(userId);
        LocalDate today = day.dateOf(now);
        Row before = jdbc.sql("SELECT * FROM user_vocabulary_progress WHERE user_id = :u AND vocabulary_id = :v")
            .param("u", userId).param("v", vocabularyId).query(ReviewService::row).optional().orElse(null);
        boolean wasNew = before == null;
        Card card = wasNew ? Card.fresh(now) : before.card();
        Rating rating = Rating.valueOf(req.rating());
        int reps = wasNew ? 0 : before.reps();
        long seed = userId.getMostSignificantBits() ^ vocabularyId.getLeastSignificantBits() ^ (31L * reps);
        Fsrs.Result res = fsrs.review(card, rating, now, seed);
        Card after = res.card();
        int lapses = (wasNew ? 0 : before.lapses())
            + (rating == Rating.AGAIN && !wasNew && before.state() == State.REVIEW ? 1 : 0);
        String stateBefore = wasNew ? "NEW" : before.state().name();

        UUID reviewId = jdbc.sql("""
                INSERT INTO vocabulary_reviews (user_id, vocabulary_id, session_id, client_review_id, rating, reviewed_at,
                    local_date, state_before, state_after, stability_before, stability_after, difficulty_before,
                    difficulty_after, retrievability, elapsed_days, scheduled_seconds, due_before, due_after, duration_ms)
                VALUES (:u, :v, :s, :c, :rating, :now, :d, :sb, :sa, :stb, :sta, :db, :da, :r, :el, :sched, :dueb, :duea, :ms)
                RETURNING id""")
            .param("u", userId).param("v", vocabularyId).param("s", req.sessionId()).param("c", req.clientReviewId())
            .param("rating", rating.value).param("now", Timestamp.from(now)).param("d", Date.valueOf(today))
            .param("sb", stateBefore).param("sa", after.state().name())
            .param("stb", wasNew ? null : before.stability()).param("sta", after.stability())
            .param("db", wasNew ? null : before.difficulty()).param("da", after.difficulty())
            .param("r", res.retrievability())
            .param("el", res.elapsedDays() == null ? null : res.elapsedDays().intValue())
            .param("sched", res.interval().toSeconds())
            .param("dueb", wasNew ? null : Timestamp.from(before.dueAt())).param("duea", Timestamp.from(after.due()))
            .param("ms", req.durationMs())
            .query(UUID.class).single();

        if (wasNew) {
            jdbc.sql("""
                    INSERT INTO user_vocabulary_progress (user_id, vocabulary_id, state, step, stability, difficulty, due_at,
                        last_review_at, reps, lapses, introduced_at, introduced_local_date)
                    VALUES (:u, :v, :state, :step, :s, :d, :due, :now, 1, 0, :now, :today)""")
                .param("u", userId).param("v", vocabularyId).param("state", after.state().name())
                .param("step", after.step()).param("s", after.stability()).param("d", after.difficulty())
                .param("due", Timestamp.from(after.due())).param("now", Timestamp.from(now))
                .param("today", Date.valueOf(today)).update();
        } else {
            jdbc.sql("""
                    UPDATE user_vocabulary_progress SET state = :state, step = :step, stability = :s, difficulty = :d,
                        due_at = :due, last_review_at = :now, reps = reps + 1, lapses = :lapses, updated_at = :now
                    WHERE user_id = :u AND vocabulary_id = :v""")
                .param("u", userId).param("v", vocabularyId).param("state", after.state().name())
                .param("step", after.step()).param("s", after.stability()).param("d", after.difficulty())
                .param("due", Timestamp.from(after.due())).param("now", Timestamp.from(now)).param("lapses", lapses)
                .update();
        }
        if (req.sessionId() != null) {
            String col = switch (rating) {
                case AGAIN -> "again_count";
                case HARD -> "hard_count";
                case GOOD -> "good_count";
                case EASY -> "easy_count";
            };
            jdbc.sql("UPDATE vocabulary_learning_sessions SET " + col + " = " + col + " + 1, "
                    + (wasNew ? "new_count = new_count + 1" : "review_count = review_count + 1") + " WHERE id = :id")
                .param("id", req.sessionId()).update();
        }
        activity.record(userId, wasNew ? ActivityService.Kind.NEW_WORD : ActivityService.Kind.REVIEW, 0);
        log.debug("review user={} word={} {} {}→{} due={}", userId, vocabularyId, rating, stateBefore, after.state(), after.due());
        return new ReviewResult(reviewId, vocabularyId, rating.name(), stateBefore, after.state().name(), after.due(),
            res.interval().toSeconds(), after.stability(), after.difficulty(), res.retrievability(), reps + 1, lapses,
            wasNew, false);
    }

    /** The stored outcome of an already-applied review (retry after a lost response). */
    private ReviewResult replay(UUID userId, UUID clientReviewId) {
        return jdbc.sql("""
                SELECT r.id, r.vocabulary_id, r.rating, r.state_before, r.state_after, r.due_after, r.scheduled_seconds,
                       r.stability_after, r.difficulty_after, r.retrievability, p.reps, p.lapses
                FROM vocabulary_reviews r
                LEFT JOIN user_vocabulary_progress p ON p.user_id = r.user_id AND p.vocabulary_id = r.vocabulary_id
                WHERE r.user_id = :u AND r.client_review_id = :c""")
            .param("u", userId).param("c", clientReviewId)
            .query((rs, n) -> new ReviewResult(rs.getObject("id", UUID.class), rs.getObject("vocabulary_id", UUID.class),
                Rating.values()[rs.getInt("rating") - 1].name(), rs.getString("state_before"), rs.getString("state_after"),
                rs.getTimestamp("due_after").toInstant(), rs.getLong("scheduled_seconds"), rs.getDouble("stability_after"),
                rs.getDouble("difficulty_after"), (Double) rs.getObject("retrievability", Double.class),
                rs.getInt("reps"), rs.getInt("lapses"), "NEW".equals(rs.getString("state_before")), true))
            .optional().orElse(null);
    }

    // ---- difficult words -----------------------------------------------------------------------

    @Transactional
    public WordProgress setFlag(UUID userId, UUID vocabularyId, boolean flagged) {
        int n = jdbc.sql("""
                UPDATE user_vocabulary_progress SET flagged_difficult = :f, updated_at = :now
                WHERE user_id = :u AND vocabulary_id = :v""")
            .param("f", flagged).param("now", Timestamp.from(activity.now())).param("u", userId)
            .param("v", vocabularyId).update();
        if (n == 0) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.WORD_NOT_STARTED,
                "Start learning the word before marking it");
        }
        return progress(userId).stream().filter(p -> p.vocabularyId().equals(vocabularyId)).findFirst().orElseThrow();
    }
}
