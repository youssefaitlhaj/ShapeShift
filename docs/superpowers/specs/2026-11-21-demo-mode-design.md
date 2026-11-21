# Demo mode — design

Date: 2026-11-21
Status: draft, awaiting approval (builder-checked)

## Intent

Prospective clients should be able to open ShapeShift and use it without
creating an account. They land in an app that already holds months of
realistic data, so every screen has something to show, and the core claim of
the product is visible at a glance: **the shape changes even when the scale
barely moves.**

## Goals

- One click from the sign-in page ("Try the demo"), plus a direct link
  (`/demo`) that can be sent to a client.
- No login, no account, no server call. The demo opens instantly, even when the
  Render API is asleep.
- Each visitor gets a private copy of the data. They can click, log and edit
  freely; nobody else ever sees it.
- The data tells one coherent, believable story across every feature: body
  measurements, phases, training, nutrition, drinks and supplements.
- Every feature that can't work in the demo stays visible but is clearly
  labelled **"Not in the demo"**.

## Non-goals

- A shared or server-side demo account (approach B/C below, rejected).
- Turning demo data into a real account ("keep my demo data"). Visitors who
  want an account start fresh.
- Multiple personas (e.g. a female profile). One story only, for now.
- Analytics on demo usage.

## Anti-goals (a failure even if it technically works)

- **Any personal information in the data.** No real or realistic person's name,
  no email address, no photo, no notes that read like a real individual. The
  account is labelled "Demo account".
- **The demo touching a real account.** It must never read, write or sync a
  real user's data, never call `/api/*`, and never leave anything behind that
  changes what a real user sees after signing in on the same browser.
- **Implausible numbers.** A client who knows fitness should not spot a
  physiologically impossible change. Measurement trends must be realistic.
- **Made-up nutrition.** The app's rule is that every number comes from a cited
  source. Demo meals must use real BLS 4.0 foods and their composition, not
  invented macros (see `lib/diets.ts`).
- **A stale-looking demo.** The most recent data is always "today" and the days
  just before it, never weeks ago.

## Constraints (from the codebase)

- The app is offline-first. Every screen reads and writes through the `Store`
  interface (`storage/types.ts`); `DataProvider` (`data.tsx`) accepts any
  `Store`. The signed-in app runs on `createOfflineStore(createLocalRepo(userId))`,
  with the sync engine pushing to the server separately.
- Several components call `useAuth()` or `useSync()` directly and would throw
  outside their providers: `AccountMenu`, `ProfileScreen`, `MealEditor`,
  `SavedMealEditor`, `MealPhoto`, `SyncStatus`, `PullToSync`,
  `lib/useWorkoutDraft.ts`. Demo mode must satisfy those contexts, not
  rewrite every caller.
- Things that genuinely need the server:
  - Open Food Facts search and barcode lookup (`lib/foods.ts` →
    `/foods/search`, `/foods/product/:barcode`; supplements and drinks use the
    equivalent routes), and the barcode scanner, which only exists to feed
    those lookups.
  - Account changes: editing name/username/email (`PUT /account`), changing
    password (`/auth/password`).
  - Sync (`/sync`) and photo upload (`/photos/:id`).
- Things that look like server features but aren't: the BLS food table is a
  static file (`/foods/bls-4.0.json`), so food search against it works. Meal
  photos are saved to IndexedDB first and only uploaded later.
- localStorage is capped around 5 MB per origin. Demo data must stay well under
  it (target < 1 MB).
- The deployed web app is on Vercel; `vercel.json` currently only rewrites
  `/api/*`.

## Approaches considered

**A. Demo that runs entirely in the browser — chosen.** A demo entry point
mounts the app on a locally seeded store with stand-in auth and sync contexts.
No server involvement.
*For:* instant (no Render cold start), private per visitor, nothing stored on
the server, works on Vercel today, makes "Not in the demo" labels meaningful.
*Against:* screens that call the server need to know they're in demo mode.

**B. One shared demo account on the server.** Rejected: every visitor sees
everyone else's edits, needs a scheduled reset and guards against password
changes, and inherits the 30–60 s cold start on Render's free tier.

**C. A throwaway server account per visitor.** Rejected: most work, grows the
database, needs abuse limits, still has the cold start.

The user picked **A**.

## Decided

### Entry and exit

- **"Try the demo"** button on the sign-in page, under the sign-in form.
- **`/demo`** path opens the demo directly, for links sent to clients.
- Inside the demo, a slim banner across the top of every screen:
  "You're exploring a demo with sample data." · **Reset demo** · **Create an
  account**. Not dismissible.
- The account menu shows "Demo account" (no email, no username, default
  avatar). "Sign out" becomes **Leave demo**.
- Leaving the demo or choosing "Create an account" clears the demo data and
  the demo flag, then goes to `/` and lets the normal sign-in flow decide what
  to show ("Create an account" opens the register tab when signed out).

### Demo alongside a real account on the same browser *(builder's call, from the review)*

The `/demo` link may be opened on a device where a real account is signed in
or cached — e.g. the owner showing a client on their own phone.

- `/demo` always enters the demo, signed in elsewhere or not.
- The demo branch is chosen **before `AuthProvider` mounts** (it calls
  `/auth/me` on mount, and the demo must never reach `/api`).
- The real session, its cached user, and its local data are never read,
  changed, or cleared by the demo.
- The demo flag lives in **sessionStorage** (this tab only), so a real account
  open in another tab is unaffected and a bare `/` in a new tab is not the demo.
- So "Leave demo" puts a signed-in owner back in their own account, and a
  signed-out visitor on the sign-in page.
- Device-wide preferences the demo can change (the theme key) are scoped to the
  demo, so nothing a visitor changes carries over to a real user.

### "Not in the demo" labels

A small reusable badge, styled to the app's design. Where a feature needs the
server, its control stays visible, is disabled, and carries the badge:

| Where | What gets the label |
|---|---|
| Food picker | The Open Food Facts product-search button inside the Search tab, and the barcode tab (BLS search stays fully working) |
| Drinks | Product search and barcode tabs |
| Supplements | Product search and barcode tabs |
| Profile screen | Name, username, email fields. The form saves the account (`PUT /account`) and the local profile in one submit; in the demo, only the local profile save runs |
| Settings | Changing password |
| Masthead | Sync status is replaced by the badge or hidden; pull-to-sync does nothing |

### The demo story (proposal accepted by the user)

One anonymous man, about 31, 178 cm, metric units, ~6 months in. The headline
is **recomposition**: over the full span the scale moves only a few kg while
the waist drops and the arms and chest grow.

- **Phase 1 — "Summer cut"**, ~12 weeks, goal cut. Weight ~84 → ~78.5 kg,
  waist ~92 → ~84 cm, body fat (US Navy) roughly 22% → 16%.
- **Phase 2 — "Lean bulk"**, ~14 weeks to today, goal bulk, still open.
  Weight ~78.5 → ~80.5 kg, waist roughly flat (+~1 cm), chest +~3 cm,
  arms +~1.5 cm, body fat roughly flat.
- Day-to-day noise on weight (±0.5 kg water swings), not a straight line.

### Data, per record type

All dates are computed back from today when the data is generated.

- **Profile:** male, birth date ~31 years before today, 178 cm, metric, no avatar.
- **Phases:** the two above, contiguous, the second open.
- **Entries:** weight-only weigh-ins 3–4×/week; a full tape (neck, waist, hip,
  chest, shoulders, both arms, thighs, calves) roughly weekly. Left/right
  slightly different, as real bodies are. A handful of short neutral notes
  ("Morning, fasted"), nothing personal.
- **Training plans:** a 4-day upper/lower split built from `lib/programs.ts`
  (`planFromProgram`), scheduled on fixed weekdays.
- **Workouts:** sessions on those weekdays across both phases, with warm-up and
  working sets, and loads that climb steadily with small stalls, so exercise
  progress charts and records show real progression. A few missed sessions.
  The last session within the past 1–3 days.
- **Meals:** fully logged for roughly the last 8 weeks (not all 6 months),
  built from `DIET_DAYS` in `lib/diets.ts` for the matching goal, scaled to the
  phase's calorie target the same way the Diets screen does. Today has
  breakfast and lunch logged, so the dashboard shows progress partway to the
  target. No photos.
- **Saved meals:** 2–3 ("Usual breakfast", "Post-workout"), from the same foods.
- **Favourite foods:** 5–8 BLS foods that appear in the meals.
- **Drinks:** a few saved drinks (e.g. black coffee, protein shake, oat flat
  white) with real per-100 ml values; daily water, coffee and shake logs over
  the same 8 weeks, including today.
- **Supplements:** creatine (daily), vitamin D (daily, morning, with a meal),
  omega-3 (daily, with dinner), magnesium (every 2 days — shows the new
  interval feature). Doses ticked ~90% of the time over the 8 weeks; today's
  morning doses ticked, evening ones still due.

### Storage and lifetime

- Demo data lives in this browser only, under its own namespace, separate from
  any real account's keys and from the pre-account keys.
- It persists across reloads, so a visitor's edits survive a refresh.
- It is regenerated when: the visitor presses **Reset demo**; the demo is
  entered fresh after leaving; or the stored copy was generated on an earlier
  calendar day (so dates always line up with today).
- Generation is deterministic: a fixed seed gives the same story every time;
  only the dates shift with today.

## Left to the builder

- How demo mode is wired at the root (`main.tsx`): e.g. a demo branch next to
  the signed-in branch that provides stand-in `AuthContext` and `SyncContext`
  values over a local store, and a `useDemo()` hook for components that show
  labels. Whatever keeps the existing signed-in path untouched.
- Whether the demo store is the existing `localRepo`/`offlineStore` under a
  demo id or a thin wrapper; whether to seed through the store or write a
  snapshot directly.
- Making sure `/demo` survives a hard refresh on Vercel (add an SPA fallback
  rewrite to `vercel.json` if deep links don't already work).
- Whether meal photos taken in the demo work locally (IndexedDB) or get the
  label. Either is fine as long as nothing reaches the server.
- Exact numbers, exercise selection, meal composition, the badge's look —
  within the story and anti-goals above.
- Tests. At minimum: the generator is deterministic; every date is on or
  before today; entries fall inside phases; phases are contiguous with one
  open; meals use only BLS codes present in the table; size stays under the
  budget; and nothing calls `/api` while in demo mode — including when a real
  session hint and cached user already exist in this browser.
