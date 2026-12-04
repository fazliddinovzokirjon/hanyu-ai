package uz.hanyu.user;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

/** Per-user daily learning plan in minutes per activity (defaults: 5 × 10 min). */
@Entity
@Table(name = "daily_goals")
public class DailyGoal {

    @Id
    @Column(name = "user_id")
    private UUID userId;

    @Column(name = "vocabulary_minutes", nullable = false)
    private short vocabularyMinutes = 10;

    @Column(name = "pronunciation_minutes", nullable = false)
    private short pronunciationMinutes = 10;

    @Column(name = "listening_minutes", nullable = false)
    private short listeningMinutes = 10;

    @Column(name = "speaking_minutes", nullable = false)
    private short speakingMinutes = 10;

    @Column(name = "conversation_minutes", nullable = false)
    private short conversationMinutes = 10;

    @Column(name = "new_words_per_day", nullable = false)
    private short newWordsPerDay = 10;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    protected DailyGoal() {
    }

    public DailyGoal(UUID userId) {
        this.userId = userId;
    }

    public void update(int vocabulary, int pronunciation, int listening, int speaking, int conversation, int newWords) {
        this.vocabularyMinutes = (short) vocabulary;
        this.pronunciationMinutes = (short) pronunciation;
        this.listeningMinutes = (short) listening;
        this.speakingMinutes = (short) speaking;
        this.conversationMinutes = (short) conversation;
        this.newWordsPerDay = (short) newWords;
    }

    public int totalMinutes() {
        return vocabularyMinutes + pronunciationMinutes + listeningMinutes + speakingMinutes + conversationMinutes;
    }

    public UUID getUserId() { return userId; }
    public int getVocabularyMinutes() { return vocabularyMinutes; }
    public int getPronunciationMinutes() { return pronunciationMinutes; }
    public int getListeningMinutes() { return listeningMinutes; }
    public int getSpeakingMinutes() { return speakingMinutes; }
    public int getConversationMinutes() { return conversationMinutes; }
    public int getNewWordsPerDay() { return newWordsPerDay; }
}
