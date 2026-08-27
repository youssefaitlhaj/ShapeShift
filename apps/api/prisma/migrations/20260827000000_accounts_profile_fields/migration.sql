-- Identity fields on the account.
ALTER TABLE "User" ADD COLUMN "username"  TEXT;
ALTER TABLE "User" ADD COLUMN "firstName" TEXT;
ALTER TABLE "User" ADD COLUMN "lastName"  TEXT;

-- Avatar, and height becomes optional: registration now captures sex and birth
-- date, so a profile exists before height has been asked for.
ALTER TABLE "Profile" ADD COLUMN "avatar" TEXT;
ALTER TABLE "Profile" ALTER COLUMN "heightCm" DROP NOT NULL;

-- Give accounts created before usernames existed one, derived from the email
-- local part. The row_number suffix keeps it unique when two emails share a
-- local part (alice@a.com and alice@b.com), which the index below would reject.
UPDATE "User" u
SET "username" = sub.uname
FROM (
  SELECT
    id,
    lower(split_part(email, '@', 1)) ||
      CASE
        WHEN row_number() OVER (
               PARTITION BY lower(split_part(email, '@', 1))
               ORDER BY "createdAt"
             ) > 1
        THEN row_number() OVER (
               PARTITION BY lower(split_part(email, '@', 1))
               ORDER BY "createdAt"
             )::text
        ELSE ''
      END AS uname
  FROM "User"
) sub
WHERE u.id = sub.id AND u."username" IS NULL;

CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
