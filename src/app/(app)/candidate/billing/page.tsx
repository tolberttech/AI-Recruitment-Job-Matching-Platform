import { BillingView } from "@/components/billing-view";
import { requireCandidate } from "@/server/guard";
export const metadata = { title: "Plan and billing" };
export default async function Page() { const { user } = await requireCandidate(); return <BillingView subject={{ userId: user.id }} audience="CANDIDATE" countryCode={user.countryCode} canPay />; }
