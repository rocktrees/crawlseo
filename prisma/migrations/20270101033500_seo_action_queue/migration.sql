CREATE TABLE "SeoAction" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "baseline" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'planned',
    "targetUrl" TEXT,
    "prUrl" TEXT,
    "evidenceUrl" TEXT,
    "notes" TEXT NOT NULL DEFAULT '',
    "deployedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "SeoAction_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SeoAction_siteId_key_key" ON "SeoAction"("siteId","key");
CREATE INDEX "SeoAction_siteId_updatedAt_idx" ON "SeoAction"("siteId","updatedAt");
ALTER TABLE "SeoAction" ADD CONSTRAINT "SeoAction_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
