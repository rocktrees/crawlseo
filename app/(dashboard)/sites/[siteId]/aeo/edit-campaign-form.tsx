"use client";

import { useActionState, useId } from "react";
import { Button } from "@/components/ui/button";
import { editCampaign } from "./actions";

export function EditCampaignForm({ siteId, eventId, title, details, url, occurredAt, expectedDigest }: {
  siteId: string;
  eventId: string;
  title: string;
  details: string;
  url: string | null;
  occurredAt: string;
  expectedDigest: string;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(editCampaign.bind(null, siteId, eventId), { message: "", error: false });
  const fieldClass = "w-full rounded-md border border-border bg-surface-panel p-2 text-small";
  return (
    <details className="mt-2">
      <summary className="cursor-pointer text-link text-small font-medium">Edit campaign event</summary>
      <form action={action} className="mt-3 flex flex-col gap-2">
        <input type="hidden" name="occurredAt" value={occurredAt} />
        <input type="hidden" name="expectedDigest" value={expectedDigest} />
        <label htmlFor={`${id}-title`} className="text-small font-medium">Title</label>
        <input id={`${id}-title`} name="title" required maxLength={200} defaultValue={title} className={fieldClass} />
        <label htmlFor={`${id}-details`} className="text-small font-medium">Details</label>
        <textarea id={`${id}-details`} name="details" required maxLength={2000} rows={4} defaultValue={details} className={fieldClass} />
        <label htmlFor={`${id}-url`} className="text-small font-medium">Evidence URL (optional)</label>
        <input id={`${id}-url`} name="url" type="url" maxLength={2048} defaultValue={url ?? ""} className={fieldClass} />
        <div><Button size="sm" type="submit" disabled={pending}>{pending ? "Saving..." : "Save campaign event"}</Button></div>
        {state.message && <p role="status" className={state.error ? "text-danger text-small" : "text-small"}>{state.message}</p>}
      </form>
    </details>
  );
}
