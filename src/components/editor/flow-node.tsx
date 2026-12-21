"use client";

import { Handle, Position, type NodeProps, type Node } from "@xyflow/react";
import { Check, CircleAlert, Clock3, Loader2, Minus } from "lucide-react";
import { getNodeDef, summarizeNode } from "@/lib/node-catalog";
import type { StepStatus } from "@/lib/types";
import { NodeIcon, nodeTone } from "../node-icon";

export type PfNodeData = {
  label: string;
  nodeType: string;
  config: Record<string, unknown>;
  status?: StepStatus;
};

export type PfNode = Node<PfNodeData, "pf">;

export function PfNodeView({ data, selected }: NodeProps<PfNode>) {
  const def = getNodeDef(data.nodeType);
  const category = def?.category ?? "app";
  const tone = nodeTone(category);
  const outputs = def?.outputs ?? [];
  const branching = outputs.length > 1;
  const status = data.status;

  const ring =
    status === "error"
      ? "border-[color:var(--danger)]"
      : status === "running"
        ? "border-accent node-running"
        : status === "waiting"
          ? "border-[color:var(--warning)]"
          : status === "success"
            ? "border-[color:var(--success)]"
            : selected
              ? "border-accent"
              : "border-border";
  const opacity = status === "skipped" ? "opacity-55" : "";

  return (
    <div
      className={`relative w-[216px] rounded-[10px] border-[1.5px] bg-surface shadow-sm transition-[border-color,opacity,box-shadow] duration-150 ${ring} ${opacity} ${
        category === "trigger" ? "rounded-l-[10px]" : ""
      }`}
      data-status={status ?? "idle"}
    >
      {category !== "trigger" && (
        <Handle type="target" position={Position.Left} className="!left-[-5px]" role="button" aria-label="Input" />
      )}
      <div className="flex items-start gap-2.5 px-3 pb-2.5 pt-2.5">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px]" style={{ background: tone.bg, color: tone.fg }}>
          <NodeIcon name={def?.icon ?? "Circle"} size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-[0.8125rem] font-semibold leading-tight tracking-[-0.01em]">{data.label}</p>
            {category === "trigger" && <span className="badge badge-warning !px-1.5 !py-0 !text-[0.5625rem] uppercase tracking-wider">Trigger</span>}
          </div>
          <p className="mt-1 truncate font-mono text-[0.625rem] leading-tight text-muted" title={summarizeNode({ type: data.nodeType, config: data.config })}>
            {summarizeNode({ type: data.nodeType, config: data.config })}
          </p>
        </div>
        {status && (
          <span className="mt-0.5 shrink-0" role="img" aria-label={`Status: ${status}`}>
            {status === "running" && <Loader2 size={14} className="animate-spin text-accent" />}
            {status === "success" && <Check size={14} className="text-success" strokeWidth={2.6} />}
            {status === "error" && <CircleAlert size={14} className="text-danger" />}
            {status === "waiting" && <Clock3 size={14} className="text-warning" />}
            {status === "skipped" && <Minus size={14} className="text-muted" />}
          </span>
        )}
      </div>

      {branching ? (
        outputs.map((out, i) => {
          const top = `${((i + 1) / (outputs.length + 1)) * 100}%`;
          return (
            <div key={out.id}>
              <Handle
                type="source"
                position={Position.Right}
                id={out.id}
                style={{ top, right: -5 }}
                role="button"
                aria-label={`Output ${out.label ?? out.id}`}
              />
              <span
                className="pointer-events-none absolute right-2.5 -translate-y-1/2 rounded-[4px] bg-surface-2 px-1.5 font-mono text-[0.5625rem] font-medium text-muted"
                style={{ top }}
              >
                {out.label ?? out.id}
              </span>
            </div>
          );
        })
      ) : (
        <Handle type="source" position={Position.Right} className="!right-[-5px]" role="button" aria-label="Output" />
      )}
      {branching && <span className="block h-4" aria-hidden="true" />}
    </div>
  );
}
