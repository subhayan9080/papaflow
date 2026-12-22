export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { refreshDbFromBlob } = await import("./lib/persistence");
    await refreshDbFromBlob();
    const { startScheduler } = await import("./lib/scheduler");
    startScheduler();
  }
}
