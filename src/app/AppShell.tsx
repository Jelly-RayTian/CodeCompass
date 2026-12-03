import { Outlet } from 'react-router-dom';

import { Nav } from './Nav';
import { useT } from '@/i18n/useT';

export function AppShell(): JSX.Element {
  const { lang } = useT();

  return (
    <div className="app-layout">
      <aside className="app-sidebar">
        <div className="app-brand">
          <span className="brand-mark" aria-hidden="true">
            ✦
          </span>
          <span>CodeCompass</span>
        </div>
        <Nav />
        <div className="sidebar-foot">
          <span className="status-dot connected" aria-hidden="true" />
          {lang === 'zh' ? '本地分析' : 'Local analysis'}
        </div>
      </aside>
      <main className="app-content" role="main">
        <Outlet />
      </main>
    </div>
  );
}
