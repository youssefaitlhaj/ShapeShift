# Running ShapeShift on another machine

Everything the project needs lives in a Docker container: Node, pnpm, Postgres,
git and Claude Code. **You do not install npm, Node or a database on the host.**

Works the same on macOS, Linux and Windows.

---

## 1. Prerequisites

| You need | Why |
|---|---|
| **Docker Desktop** (or Docker Engine + Compose v2) | Runs the whole toolchain |
| **git** | To clone the repo |

That's the entire list. Check Docker is running:

```bash
docker --version
docker compose version
```

On Windows, use **PowerShell** or **WSL2**, and make sure Docker Desktop is
started before continuing.

---

## 2. Clone the repository

```bash
git clone https://github.com/youssefaitlhaj/ShapeShift.git
cd ShapeShift
```

---

## 3. Start the containers

```bash
docker compose up -d
```

The first run builds the image and takes a few minutes. It starts two things:

- **`dev`** — the workspace, with the whole toolchain inside
- **`db`** — PostgreSQL 17

Check both are up:

```bash
docker compose ps
```

You want `db` showing `healthy` and `dev` showing `Up`.

---

## 4. Open a shell inside the container

```bash
docker compose exec dev bash
```

**Every command from here on runs inside that shell**, not on your host. The
prompt will be at `/workspace`.

---

## 5. First-run setup

```bash
pnpm setup
```

This installs all dependencies and creates the database tables. It is safe to
re-run at any time.

---

## 6. Start the app

```bash
pnpm dev
```

This runs the API and the web app together. Open:

**http://localhost:5173**

Create an account on the sign-in screen — the database starts empty on a new
machine (see [What does not travel](#what-does-not-travel)).

To stop, press `Ctrl+C`.

---

## 7. Using Claude Code

Claude Code is already installed in the image, but **no credentials are baked
in**. From inside the container shell:

```bash
claude
```

Log in with whichever account you like. The login is stored in a Docker volume,
so you authenticate once per machine, not once per rebuild. Any account works —
nothing in the image is tied to a particular one.

---

## Everyday commands

Run these **inside** the container (`docker compose exec dev bash`):

| Command | What it does |
|---|---|
| `pnpm dev` | Start the API and web app |
| `pnpm dev:web` | Web app only |
| `pnpm dev:api` | API only |
| `pnpm test` | Run all tests (109) |
| `pnpm typecheck` | Typecheck every package |
| `pnpm setup` | Reinstall dependencies and apply migrations |
| `psql "$DATABASE_URL"` | Open a shell on the database |
| `claude` | Start Claude Code |

Run these on the **host**:

| Command | What it does |
|---|---|
| `docker compose up -d` | Start the containers |
| `docker compose down` | Stop them (your data and installs survive) |
| `docker compose down -v` | Stop and **delete everything**, database included |
| `docker compose build dev` | Rebuild after editing the Dockerfile |
| `docker compose logs -f dev` | Tail the container's output |

---

## Ports

Defaults are **5173** (web), **3000** (API) and **5432** (Postgres).

If something else on the machine already uses one, copy the example file and
change the numbers:

```bash
cp .env.example .env
```

```
WEB_PORT=5273
API_PORT=3100
DB_PORT=5432
```

Then `docker compose up -d` again. `.env` is gitignored, so each machine keeps
its own. Ports *inside* the container never change, so nothing else needs
adjusting.

---

## Opening it on your phone

The dev server listens on all interfaces, so any device on the same network can
reach it — API included.

Find the machine's LAN address:

```bash
# macOS
ipconfig getifaddr en0
# Linux
hostname -I | awk '{print $1}'
# Windows (PowerShell)
(Get-NetIPAddress -AddressFamily IPv4 | Where-Object {$_.PrefixOrigin -eq 'Dhcp'}).IPAddress
```

Then browse to `http://<that-address>:5173` from the phone.

---

## Using it offline

The app keeps its own copy of your data on the device, so it works with no
connection at all — including opening it cold from a phone home screen.

- **Every read and write is local first.** Logging an entry saves instantly and
  never waits on the network.
- **The masthead says where things stand**: `Synced`, `2 to upload`, or
  `Offline · 1 saved here`.
- **Syncing is something you ask for.** It happens once when you sign in, and
  after that when you **pull the page down** or tap the status in the masthead.
  Nothing is uploaded on a timer or behind your back, so an edit made offline
  waits until you ask — the masthead says how many are waiting.
- **Signing in needs a connection once.** After that the app opens offline for
  the last account used on that device. Switching accounts needs a connection.

### When the same record changed in two places

Editing the same entry on your phone and your laptop while one of them was
offline is the only case that needs you. Everything that changed on one side
alone is merged silently; only a genuine clash raises a dialog, showing the two
versions field by field so you can keep either one. Choosing "Decide later"
changes nothing on either side and asks again next time.

**Nothing is discarded to resolve a merge.** A record deleted on one device and
edited on another counts as a clash and is put to you rather than guessed at.

## What does not travel

**Your measurements stay behind.** The database is a Docker volume on the
machine that created it, so a new machine starts with an empty database and you
register a fresh account. The code, schema and migrations all travel through
git; the data does not.

**Ports and theme** are per-machine too — `.env` is gitignored and the light/dark
preference is stored in the browser.

---

## Troubleshooting

### `port is already allocated`

Something else is using 5173, 3000 or 5432. See [Ports](#ports) above.

### The sign-in screen loads, but creating an account fails

If the error mentions the server replying with something other than JSON, the
page is not talking to this project's API. Two usual causes:

- **You are on a deployed URL rather than the dev server.** The API is not
  deployed anywhere — it only runs in this container. Use `http://localhost:5173`.
- **You ran `pnpm dev` on the host instead of inside the container.** The `/api`
  proxy points at port 3000, which on your host may be a different project.
  Always run it from `docker compose exec dev bash`.

### `Cannot find module '@prisma/client'` or the API crashes on start

The Prisma client has not been generated. Re-run:

```bash
pnpm setup
```

### The database is empty or tables are missing

```bash
pnpm db:migrate
```

### Changes to files are not picked up

Restart the dev server. If it keeps happening on Windows, confirm the repo is
cloned **inside WSL2** rather than on the Windows filesystem — file watching
across that boundary is unreliable.

### Starting completely over

```bash
docker compose down -v      # deletes containers, volumes and the database
docker compose up -d --build
docker compose exec dev bash
pnpm setup
```

---

## Working with git from inside the container

git is installed in the container and the repository is bind-mounted, so you can
commit either from the host or from inside the container shell — the same
history either way.

If you commit from inside, set your identity once:

```bash
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
```
