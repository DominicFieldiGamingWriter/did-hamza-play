import "./globals.css";
import type { Metadata } from "next";
import Script from "next/script";
import JsonLd from "./components/json-ld";
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  getSiteUrl,
  OG_IMAGE_HEIGHT,
  OG_IMAGE_PATH,
  OG_IMAGE_WIDTH,
  PLAYER_NAME,
  SITE_NAME
} from "../lib/site";

const siteUrl = getSiteUrl();

const personJsonLd = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: PLAYER_NAME,
  alternateName: "Hamza Dewan Choudhury",
  jobTitle: "Footballer",
  birthDate: "1997-10-01",
  url: siteUrl
};

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  url: siteUrl,
  description: DEFAULT_DESCRIPTION
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: DEFAULT_TITLE,
    template: `%s | ${SITE_NAME}`
  },
  description: DEFAULT_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "en_GB",
    url: siteUrl,
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [
      {
        url: OG_IMAGE_PATH,
        width: OG_IMAGE_WIDTH,
        height: OG_IMAGE_HEIGHT,
        alt: "Did Hamza Play? Hamza Choudhury match tracker"
      }
    ]
  },
  twitter: {
    card: "summary_large_image",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [OG_IMAGE_PATH]
  },
  robots: { index: true, follow: true }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <JsonLd data={personJsonLd} />
        <JsonLd data={websiteJsonLd} />
        {children}

        <Script
          src="https://www.googletagmanager.com/gtag/js?id=G-8LPT86SVY1"
          strategy="afterInteractive"
        />

        <Script id="google-analytics" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){window.dataLayer.push(arguments);}
            gtag("js", new Date());
            gtag("config", "G-8LPT86SVY1");
          `}
        </Script>
      </body>
    </html>
  );
}
