import type { Metadata } from "next";
import Image from "next/image";
import SeoShell from "../components/seo-shell";
import JsonLd from "../components/json-ld";
import { absoluteUrl, ogImages, PLAYER_FULL_NAME, PLAYER_NAME, SITE_NAME } from "../../lib/site";
import styles from "../seo.module.css";

export const revalidate = 60;

export const metadata: Metadata = {
  title: { absolute: "About Hamza Choudhury | Did Hamza Play?" },
  description:
    "Did Hamza Play tracks whether Hamza Choudhury featured for club or Bangladesh, with minutes, starts and match stats. Background on the player and this site.",
  alternates: { canonical: "/about" },
  openGraph: {
    title: "About Did Hamza Play",
    description: "What this site tracks and a short background on Hamza Choudhury.",
    url: "/about",
    siteName: SITE_NAME,
    images: ogImages()
  },
  twitter: {
    card: "summary_large_image",
    images: ogImages()
  }
};

export default function AboutPage() {
  return (
    <SeoShell current="/about">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Person",
          name: PLAYER_NAME,
          alternateName: PLAYER_FULL_NAME,
          jobTitle: "Footballer",
          birthDate: "1997-10-01",
          url: absoluteUrl("/about")
        }}
      />
      <section className={`${styles.panel} ${styles.prose}`}>
        <h1>About Did Hamza Play</h1>
        <p className={styles.lead}>
          Did Hamza Play is an independent tracker for people asking whether Hamza Choudhury
          featured in the latest match, how long he played, and what he contributed.
        </p>
        <Image className={styles.bioImage} src="/hamza-bio.jpg" alt="Hamza Choudhury" width={170} height={170} />
        <h2>Hamza Choudhury</h2>
        <p>
          Hamza Dewan Choudhury is a professional footballer. Born in England on 1 October 1997 to a
          Bangladeshi mother and a father from Grenada, he was raised in a traditional Bangladeshi
          Muslim household. His ancestral home is in Bahubal, Habiganj District, Sylhet.
        </p>
        <p>
          He joined the Leicester City Academy at seven and broke into the first-team squad in 2015.
          He made 123 league appearances for Leicester, with loan spells at Burton Albion, Watford
          and Sheffield United, and later signed a one-year contract with Sheffield United.
        </p>
        <p>
          Hamza was eligible to play for England and Grenada and appeared for England under-21s. In
          2024 he obtained a Bangladeshi passport and switched allegiance. He debuted for Bangladesh
          in March 2025 and scored his first international goal in a 2–0 win over Bhutan.
        </p>
        <h2>What this site publishes</h2>
        <p>
          The homepage answers the latest “did Hamza play?” question. Completed matches are kept on
          permanent pages with opponent, date, competition, appearance, minutes, and goals, assists
          or cards when those details are available.
        </p>
      </section>
    </SeoShell>
  );
}
