import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  type Edge,
  type FitViewOptions,
  type ReactFlowInstance,
  ReactFlow,
  ViewportPortal,
  useNodesState,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import '@/styles/dependencyGraph.css';

import {
  DependencyFileNode,
  type FileNode,
} from '@/components/DependencyFileNode';
import { ArchitectureOverview } from '@/components/ArchitectureOverview';
import {
  architectureRoles,
  type ArchitectureModule,
  type ArchitectureRole,
} from '@/lib/architectureModel';
import { DependencyCamera } from '@/components/DependencyCamera';
import {
  placeDependencyNodes,
  placeDependencyRegions,
} from '@/lib/dependencyLayout';
import { tauriClient } from '@/lib/tauriClient';
import { useWorkspaceRoute } from '@/lib/workspaceRoute';
import { useWorkspaceResource } from '@/lib/useWorkspaceResource';
import { useAsyncData } from '@/lib/useAsyncData';
import type { GraphEdge, GraphNode, IndexedFolder } from '@/types';
import { EmptyState } from '@/components/EmptyState';
import { ErrorState } from '@/components/ErrorState';
import { LoadingState } from '@/components/LoadingState';
import { useT } from '@/i18n/useT';

const fitViewOptions: FitViewOptions = { padding: 0.2, maxZoom: 1.5 };

const nodeTypes = { dependencyFile: DependencyFileNode };
const arrow = { type: MarkerType.ArrowClosed, width: 15, height: 15 };

function toFlowNodes(
  nodes: GraphNode[],
  positions: ReturnType<typeof placeDependencyNodes>,
): FileNode[] {
  return nodes.map((file) => ({
    id: String(file.fileId),
    type: 'dependencyFile',
    ariaLabel: file.relativePath,
    data: {
      name: file.name,
      path: file.relativePath,
      extension: file.extension,
    },
    position: positions.get(file.fileId) ?? { x: 0, y: 0 },
  }));
}

function toFlowEdges(edges: GraphEdge[], grouped: boolean): Edge[] {
  const color = grouped ? '#859dbb50' : '#6c7f97';
  return edges.map((edge, i) => ({
    id: `${edge.sourceFileId}-${edge.targetFileId}-${i}`,
    source: String(edge.sourceFileId),
    target: String(edge.targetFileId),
    type: 'smoothstep',
    markerEnd: { ...arrow, color },
    style: { stroke: color, strokeWidth: 1.2 },
  }));
}

export function Graph(): JSX.Element {
  const { t, lang } = useT();
  const zh = lang === 'zh';
  const [foldersState, reloadFolders] = useAsyncData<IndexedFolder[]>(() =>
    tauriClient.listIndexedFolders(),
  );

  const [selectedFolderId, setSelectedFolderId] =
    useWorkspaceRoute(foldersState);
  const resource = useWorkspaceResource(
    selectedFolderId,
    tauriClient.getDependencyGraph,
  );
  const workspaceGraph = resource?.status === 'ready' ? resource.data : null;
  const [mode, setMode] = useState<'files' | 'modules'>('files');
  const [architectureFocus, setArchitectureFocus] =
    useState<ArchitectureRole | null>(null);
  const [module, setModule] = useState<ArchitectureModule | null>(null);
  const graphData = useMemo(() => {
    if (workspaceGraph === null || module === null) return workspaceGraph;
    const nodes = module.files.slice(0, 500);
    const ids = new Set(nodes.map((file) => file.fileId));
    const edges = workspaceGraph.edges.filter(
      (edge) => ids.has(edge.sourceFileId) && ids.has(edge.targetFileId),
    );
    return {
      nodes,
      edges,
      cycles: workspaceGraph.cycles.filter((cycle) =>
        cycle.fileIds.every((id) => ids.has(id)),
      ),
      totalFiles: module.files.length,
      totalImports: edges.length,
      totalGraphNodes: module.files.length,
      truncated: module.files.length > nodes.length,
    };
  }, [workspaceGraph, module]);
  const loading = resource?.status === 'loading';
  const error = resource?.status === 'error' ? resource.message : null;
  const [filter, setFilter] = useState('');
  const [folderFilter, setFolderFilter] = useState('');

  useEffect(() => {
    setModule(null);
    setArchitectureFocus(null);
  }, [selectedFolderId]);

  const openModule = (selected: ArchitectureModule): void => {
    setModule(selected);
    setFilter('');
    setFolderFilter('');
    setMode('files');
  };

  const [focusOnly, setFocusOnly] = useState(false);
  const [emphasizedId, setEmphasizedId] = useState<string | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<FileNode>([]);
  const flow = useRef<ReactFlowInstance<FileNode> | null>(null);
  const selectedFileId = nodes.find((node) => node.selected)?.id ?? null;
  const groupedLayout = useMemo(
    () => (graphData === null ? null : placeDependencyRegions(graphData.nodes)),
    [graphData],
  );
  const edges = useMemo(
    () => toFlowEdges(graphData?.edges ?? [], groupedLayout !== null),
    [graphData, groupedLayout],
  );

  useEffect(() => {
    setEmphasizedId(null);
    setFocusOnly(false);
    setNodes(
      graphData === null
        ? []
        : toFlowNodes(
            graphData.nodes,
            groupedLayout?.positions ??
              placeDependencyNodes(graphData.nodes, graphData.edges),
          ),
    );
  }, [graphData, groupedLayout, setNodes]);

  const filteredNodes = useMemo(
    () =>
      nodes.filter((n) => {
        const data = n.data;
        if (filter && !data.path.toLowerCase().includes(filter.toLowerCase()))
          return false;
        if (
          folderFilter &&
          !data.path
            .toLowerCase()
            .includes('/' + folderFilter.toLowerCase() + '/') &&
          !data.path.toLowerCase().startsWith(folderFilter.toLowerCase() + '/')
        )
          return false;
        return true;
      }),
    [nodes, filter, folderFilter],
  );

  const shownNodes = useMemo(() => {
    const focus =
      focusOnly && selectedFileId !== null ? Number(selectedFileId) : null;
    let positions: ReturnType<typeof placeDependencyNodes> | null = null;
    let shown = filteredNodes;
    if (focus !== null && graphData !== null) {
      const incident = graphData.edges.filter(
        (edge) => edge.sourceFileId === focus || edge.targetFileId === focus,
      );
      const ids = new Set([
        focus,
        ...incident.flatMap((edge) => [edge.sourceFileId, edge.targetFileId]),
      ]);
      shown = filteredNodes.filter((node) => ids.has(Number(node.id)));
      const visibleIds = new Set(shown.map((node) => Number(node.id)));
      positions = placeDependencyNodes(
        graphData.nodes.filter((node) => visibleIds.has(node.fileId)),
        incident,
        focus,
      );
    }

    const related = new Set([selectedFileId]);
    for (const edge of edges) {
      if (edge.source === selectedFileId) related.add(edge.target);
      if (edge.target === selectedFileId) related.add(edge.source);
    }
    return shown.map((node) => ({
      ...node,
      position: positions?.get(Number(node.id)) ?? node.position,
      className:
        node.id === emphasizedId
          ? 'dependency-node-emphasized'
          : selectedFileId !== null && !related.has(node.id)
            ? 'dependency-node-muted'
            : '',
    }));
  }, [
    filteredNodes,
    focusOnly,
    graphData,
    selectedFileId,
    emphasizedId,
    edges,
  ]);

  const visibleRegions = useMemo(() => {
    if (focusOnly || groupedLayout === null) return [];
    const ids = new Set(shownNodes.map((node) => Number(node.id)));
    return groupedLayout.regions.flatMap((region) => {
      const visibleIds = region.fileIds.filter((id) => ids.has(id));
      return visibleIds.length === 0 ? [] : [{ ...region, visibleIds }];
    });
  }, [focusOnly, groupedLayout, shownNodes]);

  const regionLabel = (path: string): string =>
    path === '.' ? (zh ? '仓库根目录' : 'Repository root') : path;

  const filteredEdges = useMemo(() => {
    const nodeIds = new Set(shownNodes.map((node) => node.id));
    return edges
      .filter((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target))
      .map((edge) => {
        if (selectedFileId === null) return edge;
        const imports = edge.source === selectedFileId;
        const referencedBy = edge.target === selectedFileId;
        const color = imports
          ? '#a8d8ff'
          : referencedBy
            ? '#89afc8'
            : '#657589';
        return {
          ...edge,
          animated: imports || referencedBy,
          markerEnd: { ...arrow, color },
          style: {
            stroke: color,
            strokeWidth:
              edge.source === emphasizedId || edge.target === emphasizedId
                ? 3
                : 1.5,
            opacity: imports || referencedBy ? 1 : 0.2,
          },
        };
      });
  }, [edges, shownNodes, selectedFileId, emphasizedId]);

  const selectFile = useCallback(
    (id: string | null) => {
      setNodes((current) =>
        current.map((node) => {
          const selected = node.id === id;
          return Boolean(node.selected) === selected
            ? node
            : { ...node, selected };
        }),
      );
      setEmphasizedId(null);
      if (id === null) setFocusOnly(false);
    },
    [setNodes],
  );

  useEffect(() => {
    if (selectedFileId === null) setFocusOnly(false);
  }, [selectedFileId]);

  const selectedDetail = useMemo(() => {
    const fileId = Number(selectedFileId);
    if (graphData === null || selectedFileId === null) return null;
    const file = graphData.nodes.find((node) => node.fileId === fileId);
    if (file === undefined) return null;
    const paths = new Map(
      graphData.nodes.map((node) => [node.fileId, node.relativePath]),
    );

    return {
      name: file.name,
      path: file.relativePath,
      imports: graphData.edges
        .filter((edge) => edge.sourceFileId === fileId)
        .map((edge) => ({
          id: String(edge.targetFileId),
          specifier: paths.get(edge.targetFileId) ?? `#${edge.targetFileId}`,
          importType: edge.importType,
        })),
      importedBy: graphData.edges
        .filter((edge) => edge.targetFileId === fileId)
        .map((edge) => ({
          id: String(edge.sourceFileId),
          path: paths.get(edge.sourceFileId) ?? `#${edge.sourceFileId}`,
          specifier: edge.importType,
        })),
    };
  }, [graphData, selectedFileId]);

  if (foldersState.status === 'loading') {
    return <LoadingState label={t.general.loading} />;
  }
  if (foldersState.status === 'error') {
    return (
      <ErrorState
        title={t.workspaces.loadError}
        description={foldersState.message}
        onRetry={reloadFolders}
      />
    );
  }

  const folders = foldersState.data;

  return (
    <div className="graph-page observatory-page">
      <h1 className="page-title">{t.graph.title}</h1>
      <p className="page-subtitle">{t.graph.subtitle}</p>

      <div className="toolbar graph-tools">
        <select
          className="select"
          aria-label={t.graph.selectFolder}
          value={selectedFolderId ?? ''}
          onChange={(e) => {
            const id = Number(e.target.value);
            setSelectedFolderId(id || null);
          }}
        >
          <option value="">{t.graph.selectFolder}</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>

        {selectedFolderId !== null && mode === 'files' && (
          <>
            <input
              className="input"
              placeholder={t.graph.filterByPath}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <input
              className="input"
              placeholder={t.graph.filterByDir}
              value={folderFilter}
              onChange={(e) => setFolderFilter(e.target.value)}
            />
          </>
        )}
        {selectedFolderId !== null && (
          <div
            className="graph-view-switch"
            role="group"
            aria-label={zh ? '依赖图视图' : 'Dependency graph view'}
          >
            <button
              type="button"
              aria-pressed={mode === 'files'}
              onClick={() => setMode('files')}
            >
              {zh ? '文件' : 'Files'}
            </button>
            <button
              type="button"
              aria-pressed={mode === 'modules'}
              onClick={() => {
                setModule(null);
                setMode('modules');
              }}
            >
              {zh ? '模块' : 'Modules'}
            </button>
          </div>
        )}
      </div>

      {error !== null && (
        <div className="banner banner-warning" role="alert">
          {error}
        </div>
      )}

      {loading && <LoadingState label={t.graph.building} />}

      {mode === 'modules' &&
        workspaceGraph !== null &&
        selectedFolderId !== null && (
          <ArchitectureOverview
            key={selectedFolderId}
            graph={workspaceGraph}
            workspaceId={selectedFolderId}
            selected={architectureFocus}
            onSelect={setArchitectureFocus}
            onDrill={openModule}
          />
        )}

      {mode === 'files' && graphData !== null && !loading && (
        <>
          {module !== null && (
            <div className="graph-module-breadcrumb">
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => {
                  setModule(null);
                  setMode('modules');
                }}
              >
                {zh ? '← 模块概览' : '← Module overview'}
              </button>
              <strong>
                {zh
                  ? architectureRoles[module.id].zh
                  : architectureRoles[module.id].label}
              </strong>
              <span>
                {module.files.length}{' '}
                {zh ? '个文件' : module.files.length === 1 ? 'file' : 'files'}
              </span>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => setModule(null)}
              >
                {zh ? '显示所有文件' : 'Show all files'}
              </button>
            </div>
          )}
          {graphData.truncated && (
            <div className="banner banner-warning" role="status">
              {t.graph.truncatedWarning
                .replace('{total}', String(graphData.totalGraphNodes))
                .replace('{shown}', String(graphData.nodes.length))}
            </div>
          )}

          <div
            className={`graph-layout graph-observatory${selectedDetail === null ? '' : ' has-inspector'}`}
          >
            <div className="graph-stage">
              <div className="graph-stage-toolbar">
                <div className="graph-stage-heading">
                  <h2>{zh ? '文件依赖图' : 'File dependency map'}</h2>
                  <div className="graph-scope-meta">
                    <span>
                      {shownNodes.length}
                      {shownNodes.length !== graphData.nodes.length &&
                        ` / ${graphData.nodes.length}`}{' '}
                      {zh ? '文件' : 'files'}
                    </span>
                    <span>
                      {filteredEdges.length} {zh ? '依赖' : 'imports'}
                    </span>
                    {visibleRegions.length > 0 && (
                      <span>
                        {visibleRegions.length} {zh ? '个分区' : 'regions'}
                      </span>
                    )}
                  </div>
                </div>
                <div className="graph-stage-actions">
                  {visibleRegions.length > 0 && (
                    <select
                      className="select graph-region-picker"
                      aria-label={zh ? '定位目录分区' : 'Jump to a directory'}
                      value=""
                      onChange={(event) => {
                        const region = visibleRegions.find(
                          ({ path }) => path === event.target.value,
                        );
                        if (region === undefined) return;
                        void flow.current?.fitView({
                          ...fitViewOptions,
                          nodes: region.visibleIds.map((id) => ({
                            id: String(id),
                          })),
                          duration: window.matchMedia(
                            '(prefers-reduced-motion: reduce)',
                          ).matches
                            ? 0
                            : 360,
                        });
                      }}
                    >
                      <option value="" disabled>
                        {zh ? '定位目录分区' : 'Jump to a directory'}
                      </option>
                      {visibleRegions.map(({ path, visibleIds }) => (
                        <option key={path} value={path}>
                          {regionLabel(path)} ({visibleIds.length})
                        </option>
                      ))}
                    </select>
                  )}
                  {selectedDetail !== null && (
                    <div
                      className="graph-legend"
                      aria-label={zh ? '依赖方向' : 'Dependency direction'}
                    >
                      <span className="graph-legend-imports">
                        {t.graph.imports}
                      </span>
                      <span className="graph-legend-references">
                        {t.graph.importedBy}
                      </span>
                    </div>
                  )}
                  {selectedDetail !== null && (
                    <button
                      className="btn btn-secondary"
                      type="button"
                      aria-pressed={focusOnly}
                      onClick={() => setFocusOnly(!focusOnly)}
                    >
                      {focusOnly
                        ? zh
                          ? '全部文件'
                          : 'Show full map'
                        : zh
                          ? '聚焦直接依赖'
                          : 'Focus direct dependencies'}
                    </button>
                  )}
                </div>
              </div>
              {graphData.cycles.length > 0 && (
                <details
                  className="graph-cycle-details"
                  key={`${selectedFolderId}-${module?.id ?? 'all'}`}
                >
                  <summary>
                    {t.graph.circularDependencies}
                    <span>{graphData.cycles.length}</span>
                  </summary>
                  <ol>
                    {graphData.cycles.map((cycle, index) => (
                      <li key={index} className="cycle-path">
                        {cycle.filePaths.join(' → ')}
                      </li>
                    ))}
                  </ol>
                </details>
              )}
              <div className="graph-canvas">
                <ReactFlow<FileNode>
                  key={
                    focusOnly
                      ? `focus-${selectedFileId}`
                      : `workspace-${selectedFolderId}-${module?.id ?? 'all'}`
                  }
                  nodeTypes={nodeTypes}
                  nodes={shownNodes}
                  edges={filteredEdges}
                  onNodesChange={onNodesChange}
                  onInit={(instance) => {
                    flow.current = instance;
                  }}
                  selectNodesOnDrag={false}
                  colorMode="dark"
                  fitView
                  fitViewOptions={fitViewOptions}
                  nodesDraggable={!focusOnly && groupedLayout === null}
                  nodesConnectable={false}
                  elementsSelectable
                  minZoom={0.05}
                  maxZoom={2}
                >
                  <DependencyCamera selectedId={selectedFileId} />
                  <Background
                    bgColor="transparent"
                    gap={28}
                    size={1}
                    color="#8099be56"
                  />
                  <ViewportPortal>
                    {visibleRegions.map(({ path, x, y, width, height }) => (
                      <div
                        key={path}
                        className="graph-directory-region"
                        aria-hidden="true"
                        style={{ left: x, top: y, width, height }}
                      >
                        <strong>{regionLabel(path).split('/').at(-1)}</strong>
                        {path.includes('/') && (
                          <span>{path.slice(0, path.lastIndexOf('/'))}/</span>
                        )}
                      </div>
                    ))}
                  </ViewportPortal>
                  {visibleRegions.length > 0 && (
                    <MiniMap
                      pannable
                      zoomable
                      style={{ width: 120, height: 78 }}
                      ariaLabel={zh ? '依赖图缩略图' : 'Dependency map minimap'}
                    />
                  )}
                  <Controls />
                </ReactFlow>
              </div>
            </div>

            {selectedDetail !== null && (
              <aside
                className="graph-detail graph-inspector"
                aria-labelledby="graph-selected-file"
                onKeyDown={(event) => {
                  if (event.key === 'Escape') selectFile(null);
                }}
              >
                <div className="graph-inspector-heading">
                  <h2 id="graph-selected-file">{selectedDetail.name}</h2>
                  <button
                    className="graph-inspector-close"
                    type="button"
                    aria-label={zh ? '关闭详情' : 'Close file details'}
                    onClick={() => selectFile(null)}
                  >
                    ×
                  </button>
                </div>
                <p className="graph-file-path">{selectedDetail.path}</p>

                <Link
                  className="btn btn-primary graph-source-link"
                  to={`/viewer?workspaceId=${selectedFolderId}&path=${encodeURIComponent(
                    selectedDetail.path,
                  )}`}
                >
                  {t.graph.viewSource}
                </Link>

                <h4 className="detail-label">
                  {t.graph.imports} ({selectedDetail.imports.length})
                </h4>
                {selectedDetail.imports.length === 0 ? (
                  <div className="muted">{t.graph.noResolved}</div>
                ) : (
                  <ul className="history-list">
                    {selectedDetail.imports.map((imp, i) => (
                      <li key={i} className="history-item">
                        <button
                          type="button"
                          className="graph-evidence-link"
                          onMouseEnter={() => setEmphasizedId(imp.id)}
                          onMouseLeave={() => setEmphasizedId(null)}
                          onFocus={() => setEmphasizedId(imp.id)}
                          onBlur={() => setEmphasizedId(null)}
                          onClick={() => selectFile(imp.id)}
                        >
                          <span>{imp.specifier}</span>
                          <span>{imp.importType}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <h4 className="detail-label">
                  {t.graph.importedBy} ({selectedDetail.importedBy.length})
                </h4>
                {selectedDetail.importedBy.length === 0 ? (
                  <div className="muted">{t.graph.notImported}</div>
                ) : (
                  <ul className="history-list">
                    {selectedDetail.importedBy.map((imp, i) => (
                      <li key={i} className="history-item">
                        <button
                          type="button"
                          className="graph-evidence-link"
                          onMouseEnter={() => setEmphasizedId(imp.id)}
                          onMouseLeave={() => setEmphasizedId(null)}
                          onFocus={() => setEmphasizedId(imp.id)}
                          onBlur={() => setEmphasizedId(null)}
                          onClick={() => selectFile(imp.id)}
                        >
                          <span>{imp.path}</span>
                          <span>{imp.specifier}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </aside>
            )}
          </div>

          {graphData.nodes.length === 0 && graphData.totalFiles > 0 && (
            <EmptyState
              title={t.graph.noInternalDeps}
              description={t.graph.noInternalDepsDesc}
            />
          )}
        </>
      )}
    </div>
  );
}
