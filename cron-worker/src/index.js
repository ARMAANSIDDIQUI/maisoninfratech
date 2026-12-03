async function pingTarget(env) {
  const targetUrl = env.TARGET_URL;
  if (!targetUrl || targetUrl.includes("YOUR-RENDER-APP")) {
    console.warn("TARGET_URL is not configured. Set TARGET_URL in wrangler.jsonc or Cloudflare Worker variables.");
    return { ok: false, status: 0, error: "TARGET_URL not configured" };
  }

  const response = await fetch(targetUrl, {
    method: "GET",
    headers: {
      "User-Agent": "maisoninfratech-cloudflare-keepalive",
    },
  });

  if (!response.ok) {
    console.error(`Keep-alive ping failed: ${response.status} ${response.statusText} (${targetUrl})`);
  } else {
    console.log(`Keep-alive ping succeeded: ${response.status} (${targetUrl})`);
  }

  return { ok: response.ok, status: response.status };
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(pingTarget(env));
  },

  async fetch(request, env) {
    return new Response("maisoninfratech-keepalive cron worker is running", {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  },
};
