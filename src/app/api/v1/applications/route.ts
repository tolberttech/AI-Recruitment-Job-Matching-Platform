import { apiRoute } from "@/server/api";
import { db } from "@/server/db";

export const GET = apiRoute((orgId, page, url) => db.application.findMany({ where: { withdrawnAt: null, job: { orgId, id: url.searchParams.get("job") ?? undefined } }, ...page, orderBy: { appliedAt: "desc" }, select: { id: true, jobId: true, appliedAt: true, hiredAt: true, source: true, stage: { select: { name: true, kind: true } }, profile: { select: { headline: true, user: { select: { name: true } } } } } }));
