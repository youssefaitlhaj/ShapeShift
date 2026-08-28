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

Any managed Postgres works. Neon and Supabase both have genuinely free tiers
with no credit card.

**Supabase gives you a database only.** It cannot run this API — that still
needs a container host (step 2). Its GitHub integration manages Supabase's own
migration format; this project uses Prisma migrations, so that integration does
nothing here and can be ignored.

### Which Supabase connection string to use

Supabase offers three, and the choice matters because Prisma needs different
things at runtime and at migration time:

| Supabase gives you | Port | Use it for |
|---|---|---|
| **Transaction pooler** | 6543 | `DATABASE_URL` — the app's queries |
| **Session pooler** | 5432 | `DIRECT_URL` — migrations |
| Direct connection | 5432 | `DIRECT_URL`, **only if your host has IPv6** |

Prisma's migration engine takes advisory locks and relies on session state that
a *transaction*-mode pooler does not carry, so migrations must not go through
port 6543. That is why the schema declares both `url` and `directUrl`.

The direct connection is **IPv6-only** on the free tier. Render and most hosts
are IPv4, so use the **session pooler** for `DIRECT_URL` — it is the supported
IPv4 alternative to a direct connection. If you see a network or "can't reach
database" error during migration, this is almost certainly why.

Both strings are on the same page in Supabase: **Project Settings → Database →
Connection string**, with a mode selector.

> Keep these strings out of chat and out of git — they contain your database
> password. Paste them straight into the host's environment variable settings.

### The username must include the project ref

Both pooler strings use a **project-qualified username**, not plain `postgres`:

```
postgresql://postgres.abcdefghijklm:PASSWORD@aws-1-eu-west-1.pooler.supabase.com:5432/postgres
             ^^^^^^^^^^^^^^^^^^^^^
```

That suffix is how the pooler decides which project a connection belongs to.
Using bare `postgres` — which is what the *direct* connection string uses —
fails with:

```
P1000: Authentication failed against database server,
the provided database credentials for `postgres` are not valid
```

The host being a `pooler.supabase.com` address while the user is plain
`postgres` is the signature of this mistake: a direct-connection string with the
host swapped, rather than the pooler string copied whole.

Copy each string from Supabase in full rather than editing one into the other,
and replace only the `[YOUR-PASSWORD]` placeholder.

### If the password contains punctuation

A connection string is a URL, so `@ : / ? # &` in a password must be
percent-encoded (`@` becomes `%40`, and so on) or the string parses wrongly.
Resetting the password to something alphanumeric under **Database → Settings**
avoids the problem entirely.

---

## 2. Deploy the API

### The quick way: Render Blueprint

This repo includes `render.yaml`, so Render can configure the service itself:

1. Render dashboard → **New → Blueprint**
2. Pick this repository
3. Render reads `render.yaml` and shows the service
4. It prompts for `DATABASE_URL` and `DIRECT_URL` — paste the two Supabase
   strings from step 1
5. **Apply**

Nothing else to fill in. Skip to step 3 once `/health` responds.

### Or configure it by hand

Any host that accepts a Dockerfile will do. Point it at this repository with:

| Setting | Value |
|---|---|
| Dockerfile path | `apps/api/Dockerfile` |
| Build context | the repository root (**not** `apps/api`) |
| Exposed port | `3000` |
| Health check path | `/health` |

The build context matters: the Dockerfile copies the pnpm workspace and lockfile
from the root, so building from inside `apps/api` will fail.

Set two environment variables:

| Variable | Value |
|---|---|
| `DATABASE_URL` | transaction pooler string (port 6543) |
| `DIRECT_URL` | session pooler string (port 5432) |

`NODE_ENV=production` and `PORT=3000` are already set inside the image.

If you are not on Supabase, set both to the same connection string — that is
what the local Docker setup does, since there is no pooler in front of it.

**Migrations run automatically at container start**, so there is no separate
migration step. Deploying a new version applies any new migrations before the
server accepts traffic.

To check it worked, open `https://your-api-host/health` — it should return
`{"ok":true}`.

---

## 3. Point Vercel at the API

Create `vercel.json` **inside the project's Root Directory** — for this project
that is `apps/web/`, not the repository root. Vercel reads the file relative to
the Root Directory configured in Project Settings, so a file at the repo root is
silently ignored and the rewrite never applies. Check
**Settings → Build and Deployment → Root Directory** if in doubt.

It should contain **only** this:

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
