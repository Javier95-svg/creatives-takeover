// Wakes the worker right away instead of waiting for the one-minute sweeper,
// once per source so they run side by side. The sweeper is the safety net.
declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

export function kickDiscoveryWorker(times = 1): void {
  const url = Deno.env.get("SUPABASE_URL"), key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return;
  for (let index = 0; index < Math.min(times, 4); index += 1) {
    const request = fetch(`${url}/functions/v1/pmf-discovery-worker`, {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: '{"source":"kick"}',
    }).then((response) => response.body?.cancel()).catch(() => undefined);
    if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(request);
  }
}
