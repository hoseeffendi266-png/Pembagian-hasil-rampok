import { handle } from "@/lib/pin-route";
import { listUsers } from "@/lib/pin-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(req, (d) => listUsers(d), { post: false });
}
