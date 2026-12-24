"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { importAeo } from "./actions";

export function ImportForm({ siteId }: { siteId: string }) {
  const [state, action, pending] = useActionState(importAeo.bind(null,siteId), { message: "", error: false });
  return <form action={action} className="flex flex-col gap-3">
    <label htmlFor="evidence" className="text-small font-medium">Evidence JSON</label>
    <textarea id="evidence" name="evidence" required rows={8} maxLength={250000} className="w-full rounded-md border border-border bg-surface-panel p-3 font-data text-small"
      placeholder={'{"observations":[{"observedAt":"2026-12-24T18:00:00Z","surface":"workspace_web_search","engine":"Workspace search","market":"US English","prompt":"Example buyer question","mentioned":null,"urls":["https://example.org/"],"fanouts":null}],"campaigns":[]}'}/>
    <p className="text-small text-muted-foreground">Import only your own synthetic checks or public answer evidence. Null means unavailable; an empty list means measured and none returned. No provider requests are made.</p>
    <div><Button type="submit" disabled={pending}>{pending ? "Importing..." : "Import evidence"}</Button></div>
    {state.message && <p role="status" className={state.error ? "text-danger text-small" : "text-small"}>{state.message}</p>}
  </form>;
}
