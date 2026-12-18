import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import './index.css';
import { LandingPage } from './landing/LandingPage';
import { hydrateWorkspaceFromStorage, initWorkspacePersistence } from './store/persistence';

const StudioApp = lazy(() => import('./App'));

// Hydration precedence: if ?planId= is present in the URL, DynamoDB owns initial state
// and localStorage must not overwrite it.
const initialSearchParams =
  typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
if (!initialSearchParams?.get('planId')) {
  hydrateWorkspaceFromStorage();
}
initWorkspacePersistence();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route
          path="/studio"
          element={
            <Suspense
              fallback={
                <div className="h-screen w-screen flex flex-col items-center justify-center gap-3 bg-[#090B10] text-zinc-200 text-sm font-medium">
                  <img
                    src="/images/logo-mark.png"
                    alt="KnotPlace"
                    className="w-14 h-14 object-contain drop-shadow-[0_4px_16px_rgba(229,184,105,0.3)]"
                  />
                  <span>Loading KnotPlace — Shaadi Seating Solver...</span>
                </div>
              }
            >
              <StudioApp />
            </Suspense>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>
);
