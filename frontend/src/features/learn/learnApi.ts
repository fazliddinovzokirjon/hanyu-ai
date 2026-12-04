import { authed } from '../../lib/api';
import { contentGet } from '../../lib/contentCache';
import type {
  Answer,
  AnswerResult,
  AttemptResult,
  AttemptState,
  CourseDetail,
  CourseProgress,
  LessonDetail,
  ProgressSummary,
} from '../../lib/types';

export const COURSE = 'zh-practical';

export const learnApi = {
  course: (signal?: AbortSignal) => contentGet<CourseDetail>(`/api/v1/courses/${COURSE}`, signal),
  lesson: (code: string, signal?: AbortSignal) => contentGet<LessonDetail>(`/api/v1/lessons/${code}`, signal),
  courseProgress: (signal?: AbortSignal) => authed<CourseProgress>(`/api/v1/progress/courses/${COURSE}`, { signal }),
  summary: (signal?: AbortSignal) => authed<ProgressSummary>(`/api/v1/progress/summary?course=${COURSE}`, { signal }),
  start: (code: string) => authed<AttemptState>(`/api/v1/lessons/${code}/attempts`, { method: 'POST' }),
  position: (attemptId: string, step: number, activeSeconds: number) =>
    authed<void>(`/api/v1/lesson-attempts/${attemptId}/position`, { method: 'PUT', body: { step, activeSeconds } }),
  answer: (attemptId: string, exerciseId: string, answer: Answer) =>
    authed<AnswerResult>(`/api/v1/lesson-attempts/${attemptId}/answers`, { method: 'POST', body: { exerciseId, answer } }),
  complete: (attemptId: string, activeSeconds: number) =>
    authed<AttemptResult>(`/api/v1/lesson-attempts/${attemptId}/complete`, { method: 'POST', body: { activeSeconds } }),
  result: (attemptId: string, signal?: AbortSignal) =>
    authed<AttemptResult>(`/api/v1/lesson-attempts/${attemptId}/result`, { signal }),
};

export function formatDuration(seconds: number, fmt: (h: number, m: number) => string, lessThanMinute?: string): string {
  if (seconds > 0 && seconds < 60 && lessThanMinute) return lessThanMinute;
  const minutes = Math.round(seconds / 60);
  return fmt(Math.floor(minutes / 60), minutes % 60);
}
