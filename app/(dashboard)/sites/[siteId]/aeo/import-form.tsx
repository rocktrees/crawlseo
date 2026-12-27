"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { importAeo } from "./actions";

const examples = {
  answer:{observations:[{observedAt:"2026-12-26T18:00:00Z",surface:"public_ai_answer",engine:"ChatGPT Search",model:"Unknown",market:"US English",caseId:"example-01",sampleId:"2026-12-26-a",prompt:"Example buyer question",mentioned:null,recommended:null,urls:null,fanouts:null,competitors:[{brand:"Example competitor",mentioned:null,recommended:null}],evidenceUrl:null}]},
  platform:{aggregates:[{family:"business_hub_status",provider:"chatgpt_business_hub",captureMethod:"manual_authorized",subject:"Example business",scope:"US / verified profile",periodStart:"2026-12-26",periodEnd:"2026-12-26",capturedAt:"2026-12-26T18:00:00Z",provenance:"Example only: replace with owner-verified claim status",evidenceUrl:null,metrics:{claimStatus:"unknown",verificationStatus:"unknown",insightsAvailability:"unknown",businessType:"unknown"}}]},
  crawler:{aggregates:[{family:"crawler",provider:"cloudflare",subject:"OAI-SearchBot",scope:"example.org / public paths only / UTC",periodStart:"2026-12-25",periodEnd:"2026-12-25",capturedAt:"2026-12-26T18:00:00Z",provenance:"Example only: replace with Cloudflare report",evidenceUrl:null,metrics:{requests:null,successfulRequests:null,unsuccessfulRequests:null,classification:"unknown",sampling:"unknown"}}]},
  referral:{aggregates:[{family:"referral",provider:"posthog",subject:"ChatGPT",scope:"example.org / UTC",periodStart:"2026-12-19",periodEnd:"2026-12-25",capturedAt:"2026-12-26T18:00:00Z",provenance:"Example only: replace with existing analytics report",evidenceUrl:null,metrics:{sessions:null,signups:null,activations:null,attribution:"combined_deduplicated",conversionDefinition:null}}]},
};
export function ImportForm({ siteId, collaborator = false }: { siteId: string; collaborator?: boolean }) {
  const [state, action, pending] = useActionState(importAeo.bind(null,siteId), { message: "", error: false });
  return <form action={action} className="flex flex-col gap-3">
    <label htmlFor="evidence" className="text-small font-medium">Evidence JSON</label>
    <textarea id="evidence" name="evidence" required rows={8} maxLength={250000} className="w-full rounded-md border border-border bg-surface-panel p-3 font-data text-small"
      placeholder={JSON.stringify({observations:[],campaigns:[],aggregates:[]})}/>
    <p className="text-small text-muted-foreground">Use only actual aggregate reports or synthetic public answer evidence. Null means unavailable; zero and empty lists mean measured and none. No provider requests are made. {collaborator ? "Business Hub imports are restricted to the owner." : "Business Hub permits only owner-entered connection status here, not Insight Data."} Do not import personal information or private chats.</p>
    <details><summary className="font-medium text-small">Example import formats (not measured data)</summary>
      {Object.entries(examples).filter(([key]) => !collaborator || key !== "platform").map(([key,value])=><div key={key} className="mt-3"><p className="text-small font-medium capitalize">{key}</p><pre className="text-small whitespace-pre-wrap break-all rounded-md border border-border p-2">{JSON.stringify(value,null,2)}</pre></div>)}
    </details>
    <div><Button type="submit" disabled={pending}>{pending ? "Importing..." : "Import evidence"}</Button></div>
    {state.message && <p role="status" className={state.error ? "text-danger text-small" : "text-small"}>{state.message}</p>}
  </form>;
}
