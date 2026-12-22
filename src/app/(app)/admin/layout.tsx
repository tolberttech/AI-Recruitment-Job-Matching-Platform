import { requireAdmin } from "@/server/guard";
export default async function Layout({ children }: { children: React.ReactNode }) { await requireAdmin(); return children; }
