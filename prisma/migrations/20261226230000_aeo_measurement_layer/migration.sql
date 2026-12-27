-- Additive only. Historical web-search and answer observations are unchanged.
ALTER TABLE "AeoObservation"
  ADD COLUMN "recommended" BOOLEAN,
  ADD COLUMN "caseId" TEXT,
  ADD COLUMN "sampleId" TEXT,
  ADD COLUMN "sampleKey" TEXT,
  ADD COLUMN "model" TEXT,
  ADD COLUMN "competitors" JSONB,
  ADD COLUMN "evidenceUrl" TEXT;
CREATE UNIQUE INDEX "AeoObservation_siteId_sampleKey_key" ON "AeoObservation"("siteId", "sampleKey");

CREATE TABLE "AeoAggregate" (
  "id" TEXT NOT NULL,
  "siteId" TEXT NOT NULL,
  "digest" TEXT NOT NULL,
  "family" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "scope" TEXT NOT NULL,
  "periodStart" TEXT NOT NULL,
  "periodEnd" TEXT NOT NULL,
  "capturedAt" TIMESTAMP(3) NOT NULL,
  "provenance" TEXT NOT NULL,
  "evidenceUrl" TEXT,
  "metrics" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AeoAggregate_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AeoAggregate_period_check" CHECK ("periodStart" <= "periodEnd"),
  CONSTRAINT "AeoAggregate_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AeoAggregate_siteId_digest_key" ON "AeoAggregate"("siteId", "digest");
CREATE INDEX "AeoAggregate_siteId_family_capturedAt_idx" ON "AeoAggregate"("siteId", "family", "capturedAt");
