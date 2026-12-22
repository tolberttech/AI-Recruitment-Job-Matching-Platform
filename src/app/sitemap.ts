import type { MetadataRoute } from "next";
import { db } from "@/server/db";
import { appUrl } from "@/server/env";
import { liveJob } from "@/server/matching";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const jobs = await db.job.findMany({ where: liveJob(), select: { slug: true, updatedAt: true }, take: 40_000 });
  return [...["", "/jobs", "/pricing", "/safety", "/privacy", "/terms"].map((p) => ({ url: appUrl() + p })), ...jobs.map((j) => ({ url: `${appUrl()}/jobs/${j.slug}`, lastModified: j.updatedAt }))];
}
