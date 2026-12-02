import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

/** Search engines may read public pages only; signed-in areas and APIs are off limits. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/", "/jobs", "/map/", "/terms", "/privacy"],
      disallow: ["/api/", "/home", "/agents", "/referrals", "/referrer", "/tracker", "/decoder", "/profile", "/employer", "/auth/"] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
