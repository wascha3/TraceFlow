import { useMemo } from "react";
import {
  ReactFlow,
  Node,
  Edge,
  Background,
  Controls,
  MiniMap,
  BackgroundVariant,
  Handle,
  Position,
  NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "./TraceFlowView.css";
import { TraceSpan } from "../../types";
import { useTraceStore } from "../../store/traceStore";

const SERVICE_COLORS: Record<string, string> = {};
const PALETTE = [
  "#8b5cf6", "#3b82f6", "#10b981", "#f59e0b",
  "#ec4899", "#06b6d4", "#f97316", "#14b8a6",
];
let colorIdx = 0;

function getServiceColor(service: string): string {
  if (!SERVICE_COLORS[service]) {
    SERVICE_COLORS[service] = PALETTE[colorIdx++ % PALETTE.length];
  }
  return SERVICE_COLORS[service];
}

function SpanNode({ data }: NodeProps) {
  const span = data.span as TraceSpan;
  const color = getServiceColor(span.serviceName);
  const isError = span.hasError;

  return (
    <div
      className={`rounded-lg border px-3 py-2 min-w-[180px] max-w-[240px] cursor-pointer shadow-lg ${
        isError ? "border-red-500 bg-[#1f1215]" : "border-[#3a3d4e] bg-[#1a1d27]"
      }`}
      style={{ borderLeftColor: color, borderLeftWidth: 3 }}
    >
      <Handle type="target" position={Position.Top} style={{ background: color, border: "none" }} />

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-200 truncate">{span.name}</span>
        {isError && <span className="text-red-400 text-xs shrink-0">ERR</span>}
      </div>

      <div className="flex items-center justify-between mt-1">
        <span className="text-xs truncate" style={{ color }}>{span.serviceName}</span>
        <span className="text-xs text-slate-500 font-mono">{span.durationMs}ms</span>
      </div>

      <Handle type="source" position={Position.Bottom} style={{ background: color, border: "none" }} />
    </div>
  );
}

const nodeTypes = { spanNode: SpanNode };

function buildLayout(spans: TraceSpan[]): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = [];
  const edges: Edge[] = [];

  // Group spans by depth for layout
  const byDepth: Map<number, TraceSpan[]> = new Map();
  for (const span of spans) {
    const d = span.depth;
    if (!byDepth.has(d)) byDepth.set(d, []);
    byDepth.get(d)!.push(span);
  }

  const NODE_W = 220;
  const NODE_H = 70;
  const H_GAP = 40;
  const V_GAP = 80;

  for (const [depth, depthSpans] of byDepth) {
    const totalW = depthSpans.length * (NODE_W + H_GAP) - H_GAP;
    const startX = -totalW / 2;

    depthSpans.forEach((span, i) => {
      nodes.push({
        id: span.spanId,
        type: "spanNode",
        position: { x: startX + i * (NODE_W + H_GAP), y: depth * (NODE_H + V_GAP) },
        data: { span },
      });

      if (span.parentSpanId) {
        const color = getServiceColor(span.serviceName);
        edges.push({
          id: `${span.parentSpanId}-${span.spanId}`,
          source: span.parentSpanId,
          target: span.spanId,
          style: { stroke: color, strokeWidth: 1.5, opacity: 0.6 },
          animated: false,
        });
      }
    });
  }

  return { nodes, edges };
}

export default function TraceFlowView() {
  const { selectedTrace, setSelectedSpan } = useTraceStore();

  const { nodes, edges } = useMemo(() => {
    if (!selectedTrace) return { nodes: [], edges: [] };
    return buildLayout(selectedTrace.spans);
  }, [selectedTrace]);

  if (!selectedTrace) {
    return (
      <div className="flex items-center justify-center h-full text-slate-600 text-sm">
        Select a trace to view the flow
      </div>
    );
  }

  return (
    <div className="flex-1 h-full" style={{ background: "#0c0e16" }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.3 }}
        onNodeClick={(_, node) => setSelectedSpan(node.data.span as TraceSpan)}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} color="#2a2d3e" gap={20} size={1} />
        <Controls />
        <MiniMap
          style={{ background: "#12151f", border: "1px solid #1e2130" }}
          nodeColor={(n) => getServiceColor((n.data?.span as TraceSpan)?.serviceName ?? "")}
        />
      </ReactFlow>
    </div>
  );
}
