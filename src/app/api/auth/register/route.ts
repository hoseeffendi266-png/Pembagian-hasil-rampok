import { handle } from "@/lib/pin-route";
import { register } from "@/lib/pin-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handle(req, (d, body, ip) => register(d, body, ip), { post: true });
}
