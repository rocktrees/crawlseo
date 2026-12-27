import { handlers, auth } from "@/lib/auth";
import { requestAccess } from "@/lib/collaboration/request";

export const runtime = "nodejs";

async function permitted(req: Request) {
  const access = await requestAccess();
  if (!access.enabled) return true;
  if (!access.identity || access.grant) return false;
  if (new URL(req.url).pathname.endsWith("/session")) return !!(await auth());
  return true;
}
export const GET: typeof handlers.GET = async (...args) => {
  if (!(await permitted(args[0]))) return new Response("Unauthorized", { status: 401 });
  return handlers.GET(...args);
};
export const POST: typeof handlers.POST = async (...args) => {
  if (!(await permitted(args[0]))) return new Response("Unauthorized", { status: 401 });
  return handlers.POST(...args);
};
