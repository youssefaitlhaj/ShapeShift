# ShapeShift

Tracks how your body composition changes over time, for men and women.

Scale weight alone can't tell muscle from fat — you can train hard for months at constant weight
while meaningfully changing shape. ShapeShift logs weight alongside circumference measurements,
runs them through validated anthropometric equations, and charts the derived values so the
recomposition is actually visible.

**Every calculation is a published, cited equation.** Nothing is invented or approximated for
convenience. See [`packages/core/README.md`](packages/core/README.md) for the formulas, their
sources, and the three transcription traps this project deliberately avoids.

## Getting started on a new machine

> Setting this up on a different computer? **[SETUP.md](SETUP.md)** is the full
> step-by-step guide, including troubleshooting.

The only thing you need installed is **Docker**. No Node, no pnpm, no Postgres, no Claude Code on
the host.

```bash
git clone <your-remote> ShapeShift
cd ShapeShift
docker compose up -d          # builds the image, starts the dev container + Postgres
docker compose exec dev bash  # you are now inside the workspace
pnpm setup                    # installs dependencies and creates the database tables
pnpm dev                      # starts the API and the web app together
```

Nothing is installed on the host. Node, pnpm, Postgres 17, git and Claude Code
all live in the container, so the only requirement is Docker — on macOS, Linux
or Windows alike.

Then open **http://localhost:5173** (or whatever `WEB_PORT` you set — see [Ports](#ports)).

`pnpm dev` runs the Vite dev server with hot reload. Because the web app imports the calculation
engine from source rather than its build output, editing a formula in `packages/core` updates the
running page immediately — no build step in between.

### With VS Code / Cursor

Open the folder and choose **Reopen in Container**. The `.devcontainer/` config wires up the same
compose stack, runs `pnpm install` automatically, and forwards the ports.

### Using Claude Code inside the container

Claude Code is baked into the image, but **credentials are not** — you log in at runtime:

```bash
docker compose exec dev bash
claude
```

Your login persists in the `claude-config` volume, so you authenticate once per machine rather
than once per rebuild. Any Claude account can use the same image; nothing account-specific is
stored in it.

## Layout

```
packages/core/   calculation engine — pure TypeScript, zero runtime deps
apps/web/        Vite + React + TypeScript — the app you open in a browser
apps/api/        Fastify + Prisma + Postgres — accounts and storage
```

Your measurements live in Postgres against your account. The web app reaches them through a
`Store` interface (`apps/web/src/storage/`), which is why moving from browser storage to a real
API changed one file and not a single screen.

`packages/core` is shared verbatim by the API and the web app. Because the stack is TypeScript end
to end, the same equations run in the browser for live preview and on the server for authoritative
values — no formula is ever written twice, so the two can't disagree.

## Common commands

Run these **inside** the container (`docker compose exec dev bash`):

| Command | What it does |
|---|---|
| `pnpm setup` | First run: install dependencies and apply migrations |
| `pnpm dev` | Start the API and web app together |
| `pnpm db:migrate` | Apply database migrations |
| `pnpm db:migrate:new` | Author a new migration (needs an interactive shell) |
| `pnpm install` | Install all workspace dependencies |
| `pnpm test` | Run every package's tests (109) |
| `pnpm --filter @shapeshift/core test` | Core engine tests (97) |
| `pnpm --filter @shapeshift/web build` | Production build of the web app |
| `pnpm --filter @shapeshift/core test:coverage` | Coverage, gated at 100% |
| `pnpm typecheck` | Typecheck all packages |
| `psql "$DATABASE_URL"` | Open a shell on the dev database |

From the host:

| Command | What it does |
|---|---|
| `docker compose up -d` | Start dev container + Postgres |
| `docker compose down` | Stop them (data and installs survive) |
| `docker compose down -v` | Stop and **delete** volumes, including the database |
| `docker compose build dev` | Rebuild after changing the Dockerfile |

## Accounts and security

Sign-in is email + password. A few decisions worth knowing before changing them:

- **Passwords are hashed with argon2id** — deliberately slow and memory-hard, so guessing at scale
  is expensive.
- **Session tokens are stored hashed too.** The cookie holds 32 random bytes; the database holds
  only its SHA-256. A stolen database dump therefore cannot be replayed as a live login. SHA-256 is
  correct here rather than argon2: there is nothing to guess in a random token, so slowing
  verification down would cost speed on every request and buy nothing.
- **The cookie is `httpOnly` + `SameSite=Strict`** (and `Secure` in production). `httpOnly` means
  XSS cannot read it; `SameSite=Strict` is the CSRF defence.
- **The web app proxies the API under `/api`** rather than calling it on its own port, so the
  cookie stays same-origin. Calling across ports would force `SameSite=None`, a much weaker
  posture.
- **Every query is scoped by the session's user id**, never by an id from the client. Asking for
  someone else's record returns **404, not 403** — a 403 would confirm that the record exists.
- **Login and registration are rate limited** to 10 attempts per 15 minutes per IP.

There is no signing secret to manage: tokens are random rather than signed.

### Data from before sign-in existed

Anyone who used ShapeShift before accounts were added has measurements in their browser. On first
sign-in the app finds them, shows what it found, and asks whether to import them into the account
or delete them — it never decides on their behalf, and never silently discards them.

Importing merges rather than overwrites: entries and phases are added, and the local profile is
used **only** if the account has none, so signing in on an old device can never clobber the height
and birth date already on the server. Ids that are not UUIDs are re-keyed on the way in, which is
safe precisely because phase membership is derived from dates — no row references another row.
The theme preference is neither imported nor deleted.

## Deploying

> **[DEPLOY.md](DEPLOY.md)** has the step-by-step version, including the
> Dockerfile the API ships with.

The web app builds to static files. **The `/api` proxy is a Vite dev-server
feature and does not exist in that build** — so a frontend deployed on its own
answers `/api/*` with its host's 404 page rather than with JSON. That is what
produces `The page could not be found … NOT_FOUND` at sign-in on a deployed
build.

There is deliberately **no `vercel.json`** in this repo. The hosting provider's
own project settings drive the build, and adding a config file on top of a
working dashboard configuration silently overrode it and broke the deploy. Add
one only if the dashboard cannot express what you need.

Making it work needs the API deployed too, plus a database. Two ways to point
the frontend at it:

1. **Same-origin rewrite (preferred).** Add a rewrite from `/api/:path*` to the
   API host in your host's settings. The browser still sees one origin, so the
   session cookie stays `SameSite=Strict`.
2. **`VITE_API_BASE`.** Set it at build time to the API's URL. This makes the
   requests cross-origin, so the API must send CORS headers and the cookie has
   to relax to `SameSite=None` — a weaker CSRF posture. Use it only if a rewrite
   is not possible.

### Testing on a phone without deploying

The dev server already listens on all interfaces, so a device on the same
network can use it directly — API proxy included:

```
http://<your-machine-lan-ip>:5273
```

Find the address with `ipconfig getifaddr en0` on macOS.

## Ports

Defaults are 5173 (web), 3000 (api), 5432 (postgres). If one is already taken on your machine,
copy `.env.example` to `.env` and override it:

```
API_PORT=3100
```

`.env` is gitignored, so each machine keeps its own mapping. Ports *inside* the container never
change, so nothing else needs reconfiguring.

## How the container is set up

A few decisions are load-bearing and worth knowing before you change them:

- **`node_modules` live in named volumes, not the bind mount.** pnpm installs platform-specific
  binaries (esbuild, and later Prisma engines). Sharing them with a macOS or Windows host would
  put the wrong architecture in place and break the build. Adding a new workspace package means
  adding a volume for it in `docker-compose.yml`.
- **The pnpm store is mounted at `/workspace/.pnpm-store`, not under `$HOME`.** pnpm requires the
  store to share a filesystem with `node_modules` so it can hardlink, and silently relocates a
  home-directory store next to the workspace. Left uncovered it writes tens of MB of Linux
  packages back onto the host repo. The empty `.pnpm-store/` directory you see on the host is just
  the mountpoint — the contents are in the volume.
- **The repo is bind-mounted**, so git history stays on the host and edits flow both ways.

## Accuracy and intent

Circumference-based body fat carries roughly ±3–4% error against hydrostatic weighing. A single
reading is an estimate — the signal is in the trend across readings. These are population-level
estimates, not medical diagnoses.
