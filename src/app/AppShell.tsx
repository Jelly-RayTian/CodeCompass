import { Outlet } from 'react-router-dom';

import { Nav } from './Nav';

export function AppShell(): JSX.Element {
  return (
    <div className="app-layout">
      <header className="app-sidebar">
        <div className="app-brand">
          <span className="brand-mark" aria-hidden="true">
            <i />
          </span>
          <span>CodeCompass</span>
        </div>
        <Nav />
      </header>
      <main className="app-content" role="main">
        <Outlet />
      </main>
    </div>
  );
}
