import { handle } from "@/lib/pin-route";
import { login } from "@/lib/pin-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handle(req, (d, body, ip) => login(d, body, ip), { post: true });
}
