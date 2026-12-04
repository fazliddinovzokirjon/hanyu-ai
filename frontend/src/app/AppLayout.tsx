import { Outlet } from 'react-router-dom';
import { NavBar } from '../components/NavBar';
import { OfflineBanner } from '../components/OfflineBanner';
import { PwaPrompts } from '../components/PwaPrompts';

export function AppLayout() {
  return (
    <div className="min-h-screen md:pl-56">
      <div className="pt-safe">
        <OfflineBanner />
      </div>
      <main className="mx-auto w-full max-w-2xl px-4 pb-28 pt-6 md:pb-10 md:pt-10">
        <Outlet />
      </main>
      <NavBar />
      <PwaPrompts />
    </div>
  );
}
