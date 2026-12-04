export interface Stage {
  position: number;
  code: string;
  titleUz: string;
  titleZh: string;
  titlePinyin: string;
  descriptionUz: string;
  level: { code: string; titleUz: string; hskEquivalent?: string };
  topicsUz: string[];
  milestonesUz: string[];
}

export interface Health {
  status: 'UP' | 'DEGRADED';
  database: boolean;
  version: string;
  time: string;
}

export type LearningGoal = 'LIVE_IN_CHINA' | 'TRAVEL' | 'WORK' | 'STUDY' | 'CONVERSATION' | 'HSK_EXAM';
export type ServerTheme = 'SYSTEM' | 'LIGHT' | 'DARK';
export type Weekday = 'MONDAY' | 'TUESDAY' | 'WEDNESDAY' | 'THURSDAY' | 'FRIDAY' | 'SATURDAY' | 'SUNDAY';

export interface Profile {
  displayName: string;
  interfaceLanguage: 'uz';
  timezone: string;
  learningGoal: LearningGoal;
  currentLevel: { code: string; titleUz: string };
}

export interface Settings {
  theme: ServerTheme;
  audioSpeed: number;
  showPinyin: boolean;
  remindersEnabled: boolean;
  reminderTime: string; // HH:mm
  reminderDays: Weekday[];
}

export interface DailyGoal {
  vocabularyMinutes: number;
  pronunciationMinutes: number;
  listeningMinutes: number;
  speakingMinutes: number;
  conversationMinutes: number;
  newWordsPerDay: number;
  totalMinutes: number;
}

export interface Me {
  id: string;
  email: string;
  role: 'USER' | 'ADMIN';
  createdAt: string;
  profile: Profile;
  settings: Settings;
  dailyGoal: DailyGoal;
}

export interface AuthResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: Me;
}

export type UpdateProfile = Omit<Profile, 'currentLevel'>;
export type UpdateSettings = Settings;
export type UpdateDailyGoal = Omit<DailyGoal, 'totalMinutes'>;

// --- Phase 3: course content, attempts, progress (mirrors uz.hanyu.learning.LearningDtos) ---------

export type ReviewStatus = 'DRAFT' | 'SOURCE_VERIFIED' | 'EXPERT_REVIEWED';
export type UzReviewStatus = 'DRAFT' | 'EXPERT_REVIEWED';
export type ExerciseType =
  | 'MULTIPLE_CHOICE'
  | 'MATCHING'
  | 'FILL_BLANK'
  | 'SENTENCE_ORDER'
  | 'LISTENING'
  | 'TRANSLATION'
  | 'PINYIN_RECOGNITION';
export type Topic =
  | 'PINYIN' | 'INITIALS' | 'FINALS' | 'TONES' | 'TONE_CHANGES' | 'PRONUNCIATION' | 'GREETINGS'
  | 'INTRODUCTIONS' | 'NUMBERS' | 'DATES' | 'TIME' | 'QUESTIONS' | 'SENTENCE_STRUCTURE' | 'VOCABULARY';
export type LessonKind = 'PINYIN' | 'TONES' | 'PRONUNCIATION' | 'VOCABULARY' | 'GRAMMAR' | 'DIALOGUE';
export type LessonStatus = 'LOCKED' | 'AVAILABLE' | 'IN_PROGRESS' | 'COMPLETED';

export interface CourseSummary {
  code: string;
  titleUz: string;
  stageCount: number;
  lessonCount: number;
}

export interface LessonSummary {
  code: string;
  position: number;
  kind: LessonKind;
  titleUz: string;
  titleZh?: string;
  titlePinyin?: string;
  summaryUz: string;
  estimatedMinutes: number;
  prerequisites: string[];
  practiceCount: number;
  assessmentCount: number;
}

export interface StageWithLessons extends Omit<Stage, 'topicsUz' | 'milestonesUz'> {
  lessons: LessonSummary[];
}

export interface CourseDetail {
  code: string;
  titleUz: string;
  stages: StageWithLessons[];
}

export interface Sentence {
  id: string;
  hanzi: string;
  pinyin: string;
  translationUz: string;
  reviewStatus: ReviewStatus;
  uzReviewStatus: UzReviewStatus;
}

export interface Word {
  id: string;
  hanzi: string;
  pinyin: string;
  pinyinNumeric: string;
  tones: number[];
  partOfSpeech: string;
  meaningUz: string;
  meaningEn?: string;
  usageNoteUz?: string;
  hsk2Level?: number;
  hsk3Level?: number;
  audioUrl?: string;
  reviewStatus: ReviewStatus;
  uzReviewStatus: UzReviewStatus;
  examples: Sentence[];
}

export interface SectionBody {
  paragraphs?: string[];
  bullets?: string[];
  columns?: string[];
  rows?: string[][];
  captionUz?: string;
  text?: string;
  introUz?: string;
}

export interface Section {
  position: number;
  kind: 'TEXT' | 'TABLE' | 'WORDS' | 'EXAMPLES' | 'TIP';
  titleUz: string;
  body: SectionBody;
  words: Word[];
  sentences: Sentence[];
}

export interface Option {
  id: string;
  text: string;
}

export interface Tile {
  id: string;
  text: string;
  pinyin: string;
}

export interface ExercisePrompt {
  questionUz: string;
  hanzi?: string;
  pinyin?: string;
  options?: Option[];
  speak?: string;
  optionsKind?: 'pinyin' | 'hanzi' | 'uz';
  left?: Option[];
  right?: Option[];
  rightKind?: 'uz' | 'pinyin';
  hanziBefore?: string;
  hanziAfter?: string;
  pinyinBefore?: string;
  pinyinAfter?: string;
  translationUz?: string;
  direction?: 'UZ_ZH' | 'ZH_UZ';
  tokens?: Tile[];
}

export interface Exercise {
  id: string;
  part: 'PRACTICE' | 'ASSESSMENT';
  position: number;
  type: ExerciseType;
  topic: Topic;
  prompt: ExercisePrompt;
}

export interface LessonRef {
  code: string;
  titleUz: string;
}

export interface Source {
  code: string;
  title: string;
  url?: string;
  license: string;
}

export interface LessonDetail {
  code: string;
  courseCode: string;
  stageCode: string;
  stagePosition: number;
  position: number;
  kind: LessonKind;
  titleUz: string;
  titleZh?: string;
  titlePinyin?: string;
  summaryUz: string;
  objectivesUz: string[];
  estimatedMinutes: number;
  passPercent: number;
  uzReviewStatus: UzReviewStatus;
  prerequisites: LessonRef[];
  vocabulary: Word[];
  sections: Section[];
  practice: Exercise[];
  assessment: Exercise[];
  sources: Source[];
}

export type Answer =
  | { optionId: string }
  | { pairs: Record<string, string> }
  | { tokenIds: string[] }
  | { skipped: true };

export interface Solution {
  optionId?: string;
  pairs?: Record<string, string>;
  sequences?: string[][];
  pinyin?: string;
}

export interface AnsweredExercise {
  exerciseId: string;
  attempts: number;
  firstCorrect: boolean;
  everCorrect: boolean;
  skipped: boolean;
}

export interface AttemptState {
  attemptId: string;
  lessonCode: string;
  status: 'IN_PROGRESS' | 'COMPLETED' | 'ABANDONED';
  lastStep: number;
  activeSeconds: number;
  startedAt: string;
  resumed: boolean;
  answers: AnsweredExercise[];
}

export interface AnswerResult {
  exerciseId: string;
  correct: boolean;
  skipped: boolean;
  solution: Solution;
  explanationUz?: string;
}

export interface ExerciseOutcome {
  exerciseId: string;
  position: number;
  type: ExerciseType;
  topic: Topic;
  correct: boolean;
  skipped: boolean;
}

export interface AttemptResult {
  attemptId: string;
  lessonCode: string;
  lessonTitleUz: string;
  score: number;
  maxScore: number;
  percent: number;
  passed: boolean;
  passPercent: number;
  activeSeconds: number;
  startedAt: string;
  completedAt: string;
  firstCompletion: boolean;
  exercises: ExerciseOutcome[];
  weakTopics: Topic[];
  nextLesson?: LessonRef;
}

export interface LessonProgress {
  code: string;
  status: LessonStatus;
  bestPercent?: number;
  lastPercent?: number;
  attempts: number;
  activeSeconds: number;
  openAttemptId?: string;
  lastActivityAt?: string;
  missingPrerequisites: string[];
}

export interface StageRef {
  code: string;
  position: number;
  titleUz: string;
}

export interface CourseProgress {
  courseCode: string;
  completedLessons: number;
  totalLessons: number;
  currentStage?: StageRef;
  nextLesson?: LessonRef;
  reviewLesson?: LessonRef;
  lessons: LessonProgress[];
}

export interface TopicStat {
  topic: Topic;
  answers: number;
  correct: number;
  accuracyPercent: number;
  weak: boolean;
}

export interface ProgressSummary {
  courseCode: string;
  completedLessons: number;
  totalLessons: number;
  currentStage?: StageRef;
  nextLesson?: LessonRef;
  reviewLesson?: LessonRef;
  averageScorePercent?: number;
  bestScorePercent?: number;
  completedAttempts: number;
  totalAnswers: number;
  correctAnswers: number;
  incorrectAnswers: number;
  accuracyPercent?: number;
  learningSeconds: number;
  topics: TopicStat[];
  weakTopics: TopicStat[];
  vocabulary: { practiced: number; retained: number; mastered: number; retentionPercent?: number };
  recentAttempts: {
    attemptId: string;
    lessonCode: string;
    lessonTitleUz: string;
    percent: number;
    passed: boolean;
    completedAt: string;
  }[];
}

// --- Phase 4: vocabulary + spaced repetition (mirrors uz.hanyu.vocab.VocabDtos) -------------------

export type SrsRating = 'AGAIN' | 'HARD' | 'GOOD' | 'EASY';
export type CardKind = 'NEW' | 'LEARNING' | 'REVIEW' | 'RELEARNING';

export interface VocabCategory {
  code: string;
  position: number;
  titleUz: string;
  wordCount: number;
}

export interface DictionaryWord {
  id: string;
  hanzi: string;
  pinyin: string;
  tones: number[];
  partOfSpeech: string;
  meaningUz: string;
  meaningEn?: string;
  usageNoteUz?: string;
  hsk2Level?: number;
  hsk3Level?: number;
  category: string;
  reviewStatus: ReviewStatus;
  uzReviewStatus: UzReviewStatus;
  examples: Sentence[];
  lessons: LessonRef[];
}

export interface WordProgress {
  vocabularyId: string;
  state: Exclude<CardKind, 'NEW'>;
  dueAt: string;
  lastReviewAt: string;
  reps: number;
  lapses: number;
  stability: number;
  difficulty: number;
  retrievability: number;
  flaggedDifficult: boolean;
  difficult: boolean;
  introducedOn: string;
}

export interface QueueCard {
  vocabularyId: string;
  kind: CardKind;
  dueAt?: string;
  word: DictionaryWord;
  previews: Record<SrsRating, number>;
  flaggedDifficult: boolean;
}

export interface SrsQueue {
  mode: 'DAILY' | 'DIFFICULT' | 'EXTRA';
  localDate: string;
  timezone: string;
  dayEndsAt: string;
  counts: { learning: number; review: number; newCards: number; newIntroducedToday: number; newPerDay: number };
  cards: QueueCard[];
  nextDueAt?: string;
}

export interface SrsSession {
  id: string;
  mode: string;
  localDate: string;
  startedAt: string;
  endedAt?: string;
  newCount: number;
  reviewCount: number;
  againCount: number;
  hardCount: number;
  goodCount: number;
  easyCount: number;
  activeSeconds: number;
}

export interface ReviewResult {
  reviewId: string;
  vocabularyId: string;
  rating: SrsRating;
  stateBefore: CardKind;
  state: Exclude<CardKind, 'NEW'>;
  dueAt: string;
  intervalSeconds: number;
  stability: number;
  difficulty: number;
  retrievability?: number;
  reps: number;
  lapses: number;
  wasNew: boolean;
  replayed: boolean;
}

export interface DayActivity {
  date: string;
  active: boolean;
  reviews: number;
  newWords: number;
}

export interface Streak {
  current: number;
  longest: number;
  activeToday: boolean;
  lastSevenDays: DayActivity[];
}

export interface VocabStats {
  localDate: string;
  timezone: string;
  totalWords: number;
  notStarted: number;
  learning: number;
  review: number;
  mature: number;
  difficult: number;
  reviewsToday: number;
  newToday: number;
  newPerDay: number;
  dueNow: number;
  dueToday: number;
  dueTomorrow: number;
  trueRetention7d: { percent?: number; passed: number; total: number };
  trueRetention30d: { percent?: number; passed: number; total: number };
  predictedRetentionPercent?: number;
  totalReviews: number;
  ratingCounts: Record<SrsRating, number>;
  averageSecondsPerReview?: number;
  reviewSeconds: number;
  forecast: { date: string; due: number }[];
  history: DayActivity[];
  streak: Streak;
}

// ---- Phase 5: pinyin chart and tone trainer ----------------------------------------------------

export interface ToneExample {
  tone: number;
  pinyin: string;
  hanzi: string;
  glossEn: string;
  hsk3Level?: number;
}

export interface PinyinSyllable {
  syllable: string;
  initial: string;
  fin: string;
  tones: ToneExample[];
}

export interface PinyinChart {
  initials: string[];
  finals: string[];
  syllables: PinyinSyllable[];
  examples: number;
  source: string;
}

export type DrillType = 'TONE_ID' | 'MINIMAL_PAIR' | 'TONE_PAIR' | 'PINYIN_DICTATION';

export interface DrillQuestion {
  token: string;
  type: DrillType;
  speak: string;
  options: { id: string; label: string }[];
}

export interface DrillSet {
  type: DrillType;
  questions: DrillQuestion[];
  focus: Record<string, number>;
}

export interface DrillAnswer {
  correct: boolean;
  expected: string;
  expectedLabel: string;
  chosen: string;
  hanzi?: string;
  pinyin?: string;
  glossEn?: string;
  note?: string;
}

export interface Accuracy {
  answers: number;
  correct: number;
  percent?: number;
}

export interface ToneStats {
  overall: Accuracy;
  byType: Record<DrillType, Accuracy>;
  byTone: Record<string, Accuracy>;
  confusion: Record<string, Record<string, number>>;
  byPair: Record<string, Accuracy>;
  minimalPairs: { reached: boolean; percent?: number; answers: number; required: number; targetPercent: number };
  weakTones: string[];
  today: string;
}
