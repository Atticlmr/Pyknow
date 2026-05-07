import ELK from 'elkjs/lib/elk.bundled.js';
import type { Edge, Node } from '@xyflow/react';

const elk = new ELK();

const NODE_SIZE: Record<string, { width: number; height: number }> = {
  file: { width: 320, height: 230 },
  class: { width: 230, height: 150 },
  function: { width: 170, height: 64 },
  library: { width: 190, height: 64 },
  unresolved: { width: 170, height: 58 },
};

export function nodeSize(kind: string) {
  return NODE_SIZE[kind] ?? { width: 170, height: 64 };
}

function topParent(node: Node, byId: Map<string, Node>) {
  let current = node;
  const visited = new Set<string>();

  while (current.parentId && !visited.has(current.parentId)) {
    visited.add(current.parentId);
    const parent = byId.get(current.parentId);
    if (!parent) break;
    current = parent;
  }

  return current.id;
}

function childCount(parentId: string, nodes: Node[]) {
  return nodes.filter((node) => node.parentId === parentId).length;
}

function sizeContainers(nodes: Node[]) {
  const next = nodes.map((node) => ({ ...node, style: { ...node.style } }));

  for (const node of [...next].reverse()) {
    if (node.data.kind === 'class') {
      const count = childCount(node.id, next);
      node.style = {
        ...node.style,
        width: 230,
        height: Math.max(150, 70 + count * 78),
      };
    }
  }

  for (const node of next) {
    if (node.data.kind === 'file') {
      const direct = next.filter((child) => child.parentId === node.id);
      const classHeights = direct
        .filter((child) => child.data.kind === 'class')
        .reduce((sum, child) => sum + Number(child.style?.height ?? 150), 0);
      const looseFunctions = direct.filter((child) => child.data.kind === 'function').length;
      node.style = {
        ...node.style,
        width: 340,
        height: Math.max(230, 74 + classHeights + looseFunctions * 78 + direct.length * 12),
      };
    }
  }

  return next;
}

function placeChildren(nodes: Node[]) {
  return nodes.map((node) => {
    if (!node.parentId) return node;

    const siblings = nodes.filter((sibling) => sibling.parentId === node.parentId);
    const index = siblings.findIndex((sibling) => sibling.id === node.id);
    return {
      ...node,
      extent: 'parent' as const,
      expandParent: true,
      position: {
        x: 20,
        y: 54 + Math.max(0, index) * 82,
      },
    };
  });
}

export async function layoutGraph(nodes: Node[], edges: Edge[]) {
  const sized = placeChildren(sizeContainers(nodes));
  const byId = new Map(sized.map((node) => [node.id, node]));
  const topLevelNodes = sized.filter((node) => !node.parentId);
  const topLevelIds = new Set(topLevelNodes.map((node) => node.id));

  const visibleEdges = edges
    .map((edge) => {
      const source = byId.get(edge.source);
      const target = byId.get(edge.target);
      if (!source || !target) return null;
      return {
        id: edge.id,
        source: topParent(source, byId),
        target: topParent(target, byId),
      };
    })
    .filter((edge): edge is { id: string; source: string; target: string } => {
      if (!edge) return false;
      return topLevelIds.has(edge.source) && topLevelIds.has(edge.target) && edge.source !== edge.target;
    });

  const uniqueLayoutEdges = new Map<string, { id: string; source: string; target: string }>();
  for (const edge of visibleEdges) {
    uniqueLayoutEdges.set(`${edge.source}->${edge.target}`, edge);
  }

  const graph = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.spacing.nodeNode': '70',
      'elk.layered.spacing.nodeNodeBetweenLayers': '110',
    },
    children: topLevelNodes.map((node) => {
      const size = nodeSize(String(node.data.kind));
      return {
        id: node.id,
        width: Number(node.style?.width ?? size.width),
        height: Number(node.style?.height ?? size.height),
      };
    }),
    edges: [...uniqueLayoutEdges.values()].map((edge) => ({
      id: edge.id,
      sources: [edge.source],
      targets: [edge.target],
    })),
  };

  const layouted = await elk.layout(graph);
  const layoutedById = new Map(layouted.children?.map((child) => [child.id, child]) ?? []);

  return sized.map((node) => {
    if (node.parentId) return node;
    const layoutedNode = layoutedById.get(node.id);
    return {
      ...node,
      position: {
        x: layoutedNode?.x ?? node.position.x,
        y: layoutedNode?.y ?? node.position.y,
      },
      style: {
        ...node.style,
      },
    };
  });
}
