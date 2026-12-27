CREATE TABLE "CollaborationAudit" (
    "id" TEXT NOT NULL,
    "siteId" TEXT NOT NULL,
    "actorEmail" TEXT NOT NULL,
    "actorSubject" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CollaborationAudit_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CollaborationAudit_siteId_createdAt_idx" ON "CollaborationAudit"("siteId","createdAt");
ALTER TABLE "CollaborationAudit" ADD CONSTRAINT "CollaborationAudit_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
