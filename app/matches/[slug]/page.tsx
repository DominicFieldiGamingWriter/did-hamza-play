import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import SeoShell from "../../components/seo-shell";
import JsonLd from "../../components/json-ld";
import { getPublishedMatchBySlug, getPublishedMatches, isHiddenClubFriendlySlug } from "../../../lib/match-archive";
import {
  formatMatchDate,
  matchPageHeading,
  matchScoreline,
  neighboringMatches,
  relatedMatches
} from "../../../lib/match-record";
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
    return { title: "Match not found", robots: { index: false } };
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
  const matches = await getPublishedMatches();
  const match = matches.find((item) => item.slug === slug) ?? await getPublishedMatchBySlug(slug);
  if (!match) notFound();

  const score =
    match.homeScore !== null && match.awayScore !== null
      ? `${match.homeScore}–${match.awayScore}`
      : "vs";
  const heading = matchPageHeading(match);
  const { previous, next } = neighboringMatches(matches, match.slug);
  const related = relatedMatches(matches, match, 3);
  const matchUrl = absoluteUrl(`/matches/${match.slug}`);

  return (
    <SeoShell current="/matches" footerCurrent={`/matches/${match.slug}`}>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "SportsEvent",
          name: `${match.homeName} vs ${match.awayName}`,
          startDate: match.kickoffAt,
          eventStatus: "https://schema.org/EventCompleted",
          sport: "Football",
          url: matchUrl,
          description: match.summary,
          homeTeam: { "@type": "SportsTeam", name: match.homeName },
          awayTeam: { "@type": "SportsTeam", name: match.awayName },
          competitor: {
            "@type": "Person",
            name: PLAYER_NAME
          }
        }}
      />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            {
              "@type": "ListItem",
              position: 1,
              name: "Home",
              item: absoluteUrl("/")
            },
            {
              "@type": "ListItem",
              position: 2,
              name: "Matches",
              item: absoluteUrl("/matches")
            },
            {
              "@type": "ListItem",
              position: 3,
              name: matchScoreline(match),
              item: matchUrl
            }
          ]
        }}
      />
      <article className={styles.panel}>
        <p className={styles.muted}>
          <Link href="/">Home</Link>
          {" · "}
          <Link href="/matches">Matches</Link>
          {match.competition ? ` · ${match.competition}` : ""}
          {` · ${formatMatchDate(match.kickoffAt)}`}
        </p>
        <h1>{heading}</h1>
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
        {(previous || next) && (
          <nav className={styles.matchPager} aria-label="Match pages">
            {previous ? (
              <Link href={`/matches/${previous.slug}`}>
                Previous match
                <span>{matchScoreline(previous)}</span>
              </Link>
            ) : (
              <span />
            )}
            {next ? (
              <Link href={`/matches/${next.slug}`}>
                Next match
                <span>{matchScoreline(next)}</span>
              </Link>
            ) : (
              <span />
            )}
          </nav>
        )}
        {related.length > 0 && (
          <div className={styles.relatedMatches}>
            <h2>Related matches</h2>
            <ul className={styles.list}>
              {related.map((item) => (
                <li key={item.slug}>
                  <Link className={styles.cardLink} href={`/matches/${item.slug}`}>
                    <div className={styles.cardMeta}>
                      <span>{formatMatchDate(item.kickoffAt)}</span>
                      <span>{item.competition || (item.teamType === "national" ? "Bangladesh" : "Club")}</span>
                    </div>
                    <div className={styles.cardTitle}>{matchScoreline(item)}</div>
                    <div className={item.played ? styles.yes : styles.no}>{item.appearanceSummary}</div>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </article>
    </SeoShell>
  );
}
