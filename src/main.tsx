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
                    className="w-12 h-12 rounded-2xl border border-[#E5B869]/40 object-cover shadow-lg"
                  />
                  <span>Loading KnotPlace 2D &amp; 3D Studio...</span>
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
