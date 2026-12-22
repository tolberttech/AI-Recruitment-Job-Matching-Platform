import type { Prisma } from "@/generated/prisma/client";
import { db, type Tx } from "./db";

export async function audit(actor: { id: string; email: string } | null, action: string, target = "", detail?: Prisma.InputJsonValue, tx: Tx = db) {
  await tx.auditLog.create({ data: { actorId: actor?.id, actor: actor?.email ?? "system", action, target, detail } });
}
