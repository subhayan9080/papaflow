import { claimDueSchedules, getOrg, getWorkflow } from "./db";
import { planAllows } from "./plans";
import { checkRunQuota } from "./runner";
import { startRun } from "./runner";
import { usageThisMonth } from "./db";

let ticking = false;

export async function tickSchedules(): Promise<number> {
  if (ticking) return 0;
  ticking = true;
  let started = 0;
  try {
    const due = claimDueSchedules();
    for (const schedule of due) {
      try {
        const workflow = getWorkflow(schedule.workflowId);
        if (!workflow || workflow.status !== "published") continue;
        const org = getOrg(workflow.orgId);
        if (!org || !planAllows(org.plan, "schedules")) continue;
        const quota = checkRunQuota(usageThisMonth(org.id), org.plan);
        if (quota) continue;
        await startRun({ workflow, plan: org.plan, trigger: "schedule", nodeId: schedule.nodeId, data: {} });
        started++;
      } catch (err) {
        console.error("[scheduler] run failed", err);
      }
    }
  } finally {
    ticking = false;
  }
  return started;
}

export function startScheduler() {
  const g = globalThis as unknown as { __papaflowScheduler?: ReturnType<typeof setInterval> };
  if (g.__papaflowScheduler) return;
  g.__papaflowScheduler = setInterval(() => {
    void tickSchedules();
  }, 30000);
  if (typeof g.__papaflowScheduler.unref === "function") g.__papaflowScheduler.unref();
}
