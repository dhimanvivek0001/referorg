/** The public address of the site, e.g. https://referorg.com (set NEXT_PUBLIC_SITE_URL on the live site). */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
