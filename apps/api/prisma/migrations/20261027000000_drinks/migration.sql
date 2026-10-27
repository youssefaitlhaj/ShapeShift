-- CreateTable
CREATE TABLE "Drink" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "brand" TEXT,
    "code" TEXT,
    "servingMl" DOUBLE PRECISION NOT NULL,
    "per100ml" JSONB NOT NULL,
    "caffeineMgPer100ml" DOUBLE PRECISION,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Drink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrinkLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "drunkOn" TEXT NOT NULL,
    "drinkId" TEXT,
    "name" TEXT NOT NULL,
    "ml" DOUBLE PRECISION NOT NULL,
    "per100ml" JSONB NOT NULL,
    "caffeineMgPer100ml" DOUBLE PRECISION,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "DrinkLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Drink_userId_idx" ON "Drink"("userId");

-- CreateIndex
CREATE INDEX "DrinkLog_userId_idx" ON "DrinkLog"("userId");

-- AddForeignKey
ALTER TABLE "Drink" ADD CONSTRAINT "Drink_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DrinkLog" ADD CONSTRAINT "DrinkLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Same posture as every other table: RLS on with no policies, so Supabase's
-- public API can reach none of it. See 20260902000000_enable_row_level_security.
ALTER TABLE "Drink" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DrinkLog" ENABLE ROW LEVEL SECURITY;
