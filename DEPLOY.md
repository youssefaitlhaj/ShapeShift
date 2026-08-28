# Making the deployed site work

The site on Vercel loads, but signing in fails with:

> The server answered /auth/register with text/plain … something other than the
> ShapeShift API is responding on this address.

**That is correct behaviour, not a bug.** Vercel is serving the built web app,
which is a folder of static files. The API and the database run only in Docker
on your machine, so `/api/*` on Vercel hits Vercel's own 404 page — which is
HTML, not JSON, and the client says so.

Fixing it means three things:

1. A **Postgres database** somewhere on the internet
2. The **API** deployed and pointed at that database
3. A **rewrite** on Vercel sending `/api/*` to the API

Steps 1 and 2 need an account with a hosting provider, so you have to do those.
Everything on this side is ready: `apps/api/Dockerfile` builds and runs, applies
migrations on start, and has been tested against a real Postgres.

---

## 1. Create a Postgres database

Any managed Postgres works — Railway, Render, Neon, Supabase, Fly.io. Pick one,
create a database, and copy its **connection string**. It looks like:

```
postgresql://user:password@host:5432/dbname
```

Neon and Supabase have free tiers and are the least work if you only want this
running.

---

## 2. Deploy the API

The API ships as a Dockerfile, so any host that accepts one will do. Point the
host at this repository with:

| Setting | Value |
|---|---|
| Dockerfile path | `apps/api/Dockerfile` |
| Build context | the repository root (**not** `apps/api`) |
| Exposed port | `3000` |
| Health check path | `/health` |

The build context matters: the Dockerfile copies the pnpm workspace and lockfile
from the root, so building from inside `apps/api` will fail.

Set one environment variable:

| Variable | Value |
|---|---|
| `DATABASE_URL` | the connection string from step 1 |

`NODE_ENV=production` and `PORT=3000` are already set inside the image.

**Migrations run automatically at container start**, so there is no separate
migration step. Deploying a new version applies any new migrations before the
server accepts traffic.

To check it worked, open `https://your-api-host/health` — it should return
`{"ok":true}`.

---

## 3. Point Vercel at the API

Create a file called `vercel.json` in the repository root containing **only**
this:

```json
{
  "rewrites": [
    { "source": "/api/:path*", "destination": "https://your-api-host/:path*" }
  ]
}
```

Replace `your-api-host` with the API's domain from step 2. Commit and push, and
Vercel will redeploy.

### Two warnings about this file

**Include nothing else.** An earlier version of this project had a `vercel.json`
that also set `buildCommand`, `outputDirectory` and `installCommand`. Those
overrode the working configuration in the Vercel dashboard and broke the build.
The dashboard already knows how to build this project — the rewrite is the only
thing it cannot express.

**No comments.** `vercel.json` is validated against a schema that rejects any
unrecognised property, including the `"//"` key sometimes used as a comment in
JSON. Adding one fails the deployment outright.

---

## Why a rewrite rather than pointing the app at the API directly

The app supports a `VITE_API_BASE` build variable that would make the browser
call the API's domain directly. **Prefer the rewrite anyway.**

With a rewrite, the browser only ever talks to your Vercel domain, so the
session cookie stays same-origin and keeps `SameSite=Strict` — which is what
stops another site from making authenticated requests on your behalf.

Calling the API on its own domain makes every request cross-origin. The cookie
would have to relax to `SameSite=None`, giving up that protection, and the API
would need CORS headers allowing credentials from the web app's origin. Only
worth it if a rewrite genuinely is not possible.

---

## After it is deployed

Your local database does not travel — the deployed site starts empty, so
register an account there. Local and deployed are separate databases with
separate accounts.

---

## If you would rather not deploy anything

The app works fully on your own machine, including from your phone:

```bash
docker compose up -d
docker compose exec dev bash
pnpm dev
```

Then browse to `http://<your-machine-lan-ip>:5173` from the phone, on the same
network. See [SETUP.md](SETUP.md) for finding that address.
