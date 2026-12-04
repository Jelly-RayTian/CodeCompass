import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Background,
  Controls,
  MarkerType,
  type Edge,
  type FitViewOptions,
  ReactFlow,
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
import { placeDependencyNodes } from '@/lib/dependencyLayout';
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

function toFlowNodes(nodes: GraphNode[], edges: GraphEdge[]): FileNode[] {
  const positions = placeDependencyNodes(nodes, edges);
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

function toFlowEdges(edges: GraphEdge[]): Edge[] {
  return edges.map((edge, i) => ({
    id: `${edge.sourceFileId}-${edge.targetFileId}-${i}`,
    source: String(edge.sourceFileId),
    target: String(edge.targetFileId),
    type: 'smoothstep',
    markerEnd: { ...arrow, color: '#6c7f97' },
    style: { stroke: '#6c7f97', strokeWidth: 1.2 },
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
  const selectedFileId = nodes.find((node) => node.selected)?.id ?? null;
  const edges = useMemo(() => toFlowEdges(graphData?.edges ?? []), [graphData]);

  useEffect(() => {
    setEmphasizedId(null);
    setFocusOnly(false);
    setNodes(
      graphData === null ? [] : toFlowNodes(graphData.nodes, graphData.edges),
    );
  }, [graphData, setNodes]);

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
          <div className="graph-summary">
            <span>
              {graphData.totalFiles} {t.graph.filesIndexed}
            </span>
            <span>
              {graphData.totalImports} {t.graph.internalImports}
            </span>
            <span>
              {graphData.nodes.length} {t.graph.graphNodes}
            </span>
            <span>
              {graphData.edges.length} {t.graph.graphEdges}
            </span>
            {graphData.cycles.length > 0 && (
              <span className="graph-cycle-warn">
                {graphData.cycles.length} {t.graph.cycleDetected}
              </span>
            )}
          </div>

          {graphData.truncated && (
            <div className="banner banner-warning" role="status">
              {t.graph.truncatedWarning
                .replace('{total}', String(graphData.totalGraphNodes))
                .replace('{shown}', String(graphData.nodes.length))}
            </div>
          )}

          {graphData.cycles.length > 0 && (
            <div className="card" style={{ marginBottom: 16 }}>
              <h3 className="section-title">
                {t.graph.circularDependencies} ({graphData.cycles.length})
              </h3>
              {graphData.cycles.slice(0, 5).map((cycle, i) => (
                <div key={i} className="cycle-path">
                  {cycle.filePaths.join(' → ')}
                </div>
              ))}
            </div>
          )}

          <div
            className={`graph-layout graph-observatory${selectedDetail === null ? '' : ' has-inspector'}`}
          >
            <div className="graph-stage">
              <div className="graph-stage-toolbar">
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
              <div className="graph-canvas">
                <ReactFlow
                  key={
                    focusOnly
                      ? `focus-${selectedFileId}`
                      : `workspace-${selectedFolderId}-${module?.id ?? 'all'}`
                  }
                  nodeTypes={nodeTypes}
                  nodes={shownNodes}
                  edges={filteredEdges}
                  onNodesChange={onNodesChange}
                  selectNodesOnDrag={false}
                  colorMode="dark"
                  fitView
                  fitViewOptions={fitViewOptions}
                  nodesDraggable={!focusOnly}
                  nodesConnectable={false}
                  elementsSelectable
                  minZoom={0.1}
                  maxZoom={2}
                >
                  <DependencyCamera selectedId={selectedFileId} />
                  <Background gap={24} size={1} color="#8099be56" />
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
