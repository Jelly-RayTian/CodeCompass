import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';

export type FileNode = Node<
  {
    name: string;
    path: string;
    extension: string | null;
  },
  'dependencyFile'
>;

export function DependencyFileNode({
  data,
  selected,
}: NodeProps<FileNode>): JSX.Element {
  const directory = data.path.slice(0, Math.max(0, data.path.lastIndexOf('/')));
  return (
    <div
      className={`dependency-file${selected ? ' selected' : ''}`}
      title={data.path}
    >
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <span className="dependency-file-type" aria-hidden="true">
        {data.extension ?? 'file'}
      </span>
      <span className="dependency-file-label">
        <strong>{data.name}</strong>
        {directory && <small>{directory}/</small>}
      </span>
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </div>
  );
}
