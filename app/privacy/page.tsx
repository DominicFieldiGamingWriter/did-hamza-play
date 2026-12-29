import type { Metadata } from "next";
import SeoShell from "../components/seo-shell";
import { ogImages, SITE_NAME } from "../../lib/site";
import styles from "../seo.module.css";

export const revalidate = 60;

export const metadata: Metadata = {
  title: { absolute: "Privacy Policy | Did Hamza Play?" },
  description:
    "Privacy information for Did Hamza Play, including analytics, hosting and the football data used to publish Hamza Choudhury match pages.",
  alternates: { canonical: "/privacy" },
  openGraph: {
    title: "Privacy | Did Hamza Play",
    description: "How Did Hamza Play handles analytics and football data.",
    url: "/privacy",
    siteName: SITE_NAME,
    images: ogImages()
  },
  twitter: {
    card: "summary_large_image",
    images: ogImages()
  }
};

export default function PrivacyPage() {
  return (
    <SeoShell current="/privacy">
      <section className={`${styles.panel} ${styles.prose}`}>
        <h1>Privacy</h1>
        <p className={styles.lead}>
          This page explains what Did Hamza Play collects when you visit the site. The site does
          not offer user accounts.
        </p>
        <h2>Football data</h2>
        <p>
          Match and appearance information is collected from a football data provider and cached so
          the site can show whether Hamza Choudhury played. That data is about public sporting
          events, not about visitors.
        </p>
        <h2>Analytics</h2>
        <p>
          The site uses Google Analytics to understand aggregate traffic, such as which pages are
          visited. Google may set cookies or collect device and usage information under its own
          terms.
        </p>
        <h2>Hosting and logs</h2>
        <p>
          The site is hosted on Vercel. Like most websites, the host may process technical logs
          such as IP address, browser type and requested URL to deliver and protect the service.
        </p>
        <h2>Outbound links</h2>
        <p>
          Pages may link to third-party sites, including Facebook. Those services have their own
          privacy practices.
        </p>
        <h2>Contact</h2>
        <p>
          For privacy questions about this site, use the public Facebook page linked from the
          homepage.
        </p>
      </section>
    </SeoShell>
  );
}
