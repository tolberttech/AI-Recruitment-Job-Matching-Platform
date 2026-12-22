import { confirmPayment } from "@/server/billing";
import { getGateway } from "@/server/payments";

export async function POST(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const gw = getGateway((await params).provider);
  if (!gw?.webhook) return new Response("Not found", { status: 404 });
  const reference = gw.webhook(await req.text(), req.headers);
  if (reference === null) return new Response("Invalid signature", { status: 401 });
  // The body only tells us where to look. Status and amount come from the gateway's API.
  // An error here returns 500, so the gateway delivers the event again.
  if (reference) await confirmPayment(reference);
  return Response.json({ received: true });
}
