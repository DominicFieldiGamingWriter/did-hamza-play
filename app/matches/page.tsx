import type { Metadata } from "next";
import Link from "next/link";
import SeoShell from "../components/seo-shell";
import JsonLd from "../components/json-ld";
import { getPublishedMatches } from "../../lib/match-archive";
import { formatMatchDate } from "../../lib/match-record";
import { absoluteUrl, DEFAULT_DESCRIPTION, ogImages, SITE_NAME } from "../../lib/site";
import styles from "../seo.module.css";

export const revalidate = 60;

export const metadata: Metadata = {
  title: { absolute: "Hamza Choudhury Matches & Results | Did Hamza Play?" },
  description:
    "Browse completed Hamza Choudhury matches. See whether he played, how many minutes he got, and the goals, assists and cards recorded for club and Bangladesh.",
  alternates: { canonical: "/matches" },
  openGraph: {
    title: "Hamza Choudhury match list",
    description: DEFAULT_DESCRIPTION,
    url: "/matches",
    siteName: SITE_NAME,
    images: ogImages()
  },
  twitter: {
    card: "summary_large_image",
    images: ogImages()
  }
};

export default async function MatchesPage() {
  const matches = await getPublishedMatches();

  return (
    <SeoShell current="/matches">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "CollectionPage",
          name: "Hamza Choudhury matches",
          url: absoluteUrl("/matches"),
          description: "Completed matches showing whether Hamza Choudhury played."
        }}
      />
      <section className={styles.panel}>
        <h1>Hamza Choudhury matches</h1>
        <p className={styles.lead}>
          Permanent pages for completed club and Bangladesh fixtures. Each page records whether
          Hamza played, his minutes, and any goals, assists or cards available from the match data.
        </p>
        {matches.length === 0 ? (
          <p className={styles.muted}>No completed matches with appearance data are available yet.</p>
        ) : (
          <ul className={styles.list}>
            {matches.map((match) => (
              <li key={match.slug}>
                <Link className={styles.cardLink} href={`/matches/${match.slug}`}>
                  <div className={styles.cardMeta}>
                    <span>{formatMatchDate(match.kickoffAt)}</span>
                    <span>{match.competition || (match.teamType === "national" ? "Bangladesh" : "Club")}</span>
                  </div>
                  <div className={styles.cardTitle}>
                    {match.homeName} {match.homeScore ?? "—"}–{match.awayScore ?? "—"} {match.awayName}
                  </div>
                  <div className={match.played ? styles.yes : styles.no}>
                    {match.appearanceSummary}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </SeoShell>
  );
}
