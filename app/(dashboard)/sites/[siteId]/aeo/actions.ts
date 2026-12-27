"use server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { importSchema, toObservation, toCampaign, toAggregate } from "@/lib/aeo/evidence";

export type ImportState = { message: string; error: boolean };
export async function importAeo(siteId: string, _previous: ImportState, form: FormData): Promise<ImportState> {
  const userId = (await auth())?.user?.id;
  if (!userId) redirect("/login");
  const site = await db.site.findFirst({ where: { id: siteId, userId }, select: { id: true } });
  if (!site) return { message: "Site not found.", error: true };
  const raw = form.get("evidence");
  if (typeof raw !== "string" || raw.length > 250_000) return { message: "Enter JSON up to 250,000 characters.", error: true };
  let input: unknown;
  try { input = JSON.parse(raw); } catch { return { message: "Invalid JSON.", error: true }; }
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return { message: parsed.error.issues.map(i => `${i.path.join(".")}: ${i.message}`).slice(0,5).join("; "), error: true };
  const observations = parsed.data.observations.map(v => ({ siteId, ...toObservation(v) }));
  const campaigns = parsed.data.campaigns.map(v => ({ siteId, ...toCampaign(v) }));
  const aggregates = parsed.data.aggregates.map(v=>({siteId,...toAggregate(v)}));
  try {
    const [o,c,a] = await db.$transaction([
      db.aeoObservation.createMany({ data: observations, skipDuplicates: true }),
      db.campaignEvent.createMany({ data: campaigns, skipDuplicates: true }),
      db.aeoAggregate.createMany({data:aggregates,skipDuplicates:true})
    ]);
    revalidatePath(`/sites/${siteId}/aeo`);
    return { message: `Imported ${o.count} observations and ${c.count} campaign events. ${a.count} aggregate reports imported. Duplicate samples or exact reports were skipped.`, error: false };
  } catch { return { message: "Import failed. No records were saved.", error: true }; }
}
