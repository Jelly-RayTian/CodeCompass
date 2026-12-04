import {
  lazy,
  Suspense,
  useCallback,
  useMemo,
  useState,
  type CSSProperties,
} from 'react';

import { EmptyState } from '@/components/EmptyState';
import { LoadingState } from '@/components/LoadingState';
import { useT } from '@/i18n/useT';
import {
  architectureRoles,
  buildArchitectureMap,
  type ArchitectureModule,
  type ArchitectureRole,
} from '@/lib/architectureModel';
import { tauriClient } from '@/lib/tauriClient';
import { useAsyncData } from '@/lib/useAsyncData';
import type { DependencyGraph } from '@/types';
import '@/styles/architecture.css';

const ArchitectureScene = lazy(() => import('./ArchitectureScene'));

interface OverviewProps {
  graph: DependencyGraph;
  workspaceId: number;
  selected: ArchitectureRole | null;
  onSelect: (role: ArchitectureRole | null) => void;
  onDrill: (module: ArchitectureModule) => void;
}

export function ArchitectureOverview({
  graph,
  workspaceId,
  selected,
  onSelect,
  onDrill,
}: OverviewProps): JSX.Element {
  const zh = useT().lang === 'zh';
  const [files] = useAsyncData(() =>
    tauriClient.listWorkspaceFiles(workspaceId),
  );
  const [projection, setProjection] = useState<'spatial' | 'flat'>('spatial');
  const [unavailable, setUnavailable] = useState(false);
  const onUnavailable = useCallback(() => {
    setUnavailable(true);
    setProjection('flat');
  }, []);

  const indexed = files.status === 'ready' ? files.data : undefined;
  const data = useMemo(
    () => buildArchitectureMap(graph.nodes, graph.edges, indexed),
    [graph, indexed],
  );
  const focused = data.modules.find((module) => module.id === selected) ?? null;
  const scope = focused === null ? null : architectureRoles[focused.id];
  const focusedLinks =
    selected === null
      ? []
      : data.links.filter(
          (link) => link.source === selected || link.target === selected,
        );
  const label = (id: ArchitectureRole): string =>
    zh ? architectureRoles[id].zh : architectureRoles[id].label;

  if (files.status === 'loading') {
    return (
      <LoadingState
        label={zh ? '正在组织架构模块…' : 'Building architecture modules…'}
      />
    );
  }

  if (data.modules.length === 0) {
    return (
      <EmptyState
        title={zh ? '暂无可分组文件' : 'No files to group'}
        description={
          zh
            ? '分析一个仓库后再打开模块图。'
            : 'Analyze a repository to see its architecture overview.'
        }
      />
    );
  }

  return (
    <section
      className="architecture-overview"
      aria-label={zh ? '架构概览' : 'Architecture overview'}
    >
      <div className="architecture-shell">
        <div className="architecture-stage">
          <div className="architecture-stage-header">
            <div>
              <h2>{zh ? '模块架构' : 'Module architecture'}</h2>
              <p>
                {zh
                  ? '箭头从引用者指向依赖。'
                  : 'Arrows run from importer to dependency.'}
              </p>
            </div>
            <div
              className="architecture-projection"
              role="group"
              aria-label={zh ? '图谱模式' : 'Overview projection'}
            >
              <button
                type="button"
                aria-pressed={projection === 'spatial'}
                disabled={unavailable}
                onClick={() => setProjection('spatial')}
              >
                3D
              </button>
              <button
                type="button"
                aria-pressed={projection === 'flat'}
                onClick={() => setProjection('flat')}
              >
                2D
              </button>
            </div>
          </div>

          <div className="architecture-stage-body">
            {projection === 'spatial' ? (
              <Suspense
                fallback={
                  <LoadingState
                    label={zh ? '正在加载三维画布…' : 'Loading the 3D canvas…'}
                  />
                }
              >
                <ArchitectureScene
                  modules={data.modules}
                  links={data.links}
                  focused={selected}
                  onFocus={onSelect}
                  onUnavailable={onUnavailable}
                  zh={zh}
                />
              </Suspense>
            ) : (
              <div className="architecture-flat">
                {unavailable && (
                  <p className="architecture-mode-note" role="status">
                    {zh
                      ? '当前环境使用平面模块图。'
                      : 'The flat map is active on this device.'}
                  </p>
                )}
                <div className="architecture-flat-roles">
                  {data.modules.map((module) => (
                    <button
                      key={module.id}
                      type="button"
                      aria-pressed={selected === module.id}
                      style={
                        {
                          '--role-tone': architectureRoles[module.id].color,
                        } as CSSProperties
                      }
                      onClick={() => onSelect(module.id)}
                    >
                      <strong>{label(module.id)}</strong>
                      <span>
                        {module.files.length}{' '}
                        {zh
                          ? '个文件'
                          : module.files.length === 1
                            ? 'file'
                            : 'files'}
                      </span>
                    </button>
                  ))}
                </div>
                {data.links.length > 0 && (
                  <ul
                    className="architecture-flat-paths"
                    aria-label={zh ? '跨模块依赖' : 'Cross-module dependencies'}
                  >
                    {data.links.map((link) => (
                      <li
                        key={`${link.source}:${link.target}`}
                        className={
                          selected === link.source || selected === link.target
                            ? 'focused'
                            : ''
                        }
                      >
                        <span>
                          {label(link.source)} <span aria-hidden="true">→</span>{' '}
                          {label(link.target)}
                        </span>
                        <strong>{link.count}</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div className="architecture-stage-footer">
            <span>
              {data.modules.length} {zh ? '个模块' : 'modules'}
            </span>
            <span>
              {data.totalFiles} {zh ? '个文件' : 'files'}
            </span>
            <span>
              {data.totalLinks} {zh ? '条跨模块导入' : 'cross-module imports'}
            </span>
            {projection === 'spatial' && (
              <span className="architecture-drag-note">
                {zh ? '拖动旋转 · 滚轮缩放' : 'Drag to rotate · Scroll to zoom'}
              </span>
            )}
          </div>
        </div>

        <aside
          className="architecture-inspector"
          aria-label={zh ? '模块详情' : 'Module details'}
        >
          <nav
            aria-label={zh ? '模块选择' : 'Module selection'}
            className="architecture-picker"
          >
            {data.modules.map((module) => (
              <button
                type="button"
                key={module.id}
                aria-pressed={selected === module.id}
                onClick={() => onSelect(module.id)}
                style={
                  {
                    '--role-tone': architectureRoles[module.id].color,
                  } as CSSProperties
                }
              >
                <span className="architecture-swatch" aria-hidden="true" />
                <span>{label(module.id)}</span>
                <span className="architecture-picker-count">
                  {module.files.length}
                </span>
              </button>
            ))}
          </nav>

          {focused === null || scope === null ? (
            <div className="architecture-inspector-intro">
              <h3>{zh ? '选择模块' : 'Select a module'}</h3>
              <p>
                {zh
                  ? '查看职责分组依据、导入方向和文件。'
                  : 'Inspect grouping evidence and direction, then open the files inside.'}
              </p>
              <p className="architecture-method">
                {zh
                  ? '职责依据文件路径与命名规则推断。'
                  : 'Roles are inferred from file paths and names.'}
              </p>
            </div>
          ) : (
            <div
              className="architecture-module-detail"
              style={{ '--role-tone': scope.color } as CSSProperties}
            >
              <div className="architecture-detail-heading">
                <h3>{label(focused.id)}</h3>
                <button
                  type="button"
                  onClick={() => onSelect(null)}
                  aria-label={zh ? '取消模块聚焦' : 'Clear module focus'}
                >
                  ×
                </button>
              </div>
              <p>{zh ? scope.rationaleZh : scope.rationale}</p>
              <div className="architecture-counts">
                <span>
                  <b>{focused.outgoing}</b> {zh ? '导出关系' : 'Outgoing'}
                </span>
                <span>
                  <b>{focused.incoming}</b> {zh ? '引用关系' : 'Incoming'}
                </span>
                <span>
                  <b>{focused.internal}</b> {zh ? '模块内' : 'Internal'}
                </span>
              </div>
              <button
                className="btn btn-primary architecture-open-files"
                type="button"
                onClick={() => onDrill(focused)}
              >
                {zh ? '打开模块文件' : 'Open module files'}{' '}
                <span aria-hidden="true">↗</span>
              </button>
              <h4>{zh ? '跨模块依赖' : 'Cross-module dependencies'}</h4>
              {focusedLinks.length === 0 ? (
                <p className="architecture-method">
                  {zh
                    ? '未检测到跨模块导入。'
                    : 'No cross-module imports were detected.'}
                </p>
              ) : (
                <ul className="architecture-evidence">
                  {focusedLinks.map((link) => (
                    <li key={`${link.source}:${link.target}`}>
                      <details>
                        <summary>
                          <span>
                            {label(link.source)} → {label(link.target)}
                          </span>
                          <b>{link.count}</b>
                        </summary>
                        <ul>
                          {link.examples.map((example, index) => (
                            <li key={index}>
                              <code>{example.importer}</code>
                              <span aria-hidden="true"> → </span>
                              <code>{example.dependency}</code>
                            </li>
                          ))}
                        </ul>
                      </details>
                    </li>
                  ))}
                </ul>
              )}
              <h4>{zh ? '分组依据' : 'Grouping evidence'}</h4>
              <ul className="architecture-evidence">
                {focused.files.slice(0, 4).map((file) => (
                  <li key={file.fileId} className="architecture-evidence-rule">
                    <code>{file.relativePath}</code>
                    <span>
                      {file.matched || (zh ? '共享分类' : 'Shared fallback')}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(graph.truncated || files.status === 'error') && (
            <p className="architecture-method architecture-coverage">
              {zh
                ? '覆盖范围以当前可用的索引或图谱为准。'
                : 'Counts reflect the available file index and graph; some data may lie outside this view.'}
            </p>
          )}
        </aside>
      </div>
    </section>
  );
}
