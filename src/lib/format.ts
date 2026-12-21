export function formatRelative(ts: number | null | undefined): string {
  if (!ts) return "—";
  const diff = Date.now() - ts;
  if (diff < 45_000) return "just now";
  const mins = Math.round(diff / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "—";
  if (ms < 1000) return `${Math.max(0, Math.round(ms))} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

export function formatDateTime(ts: number | null | undefined): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function runDuration(run: { startedAt: number; finishedAt: number | null }): number | null {
  if (!run.finishedAt) return null;
  return run.finishedAt - run.startedAt;
}

export function statusLabel(status: string): string {
  switch (status) {
    case "success":
      return "Succeeded";
    case "error":
      return "Failed";
    case "running":
      return "Running";
    case "waiting":
      return "Waiting for approval";
    case "cancelled":
      return "Cancelled";
    case "skipped":
      return "Skipped";
    case "published":
      return "Live";
    case "draft":
      return "Draft";
    default:
      return status;
  }
}

export function statusTone(status: string): "success" | "danger" | "warning" | "info" | "neutral" {
  switch (status) {
    case "success":
    case "published":
      return "success";
    case "error":
    case "cancelled":
      return "danger";
    case "waiting":
      return "warning";
    case "running":
      return "info";
    default:
      return "neutral";
  }
}

export function prettyJson(value: unknown): string {
  if (value === null || value === undefined) return "";
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}
