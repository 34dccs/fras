# Publishing FRAS for free (Render.com)

This gets you a public `https://your-app.onrender.com` URL that anyone can open,
allow camera access, and use — no credit card, no server to manage.

## Before you deploy: what "many people at once" means here

- **Many students checking in at the same time, one shared roster** — this
  project already supports that. Each visitor's browser captures their own
  webcam frames and posts them independently; the server handles requests
  concurrently (gunicorn with multiple threads) and SQLite is now set to
  **WAL mode**, so simultaneous check-ins from many devices won't collide or
  lock each other out.
- **Multiple separate organizations with their own private logins/rosters** —
  not built yet. That needs an accounts/login system and per-organization data
  isolation. Say the word and I'll add it (auth + a `school_id` on every table
  + a login page) — it's a meaningful addition, not a one-liner.

The steps below publish the single-roster version.

## 1. Push the code to GitHub

```bash
cd fras
git init
git add .
git commit -m "FRAS attendance system"
```
Create a new **empty** repo on github.com, then:
```bash
git remote add origin https://github.com/<your-username>/<repo-name>.git
git branch -M main
git push -u origin main
```

## 2. Create the Render service

1. Go to https://render.com → sign up free (GitHub login is easiest).
2. Click **New +** → **Web Service**.
3. Connect the GitHub repo you just pushed.
4. Render will detect the `Dockerfile` automatically — leave **Environment: Docker**.
5. Instance type: **Free**.
6. Click **Create Web Service**.

Render builds the image and gives you a URL like
`https://fras-attendance.onrender.com` within a few minutes. Open it, allow
camera access, and it works exactly like it did locally — HTTPS is automatic,
which is what lets the browser grant webcam permission for visitors.

## 3. Two free-tier limits to know about

- **Cold starts:** the free instance spins down after ~15 minutes of no
  traffic, so the first request after a quiet period takes ~30–50 seconds to
  wake up. Fine for a class project or demo; annoying for constant use.
- **Ephemeral disk:** Render's free plan doesn't include a persistent disk, so
  a redeploy or restart wipes `data/attendance.db` and the trained model.
  Fine while you're testing; for something you'll rely on long-term, either:
  - Upgrade to Render's paid disk (~$1/GB/month), or
  - Move to Postgres (I can wire that up — see below), which Render also
    offers a free managed instance of, separate from the ephemeral app disk.

## 4. If you outgrow SQLite

WAL mode comfortably handles a classroom or small office worth of concurrent
check-ins. If you're expecting hundreds of simultaneous users or want data
that survives redeploys without a paid disk, migrating `database.py` to
Postgres (via Render's free Postgres instance) is a contained change — ask and
I'll do it.
