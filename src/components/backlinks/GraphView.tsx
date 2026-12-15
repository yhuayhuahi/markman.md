import { useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from "react";
import { ipcClient, type VaultIpcClient } from "../../services/ipc.ts";
import type { VaultGraphSnapshot } from "../../types/contracts.ts";
import {
  buildAdjacencyLookup,
  computeDeterministicGraphLayout,
} from "./graphLayout.ts";

export interface GraphInteractionState {
  includeTags: boolean;
  highlightedTagId: string | null;
  zoom: number;
  panX: number;
  panY: number;
}

export interface GraphViewProps {
  mode: "local" | "global";
  centerPath?: string | null;
  depth?: number;
  onSelectNote: (notePath: string) => void;
  ipc?: VaultIpcClient;
}

export function GraphView({
  mode,
  centerPath = null,
  depth = 1,
  onSelectNote,
  ipc = ipcClient,
}: GraphViewProps) {
  const [snapshot, setSnapshot] = useState<VaultGraphSnapshot>({ nodes: [], edges: [] });
  const [loading, setLoading] = useState(true);
  const [interaction, setInteraction] = useState<GraphInteractionState>({
    includeTags: true,
    highlightedTagId: null,
    zoom: 1,
    panX: 0,
    panY: 0,
  });

  const dragRef = useRef<{ startX: number; startY: number; panX: number; panY: number } | null>(
    null,
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    const query =
      mode === "local" && centerPath
        ? { include_tags: interaction.includeTags, center_path: centerPath, depth }
        : { include_tags: interaction.includeTags };

    void ipc
      .obtener_grafo(query)
      .then((data) => {
        if (!active) return;
        setSnapshot(data);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setSnapshot({ nodes: [], edges: [] });
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [ipc, mode, centerPath, depth, interaction.includeTags]);

  const layout = useMemo(
    () =>
      computeDeterministicGraphLayout(snapshot.nodes, snapshot.edges, {
        width: mode === "local" ? 320 : 640,
        height: mode === "local" ? 280 : 420,
        centerNodeId: mode === "local" ? centerPath : null,
      }),
    [snapshot.nodes, snapshot.edges, mode, centerPath],
  );

  const adjacency = useMemo(
    () => buildAdjacencyLookup(snapshot.edges),
    [snapshot.edges],
  );

  const highlightedNeighbors = interaction.highlightedTagId
    ? adjacency.get(interaction.highlightedTagId) ?? new Set<string>()
    : null;

  const handleWheel = (event: WheelEvent<SVGSVGElement>) => {
    event.preventDefault();
    const delta = event.deltaY < 0 ? 1.12 : 0.89;
    setInteraction((prev) => ({
      ...prev,
      zoom: Math.max(0.4, Math.min(3, Math.round(prev.zoom * delta * 100) / 100)),
    }));
  };

  const handlePointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if ((event.target as Element).closest("circle")) return;
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      panX: interaction.panX,
      panY: interaction.panY,
    };
  };

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    setInteraction((prev) => ({
      ...prev,
      panX: drag.panX + (event.clientX - drag.startX),
      panY: drag.panY + (event.clientY - drag.startY),
    }));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  return (
    <div className="mm-graph-view" data-testid={`graph-view-${mode}`}>
      <div className="mm-graph-controls">
        <label className="mm-graph-controls-group" style={{ cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={interaction.includeTags}
            onChange={(e) =>
              setInteraction((prev) => ({
                ...prev,
                includeTags: e.target.checked,
                highlightedTagId: null,
              }))
            }
          />
          <span>Etiquetas</span>
        </label>

        <div className="mm-graph-controls-group">
          <button
            type="button"
            className="mm-graph-btn"
            aria-label="Acercar grafo"
            onClick={() =>
              setInteraction((prev) => ({
                ...prev,
                zoom: Math.min(3, Math.round(prev.zoom * 1.2 * 100) / 100),
              }))
            }
          >
            +
          </button>
          <button
            type="button"
            className="mm-graph-btn"
            aria-label="Alejar grafo"
            onClick={() =>
              setInteraction((prev) => ({
                ...prev,
                zoom: Math.max(0.4, Math.round(prev.zoom * 0.85 * 100) / 100),
              }))
            }
          >
            −
          </button>
          <button
            type="button"
            className="mm-graph-btn"
            aria-label="Restablecer vista"
            onClick={() =>
              setInteraction((prev) => ({
                ...prev,
                zoom: 1,
                panX: 0,
                panY: 0,
                highlightedTagId: null,
              }))
            }
          >
            Reset
          </button>
        </div>
      </div>

      {loading ? (
        <div className="mm-backlinks-empty-global">
          <p>Cargando grafo…</p>
        </div>
      ) : layout.nodes.length === 0 ? (
        <div className="mm-backlinks-empty-global">
          <p>No hay nodos para mostrar en este grafo.</p>
        </div>
      ) : (
        <svg
          className="mm-graph-svg"
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          role="img"
          aria-label={mode === "local" ? "Grafo local de la nota" : "Grafo global de la bóveda"}
          onWheel={handleWheel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        >
          <g
            transform={`translate(${interaction.panX}, ${interaction.panY}) scale(${interaction.zoom})`}
          >
            {snapshot.edges.map((edge, idx) => {
              const source = layout.nodeById.get(edge.source);
              const target = layout.nodeById.get(edge.target);
              if (!source || !target) return null;
              const isHighlighted =
                interaction.highlightedTagId !== null &&
                (edge.source === interaction.highlightedTagId ||
                  edge.target === interaction.highlightedTagId);

              return (
                <line
                  key={`${edge.source}->${edge.target}:${idx}`}
                  x1={source.x}
                  y1={source.y}
                  x2={target.x}
                  y2={target.y}
                  className={`mm-graph-edge${isHighlighted ? " mm-graph-edge--highlighted" : ""}`}
                />
              );
            })}

            {layout.nodes.map((node) => {
              const isTag = node.kind === "tag";
              const isHighlighted =
                interaction.highlightedTagId === null ||
                node.id === interaction.highlightedTagId ||
                highlightedNeighbors?.has(node.id);
              const isCenter = centerPath === node.id;

              return (
                <g key={node.id}>
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={node.radius}
                    data-node-id={node.id}
                    data-node-kind={node.kind}
                    className={`${isTag ? "mm-graph-node-tag" : "mm-graph-node-note"}${
                      !isHighlighted ? " mm-graph-node--dimmed" : ""
                    }${isCenter || interaction.highlightedTagId === node.id ? " mm-graph-node--active" : ""}`}
                    onClick={() => {
                      if (isTag) {
                        setInteraction((prev) => ({
                          ...prev,
                          highlightedTagId:
                            prev.highlightedTagId === node.id ? null : node.id,
                        }));
                      } else {
                        onSelectNote(node.id);
                      }
                    }}
                  />
                  <text
                    x={node.x}
                    y={node.y + node.radius + 11}
                    textAnchor="middle"
                    className="mm-graph-label"
                  >
                    {node.label}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      )}
    </div>
  );
}
