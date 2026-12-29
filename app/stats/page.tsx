import type { Metadata } from "next";
import Link from "next/link";
import SeoShell from "../components/seo-shell";
import JsonLd from "../components/json-ld";
import { getPublishedMatches } from "../../lib/match-archive";
import { buildSeasonStats } from "../../lib/match-record";
import { absoluteUrl, ogImages, SITE_NAME } from "../../lib/site";
import styles from "../seo.module.css";

export const revalidate = 60;

export const metadata: Metadata = {
  title: { absolute: "Hamza Choudhury Stats & Minutes | Did Hamza Play?" },
  description:
    "Hamza Choudhury season stats from tracked matches: appearances, starts, minutes, goals, assists and cards for club and Bangladesh.",
  alternates: { canonical: "/stats" },
  openGraph: {
    title: "Hamza Choudhury season stats",
    description: "Appearances, minutes, goals and assists from tracked Hamza Choudhury matches.",
    url: "/stats",
    siteName: SITE_NAME,
    images: ogImages()
  },
  twitter: {
    card: "summary_large_image",
    images: ogImages()
  }
};

export default async function StatsPage() {
  const matches = await getPublishedMatches();
  const stats = buildSeasonStats(matches);

  return (
    <SeoShell current="/stats">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "WebPage",
          name: `Hamza Choudhury ${stats.seasonLabel} stats`,
          url: absoluteUrl("/stats")
        }}
      />
      <section className={styles.panel}>
        <h1>Hamza Choudhury {stats.seasonLabel} stats</h1>
        <p className={styles.lead}>
          Totals from completed matches stored on this site. These figures cover tracked fixtures
          with appearance data, not a full career record.
        </p>
        <div className={styles.statsGrid}>
          <div className={styles.stat}><span>MATCHES TRACKED</span><strong>{stats.matchesTracked}</strong></div>
          <div className={styles.stat}><span>APPEARANCES</span><strong>{stats.appearances}</strong></div>
          <div className={styles.stat}><span>STARTS</span><strong>{stats.starts}</strong></div>
          <div className={styles.stat}><span>MINUTES</span><strong>{stats.minutes}</strong></div>
          <div className={styles.stat}><span>GOALS</span><strong>{stats.goals}</strong></div>
          <div className={styles.stat}><span>ASSISTS</span><strong>{stats.assists}</strong></div>
          <div className={styles.stat}><span>YELLOW CARDS</span><strong>{stats.yellowCards}</strong></div>
          <div className={styles.stat}><span>RED CARDS</span><strong>{stats.redCards}</strong></div>
          <div className={styles.stat}><span>CLUB APPS</span><strong>{stats.clubAppearances}</strong></div>
          <div className={styles.stat}><span>BANGLADESH APPS</span><strong>{stats.nationalAppearances}</strong></div>
          <div className={styles.stat}><span>UNUSED BENCH</span><strong>{stats.unusedBench}</strong></div>
          <div className={styles.stat}><span>NOT IN SQUAD</span><strong>{stats.missedSquad}</strong></div>
        </div>
        <p className={styles.lead} style={{ marginTop: 18 }}>
          See the <Link href="/matches">match list</Link> for the games behind these totals.
        </p>
      </section>
    </SeoShell>
  );
}
