import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { ZodError, type z } from "zod";
import {
  SESSION_COOKIE,
  createSessionToken,
  hashPassword,
  hashToken,
  sessionExpiry,
  sessionForToken,
  verifyPassword,
} from "./auth.ts";
import { prisma } from "./prisma.ts";
import {
  accountDeleteSchema,
  accountSchema,
  credentialsSchema,
  drinkLogSchema,
  drinkSchema,
  supplementLogSchema,
  supplementSchema,
  loginSchema,
  entrySchema,
  favoriteFoodSchema,
  mealPhotoSchema,
  mealSchema,
  passwordChangeSchema,
  phaseSchema,
  planSchema,
  syncPushSchema,
  syncSinceSchema,
  workoutSchema,
  profileSchema,
  registerSchema,
  savedMealSchema,
  spotifyConnectSchema,
} from "./schemas.ts";
import { SpotifyRefused, connectSpotify, spotifyAccessToken } from "./spotify.ts";
import { UpstreamError, isBarcode, productByBarcode, searchProducts, searchSupplements, supplementByBarcode } from "./openFoodFacts.ts";

const IS_PROD = process.env["NODE_ENV"] === "production";

const app = Fastify({
  logger: { level: IS_PROD ? "info" : "warn" },
  // Hosting platforms terminate TLS in front of the app, so without this the
  // server sees plain HTTP and logs the proxy's address as the client's.
  trustProxy: IS_PROD,
});

await app.register(cookie);

/**
 * Login and registration are rate limited by IP.
 *
 * Without this, a 12-character password floor buys much less than it looks:
 * an attacker can simply try common passwords across many accounts. Everything
 * else is limited far more loosely, since it needs a valid session anyway.
 */
await app.register(rateLimit, { max: 300, timeWindow: "1 minute" });

const authLimit = { rateLimit: { max: 10, timeWindow: "15 minutes" } };

/**
 * Turns absent optional fields into explicit nulls.
 *
 * Prisma reads `undefined` as "leave this column alone" and `null` as "clear
 * it". Passing the parsed body straight through would therefore make removing a
 * measurement impossible: deleting your hip measurement and saving would
 * silently keep the old number. Every optional field is stated explicitly.
 */
type Nulled<T> = {
  // Only widen the keys that were actually optional; required fields keep their
  // exact type so a typo like a missing `weightKg` is still a compile error.
  [K in keyof T]-?: undefined extends T[K] ? Exclude<T[K], undefined> | null : T[K];
};

function withNulls<Shape extends z.ZodRawShape, T extends Record<string, unknown>>(
  schema: z.ZodObject<Shape>,
  data: T,
): Nulled<T> {
  const out: Record<string, unknown> = {};
  // Keys come from the SCHEMA, not the parsed object. Zod drops absent optional
  // keys entirely, so iterating the parsed body skipped them -- and a removed
  // avatar or a cleared measurement never reached the database at all, leaving
  // the old value while the UI showed it gone.
  for (const key of Object.keys(schema.shape)) out[key] = data[key] ?? null;
  return out as Nulled<T>;
}

/**
 * A profile as stored. The female stage only means anything on a woman's
 * profile, so switching sex to male clears it rather than leaving a stale
 * "pregnant" behind to pause someone's targets.
 */
function profileData(parsed: z.infer<typeof profileSchema>) {
  const data = withNulls(profileSchema, parsed);
  return parsed.sex === "male" ? { ...data, femaleStage: null } : data;
}

function setSessionCookie(reply: FastifyReply, token: string, expires: Date): void {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true, // unreadable from JavaScript, so XSS cannot exfiltrate it
    sameSite: "strict", // not sent cross-site, which is the CSRF defence
    secure: IS_PROD, // HTTPS only in production; off locally so dev over http works
    path: "/",
    expires,
  });
}

/**
 * Resolves the caller, or replies 401 and returns null.
 *
 * Handlers call this first and use the returned id in every query, so data is
 * scoped by the session rather than by anything the client sends.
 */
async function requireUser(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<string | null> {
  const token = request.cookies[SESSION_COOKIE];
  const session = await sessionForToken(prisma, token);
  if (session === null) {
    await reply.code(401).send({ error: "Not signed in." });
    return null;
  }
  if (session.renewedUntil !== null && token !== undefined) setSessionCookie(reply, token, session.renewedUntil);
  return session.userId;
}

app.setErrorHandler((error: Error & { statusCode?: number }, _request, reply) => {
  if (error instanceof ZodError) {
    return reply.code(400).send({ error: error.issues[0]?.message ?? "Invalid request." });
  }
  if (error.statusCode === 429) {
    return reply.code(429).send({ error: "Too many attempts. Try again shortly." });
  }
  app.log.error(error);
  // Never leak internals to the client.
  return reply.code(500).send({ error: "Something went wrong." });
});

app.get("/health", async () => ({ ok: true }));

// ---- Auth ------------------------------------------------------------------

app.post("/auth/register", { config: authLimit }, async (request, reply) => {
  const { email, password, username, firstName, lastName, sex, birthDate } =
    registerSchema.parse(request.body);

  const [byEmail, byUsername] = await Promise.all([
    prisma.user.findUnique({ where: { email } }),
    prisma.user.findUnique({ where: { username } }),
  ]);
  if (byEmail !== null) {
    // Registration unavoidably reveals whether an email is taken -- it cannot
    // create a duplicate account. The message stays neutral in tone rather than
    // pretending otherwise.
    return reply.code(409).send({ error: "That email is already registered." });
  }
  if (byUsername !== null) {
    return reply.code(409).send({ error: "That username is taken." });
  }

  // Account and profile in one transaction: an account whose profile failed to
  // write would leave someone signed in with nothing the equations can use.
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: { email, username, firstName, lastName, passwordHash: await hashPassword(password) },
    });
    await tx.profile.create({
      data: { userId: created.id, sex, birthDate, unitSystem: "metric" },
    });
    return created;
  });

  const { token, tokenHash } = createSessionToken();
  const expires = sessionExpiry();
  await prisma.session.create({ data: { tokenHash, userId: user.id, expiresAt: expires } });
  setSessionCookie(reply, token, expires);

  return reply.code(201).send({
    id: user.id,
    email: user.email,
    username: user.username,
    firstName: user.firstName,
    lastName: user.lastName,
  });
});

app.post("/auth/login", { config: authLimit }, async (request, reply) => {
  const { identifier, password } = loginSchema.parse(request.body);

  // Either column may match. People remember one or the other, and forcing
  // them to recall which they registered with is a needless obstacle.
  const user = await prisma.user.findFirst({
    where: { OR: [{ email: identifier }, { username: identifier }] },
  });

  // Hash even when the user does not exist, so a missing account and a wrong
  // password take the same time. Otherwise response timing enumerates accounts.
  const ok =
    user === null
      ? (await verifyPassword(
          "$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdA$0000000000000000000000000000000000000000000",
          password,
        ),
        false)
      : await verifyPassword(user.passwordHash, password);

  if (!ok || user === null) {
    // One message for both a missing account and a wrong password: saying which
    // failed would let someone enumerate registered emails and usernames.
    return reply.code(401).send({ error: "That email or username and password don't match." });
  }

  const { token, tokenHash } = createSessionToken();
  const expires = sessionExpiry();
  await prisma.session.create({ data: { tokenHash, userId: user.id, expiresAt: expires } });
  setSessionCookie(reply, token, expires);

  return {
    id: user.id,
    email: user.email,
    username: user.username,
    firstName: user.firstName,
    lastName: user.lastName,
  };
});

app.post("/auth/logout", async (request, reply) => {
  const token = request.cookies[SESSION_COOKIE];
  if (token !== undefined && token !== "") {
    // Delete the session server-side; clearing the cookie alone would leave a
    // stolen token valid for another 30 days.
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  reply.clearCookie(SESSION_COOKIE, { path: "/" });
  return { ok: true };
});

app.get("/auth/me", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    // Never select passwordHash.
    select: { id: true, email: true, username: true, firstName: true, lastName: true },
  });
  return user;
});

app.put("/account", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const data = accountSchema.parse(request.body);

  const taken = await prisma.user.findUnique({ where: { username: data.username } });
  if (taken !== null && taken.id !== userId) {
    return reply.code(409).send({ error: "That username is taken." });
  }

  return prisma.user.update({
    where: { id: userId },
    data,
    select: { id: true, email: true, username: true, firstName: true, lastName: true },
  });
});

/*
 * Deletes the account and everything in it: every table cascades from User,
 * so one delete removes the records, photos, sessions and Spotify link
 * together, or none of them.
 */
app.delete("/account", { config: authLimit }, async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { password } = accountDeleteSchema.parse(request.body);

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (user === null || !(await verifyPassword(user.passwordHash, password))) {
    // A borrowed session or an unlocked laptop must not be enough to erase someone.
    return reply.code(403).send({ error: "That password is incorrect." });
  }

  await prisma.user.delete({ where: { id: userId } });
  reply.clearCookie(SESSION_COOKIE, { path: "/" });
  return { ok: true };
});

app.post("/auth/password", { config: authLimit }, async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { currentPassword, newPassword } = passwordChangeSchema.parse(request.body);

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (user === null || !(await verifyPassword(user.passwordHash, currentPassword))) {
    // Proving you know the current password is what stops a borrowed session or
    // an unlocked laptop from locking the real owner out of their account.
    return reply.code(403).send({ error: "That current password is incorrect." });
  }

  const token = request.cookies[SESSION_COOKIE];
  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await hashPassword(newPassword) },
    }),
    // Changing a password should end sessions elsewhere -- that is the whole
    // point of changing it after a device is lost. The current one is kept so
    // the person doing it is not signed out of the tab they are using.
    prisma.session.deleteMany({
      where: { userId, ...(token === undefined ? {} : { NOT: { tokenHash: hashToken(token) } }) },
    }),
  ]);

  return { ok: true };
});

// ---- Profile ---------------------------------------------------------------

app.get("/profile", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const profile = await prisma.profile.findUnique({
    where: { userId },
    select: {
      sex: true,
      birthDate: true,
      heightCm: true,
      unitSystem: true,
      avatar: true,
      femaleStage: true,
      theme: true,
    },
  });
  return profile;
});

app.put("/profile", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const data = profileSchema.parse(request.body);
  await prisma.profile.upsert({
    where: { userId },
    create: { userId, ...profileData(data) },
    update: profileData(data),
  });
  return data;
});

// ---- Spotify ---------------------------------------------------------------
//
// The refresh token never leaves the server; devices get short-lived access
// tokens and call Spotify's player API with them directly.

const spotifyLimit = { rateLimit: { max: 20, timeWindow: "1 minute" } };

app.post("/spotify/connect", { config: spotifyLimit }, async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const sign = spotifyConnectSchema.parse(request.body);
  try {
    return await connectSpotify(prisma, fetch, userId, sign);
  } catch (error) {
    if (error instanceof SpotifyRefused) return reply.code(400).send({ error: "Spotify refused the sign-in. Try connecting again." });
    throw error;
  }
});

app.get("/spotify/token", { config: spotifyLimit }, async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  void reply.header("Cache-Control", "no-store");
  try {
    const token = await spotifyAccessToken(prisma, fetch, userId);
    if (token === null) return reply.code(404).send({ error: "Spotify isn't connected." });
    return token;
  } catch (error) {
    if (error instanceof SpotifyRefused) return reply.code(502).send({ error: "Spotify didn't respond. Try again in a moment." });
    throw error;
  }
});

app.delete("/spotify", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  await prisma.spotifyLink.deleteMany({ where: { userId } });
  return { ok: true };
});

// ---- Phases ----------------------------------------------------------------

const phaseFields = {
  id: true,
  name: true,
  goal: true,
  activityLevel: true,
  startedAt: true,
  endedAt: true,
} as const;

app.get("/phases", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  return prisma.phase.findMany({
    // Tombstones are invisible to every route but /sync.
    where: { userId, deletedAt: null },
    orderBy: { startedAt: "asc" },
    select: phaseFields,
  });
});

app.put("/phases/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const phase = phaseSchema.parse(request.body);

  // Look the id up globally first. Checking only "is it mine?" and creating
  // otherwise would hit a primary-key collision on someone else's row -- which
  // fails safe, but the resulting error distinguishes an id that exists from one
  // that does not, handing out an enumeration oracle. A row owned by anyone else
  // is reported exactly as a row that is not there.
  const existing = await prisma.phase.findUnique({ where: { id: phase.id } });
  if (existing !== null && existing.userId !== userId) {
    return reply.code(404).send({ error: "No such phase." });
  }

  if (existing === null) {
    await prisma.phase.create({ data: { ...withNulls(phaseSchema, phase), userId } });
  } else {
    // deletedAt: null revives a tombstoned row. Saving an id that was deleted
    // is an undelete, not a no-op on an invisible record.
    await prisma.phase.update({
      where: { id: phase.id },
      data: { ...withNulls(phaseSchema, phase), deletedAt: null },
    });
  }
  return phase;
});

app.delete("/phases/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { id } = request.params as { id: string };

  const [phases, entries] = await Promise.all([
    prisma.phase.findMany({ where: { userId, deletedAt: null }, orderBy: { startedAt: "asc" } }),
    prisma.entry.findMany({ where: { userId, deletedAt: null }, orderBy: { recordedAt: "asc" } }),
  ]);

  if (!phases.some((p) => p.id === id)) {
    // 404 rather than 403: a user should not be able to learn that someone
    // else's phase exists.
    return reply.code(404).send({ error: "No such phase." });
  }
  if (phases.length <= 1) {
    return reply.code(409).send({ error: "There has to be at least one phase." });
  }

  // Mirrors the rule the client enforces: an owned phase cannot be removed,
  // because its entries would silently re-home into a neighbouring phase.
  const sorted = [...phases].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const owns = entries.some((entry) => {
    let current = sorted[0];
    for (const p of sorted) if (p.startedAt <= entry.recordedAt) current = p;
    return current?.id === id;
  });
  if (owns) {
    return reply.code(409).send({ error: "That phase still has entries in it." });
  }

  await prisma.phase.update({ where: { id }, data: { deletedAt: new Date() } });
  return { ok: true };
});

// ---- Entries ---------------------------------------------------------------

const entryFields = {
  id: true,
  recordedAt: true,
  weightKg: true,
  neckCm: true,
  waistCm: true,
  hipCm: true,
  chestCm: true,
  shouldersCm: true,
  leftArmCm: true,
  rightArmCm: true,
  leftThighCm: true,
  rightThighCm: true,
  leftCalfCm: true,
  rightCalfCm: true,
  notes: true,
} as const;

app.get("/entries", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  return prisma.entry.findMany({
    where: { userId, deletedAt: null },
    orderBy: { recordedAt: "asc" },
    select: entryFields,
  });
});

app.put("/entries/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const entry = entrySchema.parse(request.body);

  // Same reasoning as PUT /phases/:id -- an id belonging to another user must be
  // indistinguishable from one that does not exist.
  const existing = await prisma.entry.findUnique({ where: { id: entry.id } });
  if (existing !== null && existing.userId !== userId) {
    return reply.code(404).send({ error: "No such entry." });
  }

  if (existing === null) {
    await prisma.entry.create({ data: { ...withNulls(entrySchema, entry), userId } });
  } else {
    await prisma.entry.update({
      where: { id: entry.id },
      data: { ...withNulls(entrySchema, entry), deletedAt: null },
    });
  }
  return entry;
});

app.delete("/entries/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { id } = request.params as { id: string };

  // updateMany scoped by userId: deleting someone else's entry matches nothing
  // rather than succeeding. A soft delete, so a device that was offline when
  // this happened learns about it on sync instead of pushing its copy back.
  const { count } = await prisma.entry.updateMany({
    where: { id, userId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  if (count === 0) return reply.code(404).send({ error: "No such entry." });
  return { ok: true };
});

// ---- Training --------------------------------------------------------------

const planFields = { id: true, name: true, notes: true, days: true, exercises: true } as const;

const workoutFields = {
  id: true,
  planId: true,
  name: true,
  performedAt: true,
  durationMin: true,
  notes: true,
  exercises: true,
} as const;

app.get("/plans", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  return prisma.trainingPlan.findMany({
    where: { userId, deletedAt: null },
    orderBy: { name: "asc" },
    select: planFields,
  });
});

app.put("/plans/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const plan = planSchema.parse(request.body);

  // Same ownership rule as PUT /phases/:id.
  const existing = await prisma.trainingPlan.findUnique({ where: { id: plan.id } });
  if (existing !== null && existing.userId !== userId) {
    return reply.code(404).send({ error: "No such plan." });
  }

  const data = withNulls(planSchema, plan);
  if (existing === null) await prisma.trainingPlan.create({ data: { ...data, userId } });
  else await prisma.trainingPlan.update({ where: { id: plan.id }, data: { ...data, deletedAt: null } });
  return plan;
});

app.delete("/plans/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { id } = request.params as { id: string };
  // Workouts started from the plan keep their own copy of it; nothing else goes.
  const { count } = await prisma.trainingPlan.updateMany({
    where: { id, userId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  if (count === 0) return reply.code(404).send({ error: "No such plan." });
  return { ok: true };
});

app.get("/workouts", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  return prisma.workout.findMany({
    where: { userId, deletedAt: null },
    // Same-day sessions in the order they were logged; the client relies on it.
    orderBy: [{ performedAt: "asc" }, { updatedAt: "asc" }],
    select: workoutFields,
  });
});

app.put("/workouts/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const workout = workoutSchema.parse(request.body);

  const existing = await prisma.workout.findUnique({ where: { id: workout.id } });
  if (existing !== null && existing.userId !== userId) {
    return reply.code(404).send({ error: "No such workout." });
  }

  const data = withNulls(workoutSchema, workout);
  if (existing === null) await prisma.workout.create({ data: { ...data, userId } });
  else await prisma.workout.update({ where: { id: workout.id }, data: { ...data, deletedAt: null } });
  return workout;
});

app.delete("/workouts/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { id } = request.params as { id: string };
  const { count } = await prisma.workout.updateMany({
    where: { id, userId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  if (count === 0) return reply.code(404).send({ error: "No such workout." });
  return { ok: true };
});

// ---- Nutrition -------------------------------------------------------------

const mealFields = {
  id: true,
  eatenOn: true,
  slot: true,
  name: true,
  photoId: true,
  notes: true,
  items: true,
} as const;

const savedMealFields = { id: true, name: true, items: true } as const;

const favoriteFoodFields = {
  id: true,
  source: true,
  code: true,
  name: true,
  brand: true,
  per100g: true,
  servingLabel: true,
  servingGrams: true,
} as const;

app.get("/meals", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  return prisma.meal.findMany({
    where: { userId, deletedAt: null },
    // Same-day meals in the order they were logged, like workouts.
    orderBy: [{ eatenOn: "asc" }, { updatedAt: "asc" }],
    select: mealFields,
  });
});

app.put("/meals/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const meal = mealSchema.parse(request.body);

  // Same ownership rule as PUT /phases/:id.
  const existing = await prisma.meal.findUnique({ where: { id: meal.id } });
  if (existing !== null && existing.userId !== userId) {
    return reply.code(404).send({ error: "No such meal." });
  }

  const data = withNulls(mealSchema, meal);
  if (existing === null) await prisma.meal.create({ data: { ...data, userId } });
  else await prisma.meal.update({ where: { id: meal.id }, data: { ...data, deletedAt: null } });
  return meal;
});

app.delete("/meals/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { id } = request.params as { id: string };
  const meal = await prisma.meal.findFirst({ where: { id, userId, deletedAt: null } });
  if (meal === null) return reply.code(404).send({ error: "No such meal." });
  await prisma.$transaction([
    prisma.meal.update({ where: { id }, data: { deletedAt: new Date() } }),
    // A photo belongs to its meal and nothing else; it goes with it.
    prisma.mealPhoto.deleteMany({ where: { id: meal.photoId ?? "", userId } }),
  ]);
  return { ok: true };
});

app.get("/saved-meals", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  return prisma.savedMeal.findMany({
    where: { userId, deletedAt: null },
    orderBy: { name: "asc" },
    select: savedMealFields,
  });
});

app.put("/saved-meals/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const meal = savedMealSchema.parse(request.body);
  const existing = await prisma.savedMeal.findUnique({ where: { id: meal.id } });
  if (existing !== null && existing.userId !== userId) {
    return reply.code(404).send({ error: "No such saved meal." });
  }
  const data = withNulls(savedMealSchema, meal);
  if (existing === null) await prisma.savedMeal.create({ data: { ...data, userId } });
  else await prisma.savedMeal.update({ where: { id: meal.id }, data: { ...data, deletedAt: null } });
  return meal;
});

app.delete("/saved-meals/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { id } = request.params as { id: string };
  const { count } = await prisma.savedMeal.updateMany({
    where: { id, userId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  if (count === 0) return reply.code(404).send({ error: "No such saved meal." });
  return { ok: true };
});

app.get("/favorite-foods", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  return prisma.favoriteFood.findMany({
    where: { userId, deletedAt: null },
    orderBy: { name: "asc" },
    select: favoriteFoodFields,
  });
});

app.put("/favorite-foods/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const food = favoriteFoodSchema.parse(request.body);
  const existing = await prisma.favoriteFood.findUnique({ where: { id: food.id } });
  if (existing !== null && existing.userId !== userId) {
    return reply.code(404).send({ error: "No such favourite." });
  }
  const data = withNulls(favoriteFoodSchema, food);
  if (existing === null) await prisma.favoriteFood.create({ data: { ...data, userId } });
  else await prisma.favoriteFood.update({ where: { id: food.id }, data: { ...data, deletedAt: null } });
  return food;
});

app.delete("/favorite-foods/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { id } = request.params as { id: string };
  const { count } = await prisma.favoriteFood.updateMany({
    where: { id, userId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  if (count === 0) return reply.code(404).send({ error: "No such favourite." });
  return { ok: true };
});

// ---- Drinks ----------------------------------------------------------------

const drinkFields = {
  id: true,
  name: true,
  brand: true,
  code: true,
  servingMl: true,
  per100ml: true,
  caffeineMgPer100ml: true,
} as const;

const drinkLogFields = {
  id: true,
  drunkOn: true,
  drinkId: true,
  name: true,
  ml: true,
  per100ml: true,
  caffeineMgPer100ml: true,
} as const;

app.get("/drinks", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  return prisma.drink.findMany({
    where: { userId, deletedAt: null },
    orderBy: { name: "asc" },
    select: drinkFields,
  });
});

app.put("/drinks/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const drink = drinkSchema.parse(request.body);
  const existing = await prisma.drink.findUnique({ where: { id: drink.id } });
  if (existing !== null && existing.userId !== userId) {
    return reply.code(404).send({ error: "No such drink." });
  }
  const data = withNulls(drinkSchema, drink);
  if (existing === null) await prisma.drink.create({ data: { ...data, userId } });
  else await prisma.drink.update({ where: { id: drink.id }, data: { ...data, deletedAt: null } });
  return drink;
});

app.delete("/drinks/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { id } = request.params as { id: string };
  const { count } = await prisma.drink.updateMany({
    where: { id, userId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  if (count === 0) return reply.code(404).send({ error: "No such drink." });
  return { ok: true };
});

app.get("/drink-logs", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  return prisma.drinkLog.findMany({
    where: { userId, deletedAt: null },
    orderBy: [{ drunkOn: "asc" }, { updatedAt: "asc" }],
    select: drinkLogFields,
  });
});

app.put("/drink-logs/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const log = drinkLogSchema.parse(request.body);
  const existing = await prisma.drinkLog.findUnique({ where: { id: log.id } });
  if (existing !== null && existing.userId !== userId) {
    return reply.code(404).send({ error: "No such drink." });
  }
  const data = withNulls(drinkLogSchema, log);
  if (existing === null) await prisma.drinkLog.create({ data: { ...data, userId } });
  else await prisma.drinkLog.update({ where: { id: log.id }, data: { ...data, deletedAt: null } });
  return log;
});

app.delete("/drink-logs/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { id } = request.params as { id: string };
  const { count } = await prisma.drinkLog.updateMany({
    where: { id, userId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  if (count === 0) return reply.code(404).send({ error: "No such drink." });
  return { ok: true };
});

// ---- Supplements -----------------------------------------------------------

const supplementFields = {
  id: true,
  name: true,
  brand: true,
  code: true,
  dose: true,
  startedOn: true,
  plan: true,
} as const;

const supplementLogFields = {
  id: true,
  takenOn: true,
  supplementId: true,
  entryId: true,
  name: true,
  takenAt: true,
} as const;

app.get("/supplements", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  return prisma.supplement.findMany({
    where: { userId, deletedAt: null },
    orderBy: { name: "asc" },
    select: supplementFields,
  });
});

app.put("/supplements/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const supplement = supplementSchema.parse(request.body);
  const existing = await prisma.supplement.findUnique({ where: { id: supplement.id } });
  if (existing !== null && existing.userId !== userId) {
    return reply.code(404).send({ error: "No such supplement." });
  }
  const data = withNulls(supplementSchema, supplement);
  if (existing === null) await prisma.supplement.create({ data: { ...data, userId } });
  else await prisma.supplement.update({ where: { id: supplement.id }, data: { ...data, deletedAt: null } });
  return supplement;
});

app.delete("/supplements/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { id } = request.params as { id: string };
  const { count } = await prisma.supplement.updateMany({
    where: { id, userId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  if (count === 0) return reply.code(404).send({ error: "No such supplement." });
  return { ok: true };
});

app.get("/supplement-logs", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  return prisma.supplementLog.findMany({
    where: { userId, deletedAt: null },
    orderBy: [{ takenOn: "asc" }, { updatedAt: "asc" }],
    select: supplementLogFields,
  });
});

app.put("/supplement-logs/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const log = supplementLogSchema.parse(request.body);
  const existing = await prisma.supplementLog.findUnique({ where: { id: log.id } });
  if (existing !== null && existing.userId !== userId) {
    return reply.code(404).send({ error: "No such supplement." });
  }
  const data = withNulls(supplementLogSchema, log);
  if (existing === null) await prisma.supplementLog.create({ data: { ...data, userId } });
  else await prisma.supplementLog.update({ where: { id: log.id }, data: { ...data, deletedAt: null } });
  return log;
});

app.delete("/supplement-logs/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { id } = request.params as { id: string };
  const { count } = await prisma.supplementLog.updateMany({
    where: { id, userId, deletedAt: null },
    data: { deletedAt: new Date() },
  });
  if (count === 0) return reply.code(404).send({ error: "No such supplement." });
  return { ok: true };
});

/*
 * Meal photos.
 *
 * Uploaded on their own rather than inside a meal, so a sync never carries
 * pictures and a meal can be logged offline while its photo waits. PUT is
 * idempotent on the client-chosen id: retrying an upload that did land is a
 * no-op rather than a duplicate.
 */
app.put("/photos/:id", { bodyLimit: 600_000 }, async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { id } = request.params as { id: string };
  if (!/^[0-9a-f-]{36}$/i.test(id)) return reply.code(400).send({ error: "Invalid photo id." });
  const { data } = mealPhotoSchema.parse(request.body);

  const existing = await prisma.mealPhoto.findUnique({ where: { id }, select: { userId: true } });
  if (existing !== null && existing.userId !== userId) {
    return reply.code(404).send({ error: "No such photo." });
  }
  if (existing === null) await prisma.mealPhoto.create({ data: { id, userId, data } });
  else await prisma.mealPhoto.update({ where: { id }, data: { data } });
  return { ok: true };
});

app.get("/photos/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { id } = request.params as { id: string };
  const photo = await prisma.mealPhoto.findFirst({ where: { id, userId }, select: { data: true } });
  if (photo === null) return reply.code(404).send({ error: "No such photo." });
  return photo;
});

app.delete("/photos/:id", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { id } = request.params as { id: string };
  await prisma.mealPhoto.deleteMany({ where: { id, userId } });
  return { ok: true };
});

/*
 * Packaged foods, via Open Food Facts -- see openFoodFacts.ts for why these go
 * through the server. Signed-in only, so this is not an open proxy, and limited
 * per caller because OFF's own limits apply to this server's single address.
 */
const foodLimit = { rateLimit: { max: 30, timeWindow: "1 minute" } };

function upstreamFailed(error: unknown, reply: FastifyReply) {
  if (error instanceof UpstreamError) {
    return reply.code(502).send({ error: "Open Food Facts isn't answering right now. Try again, or add it by hand." });
  }
  throw error;
}

app.get("/foods/product/:barcode", { config: foodLimit }, async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { barcode } = request.params as { barcode: string };
  if (!isBarcode(barcode)) return reply.code(400).send({ error: "That isn't a barcode." });
  try {
    const product = await productByBarcode(barcode);
    if (product === null) return reply.code(404).send({ error: "That product isn't in Open Food Facts yet." });
    return product;
  } catch (error) {
    return upstreamFailed(error, reply);
  }
});

app.get("/supplements/product/:barcode", { config: foodLimit }, async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { barcode } = request.params as { barcode: string };
  if (!isBarcode(barcode)) return reply.code(400).send({ error: "That isn't a barcode." });
  try {
    const product = await supplementByBarcode(barcode);
    if (product === null) return reply.code(404).send({ error: "That product isn't in Open Food Facts yet." });
    return product;
  } catch (error) {
    return upstreamFailed(error, reply);
  }
});

app.get("/supplements/search", { config: foodLimit }, async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { q } = request.query as { q?: string };
  if (q === undefined || q.trim().length < 2) return [];
  try {
    return await searchSupplements(q);
  } catch (error) {
    return upstreamFailed(error, reply);
  }
});

app.get("/foods/search", { config: foodLimit }, async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { q } = request.query as { q?: string };
  if (q === undefined || q.trim().length < 2) return [];
  try {
    return await searchProducts(q);
  } catch (error) {
    return upstreamFailed(error, reply);
  }
});

/*
 * The sync surface.
 *
 * Two routes rather than reusing the CRUD ones, for two reasons: a merge needs
 * to see tombstones, which every other read hides; and a device returning from
 * a week offline would otherwise issue one request per changed record. Both
 * directions move a whole snapshot in a single round trip.
 */
const syncEntryFields = { ...entryFields, updatedAt: true, deletedAt: true } as const;
const syncPhaseFields = { ...phaseFields, updatedAt: true, deletedAt: true } as const;
const syncPlanFields = { ...planFields, updatedAt: true, deletedAt: true } as const;
const syncWorkoutFields = { ...workoutFields, updatedAt: true, deletedAt: true } as const;
const syncMealFields = { ...mealFields, updatedAt: true, deletedAt: true } as const;
const syncSavedMealFields = { ...savedMealFields, updatedAt: true, deletedAt: true } as const;
const syncFavoriteFoodFields = { ...favoriteFoodFields, updatedAt: true, deletedAt: true } as const;
const syncDrinkFields = { ...drinkFields, updatedAt: true, deletedAt: true } as const;
const syncDrinkLogFields = { ...drinkLogFields, updatedAt: true, deletedAt: true } as const;
const syncSupplementFields = { ...supplementFields, updatedAt: true, deletedAt: true } as const;
const syncSupplementLogFields = { ...supplementLogFields, updatedAt: true, deletedAt: true } as const;

/** How many records of each kind the user has, deleted ones included. */
async function recordCounts(userId: string) {
  const where = { userId };
  const [phases, entries, plans, workouts, meals, savedMeals, favoriteFoods, drinks, drinkLogs, supplements, supplementLogs] =
    await Promise.all([
      prisma.phase.count({ where }),
      prisma.entry.count({ where }),
      prisma.trainingPlan.count({ where }),
      prisma.workout.count({ where }),
      prisma.meal.count({ where }),
      prisma.savedMeal.count({ where }),
      prisma.favoriteFood.count({ where }),
      prisma.drink.count({ where }),
      prisma.drinkLog.count({ where }),
      prisma.supplement.count({ where }),
      prisma.supplementLog.count({ where }),
    ]);
  return { phases, entries, plans, workouts, meals, savedMeals, favoriteFoods, drinks, drinkLogs, supplements, supplementLogs };
}

/**
 * The user's records, or with `since` only those changed after it (tombstones
 * included), plus how many of each the server holds so a device can tell when
 * its own copy has lost something the changes alone won't bring back.
 */
async function snapshot(userId: string, since?: Date, withCounts = false) {
  const changed = since === undefined ? { userId } : { userId, updatedAt: { gt: since } };
  const [profile, phases, entries, plans, workouts, meals, savedMeals, favoriteFoods, drinks, drinkLogs, supplements, supplementLogs] = await Promise.all([
    prisma.profile.findUnique({
      where: { userId },
      select: { sex: true, birthDate: true, heightCm: true, unitSystem: true, avatar: true, femaleStage: true, theme: true, updatedAt: true },
    }),
    prisma.phase.findMany({ where: changed, orderBy: { startedAt: "asc" }, select: syncPhaseFields }),
    prisma.entry.findMany({ where: changed, orderBy: { recordedAt: "asc" }, select: syncEntryFields }),
    prisma.trainingPlan.findMany({ where: changed, orderBy: { name: "asc" }, select: syncPlanFields }),
    prisma.workout.findMany({
      where: changed,
      orderBy: [{ performedAt: "asc" }, { updatedAt: "asc" }],
      select: syncWorkoutFields,
    }),
    prisma.meal.findMany({
      where: changed,
      orderBy: [{ eatenOn: "asc" }, { updatedAt: "asc" }],
      select: syncMealFields,
    }),
    prisma.savedMeal.findMany({ where: changed, orderBy: { name: "asc" }, select: syncSavedMealFields }),
    prisma.favoriteFood.findMany({ where: changed, orderBy: { name: "asc" }, select: syncFavoriteFoodFields }),
    prisma.drink.findMany({ where: changed, orderBy: { name: "asc" }, select: syncDrinkFields }),
    prisma.drinkLog.findMany({
      where: changed,
      orderBy: [{ drunkOn: "asc" }, { updatedAt: "asc" }],
      select: syncDrinkLogFields,
    }),
    prisma.supplement.findMany({ where: changed, orderBy: { name: "asc" }, select: syncSupplementFields }),
    prisma.supplementLog.findMany({
      where: changed,
      orderBy: [{ takenOn: "asc" }, { updatedAt: "asc" }],
      select: syncSupplementLogFields,
    }),
  ]);
  // Only a push reply needs them: the device checks its copy once its changes are in.
  const counts = since !== undefined && withCounts ? await recordCounts(userId) : undefined;
  return {
    // Left out when unchanged: null would read as "no profile at all".
    ...(since !== undefined && profile !== null && profile.updatedAt <= since ? {} : { profile }),
    phases,
    entries,
    plans,
    workouts,
    meals,
    savedMeals,
    favoriteFoods,
    drinks,
    drinkLogs,
    supplements,
    supplementLogs,
    serverTime: new Date().toISOString(),
    ...(since === undefined ? {} : { partial: true, ...(counts === undefined ? {} : { counts }) }),
  };
}

app.get("/sync", async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  const { since } = syncSinceSchema.parse(request.query);
  return snapshot(userId, since === undefined ? undefined : new Date(since));
});

// A device back from a long time offline pushes everything at once: past the
// default 1 MB body limit and 5 s transaction, it would fail on every retry.
// The larger allowance is paid for with a tight rate and one push per account
// at a time, so nobody can hold several long transactions open. The app only
// syncs on open and on pull-down.
// shortcut: the one-at-a-time guard is per process; move it to the database (an advisory lock) if the API ever runs more than one instance.
const syncing = new Set<string>();

app.post("/sync", { bodyLimit: 10_000_000, config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (request, reply) => {
  const userId = await requireUser(request, reply);
  if (userId === null) return;
  if (syncing.has(userId)) return reply.code(409).send({ error: "A sync is already running. Try again in a moment." });
  syncing.add(userId);
  try {
    return await pushSync(userId, request.body);
  } finally {
    syncing.delete(userId);
  }
});

async function pushSync(userId: string, body: unknown) {
  const push = syncPushSchema.parse(body);

  /*
   * One transaction for the whole push. A half-applied sync would leave the
   * device believing it had uploaded records the server never stored, and the
   * watermark it sets afterwards would stop it ever retrying them.
   */
  await prisma.$transaction(async (tx) => {
    if (push.profile !== undefined) {
      const data = profileData(push.profile);
      await tx.profile.upsert({ where: { userId }, create: { ...data, userId }, update: data });
    }

    for (const phase of push.phases) {
      const { deleted, ...fields } = phase;
      // Ownership is checked per record. An id belonging to someone else is
      // skipped silently rather than reported -- same reasoning as the 404s on
      // the CRUD routes, since a sync must not become an enumeration oracle.
      const existing = await tx.phase.findUnique({ where: { id: fields.id }, select: { userId: true } });
      if (existing !== null && existing.userId !== userId) continue;
      const data = { ...withNulls(phaseSchema, fields), deletedAt: deleted === true ? new Date() : null };
      if (existing === null) await tx.phase.create({ data: { ...data, userId } });
      else await tx.phase.update({ where: { id: fields.id }, data });
    }

    for (const entry of push.entries) {
      const { deleted, ...fields } = entry;
      const existing = await tx.entry.findUnique({ where: { id: fields.id }, select: { userId: true } });
      if (existing !== null && existing.userId !== userId) continue;
      const data = { ...withNulls(entrySchema, fields), deletedAt: deleted === true ? new Date() : null };
      if (existing === null) await tx.entry.create({ data: { ...data, userId } });
      else await tx.entry.update({ where: { id: fields.id }, data });
    }

    for (const plan of push.plans) {
      const { deleted, ...fields } = plan;
      const existing = await tx.trainingPlan.findUnique({ where: { id: fields.id }, select: { userId: true } });
      if (existing !== null && existing.userId !== userId) continue;
      const data = { ...withNulls(planSchema, fields), deletedAt: deleted === true ? new Date() : null };
      if (existing === null) await tx.trainingPlan.create({ data: { ...data, userId } });
      else await tx.trainingPlan.update({ where: { id: fields.id }, data });
    }

    for (const workout of push.workouts) {
      const { deleted, ...fields } = workout;
      const existing = await tx.workout.findUnique({ where: { id: fields.id }, select: { userId: true } });
      if (existing !== null && existing.userId !== userId) continue;
      const data = { ...withNulls(workoutSchema, fields), deletedAt: deleted === true ? new Date() : null };
      if (existing === null) await tx.workout.create({ data: { ...data, userId } });
      else await tx.workout.update({ where: { id: fields.id }, data });
    }

    for (const meal of push.meals) {
      const { deleted, ...fields } = meal;
      const existing = await tx.meal.findUnique({ where: { id: fields.id }, select: { userId: true } });
      if (existing !== null && existing.userId !== userId) continue;
      const data = { ...withNulls(mealSchema, fields), deletedAt: deleted === true ? new Date() : null };
      if (existing === null) await tx.meal.create({ data: { ...data, userId } });
      else await tx.meal.update({ where: { id: fields.id }, data });
      // A meal deleted offline takes its photo with it once the deletion lands.
      if (deleted === true && fields.photoId !== undefined) {
        await tx.mealPhoto.deleteMany({ where: { id: fields.photoId, userId } });
      }
    }

    for (const saved of push.savedMeals) {
      const { deleted, ...fields } = saved;
      const existing = await tx.savedMeal.findUnique({ where: { id: fields.id }, select: { userId: true } });
      if (existing !== null && existing.userId !== userId) continue;
      const data = { ...withNulls(savedMealSchema, fields), deletedAt: deleted === true ? new Date() : null };
      if (existing === null) await tx.savedMeal.create({ data: { ...data, userId } });
      else await tx.savedMeal.update({ where: { id: fields.id }, data });
    }

    for (const food of push.favoriteFoods) {
      const { deleted, ...fields } = food;
      const existing = await tx.favoriteFood.findUnique({ where: { id: fields.id }, select: { userId: true } });
      if (existing !== null && existing.userId !== userId) continue;
      const data = { ...withNulls(favoriteFoodSchema, fields), deletedAt: deleted === true ? new Date() : null };
      if (existing === null) await tx.favoriteFood.create({ data: { ...data, userId } });
      else await tx.favoriteFood.update({ where: { id: fields.id }, data });
    }

    for (const drink of push.drinks) {
      const { deleted, ...fields } = drink;
      const existing = await tx.drink.findUnique({ where: { id: fields.id }, select: { userId: true } });
      if (existing !== null && existing.userId !== userId) continue;
      const data = { ...withNulls(drinkSchema, fields), deletedAt: deleted === true ? new Date() : null };
      if (existing === null) await tx.drink.create({ data: { ...data, userId } });
      else await tx.drink.update({ where: { id: fields.id }, data });
    }

    for (const log of push.drinkLogs) {
      const { deleted, ...fields } = log;
      const existing = await tx.drinkLog.findUnique({ where: { id: fields.id }, select: { userId: true } });
      if (existing !== null && existing.userId !== userId) continue;
      const data = { ...withNulls(drinkLogSchema, fields), deletedAt: deleted === true ? new Date() : null };
      if (existing === null) await tx.drinkLog.create({ data: { ...data, userId } });
      else await tx.drinkLog.update({ where: { id: fields.id }, data });
    }

    for (const supplement of push.supplements) {
      const { deleted, ...fields } = supplement;
      const existing = await tx.supplement.findUnique({ where: { id: fields.id }, select: { userId: true } });
      if (existing !== null && existing.userId !== userId) continue;
      const data = { ...withNulls(supplementSchema, fields), deletedAt: deleted === true ? new Date() : null };
      if (existing === null) await tx.supplement.create({ data: { ...data, userId } });
      else await tx.supplement.update({ where: { id: fields.id }, data });
    }

    for (const log of push.supplementLogs) {
      const { deleted, ...fields } = log;
      const existing = await tx.supplementLog.findUnique({ where: { id: fields.id }, select: { userId: true } });
      if (existing !== null && existing.userId !== userId) continue;
      const data = { ...withNulls(supplementLogSchema, fields), deletedAt: deleted === true ? new Date() : null };
      if (existing === null) await tx.supplementLog.create({ data: { ...data, userId } });
      else await tx.supplementLog.update({ where: { id: fields.id }, data });
    }
  }, { maxWait: 10_000, timeout: 120_000 });

  // Return the result rather than an ack: the client needs the server's own
  // updatedAt stamps to set its watermark, and a second GET would race a write
  // from another device landing in between.
  return snapshot(userId, push.since === undefined ? undefined : new Date(push.since), true);
}

const port = Number(process.env["PORT"] ?? 3000);
await app.listen({ port, host: "0.0.0.0" });
