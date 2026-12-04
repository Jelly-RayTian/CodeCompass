import { lazy, Suspense } from 'react';
import { HashRouter, MemoryRouter, Route, Routes } from 'react-router-dom';

import { AppShell } from './AppShell';
import { webWorkspace } from '@/lib/runtime';
import { LoadingState } from '@/components/LoadingState';
import { LanguageProvider } from '@/i18n/LanguageContext';
import { GitEvolution } from '@/pages/GitEvolution';
import { Health } from '@/pages/Health';
import { Home } from '@/pages/Home';
import { Insights } from '@/pages/Insights';
import { Settings } from '@/pages/Settings';
import { Workspaces } from '@/pages/Workspaces';

const Graph = lazy(async () => {
  const module = await import('@/pages/Graph');
  return { default: module.Graph };
});

const Viewer = lazy(async () => {
  const module = await import('@/pages/Viewer');
  return { default: module.Viewer };
});

interface AppProps {
  initialEntries?: string[];
}

export function App({ initialEntries }: AppProps = {}): JSX.Element {
  const Router = webWorkspace ? HashRouter : MemoryRouter;
  return (
    <LanguageProvider>
      <Router
        {...(initialEntries !== undefined ? { initialEntries } : {})}
        future={{
          v7_startTransition: true,
          v7_relativeSplatPath: true,
        }}
      >
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<Home />} />
            {!webWorkspace && (
              <Route path="workspaces" element={<Workspaces />} />
            )}
            <Route
              path="graph"
              element={
                <Suspense fallback={<LoadingState label="Loading graph…" />}>
                  <Graph />
                </Suspense>
              }
            />
            <Route path="insights" element={<Insights />} />
            {!webWorkspace && <Route path="health" element={<Health />} />}
            {!webWorkspace && (
              <Route path="evolution" element={<GitEvolution />} />
            )}
            <Route
              path="viewer"
              element={
                <Suspense fallback={<LoadingState label="Loading viewer…" />}>
                  <Viewer />
                </Suspense>
              }
            />
            {!webWorkspace && <Route path="settings" element={<Settings />} />}
          </Route>
        </Routes>
      </Router>
    </LanguageProvider>
  );
}
