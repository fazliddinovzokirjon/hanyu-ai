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

