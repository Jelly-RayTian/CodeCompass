import { Link } from 'react-router-dom';

import { tauriClient } from '@/lib/tauriClient';
import { useAsyncData } from '@/lib/useAsyncData';
import { withWorkspace } from '@/lib/workspaceRoute';
import { ErrorState } from '@/components/ErrorState';
import { LoadingState } from '@/components/LoadingState';
import { useT } from '@/i18n/useT';

export function Home(): JSX.Element {
  const { t, lang } = useT();
  const zh = lang === 'zh';
  const [state, reload] = useAsyncData(async () => {
    const [info, folders] = await Promise.all([
      tauriClient.getApplicationInfo(),
      tauriClient.listIndexedFolders(),
    ]);
    return { info, folders };
  });

  const folders = state.status === 'ready' ? state.data.folders : [];
  const recent = [...folders]
    .sort(
      (a, b) =>
        (b.lastSuccessfulScanAt ?? b.addedAt) -
        (a.lastSuccessfulScanAt ?? a.addedAt),
    )
    .slice(0, 5);

  return (
    <div className="home-page">
      <section className="compass-stage" aria-labelledby="home-heading">
        <div className="compass-art" aria-hidden="true">
          <div className="compass-orbit" />
          <div className="compass-ring" />
          <i className="compass-coordinate compass-north">N</i>
          <i className="compass-coordinate compass-east">E</i>
          <i className="compass-coordinate compass-south">S</i>
          <i className="compass-coordinate compass-west">W</i>
          <span className="compass-needle" />
          <span className="compass-star star-one" />
          <span className="compass-star star-two" />
          <span className="compass-star star-three" />
        </div>
        <div className="compass-copy">
          <h1 id="home-heading">
            {zh ? '看清代码库。' : 'Find your way'}
            {!zh && (
              <>
                <br />
                <em>through code.</em>
              </>
            )}
          </h1>
          <p>
            {zh
              ? '在本机索引仓库，追踪依赖，找到值得先读的源码。'
              : 'Index a local repository, trace its dependencies, and find the source files worth reading first.'}
          </p>
          <Link className="btn btn-primary compass-action" to="/workspaces">
            {t.home.openWorkspaces} <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </section>
      <section className="recent-workspaces" aria-labelledby="recent-heading">
        <div className="recent-heading">
          <h2 id="recent-heading">{zh ? '工作区' : 'Workspaces'}</h2>
          {state.status === 'ready' && (
            <span className="workspace-count">{folders.length}</span>
          )}
        </div>
        {state.status === 'loading' && (
          <LoadingState label={t.general.loading} />
        )}
        {state.status === 'error' && (
          <ErrorState
            title={t.workspaces.loadError}
            description={state.message}
            onRetry={reload}
          />
        )}
        {state.status === 'ready' && recent.length === 0 && (
          <p className="recent-empty">{t.home.scanFirst}</p>
        )}
        {recent.length > 0 && (
          <ul className="workspace-list">
            {recent.map((folder) => (
              <li key={folder.id}>
                <Link
                  to={
                    folder.lastSuccessfulScanAt === null
                      ? '/workspaces'
                      : withWorkspace('/graph', folder.id)
                  }
                >
                  <span className="workspace-list-mark" aria-hidden="true">
                    ▤
                  </span>
                  <span className="workspace-list-label">
                    <strong>{folder.name}</strong>
                    <small>{folder.path}</small>
                  </span>
                  <span aria-hidden="true">↗</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {state.status === 'ready' && (
        <footer className="home-footer">
          <span>{zh ? '桌面工作台' : 'Desktop workspace'}</span>
          <span>{state.data.info.version}</span>
        </footer>
      )}
    </div>
  );
}
