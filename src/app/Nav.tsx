import { NavLink, useSearchParams } from 'react-router-dom';

import { withWorkspace, workspaceIdFrom } from '@/lib/workspaceRoute';
import { webWorkspace } from '@/lib/runtime';
import { useT } from '@/i18n/useT';

interface NavItem {
  to: string;
  label: string;
  icon: string;
}

export function Nav(): JSX.Element {
  const { t, lang, setLang } = useT();

  const [params] = useSearchParams();
  const workspaceId = workspaceIdFrom(params);

  const navItems: NavItem[] = [
    { to: '/', label: t.nav.home, icon: '\u2302' },
    { to: '/workspaces', label: t.nav.workspaces, icon: '▤' },
    { to: '/graph', label: t.nav.graph, icon: '⌘' },
    { to: '/insights', label: t.nav.insights, icon: '◇' },
    { to: '/health', label: t.nav.health, icon: '✚' },
    { to: '/evolution', label: t.nav.evolution, icon: '⌁' },
    { to: '/settings', label: t.nav.settings, icon: '\u2699' },
  ];

  const shown = webWorkspace
    ? navItems.filter((item) => ['/', '/graph', '/insights'].includes(item.to))
    : navItems;

  return (
    <nav className="app-nav" aria-label="Main navigation">
      {shown.map((item) => (
        <NavLink
          key={item.to}
          to={withWorkspace(item.to, workspaceId)}
          end={item.to === '/'}
          className={({ isActive }: { isActive: boolean }): string =>
            `nav-item${isActive ? ' active' : ''}`
          }
        >
          <span className="nav-item-icon" aria-hidden="true">
            {item.icon}
          </span>
          <span>{item.label}</span>
        </NavLink>
      ))}

      <button
        className="nav-item lang-toggle"
        onClick={() => setLang(lang === 'en' ? 'zh' : 'en')}
        type="button"
        title={lang === 'en' ? 'Switch to Chinese' : '切换到英文'}
      >
        {lang === 'en' ? '中文' : 'EN'}
      </button>
    </nav>
  );
}
