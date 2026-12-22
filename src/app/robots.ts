import { appUrl } from "@/server/env";
export default function robots() { return { rules: { userAgent: "*", allow: "/", disallow: ["/candidate", "/employer", "/admin", "/api", "/invite", "/settings"] }, sitemap: `${appUrl()}/sitemap.xml` }; }
