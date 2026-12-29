import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Download,
  Eraser,
  Maximize2,
  Minimize2,
  MousePointer2,
  Pencil,
  PlusSquare,
  RotateCcw,
  Undo2,
  Workflow,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type {
  DiagramCardData,
  DiagramEdge,
  DiagramNode,
  ThemePalette,
  WhiteboardStroke,
} from "../types/assistant";

interface DiagramProjectionCardProps {
  card: DiagramCardData;
  palette: ThemePalette;
  onDismiss: (id: string) => void;
  onUpdateDiagram: (
    cardId: string,
    patch: Partial<Pick<DiagramCardData, "nodes" | "edges" | "strokes" | "diagramType">>
  ) => void;
}

type ToolMode = "move" | "draw" | "add-node";

const VIEW_W = 640;
const VIEW_H = 400;
const NODE_W = 128;
const NODE_H = 48;

const KIND_STYLES: Record<
  NonNullable<DiagramNode["kind"]>,
  { fill: string; stroke: string; badge: string }
> = {
  core: { fill: "rgba(34, 211, 238, 0.16)", stroke: "#22d3ee", badge: "#22d3ee" },
  step: { fill: "rgba(15, 23, 42, 0.88)", stroke: "rgba(148, 163, 184, 0.45)", badge: "#94a3b8" },
  decision: { fill: "rgba(251, 191, 36, 0.14)", stroke: "#fbbf24", badge: "#fbbf24" },
  database: { fill: "rgba(52, 211, 153, 0.14)", stroke: "#34d399", badge: "#34d399" },
  service: { fill: "rgba(96, 165, 250, 0.15)", stroke: "#60a5fa", badge: "#60a5fa" },
  note: { fill: "rgba(167, 139, 250, 0.14)", stroke: "#a78bfa", badge: "#a78bfa" },
};

function computeNodePositions(
  nodes: DiagramNode[],
  edges: DiagramEdge[],
  diagramType: DiagramCardData["diagramType"]
): Array<DiagramNode & { cx: number; cy: number }> {
  if (nodes.length === 0) return [];

  // Preserve explicitly positioned nodes while computing clean auto-layout for any missing coords
  const needsLayout = nodes.some((n) => typeof n.x !== "number" || typeof n.y !== "number");
  const autoCoords = new Map<string, { cx: number; cy: number }>();

  if (needsLayout) {
    if (diagramType === "mindmap") {
      const coreIdx = Math.max(
        0,
        nodes.findIndex((n) => n.kind === "core")
      );
      const root = nodes[coreIdx];
      autoCoords.set(root.id, { cx: VIEW_W / 2, cy: VIEW_H / 2 });
      const satellites = nodes.filter((_, i) => i !== coreIdx);
      satellites.forEach((node, i) => {
        const angle = (i / Math.max(1, satellites.length)) * Math.PI * 2 - Math.PI / 2;
        const rx = satellites.length > 6 ? 220 : 195;
        const ry = satellites.length > 6 ? 142 : 128;
        autoCoords.set(node.id, {
          cx: Math.round(VIEW_W / 2 + Math.cos(angle) * rx),
          cy: Math.round(VIEW_H / 2 + Math.sin(angle) * ry),
        });
      });
    } else if (diagramType === "timeline") {
      const perRow = Math.min(4, Math.max(2, Math.ceil(nodes.length / 2)));
      const rows = Math.ceil(nodes.length / perRow);
      nodes.forEach((node, idx) => {
        const row = Math.floor(idx / perRow);
        const colInRow = idx % perRow;
        const countInRow =
          row === rows - 1 ? nodes.length - row * perRow : perRow;
        const xSpan = VIEW_W - 150;
        const cx =
          countInRow === 1
            ? VIEW_W / 2
            : 75 + (colInRow / (countInRow - 1)) * xSpan;
        const cy =
          rows === 1
            ? VIEW_H / 2
            : 95 + (row / Math.max(1, rows - 1)) * (VIEW_H - 190);
        autoCoords.set(node.id, { cx: Math.round(cx), cy: Math.round(cy) });
      });
    } else {
      // Topological BFS layering for flowchart / architecture / whiteboard
      const inDegree = new Map<string, number>();
      const adj = new Map<string, string[]>();
      nodes.forEach((n) => {
        inDegree.set(n.id, 0);
        adj.set(n.id, []);
      });
      edges.forEach((e) => {
        if (adj.has(e.from) && inDegree.has(e.to)) {
          adj.get(e.from)!.push(e.to);
          inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1);
        }
      });

      const layers = new Map<string, number>();
      const queue: string[] = [];
      nodes.forEach((n) => {
        if ((inDegree.get(n.id) ?? 0) === 0) {
          layers.set(n.id, 0);
          queue.push(n.id);
        }
      });
      if (queue.length === 0 && nodes[0]) {
        layers.set(nodes[0].id, 0);
        queue.push(nodes[0].id);
      }

      while (queue.length > 0) {
        const curr = queue.shift()!;
        const currLayer = layers.get(curr) ?? 0;
        for (const next of adj.get(curr) ?? []) {
          if (!layers.has(next)) {
            layers.set(next, currLayer + 1);
            queue.push(next);
          }
        }
      }

      // Assign any disconnected nodes
      let fallbackLayer = Math.max(0, ...Array.from(layers.values()));
      nodes.forEach((n, idx) => {
        if (!layers.has(n.id)) {
          layers.set(n.id, Math.min(3, fallbackLayer + (idx % 2)));
        }
      });

      const grouped = new Map<number, DiagramNode[]>();
      nodes.forEach((n) => {
        const l = layers.get(n.id) ?? 0;
        if (!grouped.has(l)) grouped.set(l, []);
        grouped.get(l)!.push(n);
      });

      const sortedLayerKeys = Array.from(grouped.keys()).sort((a, b) => a - b);
      const totalLayers = Math.max(1, sortedLayerKeys.length);

      sortedLayerKeys.forEach((layerKey, rowIdx) => {
        const rowNodes = grouped.get(layerKey) ?? [];
        const cy =
          totalLayers === 1
            ? VIEW_H / 2
            : 58 + (rowIdx / (totalLayers - 1)) * (VIEW_H - 116);
        rowNodes.forEach((node, colIdx) => {
          const cx =
            rowNodes.length === 1
              ? VIEW_W / 2
              : 86 + (colIdx / (rowNodes.length - 1)) * (VIEW_W - 172);
          autoCoords.set(node.id, { cx: Math.round(cx), cy: Math.round(cy) });
        });
      });
    }
  }

  return nodes.map((node) => {
    const auto = autoCoords.get(node.id) ?? { cx: VIEW_W / 2, cy: VIEW_H / 2 };
    return {
      ...node,
      cx: typeof node.x === "number" ? node.x : auto.cx,
      cy: typeof node.y === "number" ? node.y : auto.cy,
    };
  });
}

function buildEdgePath(
  fromNode: { cx: number; cy: number },
  toNode: { cx: number; cy: number }
): { d: string; mx: number; my: number } {
  const dx = toNode.cx - fromNode.cx;
  const dy = toNode.cy - fromNode.cy;
  const dist = Math.hypot(dx, dy) || 1;

  // Offset start & end slightly toward border of node box
  const ux = dx / dist;
  const uy = dy / dist;
  const sx = fromNode.cx + ux * Math.min(NODE_W * 0.44, Math.abs(ux) > 0.6 ? NODE_W * 0.48 : 30);
  const sy = fromNode.cy + uy * Math.min(NODE_H * 0.48, Math.abs(uy) > 0.6 ? NODE_H * 0.52 : 22);
  const ex = toNode.cx - ux * Math.min(NODE_W * 0.48, Math.abs(ux) > 0.6 ? NODE_W * 0.52 : 34);
  const ey = toNode.cy - uy * Math.min(NODE_H * 0.52, Math.abs(uy) > 0.6 ? NODE_H * 0.56 : 26);

  const cx = (sx + ex) / 2 + (Math.abs(dy) < 22 ? 0 : -uy * 12);
  const cy = (sy + ey) / 2 + (Math.abs(dx) < 22 ? 0 : ux * 12);

  return {
    d: `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`,
    mx: (sx + 2 * cx + ex) / 4,
    my: (sy + 2 * cy + ey) / 4,
  };
}

function strokePointsToPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} l 0.1 0.1`;
  }
  return points
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(" ");
}

export function DiagramProjectionCard({
  card,
  palette,
  onDismiss,
  onUpdateDiagram,
}: DiagramProjectionCardProps) {
  const [tool, setTool] = useState<ToolMode>(
    card.diagramType === "whiteboard" ? "draw" : "move"
  );
  const [penColor, setPenColor] = useState<string>(palette.accentHex);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [expanded, setExpanded] = useState(false);
  const [pendingNodePos, setPendingNodePos] = useState<{ x: number; y: number } | null>(null);
  const [newNodeLabel, setNewNodeLabel] = useState("");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Active interaction state
  const [activeStroke, setActiveStroke] = useState<WhiteboardStroke | null>(null);
  const draggingNodeRef = useRef<{
    id: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);
  const panningRef = useRef<{
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const positionedNodes = useMemo(
    () => computeNodePositions(card.nodes, card.edges, card.diagramType),
    [card.diagramType, card.edges, card.nodes]
  );

  const nodeMap = useMemo(() => {
    const map = new Map<string, (typeof positionedNodes)[number]>();
    positionedNodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [positionedNodes]);

  const penColors = useMemo(
    () => [palette.accentHex, "#f8fafc", "#fbbf24", "#34d399", "#fb7185"],
    [palette.accentHex]
  );

  const clientToWorld = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const svg = svgRef.current;
      if (!svg) return { x: VIEW_W / 2, y: VIEW_H / 2 };
      const rect = svg.getBoundingClientRect();
      const vx = ((clientX - rect.left) / Math.max(1, rect.width)) * VIEW_W;
      const vy = ((clientY - rect.top) / Math.max(1, rect.height)) * VIEW_H;
      return {
        x: (vx - VIEW_W / 2 - pan.x) / zoom + VIEW_W / 2,
        y: (vy - VIEW_H / 2 - pan.y) / zoom + VIEW_H / 2,
      };
    },
    [pan.x, pan.y, zoom]
  );

  const handleStagePointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const worldPt = clientToWorld(e.clientX, e.clientY);

    if (tool === "draw") {
      e.currentTarget.setPointerCapture(e.pointerId);
      setActiveStroke({
        id: `stroke-${Date.now()}`,
        color: penColor,
        width: 2.8,
        points: [{ x: Math.round(worldPt.x * 10) / 10, y: Math.round(worldPt.y * 10) / 10 }],
      });
      return;
    }

    if (tool === "add-node") {
      setPendingNodePos({
        x: Math.max(70, Math.min(VIEW_W - 70, Math.round(worldPt.x))),
        y: Math.max(36, Math.min(VIEW_H - 36, Math.round(worldPt.y))),
      });
      setNewNodeLabel("");
      return;
    }

    // Panning background in move mode
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedNodeId(null);
    panningRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
    };
  };

  const handleNodePointerDown = (
    e: ReactPointerEvent<SVGGElement>,
    node: { id: string; cx: number; cy: number }
  ) => {
    if (tool !== "move") return;
    e.stopPropagation();
    svgRef.current?.setPointerCapture(e.pointerId);
    setSelectedNodeId(node.id);
    const worldPt = clientToWorld(e.clientX, e.clientY);
    draggingNodeRef.current = {
      id: node.id,
      offsetX: node.cx - worldPt.x,
      offsetY: node.cy - worldPt.y,
    };
  };

  const handleStagePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (activeStroke && tool === "draw") {
      const worldPt = clientToWorld(e.clientX, e.clientY);
      const last = activeStroke.points[activeStroke.points.length - 1];
      if (!last || Math.hypot(worldPt.x - last.x, worldPt.y - last.y) >= 2.2) {
        setActiveStroke((prev) =>
          prev
            ? {
                ...prev,
                points: [
                  ...prev.points,
                  {
                    x: Math.round(worldPt.x * 10) / 10,
                    y: Math.round(worldPt.y * 10) / 10,
                  },
                ],
              }
            : null
        );
      }
      return;
    }

    if (draggingNodeRef.current) {
      const drag = draggingNodeRef.current;
      const worldPt = clientToWorld(e.clientX, e.clientY);
      const nextX = Math.round(worldPt.x + drag.offsetX);
      const nextY = Math.round(worldPt.y + drag.offsetY);
      const updatedNodes = positionedNodes.map((n) =>
        n.id === drag.id
          ? { id: n.id, label: n.label, subtitle: n.subtitle, kind: n.kind, x: nextX, y: nextY }
          : { id: n.id, label: n.label, subtitle: n.subtitle, kind: n.kind, x: n.cx, y: n.cy }
      );
      onUpdateDiagram(card.id, { nodes: updatedNodes });
      return;
    }

    if (panningRef.current && svgRef.current) {
      const rect = svgRef.current.getBoundingClientRect();
      const dx =
        ((e.clientX - panningRef.current.startClientX) / Math.max(1, rect.width)) * VIEW_W;
      const dy =
        ((e.clientY - panningRef.current.startClientY) / Math.max(1, rect.height)) * VIEW_H;
      setPan({
        x: Math.round(panningRef.current.startPanX + dx),
        y: Math.round(panningRef.current.startPanY + dy),
      });
    }
  };

  const handleStagePointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (svgRef.current?.hasPointerCapture(e.pointerId)) {
      svgRef.current.releasePointerCapture(e.pointerId);
    }
    if (activeStroke) {
      const finalized = activeStroke;
      setActiveStroke(null);
      if (finalized.points.length >= 1) {
        onUpdateDiagram(card.id, {
          strokes: [...(card.strokes ?? []), finalized],
        });
      }
    }
    draggingNodeRef.current = null;
    panningRef.current = null;
  };

  const handleCommitNewNode = () => {
    if (!pendingNodePos) return;
    const label = newNodeLabel.trim() || `Node ${card.nodes.length + 1}`;
    const newId = `node-${Date.now().toString(36)}`;
    const baseNodes: DiagramNode[] = positionedNodes.map((n) => ({
      id: n.id,
      label: n.label,
      subtitle: n.subtitle,
      kind: n.kind,
      x: n.cx,
      y: n.cy,
    }));
    const nextNodes: DiagramNode[] = [
      ...baseNodes,
      {
        id: newId,
        label,
        kind: "step",
        x: pendingNodePos.x,
        y: pendingNodePos.y,
      },
    ];
    const nextEdges =
      selectedNodeId && nodeMap.has(selectedNodeId)
        ? [...card.edges, { from: selectedNodeId, to: newId }]
        : card.edges;

    onUpdateDiagram(card.id, { nodes: nextNodes, edges: nextEdges });
    setSelectedNodeId(newId);
    setPendingNodePos(null);
    setNewNodeLabel("");
    setTool("move");
  };

  const handleUndoStroke = () => {
    const list = card.strokes ?? [];
    if (list.length === 0) return;
    onUpdateDiagram(card.id, { strokes: list.slice(0, -1) });
  };

  const handleClearStrokes = () => {
    if (!card.strokes?.length) return;
    onUpdateDiagram(card.id, { strokes: [] });
  };

  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleExportPng = () => {
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = VIEW_W * scale;
    canvas.height = VIEW_H * scale;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.scale(scale, scale);
    ctx.fillStyle = "#060c16";
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    // Subtle dot grid
    ctx.fillStyle = "rgba(148, 163, 184, 0.22)";
    for (let gx = 24; gx < VIEW_W; gx += 24) {
      for (let gy = 24; gy < VIEW_H; gy += 24) {
        ctx.fillRect(gx, gy, 1.2, 1.2);
      }
    }

    // Header title
    ctx.fillStyle = "#f1f5f9";
    ctx.font = "600 13px sans-serif";
    ctx.fillText(card.title, 18, 26);

    // Edges
    ctx.strokeStyle = "rgba(148, 163, 184, 0.72)";
    ctx.lineWidth = 1.8;
    for (const edge of card.edges) {
      const from = nodeMap.get(edge.from);
      const to = nodeMap.get(edge.to);
      if (!from || !to) continue;
      ctx.beginPath();
      ctx.moveTo(from.cx, from.cy);
      ctx.lineTo(to.cx, to.cy);
      ctx.stroke();

      if (edge.label) {
        ctx.fillStyle = "#cbd5e1";
        ctx.font = "10px monospace";
        ctx.textAlign = "center";
        ctx.fillText(edge.label, (from.cx + to.cx) / 2, (from.cy + to.cy) / 2 - 6);
      }
    }

    // Nodes
    for (const node of positionedNodes) {
      const st = KIND_STYLES[node.kind ?? "step"];
      const x = node.cx - NODE_W / 2;
      const y = node.cy - NODE_H / 2;
      ctx.beginPath();
      ctx.roundRect(x, y, NODE_W, NODE_H, 10);
      ctx.fillStyle = st.fill;
      ctx.fill();
      ctx.strokeStyle = st.stroke;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = "#f8fafc";
      ctx.font = "600 11px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        node.label.slice(0, 22),
        node.cx,
        node.subtitle ? node.cy - 6 : node.cy
      );
      if (node.subtitle) {
        ctx.fillStyle = "#94a3b8";
        ctx.font = "9px monospace";
        ctx.fillText(node.subtitle.slice(0, 24), node.cx, node.cy + 10);
      }
    }

    // Whiteboard strokes
    for (const stroke of card.strokes ?? []) {
      if (stroke.points.length === 0) continue;
      ctx.beginPath();
      stroke.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();
    }

    // ultron.ai watermark stamp
    ctx.fillStyle = "rgba(6, 12, 22, 0.8)";
    ctx.beginPath();
    ctx.roundRect(VIEW_W - 86, VIEW_H - 28, 72, 18, 6);
    ctx.fill();
    ctx.strokeStyle = palette.accentHex;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#f1f5f9";
    ctx.font = "700 10px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("ultron.ai", VIEW_W - 50, VIEW_H - 19);

    const slug = card.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") || "ultron-diagram";
    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `${slug}.png`;
    a.click();
  };

  const strokes = card.strokes ?? [];
  const markerId = `arrow-${card.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  return (
    <div>
      {/* Header */}
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <Workflow className="w-4 h-4 shrink-0" style={{ color: palette.accentHex }} />
          <div className="min-w-0">
            <h3 className="font-display text-sm font-semibold text-white truncate">
              {card.title}
            </h3>
            <p className="text-[10px] font-mono-hud text-slate-400 capitalize">
              {card.diagramType} · {positionedNodes.length} nodes
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleExportPng}
            title="Export Diagram as PNG"
            aria-label="Export diagram as PNG"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? "Compact view" : "Expand canvas"}
            aria-label={expanded ? "Compact diagram view" : "Expand diagram canvas"}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            {expanded ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onDismiss(card.id)}
            aria-label="Dismiss diagram"
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Toolbar */}
      <div className="mb-2 flex items-center justify-between gap-1.5 flex-wrap">
        <div className="inline-flex items-center gap-0.5 rounded-lg bg-black/45 p-0.5 border border-white/10">
          <button
            type="button"
            onClick={() => {
              setTool("move");
              setPendingNodePos(null);
            }}
            title="Drag nodes or pan canvas"
            className={`px-2 py-1 rounded-md text-[10px] font-mono-hud flex items-center gap-1 cursor-pointer transition-colors ${
              tool === "move"
                ? `${palette.bgSoftClass} ${palette.textClass}`
                : "text-slate-400 hover:text-white"
            }`}
          >
            <MousePointer2 className="w-3 h-3" />
            <span>Move</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTool("draw");
              setPendingNodePos(null);
            }}
            title="Freehand whiteboard sketch"
            className={`px-2 py-1 rounded-md text-[10px] font-mono-hud flex items-center gap-1 cursor-pointer transition-colors ${
              tool === "draw"
                ? `${palette.bgSoftClass} ${palette.textClass}`
                : "text-slate-400 hover:text-white"
            }`}
          >
            <Pencil className="w-3 h-3" />
            <span>Draw</span>
          </button>
          <button
            type="button"
            onClick={() => setTool("add-node")}
            title="Click canvas to add a node"
            className={`px-2 py-1 rounded-md text-[10px] font-mono-hud flex items-center gap-1 cursor-pointer transition-colors ${
              tool === "add-node"
                ? `${palette.bgSoftClass} ${palette.textClass}`
                : "text-slate-400 hover:text-white"
            }`}
          >
            <PlusSquare className="w-3 h-3" />
            <span>Node</span>
          </button>
        </div>

        {/* Color picker in Draw mode or Zoom controls */}
        <div className="flex items-center gap-1">
          {tool === "draw" && (
            <div className="flex items-center gap-1 mr-1">
              {penColors.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setPenColor(hex)}
                  aria-label={`Select ink color ${hex}`}
                  className={`w-3.5 h-3.5 rounded-full border cursor-pointer transition-transform ${
                    penColor === hex ? "scale-125 border-white" : "border-white/25"
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          )}

          {strokes.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleUndoStroke}
                title="Undo last stroke"
                aria-label="Undo last stroke"
                className="p-1 rounded bg-white/5 hover:bg-white/15 text-slate-300 cursor-pointer"
              >
                <Undo2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={handleClearStrokes}
                title="Clear whiteboard ink"
                aria-label="Clear whiteboard ink"
                className="p-1 rounded bg-white/5 hover:bg-white/15 text-slate-300 cursor-pointer"
              >
                <Eraser className="w-3 h-3" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))}
            title="Zoom out"
            aria-label="Zoom out diagram"
            className="p-1 rounded bg-white/5 hover:bg-white/15 text-slate-300 cursor-pointer"
          >
            <ZoomOut className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
            title="Zoom in"
            aria-label="Zoom in diagram"
            className="p-1 rounded bg-white/5 hover:bg-white/15 text-slate-300 cursor-pointer"
          >
            <ZoomIn className="w-3 h-3" />
          </button>
          {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
            <button
              type="button"
              onClick={handleResetView}
              title="Reset zoom and pan"
              aria-label="Reset diagram view"
              className="p-1 rounded bg-white/5 hover:bg-white/15 text-slate-300 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Interactive SVG Canvas */}
      <div
        className={`relative rounded-xl border border-white/10 bg-[#050a14] overflow-hidden ${
          expanded ? "h-80 sm:h-96" : "h-56 sm:h-64"
        }`}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerUp}
          className={`w-full h-full touch-none select-none ${
            tool === "draw"
              ? "cursor-crosshair"
              : tool === "add-node"
                ? "cursor-cell"
                : "cursor-grab active:cursor-grabbing"
          }`}
        >
          <defs>
            <pattern
              id={`grid-${markerId}`}
              width="24"
              height="24"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="1.5" cy="1.5" r="1" fill="rgba(148,163,184,0.22)" />
            </pattern>
            <marker
              id={markerId}
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="rgba(148,163,184,0.85)" />
            </marker>
          </defs>

          <rect width={VIEW_W} height={VIEW_H} fill={`url(#grid-${markerId})`} />

          <g
            transform={`translate(${VIEW_W / 2 + pan.x}, ${VIEW_H / 2 + pan.y}) scale(${zoom}) translate(${-VIEW_W / 2}, ${-VIEW_H / 2})`}
          >
            {/* Directed Edges */}
            {card.edges.map((edge, idx) => {
              const fromNode = nodeMap.get(edge.from);
              const toNode = nodeMap.get(edge.to);
              if (!fromNode || !toNode) return null;
              const { d, mx, my } = buildEdgePath(fromNode, toNode);
              return (
                <g key={`${edge.from}-${edge.to}-${idx}`}>
                  <path
                    d={d}
                    fill="none"
                    stroke="rgba(148, 163, 184, 0.72)"
                    strokeWidth="1.8"
                    markerEnd={`url(#${markerId})`}
                  />
                  {edge.label && (
                    <g>
                      <rect
                        x={mx - Math.min(48, edge.label.length * 3.4 + 6)}
                        y={my - 9}
                        width={Math.min(96, edge.label.length * 6.8 + 12)}
                        height={16}
                        rx="4"
                        fill="rgba(5, 10, 20, 0.9)"
                        stroke="rgba(255,255,255,0.12)"
                      />
                      <text
                        x={mx}
                        y={my + 2}
                        textAnchor="middle"
                        fill="#cbd5e1"
                        fontSize="9"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {edge.label.slice(0, 14)}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Interactive Nodes */}
            {positionedNodes.map((node) => {
              const st = KIND_STYLES[node.kind ?? "step"];
              const isSelected = selectedNodeId === node.id;
              return (
                <g
                  key={node.id}
                  transform={`translate(${node.cx - NODE_W / 2}, ${node.cy - NODE_H / 2})`}
                  onPointerDown={(e) => handleNodePointerDown(e, node)}
                  className={tool === "move" ? "cursor-move" : undefined}
                >
                  <rect
                    width={NODE_W}
                    height={NODE_H}
                    rx={node.kind === "decision" ? 18 : 10}
                    fill={st.fill}
                    stroke={isSelected ? "#ffffff" : st.stroke}
                    strokeWidth={isSelected ? "2.2" : "1.5"}
                  />
                  <text
                    x={NODE_W / 2}
                    y={node.subtitle ? 20 : 27}
                    textAnchor="middle"
                    fill="#f8fafc"
                    fontSize="11"
                    fontWeight="600"
                    fontFamily="Space Grotesk, sans-serif"
                  >
                    {node.label.slice(0, 18)}
                  </text>
                  {node.subtitle && (
                    <text
                      x={NODE_W / 2}
                      y={35}
                      textAnchor="middle"
                      fill="#94a3b8"
                      fontSize="8.5"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {node.subtitle.slice(0, 22)}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Persisted Whiteboard Strokes */}
            {strokes.map((stroke) => (
              <path
                key={stroke.id}
                d={strokePointsToPath(stroke.points)}
                fill="none"
                stroke={stroke.color}
                strokeWidth={stroke.width}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}

            {/* In-progress Stroke */}
            {activeStroke && (
              <path
                d={strokePointsToPath(activeStroke.points)}
                fill="none"
                stroke={activeStroke.color}
                strokeWidth={activeStroke.width}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </g>
        </svg>

        {/* Blank Whiteboard helper hint */}
        {positionedNodes.length === 0 && strokes.length === 0 && !pendingNodePos && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="text-[11px] font-mono-hud text-slate-400 bg-black/60 px-3 py-1.5 rounded-lg border border-white/10">
              Draw freely or switch to Node to place blocks
            </span>
          </div>
        )}

        {/* Inline Add-Node Prompt Overlay */}
        {pendingNodePos && (
          <div className="absolute inset-x-2 bottom-2 rounded-xl bg-slate-950/95 border border-white/20 p-2 flex items-center gap-1.5 shadow-xl">
            <input
              type="text"
              autoFocus
              value={newNodeLabel}
              onChange={(e) => setNewNodeLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleCommitNewNode();
                if (e.key === "Escape") setPendingNodePos(null);
              }}
              placeholder={
                selectedNodeId
                  ? "New linked node label..."
                  : "New node label..."
              }
              className="flex-1 h-8 px-2.5 rounded-lg bg-white/5 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/35"
            />
            <button
              type="button"
              onClick={handleCommitNewNode}
              className="h-8 px-2.5 rounded-lg text-[11px] font-semibold text-slate-950 cursor-pointer shrink-0"
              style={{ backgroundColor: palette.accentHex }}
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => setPendingNodePos(null)}
              aria-label="Cancel new node"
              className="h-8 w-8 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {card.summary && (
        <p className="mt-2 text-xs text-slate-300 leading-relaxed">{card.summary}</p>
      )}
    </div>
  );
}
