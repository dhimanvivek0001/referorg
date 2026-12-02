import type { Metadata } from "next";
import "./globals.css";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
const DESCRIPTION = "Get a job referral at the company you want. See who recruits for the role, who to contact first, and the best route in — free.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "ReferOrg — Job Referrals & Company Org Maps",
  description: DESCRIPTION,
  openGraph: { type: "website", siteName: "ReferOrg", title: "ReferOrg — Every company has a way in", description: DESCRIPTION, locale: "en_IN" },
  twitter: { card: "summary", title: "ReferOrg — Every company has a way in", description: DESCRIPTION },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Archivo:wght@600..900&family=Figtree:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
