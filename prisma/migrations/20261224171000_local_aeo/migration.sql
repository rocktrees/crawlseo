CREATE TABLE "AeoObservation" (
  "id" TEXT NOT NULL, "siteId" TEXT NOT NULL, "digest" TEXT NOT NULL,
  "observedAt" TIMESTAMP(3) NOT NULL, "surface" TEXT NOT NULL, "engine" TEXT NOT NULL,
  "market" TEXT NOT NULL, "prompt" TEXT NOT NULL, "mentioned" BOOLEAN,
  "urlsKnown" BOOLEAN NOT NULL, "urls" TEXT[], "fanoutsKnown" BOOLEAN NOT NULL,
  "fanouts" TEXT[], "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AeoObservation_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "CampaignEvent" (
  "id" TEXT NOT NULL, "siteId" TEXT NOT NULL, "digest" TEXT NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL, "title" TEXT NOT NULL, "details" TEXT NOT NULL,
  "url" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CampaignEvent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AeoObservation_siteId_digest_key" ON "AeoObservation"("siteId", "digest");
CREATE INDEX "AeoObservation_siteId_observedAt_idx" ON "AeoObservation"("siteId", "observedAt");
CREATE UNIQUE INDEX "CampaignEvent_siteId_digest_key" ON "CampaignEvent"("siteId", "digest");
CREATE INDEX "CampaignEvent_siteId_occurredAt_idx" ON "CampaignEvent"("siteId", "occurredAt");
ALTER TABLE "AeoObservation" ADD CONSTRAINT "AeoObservation_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CampaignEvent" ADD CONSTRAINT "CampaignEvent_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;
