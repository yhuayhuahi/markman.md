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

  if (options.centerNodeId) {
    const maxRadius = Math.min(width, height) * 0.36;
    const positioned: PositionedGraphNode[] = sorted.map((node, index) => {
      const radius = node.kind === "tag" ? 6 : Math.min(12, 6 + Math.min(node.degree, 6));
      if (index === 0 && (options.centerNodeId === node.id || sorted.length === 1)) {
        return { ...node, x: cx, y: cy, radius };
      }
      const ringIndex = index - 1;
      const total = Math.max(1, sorted.length - 1);
      const angle = (2 * Math.PI * ringIndex) / total - Math.PI / 2;
      const ringScale = node.kind === "tag" ? 1 : 0.78;
      return {
        ...node,
        x: Math.round((cx + Math.cos(angle) * maxRadius * ringScale) * 100) / 100,
        y: Math.round((cy + Math.sin(angle) * maxRadius * ringScale) * 100) / 100,
        radius,
      };
    });

    const byId = new Map(positioned.map((n) => [n.id, n]));
    for (let step = 0; step < 3; step++) {
      for (const edge of edges) {
        const a = byId.get(edge.source);
        const b = byId.get(edge.target);
        if (!a || !b) continue;
        if (a.id === options.centerNodeId || b.id === options.centerNodeId) continue;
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

  // Global mode: deterministic golden-spiral initialization + force-directed separation
  const GOLDEN_ANGLE = 2.399963229728653;
  const positioned: PositionedGraphNode[] = sorted.map((node, index) => {
    const radius = node.kind === "tag" ? 6 : Math.min(12, 6 + Math.min(node.degree, 6));
    if (sorted.length === 1) {
      return { ...node, x: 0, y: 0, radius };
    }
    const angle = index * GOLDEN_ANGLE;
    const r = 52 * Math.sqrt(index + 1);
    return {
      ...node,
      x: Math.cos(angle) * r,
      y: Math.sin(angle) * r,
      radius,
    };
  });

  const byId = new Map(positioned.map((n) => [n.id, n]));
  const nCount = positioned.length;
  const fx = new Float64Array(nCount);
  const fy = new Float64Array(nCount);
  const indexById = new Map(positioned.map((n, idx) => [n.id, idx]));

  const REPULSION = 4800;
  const IDEAL_EDGE_LEN = 95;
  const SPRING_K = 0.04;
  const GRAVITY = 0.015;
  const ITERATIONS = 80;

  for (let iter = 0; iter < ITERATIONS; iter++) {
    fx.fill(0);
    fy.fill(0);
    const cooling = Math.max(0.15, 1 - iter / 85);

    for (let i = 0; i < nCount; i++) {
      const a = positioned[i];
      for (let j = i + 1; j < nCount; j++) {
        const b = positioned[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distSq = dx * dx + dy * dy;
        if (distSq < 0.01) {
          dx = (i + 1) * 0.1;
          dy = (j + 1) * 0.1;
          distSq = dx * dx + dy * dy;
        }
        const dist = Math.sqrt(distSq);
        const force = Math.min(80, REPULSION / distSq);
        const rx = (dx / dist) * force;
        const ry = (dy / dist) * force;
        fx[i] -= rx;
        fy[i] -= ry;
        fx[j] += rx;
        fy[j] += ry;
      }
    }

    for (const edge of edges) {
      const i = indexById.get(edge.source);
      const j = indexById.get(edge.target);
      if (i === undefined || j === undefined || i === j) continue;
      const dx = positioned[j].x - positioned[i].x;
      const dy = positioned[j].y - positioned[i].y;
      const dist = Math.max(0.1, Math.sqrt(dx * dx + dy * dy));
      const force = (dist - IDEAL_EDGE_LEN) * SPRING_K;
      const sx = (dx / dist) * force;
      const sy = (dy / dist) * force;
      fx[i] += sx;
      fy[i] += sy;
      fx[j] -= sx;
      fy[j] -= sy;
    }

    for (let i = 0; i < nCount; i++) {
      fx[i] -= positioned[i].x * GRAVITY;
      fy[i] -= positioned[i].y * GRAVITY;
      const disp = Math.sqrt(fx[i] * fx[i] + fy[i] * fy[i]);
      if (disp > 0) {
        const step = Math.min(disp, 40 * cooling);
        positioned[i].x += (fx[i] / disp) * step;
        positioned[i].y += (fy[i] / disp) * step;
      }
    }
  }

  // Final deterministic minimum pairwise separation pass
  const MIN_PAIR_DIST = 48;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < nCount; i++) {
      for (let j = i + 1; j < nCount; j++) {
        let dx = positioned[j].x - positioned[i].x;
        let dy = positioned[j].y - positioned[i].y;
        let dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < MIN_PAIR_DIST) {
          if (dist < 0.01) {
            dx = 1;
            dy = 0;
            dist = 1;
          }
          const push = (MIN_PAIR_DIST - dist) * 0.55;
          const px = (dx / dist) * push;
          const py = (dy / dist) * push;
          positioned[i].x -= px;
          positioned[i].y -= py;
          positioned[j].x += px;
          positioned[j].y += py;
        }
      }
    }
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of positioned) {
    if (n.x < minX) minX = n.x;
    if (n.x > maxX) maxX = n.x;
    if (n.y < minY) minY = n.y;
    if (n.y > maxY) maxY = n.y;
  }

  const PADDING = 64;
  const spanX = Math.max(0, maxX - minX);
  const spanY = Math.max(0, maxY - minY);
  const finalWidth = Math.max(width, Math.ceil(spanX + PADDING * 2));
  const finalHeight = Math.max(height, Math.ceil(spanY + PADDING * 2));
  const offsetX = (finalWidth - spanX) / 2 - minX;
  const offsetY = (finalHeight - spanY) / 2 - minY;

  for (const n of positioned) {
    n.x = Math.round((n.x + offsetX) * 100) / 100;
    n.y = Math.round((n.y + offsetY) * 100) / 100;
  }

  return { width: finalWidth, height: finalHeight, nodes: positioned, nodeById: byId };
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
