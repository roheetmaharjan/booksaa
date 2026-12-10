CREATE TABLE "BusinessActivationToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusinessActivationToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BusinessActivationToken_userId_key" ON "BusinessActivationToken"("userId");
CREATE UNIQUE INDEX "BusinessActivationToken_tokenHash_key" ON "BusinessActivationToken"("tokenHash");
CREATE INDEX "BusinessActivationToken_expiresAt_idx" ON "BusinessActivationToken"("expiresAt");

ALTER TABLE "BusinessActivationToken"
ADD CONSTRAINT "BusinessActivationToken_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "Users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
