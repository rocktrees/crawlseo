import { redirect } from "next/navigation";
import { getViewer } from "@/lib/collaboration/viewer";

export default async function Home() {
  const session = await getViewer();
  redirect(session ? "/sites" : "/login");
}
