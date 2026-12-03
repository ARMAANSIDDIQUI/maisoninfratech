# Maison Infratech

Decoupled monorepo with:
- **`backend/`** — Node.js + Express JSON REST API, Mongoose, Multer uploads, and Nodemailer (deployed on **Render**).
- **`frontend/`** — Cloudflare Worker SSR + static assets serving precompiled EJS views and `public/` assets (deployed on **Cloudflare Workers**).

---

## 1. Backend Setup (Render)

### Render Service Settings
- **Root Directory:** `backend`
- **Build Command:** `npm install`
- **Start Command:** `npm start`

### Environment Variables
- `MONGO_URI` — MongoDB Atlas connection string
- `SESSION_SECRET` (or `JWT_SECRET`) — secret used to sign admin Bearer tokens
- `FRONTEND_URL` — Frontend URL(s), e.g. `https://maisoninfratech.in,https://www.maisoninfratech.in` (`maisoninfratech.in` and `www.maisoninfratech.in` are also allowed by default)
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (or `CLOUDINARY_URL`) — Cloudinary credentials for persistent image uploads
- `EMAIL_HOST` — SMTP host
- `EMAIL_PORT` — SMTP port (e.g. `587`)
- `EMAIL_USER` — SMTP username / sender address
- `EMAIL_PASS` — SMTP password / app password

### Keep-Alive Cron (`cron-job.org`)
- **URL:** `https://maisoninfratech.onrender.com/health`
- **Method:** `GET`
- **Interval:** Every 10 minutes (`*/10 * * * *`)

---

## 2. Frontend Setup (Cloudflare Workers)

### Cloudflare Workers Git Build Settings
- **Root Directory (Path):** `frontend`
- **Build Command:** `npm run build`
- **Deploy Command:** `npx wrangler deploy`

### Environment Variables (`frontend/wrangler.jsonc` or Dashboard)
- `BACKEND_URL` — URL of your Render backend (defaults to `https://maisoninfratech.onrender.com`)

---

## 3. Local Development

Run both services in separate terminals:

```bash
# Terminal 1: Backend API (http://localhost:3000)
cd backend
npm start

# Terminal 2: Frontend Worker (http://localhost:8787)
cd frontend
npm run build
npx wrangler dev --var BACKEND_URL:http://localhost:3000
```
