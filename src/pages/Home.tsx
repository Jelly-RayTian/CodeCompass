import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { webWorkspace } from '@/lib/runtime';
import { tauriClient } from '@/lib/tauriClient';
import { useAsyncData } from '@/lib/useAsyncData';
import { withWorkspace } from '@/lib/workspaceRoute';
import { repositoryError, type RepositorySource } from '@/lib/repositorySource';
import { ErrorState } from '@/components/ErrorState';
import { LoadingState } from '@/components/LoadingState';
import { useT } from '@/i18n/useT';

type Phase = 'idle' | 'choosing' | 'preparing' | 'downloading' | 'analyzing';

export function Home(): JSX.Element {
  const { t, lang } = useT();
  const zh = lang === 'zh';
  const navigate = useNavigate();
  const [address, setAddress] = useState('');
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const active = useRef(true);
  const busy = useRef(false);
  const [state, reload] = useAsyncData(async () => {
    const [info, folders] = await Promise.all([
      tauriClient.getApplicationInfo(),
      tauriClient.listIndexedFolders(),
    ]);
    return { info, folders };
  });

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const openRepository = async (
    kind: RepositorySource['kind'],
    url = '',
  ): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      let source: RepositorySource;
      if (kind === 'local') {
        setPhase('choosing');
        const path = await tauriClient.pickFolder();
        if (path === null || !active.current) return;
        source = { kind, path };
      } else {
        source = kind === 'github' ? { kind, address: url } : { kind };
      }
      setPhase(kind === 'github' ? 'downloading' : 'preparing');
      const repository = await tauriClient.prepareRepository(source);
      if (active.current) setPhase('analyzing');
      await tauriClient.scanAndAnalyzeWorkspace(repository.id);
      if (active.current) navigate(withWorkspace('/graph', repository.id));
    } catch (failure) {
      if (active.current) {
        setError(repositoryError(failure));
        reload();
      }
    } finally {
      busy.current = false;
      if (active.current) setPhase('idle');
    }
  };

  const submitGitHub = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (address.trim()) void openRepository('github', address.trim());
  };

  const phaseText = {
    idle: '',
    choosing: zh ? '正在选择本地文件夹…' : 'Waiting for a local folder…',
    preparing: zh ? '正在准备仓库…' : 'Preparing workspace…',
    downloading: zh
      ? '正在下载 GitHub 源码…'
      : 'Downloading source from GitHub…',
    analyzing: zh
      ? '正在本机扫描和分析…'
      : webWorkspace
        ? 'Loading and analyzing source in this browser…'
        : 'Scanning and analyzing on this Mac…',
  }[phase];
  const folders = state.status === 'ready' ? state.data.folders : [];
  const recent = [...folders]
    .sort(
      (a, b) =>
        (b.lastSuccessfulScanAt ?? b.addedAt) -
        (a.lastSuccessfulScanAt ?? a.addedAt),
    )
    .slice(0, 5);
  const working = phase !== 'idle';

  return (
    <div className="repository-home">
      <header className="repository-title">
        <div>
          <h1>{zh ? '仓库工作台' : 'Repository workspace'}</h1>
          <p>
            {zh
              ? '打开仓库，追踪依赖并阅读源码。'
              : 'Open a codebase, trace its dependencies, and explore the source.'}
          </p>
        </div>
      </header>
      <section
        className="repository-console"
        data-phase={phase}
        aria-label={zh ? '打开仓库' : 'Open a repository'}
      >
        <div className="repository-dial" aria-hidden="true">
          <div className="repository-dial-ticks" />
          <div className="repository-dial-axis" />
          <span className="repository-dial-needle" />
          <span className="repository-dial-center" />
        </div>
        <div className="repository-console-body">
          <h2>{zh ? '打开仓库' : 'Open a repository'}</h2>
          <form
            onSubmit={submitGitHub}
            className="repository-form"
            aria-busy={working}
          >
            <label htmlFor="github-repository">
              {zh ? '公开 GitHub 仓库' : 'Public GitHub repository'}
            </label>
            <div className="repository-input-row">
              <input
                id="github-repository"
                className="input"
                placeholder="owner/repository"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                disabled={working}
                required
              />
              <button
                className="btn btn-primary"
                type="submit"
                disabled={working || address.trim() === ''}
              >
                {zh ? '导入并分析' : 'Import and analyze'}{' '}
                <span aria-hidden="true">↗</span>
              </button>
            </div>
          </form>
          {webWorkspace && (
            <p className="web-scope">
              {zh
                ? '浏览器版分析公开仓库中的 JavaScript 和 TypeScript，每次最多 150 个文件。'
                : 'Analyze up to 150 JavaScript and TypeScript files from a public repository in this browser session.'}
            </p>
          )}
          <div className="repository-alternatives">
            {webWorkspace ? (
              <a
                className="btn btn-secondary"
                href={
                  import.meta.env.BASE_URL +
                  'downloads/CodeCompass-Graphite-Apple-Silicon.zip'
                }
              >
                {zh
                  ? '下载 Mac 版（Apple 芯片）'
                  : 'Download macOS app (Apple Silicon)'}
              </a>
            ) : (
              <button
                className="btn btn-secondary"
                type="button"
                disabled={working}
                onClick={() => void openRepository('local')}
              >
                {zh ? '打开本地文件夹' : 'Open local folder'}
              </button>
            )}
            <button
              className="btn btn-secondary"
              type="button"
              disabled={working}
              onClick={() => void openRepository('example')}
            >
              {zh ? '体验示例' : 'Try sample repository'}
            </button>
          </div>
          {working && (
            <p className="repository-operation" role="status">
              {phaseText}
            </p>
          )}
          {error !== null && (
            <p className="repository-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </section>

      <section className="recent-workspaces" aria-labelledby="recent-heading">
        <div className="recent-heading">
          <h2 id="recent-heading">{zh ? '最近仓库' : 'Recent repositories'}</h2>
          {!webWorkspace && (
            <Link to="/workspaces">
              {zh ? '管理工作区' : 'Manage workspaces'}{' '}
              <span aria-hidden="true">↗</span>
            </Link>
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
          <p className="recent-empty">
            {zh
              ? '打开的仓库会出现在这里。'
              : 'Repositories you open will appear here.'}
          </p>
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
        <footer className="home-footer">{state.data.info.version}</footer>
      )}
    </div>
  );
}
