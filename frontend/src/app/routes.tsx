import type { RouteObject } from 'react-router-dom';
import { AppLayout } from './AppLayout';
import { NotFoundPage } from './NotFoundPage';
import { AuthLayout } from '../features/auth/AuthLayout';
import { LoginPage } from '../features/auth/LoginPage';
import { RegisterPage } from '../features/auth/RegisterPage';
import { RedirectIfAuthenticated, RequireAuth } from '../features/auth/RequireAuth';
import { HomePage } from '../features/home/HomePage';
import { CoursePage } from '../features/learn/CoursePage';
import { LessonPage } from '../features/learn/LessonPage';
import { LessonPlayerPage } from '../features/learn/LessonPlayerPage';
import { ProgressPage } from '../features/learn/ProgressPage';
import { ResultPage } from '../features/learn/ResultPage';
import { DictionaryPage } from '../features/vocab/DictionaryPage';
import { ReviewPage } from '../features/vocab/ReviewPage';
import { VocabHubPage } from '../features/vocab/VocabHubPage';
import { VocabStatsPage } from '../features/vocab/VocabStatsPage';
import { WordPage } from '../features/vocab/WordPage';
import { PinyinChartPage } from '../features/pronunciation/PinyinChartPage';
import { ToneStatsPage } from '../features/pronunciation/ToneStatsPage';
import { ToneTrainerPage } from '../features/pronunciation/ToneTrainerPage';
import { TutorPage } from '../features/tutor/TutorPage';
import { ProfilePage } from '../features/profile/ProfilePage';

/**
 * Public: /learn (course + roadmap), /learn/lessons/:code (lesson content), /practice/words
 * (dictionary) and /practice/pinyin (pinyin chart) — readable offline once loaded; /login, /register.
 * Protected (RequireAuth): dashboard, lesson player, results, progress, practice, tutor, profile.
 */
export const routes: RouteObject[] = [
  {
    element: <RedirectIfAuthenticated />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'register', element: <RegisterPage /> },
        ],
      },
    ],
  },
  {
    element: <AppLayout />,
    children: [
      { path: 'learn', element: <CoursePage /> },
      { path: 'learn/lessons/:code', element: <LessonPage /> },
      // The dictionary is public, verified data: readable signed out and offline (progress shown when signed in).
      { path: 'practice/words', element: <DictionaryPage /> },
      { path: 'practice/words/:id', element: <WordPage /> },
      { path: 'practice/pinyin', element: <PinyinChartPage /> },
      {
        element: <RequireAuth />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'learn/lessons/:code/play', element: <LessonPlayerPage /> },
          { path: 'learn/results/:attemptId', element: <ResultPage /> },
          { path: 'progress', element: <ProgressPage /> },
          { path: 'practice', element: <VocabHubPage /> },
          { path: 'practice/review', element: <ReviewPage /> },
          { path: 'practice/stats', element: <VocabStatsPage /> },
          { path: 'practice/tones', element: <ToneTrainerPage /> },
          { path: 'practice/tones/stats', element: <ToneStatsPage /> },
          { path: 'tutor', element: <TutorPage /> },
          { path: 'profile', element: <ProfilePage /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
