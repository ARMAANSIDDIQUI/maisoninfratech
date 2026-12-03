# maisoninfratech-keepalive

Cloudflare Worker with a Cron Trigger (`*/10 * * * *`) that pings `TARGET_URL` (your Render app's `/health` endpoint) every 10 minutes to prevent free-tier spin-down.

## Deploy via Cloudflare Workers Git Builds

1. Connect this repository in **Cloudflare Workers & Pages**.
2. Set **Root directory** (Path) to `cron-worker`.
3. Leave **Build command** blank and keep **Deploy command** as `npx wrangler deploy`.
4. Set `TARGET_URL` either in `cron-worker/wrangler.jsonc` or in the Cloudflare dashboard under Worker **Settings -> Variables and Secrets** (for example: `https://<your-app>.onrender.com/health`).

## Deploy Manually via CLI

```bash
cd cron-worker
npx wrangler deploy
```

## Test Locally

```bash
cd cron-worker
npx wrangler dev --test-scheduled
```

Then trigger the scheduled handler locally by requesting `http://localhost:8787/__scheduled`.
