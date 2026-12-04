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
import { PracticePage } from '../features/practice/PracticePage';
import { TutorPage } from '../features/tutor/TutorPage';
import { ProfilePage } from '../features/profile/ProfilePage';

/**
 * Public: /learn (course + roadmap) and /learn/lessons/:code (lesson content) — readable offline
 * once loaded; /login, /register.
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
      {
        element: <RequireAuth />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'learn/lessons/:code/play', element: <LessonPlayerPage /> },
          { path: 'learn/results/:attemptId', element: <ResultPage /> },
          { path: 'progress', element: <ProgressPage /> },
          { path: 'practice', element: <PracticePage /> },
          { path: 'tutor', element: <TutorPage /> },
          { path: 'profile', element: <ProfilePage /> },
        ],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
