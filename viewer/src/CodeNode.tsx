import { Handle, NodeResizer, Position, type NodeProps } from '@xyflow/react';
import { Braces, FileCode2, HelpCircle, Layers3, Package } from 'lucide-react';
import type { PyknowNode } from '@atticlmr/pyknow-ir';

const icons = {
  file: FileCode2,
  class: Layers3,
  function: Braces,
  library: Package,
  unresolved: HelpCircle,
};

export function CodeNode({ data, selected }: NodeProps) {
  const node = data.node as PyknowNode;
  const Icon = icons[node.kind] ?? Braces;
  const resizable = node.kind === 'file' || node.kind === 'class';

  return (
    <div className={`code-node code-node-${node.kind}`}>
      {resizable && (
        <NodeResizer
          color="#25221d"
          isVisible={selected}
          minWidth={node.kind === 'file' ? 260 : 190}
          minHeight={node.kind === 'file' ? 180 : 120}
          handleClassName="resize-handle"
          lineClassName="resize-line"
        />
      )}
      <Handle type="target" position={Position.Left} />
      <div className="node-topline">
        <span className="node-kind">{node.kind}</span>
        {node.line > 0 && <span className="node-line">L{node.line}</span>}
      </div>
      <div className="node-main">
        <Icon size={18} strokeWidth={2.2} />
        <span className="node-label">{node.label}</span>
      </div>
      {node.path && <div className="node-path">{node.path}</div>}
      {node.kind === 'file' && <div className="node-container-label">contains</div>}
      {node.kind === 'class' && <div className="node-container-label">methods</div>}
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
