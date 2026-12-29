import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import SeoShell from "../../components/seo-shell";
import JsonLd from "../../components/json-ld";
import { getPublishedMatchBySlug, getPublishedMatches, isHiddenClubFriendlySlug } from "../../../lib/match-archive";
import { formatMatchDate } from "../../../lib/match-record";
import { absoluteUrl, ogImages, PLAYER_NAME, SITE_NAME } from "../../../lib/site";
import styles from "../../seo.module.css";

export const revalidate = 60;
export const dynamicParams = true;

type PageProps = { params: Promise<{ slug: string }> };

export async function generateStaticParams() {
  try {
    const matches = await getPublishedMatches();
    return matches.map((match) => ({ slug: match.slug }));
  } catch {
    return [];
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  if (await isHiddenClubFriendlySlug(slug)) {
    permanentRedirect("/matches");
  }
  const match = await getPublishedMatchBySlug(slug);
  if (!match) {
    return { title: "Match not found", robots: { index: false, follow: false } };
  }
  const title = `Did Hamza play? ${match.played ? "Yes" : "No"} – ${match.homeName} vs ${match.awayName}`;
  const description = match.summary;
  return {
    title,
    description,
    alternates: { canonical: `/matches/${match.slug}` },
    openGraph: {
      title,
      description,
      url: `/matches/${match.slug}`,
      siteName: SITE_NAME,
      type: "article",
      images: ogImages(`${match.homeName} vs ${match.awayName}`)
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ogImages()
    }
  };
}

export default async function MatchPage({ params }: PageProps) {
  const { slug } = await params;
  if (await isHiddenClubFriendlySlug(slug)) {
    permanentRedirect("/matches");
  }
  const match = await getPublishedMatchBySlug(slug);
  if (!match) notFound();

  const score =
    match.homeScore !== null && match.awayScore !== null
      ? `${match.homeScore}–${match.awayScore}`
      : "vs";

  return (
    <SeoShell current="/matches">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "SportsEvent",
          name: `${match.homeName} vs ${match.awayName}`,
          startDate: match.kickoffAt,
          eventStatus: "https://schema.org/EventCompleted",
          sport: "Football",
          url: absoluteUrl(`/matches/${match.slug}`),
          description: match.summary,
          homeTeam: { "@type": "SportsTeam", name: match.homeName },
          awayTeam: { "@type": "SportsTeam", name: match.awayName },
          competitor: {
            "@type": "Person",
            name: PLAYER_NAME
          }
        }}
      />
      <article className={styles.panel}>
        <p className={styles.muted}>
          <Link href="/matches">All matches</Link>
          {match.competition ? ` · ${match.competition}` : ""}
          {` · ${formatMatchDate(match.kickoffAt)}`}
        </p>
        <h1>
          Did Hamza play? {match.played ? "Yes" : "No"}
        </h1>
        <p className={styles.lead}>{match.summary}</p>
        <div className={styles.scoreline}>
          <span>{match.homeName}</span>
          <strong className={styles.score}>{score}</strong>
          <span>{match.awayName}</span>
        </div>
        <div className={styles.statsGrid}>
          <div className={styles.stat}><span>PLAYED</span><strong>{match.played ? "Yes" : "No"}</strong></div>
          <div className={styles.stat}><span>STARTED</span><strong>{match.started ? "Yes" : "No"}</strong></div>
          <div className={styles.stat}><span>MINUTES</span><strong>{match.played ? (match.minutes ?? "minutes not available") : "—"}</strong></div>
          <div className={styles.stat}><span>GOALS</span><strong>{match.goals}</strong></div>
          <div className={styles.stat}><span>ASSISTS</span><strong>{match.assists}</strong></div>
          <div className={styles.stat}><span>CARDS</span><strong>{match.yellowCards + match.redCards || "—"}</strong></div>
        </div>
        <p className={styles.lead} style={{ marginTop: 18 }}>{match.appearanceSummary}</p>
        {match.matchGoals.length > 0 && (
          <>
            <h2>Goals</h2>
            <ul>
              {match.matchGoals.map((goal, index) => (
                <li key={`${goal.playerName}-${index}`}>
                  {goal.playerName}
                  {goal.ownGoal ? " (OG)" : ""}
                  {goal.minute !== null ? ` ${goal.minute}'` : ""}
                  {goal.assistName ? ` · assist ${goal.assistName}` : ""}
                </li>
              ))}
            </ul>
          </>
        )}
        {match.matchCards.filter((card) => card.cardType === "red").length > 0 && (
          <>
            <h2>Red cards</h2>
            <ul>
              {match.matchCards
                .filter((card) => card.cardType === "red")
                .map((card, index) => (
                  <li key={`${card.playerName}-${index}`}>
                    {card.playerName}
                    {card.minute !== null ? ` ${card.minute}'` : ""}
                  </li>
                ))}
            </ul>
          </>
        )}
      </article>
    </SeoShell>
  );
}
