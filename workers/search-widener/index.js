// Free Cloudflare Worker Cron Trigger (* * * * *, 1,440/day out of 100,000/day free).
// Triggers EmitRun's /api/cron-advance every minute to widen unclaimed searches and cancel abandoned drafts.
export default {
  async scheduled(event, env, ctx) {
    if (!env.CRON_SECRET) return;
    ctx.waitUntil(
      fetch("https://emitrun.com/api/cron-advance", {
        method: "POST",
        headers: { "X-Cron-Secret": env.CRON_SECRET }
      }).catch(() => {})
    );
  },
  async fetch() {
    return new Response("ok", { status: 200 });
  }
};
