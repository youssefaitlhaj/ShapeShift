-- Enable RLS on every table, with no policies.
--
-- Supabase publishes a PostgREST API over the `public` schema, reachable by
-- anyone holding the project's anon key — a key that is public by design. With
-- RLS off, that API grants full read and write on these tables. Turning RLS on
-- with zero policies denies it everything.
--
-- This does not affect the app. Prisma connects as the role in DATABASE_URL,
-- which owns these tables, and a table owner bypasses RLS. Do not add FORCE ROW
-- LEVEL SECURITY: that would apply the (empty) policy set to the owner too, and
-- every Prisma query would come back empty.

ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Profile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Phase" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Entry" ENABLE ROW LEVEL SECURITY;
