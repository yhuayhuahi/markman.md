import type { GraphEdge, GraphNode } from "../../types/contracts.ts";

export interface PositionedGraphNode extends GraphNode {
  x: number;
  y: number;
  radius: number;
}

export interface GraphLayoutResult {
  width: number;
  height: number;
  nodes: PositionedGraphNode[];
  nodeById: Map<string, PositionedGraphNode>;
}

/**
 * Computes a deterministic SVG layout for `GraphNode[]` and `GraphEdge[]`
 * without randomness, placing higher-degree or center nodes closer to center.
 */
export function computeDeterministicGraphLayout(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
  options: { width?: number; height?: number; centerNodeId?: string | null } = {},
): GraphLayoutResult {
  const width = options.width ?? 640;
  const height = options.height ?? 420;
  const cx = width / 2;
  const cy = height / 2;

  if (nodes.length === 0) {
    return { width, height, nodes: [], nodeById: new Map() };
  }

  const sorted = [...nodes].sort((a, b) => {
    if (options.centerNodeId) {
      if (a.id === options.centerNodeId) return -1;
      if (b.id === options.centerNodeId) return 1;
    }
    if (b.degree !== a.degree) return b.degree - a.degree;
    return a.id.localeCompare(b.id);
  });

  const maxRadius = Math.min(width, height) * 0.36;
  const positioned: PositionedGraphNode[] = sorted.map((node, index) => {
    const radius = node.kind === "tag" ? 6 : Math.min(12, 6 + Math.min(node.degree, 6));
    if (index === 0 && (options.centerNodeId === node.id || sorted.length === 1)) {
      return { ...node, x: cx, y: cy, radius };
    }
    const ringIndex = options.centerNodeId ? index - 1 : index;
    const total = options.centerNodeId ? Math.max(1, sorted.length - 1) : sorted.length;
    const angle = (2 * Math.PI * ringIndex) / total - Math.PI / 2;
    const ringScale = node.kind === "tag" ? 1 : 0.78;
    return {
      ...node,
      x: Math.round((cx + Math.cos(angle) * maxRadius * ringScale) * 100) / 100,
      y: Math.round((cy + Math.sin(angle) * maxRadius * ringScale) * 100) / 100,
      radius,
    };
  });

  // Light deterministic spring relaxation for connected nodes
  const byId = new Map(positioned.map((n) => [n.id, n]));
  for (let step = 0; step < 3; step++) {
    for (const edge of edges) {
      const a = byId.get(edge.source);
      const b = byId.get(edge.target);
      if (!a || !b) continue;
      if (options.centerNodeId && a.id === options.centerNodeId) continue;
      if (options.centerNodeId && b.id === options.centerNodeId) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      a.x = Math.round((a.x + dx * 0.05) * 100) / 100;
      a.y = Math.round((a.y + dy * 0.05) * 100) / 100;
      b.x = Math.round((b.x - dx * 0.05) * 100) / 100;
      b.y = Math.round((b.y - dy * 0.05) * 100) / 100;
    }
  }

  return { width, height, nodes: positioned, nodeById: byId };
}

/**
 * Builds an adjacency lookup map from node IDs to connected neighbor IDs
 * for highlighting notes linked to a clicked `tag` node.
 */
export function buildAdjacencyLookup(
  edges: readonly GraphEdge[],
): Map<string, Set<string>> {
  const adjacency = new Map<string, Set<string>>();
  for (const edge of edges) {
    let fromSet = adjacency.get(edge.source);
    if (!fromSet) {
      fromSet = new Set<string>();
      adjacency.set(edge.source, fromSet);
    }
    fromSet.add(edge.target);

    let toSet = adjacency.get(edge.target);
    if (!toSet) {
      toSet = new Set<string>();
      adjacency.set(edge.target, toSet);
    }
    toSet.add(edge.source);
  }
  return adjacency;
}
