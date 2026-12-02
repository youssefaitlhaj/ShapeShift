-- The theme follows the account across devices.
ALTER TABLE "Profile" ADD COLUMN "theme" TEXT;

-- CreateTable
CREATE TABLE "SpotifyLink" (
    "userId" TEXT NOT NULL,
    "refreshToken" TEXT NOT NULL,
    "accessToken" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SpotifyLink_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "SpotifyLink" ADD CONSTRAINT "SpotifyLink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Same as every other table: no PostgREST access (see enable_row_level_security).
ALTER TABLE "SpotifyLink" ENABLE ROW LEVEL SECURITY;
