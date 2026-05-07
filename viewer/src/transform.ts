import { MarkerType, type Edge, type Node } from '@xyflow/react';
import type { PyknowGraph, PyknowNode } from '@atticlmr/pyknow-ir';
import { nodeSize } from './layout';

const kindRank: Record<string, number> = {
  file: 0,
  class: 1,
  function: 2,
  library: 3,
  unresolved: 4,
};

function nodeDepth(node: PyknowNode, byId: Map<string, PyknowNode>) {
  let depth = 0;
  let current = node;
  const visited = new Set<string>();

  while (current.parent && !visited.has(current.parent)) {
    visited.add(current.parent);
    const parent = byId.get(current.parent);
    if (!parent) break;
    current = parent;
    depth += 1;
  }

  return depth;
}

function nodeType(node: PyknowNode) {
  if (node.kind === 'file') {
    return 'fileNode';
  }
  if (node.kind === 'class') {
    return 'classNode';
  }
  if (node.kind === 'unresolved') {
    return 'unresolvedNode';
  }
  if (node.kind === 'library') {
    return 'libraryNode';
  }
  return 'functionNode';
}

export function toFlowGraph(graph: PyknowGraph) {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const nodes: Node[] = [...graph.nodes]
    .sort((a, b) => {
      const depthCmp = nodeDepth(a, byId) - nodeDepth(b, byId);
      if (depthCmp !== 0) return depthCmp;
      const parentCmp = a.parent.localeCompare(b.parent);
      if (parentCmp !== 0) return parentCmp;
      const kindCmp = (kindRank[a.kind] ?? 9) - (kindRank[b.kind] ?? 9);
      if (kindCmp !== 0) return kindCmp;
      return a.id.localeCompare(b.id);
    })
    .map((node, index) => {
      const size = nodeSize(node.kind);
      return {
        id: node.id,
        type: nodeType(node),
        position: { x: (index % 5) * 260, y: Math.floor(index / 5) * 140 },
        data: { ...node, node },
        draggable: true,
        parentId: node.parent || undefined,
        extent: node.parent ? ('parent' as const) : undefined,
        expandParent: Boolean(node.parent),
        style: {
          width: size.width,
          height: size.height,
        },
      };
    });

  const nodeIds = new Set(nodes.map((node) => node.id));

  const edges: Edge[] = graph.edges
    .filter((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target))
    .map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      label: edge.kind,
      type: 'smoothstep',
      animated: edge.unresolved,
      data: { ...edge, edge },
      markerEnd: {
        type: MarkerType.ArrowClosed,
      },
      className: `edge-${edge.kind}${edge.unresolved ? ' edge-unresolved' : ''}`,
    }));

  return { nodes, edges };
}
