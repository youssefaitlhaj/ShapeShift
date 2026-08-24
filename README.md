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

The only thing you need installed is **Docker**. No Node, no pnpm, no Postgres, no Claude Code on
the host.

```bash
git clone <your-remote> ShapeShift
cd ShapeShift
docker compose up -d          # builds the image, starts the dev container + Postgres
docker compose exec dev bash  # you are now in the workspace
pnpm install
pnpm dev                      # starts the web app
```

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
apps/api/        Fastify + Prisma + Postgres        (phase 2, not built yet)
```

Until phase 2 lands, the web app stores your entries in the browser, behind a `Store` interface
(`apps/web/src/storage/`). Swapping in the API-backed implementation changes that one file and no
screen.

`packages/core` is shared verbatim by the API and the web app. Because the stack is TypeScript end
to end, the same equations run in the browser for live preview and on the server for authoritative
values — no formula is ever written twice, so the two can't disagree.

## Common commands

Run these **inside** the container (`docker compose exec dev bash`):

| Command | What it does |
|---|---|
| `pnpm dev` | Start the web app at http://localhost:5173 |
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
