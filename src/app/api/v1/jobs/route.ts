import { apiRoute } from "@/server/api";
import { db } from "@/server/db";

export const GET = apiRoute((orgId, page) => db.job.findMany({ where: { orgId }, ...page, orderBy: { createdAt: "desc" }, select: { id: true, title: true, slug: true, status: true, countryCode: true, city: true, workMode: true, employmentType: true, publishedAt: true, expiresAt: true, _count: { select: { applications: true } } } }));
