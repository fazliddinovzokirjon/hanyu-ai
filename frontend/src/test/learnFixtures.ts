import type {
  AttemptResult,
  AttemptState,
  CourseDetail,
  CourseProgress,
  LessonDetail,
  ProgressSummary,
  Word,
} from '../lib/types';

const word = (id: string, hanzi: string, pinyin: string, tones: number[], meaningUz: string): Word => ({
  id,
  hanzi,
  pinyin,
  pinyinNumeric: '',
  tones,
  partOfSpeech: 'NOUN',
  meaningUz,
  meaningEn: 'horse',
  hsk3Level: 1,
  reviewStatus: 'SOURCE_VERIFIED',
  uzReviewStatus: 'DRAFT',
  examples: [],
});

export const course: CourseDetail = {
  code: 'zh-practical',
  titleUz: 'Amaliy xitoy tili',
  stages: [
    {
      position: 1,
      code: 'absolute-beginner',
      titleUz: 'Mutlaq boshlangʻich',
      titleZh: '入门',
      titlePinyin: 'rùmén',
      descriptionUz: 'Pinyin va ohanglar.',
      level: { code: 'A0', titleUz: 'Mutlaq boshlangʻich', hskEquivalent: 'HSK 1 gacha' },
      lessons: [
        { code: 'pinyin-intro', position: 1, kind: 'PINYIN', titleUz: 'Pinyin va xitoycha boʻgʻin', titleZh: '拼音', titlePinyin: 'pīnyīn',
          summaryUz: 'Pinyin nima.', estimatedMinutes: 12, prerequisites: [], practiceCount: 3, assessmentCount: 4 },
        { code: 'tones', position: 2, kind: 'TONES', titleUz: 'Toʻrt ohang va neytral ohang', titleZh: '声调', titlePinyin: 'shēngdiào',
          summaryUz: 'Ohanglar.', estimatedMinutes: 15, prerequisites: ['pinyin-intro'], practiceCount: 6, assessmentCount: 6 },
        { code: 'initials', position: 3, kind: 'PRONUNCIATION', titleUz: 'Bosh tovushlar', titleZh: '声母', titlePinyin: 'shēngmǔ',
          summaryUz: 'Bosh tovushlar.', estimatedMinutes: 20, prerequisites: ['tones'], practiceCount: 6, assessmentCount: 6 },
      ],
    },
    {
      position: 2,
      code: 'everyday-communication',
      titleUz: 'Kundalik muloqot',
      titleZh: '日常交流',
      titlePinyin: 'rìcháng jiāoliú',
      descriptionUz: 'Kundalik vaziyatlar.',
      level: { code: 'A1', titleUz: 'Boshlangʻich', hskEquivalent: 'HSK 1–2' },
      lessons: [],
    },
  ],
};

export const courseProgress: CourseProgress = {
  courseCode: 'zh-practical',
  completedLessons: 1,
  totalLessons: 3,
  currentStage: { code: 'absolute-beginner', position: 1, titleUz: 'Mutlaq boshlangʻich' },
  nextLesson: { code: 'tones', titleUz: 'Toʻrt ohang va neytral ohang' },
  lessons: [
    { code: 'pinyin-intro', status: 'COMPLETED', bestPercent: 83, lastPercent: 83, attempts: 1, activeSeconds: 300, missingPrerequisites: [] },
    { code: 'tones', status: 'AVAILABLE', attempts: 0, activeSeconds: 0, missingPrerequisites: [] },
    { code: 'initials', status: 'LOCKED', attempts: 0, activeSeconds: 0, missingPrerequisites: ['tones'] },
  ],
};

/** A small lesson containing one exercise of every type. */
export const lesson: LessonDetail = {
  code: 'pinyin-intro',
  courseCode: 'zh-practical',
  stageCode: 'absolute-beginner',
  stagePosition: 1,
  position: 1,
  kind: 'PINYIN',
  titleUz: 'Pinyin va xitoycha boʻgʻin',
  titleZh: '拼音',
  titlePinyin: 'pīnyīn',
  summaryUz: 'Pinyin nima uchun kerakligini bilib olasiz.',
  objectivesUz: ['Ieroglif va pinyin farqini tushuntira olish', 'Boʻgʻinni qismlarga ajrata olish'],
  estimatedMinutes: 12,
  passPercent: 70,
  uzReviewStatus: 'DRAFT',
  prerequisites: [],
  vocabulary: [word('w1', '马', 'mǎ', [3], 'ot')],
  sections: [
    { position: 1, kind: 'TEXT', titleUz: 'Xitoy yozuvi va pinyin', body: { paragraphs: ['Pinyin — talaffuz yozuvi.'] }, words: [], sentences: [] },
    { position: 2, kind: 'WORDS', titleUz: 'Bir boʻgʻin, toʻrt ohang', body: {}, words: [word('w1', '马', 'mǎ', [3], 'ot')], sentences: [] },
  ],
  practice: [
    { id: 'p1', part: 'PRACTICE', position: 1, type: 'MULTIPLE_CHOICE', topic: 'PINYIN',
      prompt: { questionUz: 'Pinyin nima?', options: [{ id: 'a', text: 'Ieroglif turi' }, { id: 'b', text: 'Talaffuz yozuvi' }] } },
    { id: 'p2', part: 'PRACTICE', position: 2, type: 'MATCHING', topic: 'VOCABULARY',
      prompt: { questionUz: 'Juftlang.', rightKind: 'uz',
        left: [{ id: 'l1', text: '妈' }, { id: 'l2', text: '马' }, { id: 'l3', text: '骂' }],
        right: [{ id: 'r1', text: 'ot' }, { id: 'r2', text: 'soʻkmoq' }, { id: 'r3', text: 'ona' }] } },
    { id: 'p3', part: 'PRACTICE', position: 3, type: 'SENTENCE_ORDER', topic: 'SENTENCE_STRUCTURE',
      prompt: { questionUz: 'Tartiblang.', translationUz: 'U — oʻqituvchi.',
        tokens: [{ id: 't1', text: '老师', pinyin: 'lǎoshī' }, { id: 't2', text: '他', pinyin: 'tā' }, { id: 't3', text: '是', pinyin: 'shì' }] } },
  ],
  assessment: [
    { id: 'a1', part: 'ASSESSMENT', position: 1, type: 'PINYIN_RECOGNITION', topic: 'TONES',
      prompt: { questionUz: 'Pinyini qaysi?', hanzi: '马', options: [{ id: 'a', text: 'mā' }, { id: 'b', text: 'mǎ' }] } },
    { id: 'a2', part: 'ASSESSMENT', position: 2, type: 'LISTENING', topic: 'TONES',
      prompt: { questionUz: 'Tinglang.', speak: '妈', optionsKind: 'pinyin', options: [{ id: 'a', text: 'mā' }, { id: 'b', text: 'mà' }] } },
    { id: 'a3', part: 'ASSESSMENT', position: 3, type: 'FILL_BLANK', topic: 'VOCABULARY',
      prompt: { questionUz: 'Toʻldiring.', hanziBefore: '我喝', hanziAfter: '。', pinyinBefore: 'Wǒ hē', pinyinAfter: '.',
        translationUz: 'Men choy ichaman.', options: [{ id: 'a', text: '书' }, { id: 'b', text: '茶' }] } },
    { id: 'a4', part: 'ASSESSMENT', position: 4, type: 'TRANSLATION', topic: 'SENTENCE_STRUCTURE',
      prompt: { questionUz: 'Tarjima qiling.', direction: 'UZ_ZH', translationUz: 'Men xitoycha gapiraman.',
        tokens: [{ id: 't1', text: '汉语', pinyin: 'Hànyǔ' }, { id: 't2', text: '我', pinyin: 'wǒ' }, { id: 't3', text: '你', pinyin: 'nǐ' }, { id: 't4', text: '说', pinyin: 'shuō' }] } },
  ],
  sources: [
    { code: 'CC-CEDICT', title: 'CC-CEDICT', url: 'https://www.mdbg.net/chinese/dictionary?page=cc-cedict', license: 'CC BY-SA 4.0' },
  ],
};

export const attempt = (overrides: Partial<AttemptState> = {}): AttemptState => ({
  attemptId: 'att-1',
  lessonCode: 'pinyin-intro',
  status: 'IN_PROGRESS',
  lastStep: 0,
  activeSeconds: 0,
  startedAt: '2026-12-03T10:00:00Z',
  resumed: false,
  answers: [],
  ...overrides,
});

export const result: AttemptResult = {
  attemptId: 'att-1',
  lessonCode: 'pinyin-intro',
  lessonTitleUz: 'Pinyin va xitoycha boʻgʻin',
  score: 2,
  maxScore: 3,
  percent: 67,
  passed: false,
  passPercent: 70,
  activeSeconds: 420,
  startedAt: '2026-12-03T10:00:00Z',
  completedAt: '2026-12-03T10:07:00Z',
  firstCompletion: false,
  exercises: [
    { exerciseId: 'a1', position: 1, type: 'PINYIN_RECOGNITION', topic: 'TONES', correct: true, skipped: false },
    { exerciseId: 'a2', position: 2, type: 'LISTENING', topic: 'TONES', correct: false, skipped: true },
    { exerciseId: 'a3', position: 3, type: 'FILL_BLANK', topic: 'VOCABULARY', correct: true, skipped: false },
    { exerciseId: 'a4', position: 4, type: 'TRANSLATION', topic: 'SENTENCE_STRUCTURE', correct: false, skipped: false },
  ],
  weakTopics: ['SENTENCE_STRUCTURE'],
  nextLesson: { code: 'pinyin-intro', titleUz: 'Pinyin va xitoycha boʻgʻin' },
};

export const summary = (overrides: Partial<ProgressSummary> = {}): ProgressSummary => ({
  courseCode: 'zh-practical',
  completedLessons: 1,
  totalLessons: 12,
  currentStage: { code: 'absolute-beginner', position: 1, titleUz: 'Mutlaq boshlangʻich' },
  nextLesson: { code: 'tones', titleUz: 'Toʻrt ohang va neytral ohang' },
  averageScorePercent: 67,
  bestScorePercent: 83,
  completedAttempts: 2,
  totalAnswers: 12,
  correctAnswers: 8,
  incorrectAnswers: 4,
  accuracyPercent: 67,
  learningSeconds: 3900,
  topics: [
    { topic: 'TONES', answers: 8, correct: 4, accuracyPercent: 50, weak: true },
    { topic: 'VOCABULARY', answers: 3, correct: 3, accuracyPercent: 100, weak: false },
  ],
  weakTopics: [{ topic: 'TONES', answers: 8, correct: 4, accuracyPercent: 50, weak: true }],
  vocabulary: { practiced: 14, retained: 11, mastered: 6, retentionPercent: 79 },
  recentAttempts: [
    { attemptId: 'att-2', lessonCode: 'tones', lessonTitleUz: 'Toʻrt ohang va neytral ohang', percent: 50, passed: false, completedAt: '2026-12-03T11:00:00Z' },
  ],
  ...overrides,
});

export const emptySummary = (): ProgressSummary =>
  summary({
    completedLessons: 0,
    averageScorePercent: undefined,
    bestScorePercent: undefined,
    completedAttempts: 0,
    totalAnswers: 0,
    correctAnswers: 0,
    incorrectAnswers: 0,
    accuracyPercent: undefined,
    learningSeconds: 0,
    topics: [],
    weakTopics: [],
    vocabulary: { practiced: 0, retained: 0, mastered: 0 },
    recentAttempts: [],
    nextLesson: { code: 'pinyin-intro', titleUz: 'Pinyin va xitoycha boʻgʻin' },
  });
