import Image from "next/image";
import Link from "next/link";
import SelectionStatusCard from "./selection-status-card";
import ShareWidget from "./share-widget";
import styles from "./mockup/mockup.module.css";
import { groupUpcomingFixtures } from "../lib/upcoming-fixture-groups";
import { getEventPlayerRating, getLeagueById } from "../lib/bsd";
import type { Metadata } from "next";
import SiteNav from "./components/site-nav";
import seoStyles from "./seo.module.css";
import { CANONICAL_HOME_URL, DEFAULT_DESCRIPTION, getSiteUrl, OG_IMAGE_HEIGHT, OG_IMAGE_PATH, OG_IMAGE_WIDTH } from "../lib/site";
import { buildMatchRecord, formatMatchDate, isClubFriendlyMatch, matchScoreline } from "../lib/match-record";
import { getPublishedMatches } from "../lib/match-archive";

const ODDS_AFFILIATE_URL: string | null = "https://bw-prm.com/ipl-2026-lite/?p=%2Fregistration%2F&s1=didhamzaplay&s2=hamza-bet-button&id=3tra"; // Add Hamza's own affiliate URL here when available.

function MiniOddsLink({
  label,
  price,
  compact = false
}: {
  label: string;
  price: string;
  compact?: boolean;
}) {
  const content = compact
    ? <strong>{price}</strong>
    : (
        <>
          <span>{label}</span>
          <strong>{price}</strong>
        </>
      );

  if (!ODDS_AFFILIATE_URL) {
    return (
      <span
        className={styles.miniOddPending}
        aria-disabled="true"
        title="Affiliate link will be added when available"
      >
        {content}
      </span>
    );
  }

  return (
    <a
      className={styles.miniOddLink}
      href={ODDS_AFFILIATE_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Open betting link for ${label} odds`}
    >
      {content}
    </a>
  );
}

function OddsButton({ label, price }: { label: string; price: string }) {
  const content = (
    <>
      <span>{label}</span>
      <strong>{price}</strong>
    </>
  );

  if (!ODDS_AFFILIATE_URL) {
    return (
      <div
        className={`${styles.odd} ${styles.oddAffiliatePending}`}
        aria-disabled="true"
        title="Hamza's affiliate link will be added when available"
      >
        {content}
      </div>
    );
  }

  return (
    <a
      className={`${styles.odd} ${styles.oddAffiliateLink}`}
      href={ODDS_AFFILIATE_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Open betting link for ${label.toLowerCase()} odds`}
    >
      {content}
    </a>
  );
}


export const dynamic = "force-dynamic";
export const revalidate = 0;


import { unstable_cache } from "next/cache";
import { getSupabaseAdmin } from "../lib/supabase";
import { getEventOddsRows } from "../lib/bsd";
import { parseConsensusFootballOdds } from "../lib/football-odds";
import { isSameFixtureInstance, isSelectionForFixtureInstance } from "../lib/fixture-lifecycle";


const getCachedPlayerPage = unstable_cache(
  async () => {
    const { data, error } =
      await getSupabaseAdmin()
        .from("player_page")
        .select("*")
        .eq("id", 1)
        .maybeSingle();

    if (error) {
      throw error;
    }

    return data;
  },
  ["hamza-player-page"],
  {
    revalidate: 60,
    tags: ["hamza-player-page"]
  }
);

function dateValue(value: any): string | null {
  if (!value) return null;

  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "object") {
    return (
      value?.kickoff_at ??
      value?.kickoff ??
      value?.event_date ??
      value?.date ??
      value?.start_time ??
      value?.time?.kickoff_at ??
      null
    );
  }

  return null;
}

function rawTeamValue(
  fixture: any,
  side: "home" | "away"
) {
  return (
    fixture?.[side] ??
    fixture?.[`${side}_team`] ??
    fixture?.[`${side}Team`] ??
    fixture?.teams?.[side] ??
    fixture?.participants?.[side] ??
    null
  );
}

function teamName(
  fixture: any,
  side: "home" | "away"
): string {
  const team =
    rawTeamValue(
      fixture,
      side
    );

  const candidates = [
    typeof team === "string" ? team : null,
    team?.name,
    team?.team_name,
    team?.team?.name,
    fixture?.[`${side}_team_name`],
    fixture?.[`${side}_name`]
  ];

  for (const value of candidates) {
    if (
      typeof value === "string" &&
      value.trim()
    ) {
      return value.trim();
    }
  }

  return "Unknown";
}

function fixtureName(
  fixture: any
): string {
  return (
    `${teamName(
      fixture,
      "home"
    )} vs ${teamName(
      fixture,
      "away"
    )}`
  );
}

function scoreValue(
  fixture: any,
  side: "home" | "away"
) {
  return (
    fixture?.[`${side}_score`] ??
    fixture?.score?.[side] ??
    fixture?.scores?.[side] ??
    null
  );
}

function formatDate(
  value: any
): string {
  const date =
    dateValue(value);

  if (!date) return "";

  const parsed =
    new Date(date);

  if (
    Number.isNaN(
      parsed.getTime()
    )
  ) {
    return "";
  }

  return new Intl.DateTimeFormat(
    "en-GB",
    {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone:
        "Europe/London"
    }
  ).format(parsed);
}

function fixtureCompetitionName(fixture: any): string {
  const candidates = [
    fixture?.league?.name,
    fixture?.competition?.name,
    fixture?.tournament?.name,
    fixture?.league_name,
    fixture?.competition_name,
    fixture?.tournament_name,
    fixture?.league?.title,
    fixture?.competition?.title,
    fixture?.event?.league?.name,
    fixture?.event?.competition?.name,
    typeof fixture?.league === "string" ? fixture.league : null,
    typeof fixture?.competition === "string" ? fixture.competition : null
  ];
  const name = candidates.find(
    (value) => typeof value === "string" && value.trim().length > 0
  );
  return typeof name === "string" ? name.trim() : "";
}

function formatUKTime(
  value: any
): string {
  const date =
    dateValue(value);

  if (!date) return "";

  const parsed =
    new Date(date);

  if (
    Number.isNaN(
      parsed.getTime()
    )
  ) {
    return "";
  }

  return new Intl.DateTimeFormat(
    "en-GB",
    {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone:
        "Europe/London"
    }
  ).format(parsed);
}

function formatBangladeshTime(
  value: any
): string {
  const date =
    dateValue(value);

  if (!date) return "";

  const parsed =
    new Date(date);

  if (
    Number.isNaN(
      parsed.getTime()
    )
  ) {
    return "";
  }

  return new Intl.DateTimeFormat(
    "en-GB",
    {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone:
        "Asia/Dhaka"
    }
  ).format(parsed);
}

function fixtureTimes(
  fixture: any,
  className = "times"
) {
  const date =
    dateValue(fixture);

  if (!date) return null;

  return (
    <div className={className}>
      <span>
        {formatUKTime(
          fixture
        )}{" "}
        (UK Time)
      </span>

      <span>
        {formatBangladeshTime(
          fixture
        )}{" "}
        (BAN)
      </span>
    </div>
  );
}

function fixtureTimestamp(
  fixture: any
): number {
  const date =
    dateValue(fixture);

  if (!date) return 0;

  const timestamp =
    new Date(date).getTime();

  return Number.isNaN(
    timestamp
  )
    ? 0
    : timestamp;
}

function isFreshLiveFixture(
  fixture: any
): boolean {
  const timestamp =
    fixtureTimestamp(
      fixture
    );

  if (!timestamp) {
    return false;
  }

  const now =
    Date.now();

  const status =
    String(
      fixture?.status ??
        fixture?.time?.status ??
        ""
    )
      .trim()
      .toLowerCase()
      .replace(
        /[^a-z0-9]+/g,
        ""
      );

  const liveStatuses = new Set([
    "live",
    "inprogress",
    "inplay",
    "1sthalf",
    "halftime",
    "2ndhalf",
    "extratime",
    "penaltyshootout",
    "overtime"
  ]);

  if (
    !liveStatuses.has(
      status
    )
  ) {
    return false;
  }

  const maxAgeMs =
    6 * 60 * 60 * 1000;

  const maxFutureMs =
    2 * 60 * 60 * 1000;

  return (
    timestamp >=
      now - maxAgeMs &&
    timestamp <=
      now + maxFutureMs
  );
}

function sortUpcomingFixtures(
  fixtures: any[]
) {
  return [...fixtures]
    .filter(
      (fixture) =>
        fixtureTimestamp(
          fixture
        ) > 0
    )
    .sort(
      (a, b) =>
        fixtureTimestamp(a) -
        fixtureTimestamp(b)
    );
}

function getAppearance(
  fixture: any,
  status: any
) {
  return (
    fixture?.player_status
      ?.appearance ??
    status?.appearance ??
    null
  );
}

function surname(
  name: any
): string {
  if (
    typeof name !== "string" ||
    !name.trim()
  ) {
    return "Unknown";
  }

  const parts =
    name.trim().split(
      /\s+/
    );

  return (
    parts[
      parts.length - 1
    ]
  );
}

function formatMinute(
  minute: any
): string {
  const value =
    Number(minute);

  return Number.isFinite(
    value
  )
    ? `${value}'`
    : "";
}

function getIncidents(
  fixture: any
): any[] {
  return Array.isArray(
    fixture?.incidents
  )
    ? fixture.incidents
    : [];
}

function isOwnGoal(
  goal: any
): boolean {
  if (goal?.is_own_goal === true) {
    return true;
  }

  const values = [
    goal?.goal_type,
    goal?.goalType,
    goal?.goal?.type,
    goal?.goal?.goal_type,
    goal?.subtype,
    goal?.type_name
  ];

  return values.some(
    (value: any) =>
      String(
        value ??
        ""
      )
        .trim()
        .toLowerCase()
        .replace(
          /[-_ ]/g,
          ""
        )
        .includes("owngoal")
  );
}

function cleanScorerName(
  name: any
): string {
  if (
    typeof name !== "string" ||
    !name.trim()
  ) {
    return "Unknown";
  }

  const cleaned =
    name
      .replace(
        /\(\s*og\s*\)/gi,
        ""
      )
      .replace(
        /\s+/g,
        " "
      )
      .trim();

  return surname(
    cleaned
  );
}

function formatGoal(
  goal: any
): string {
  const scorer =
    cleanScorerName(
      goal?.player_name
    );

  const og =
    isOwnGoal(goal)
      ? " (OG)"
      : "";

  return `${scorer}${og} ${formatMinute(
    goal?.minute
  )}`;
}

function getMatchEvents(
  fixture: any
) {
  const incidents =
    getIncidents(
      fixture
    );

  const goals =
    incidents
      .filter(
        (incident) =>
          incident?.type ===
          "goal"
      )
      .sort(
        (a, b) =>
          Number(
            a?.minute ??
            9999
          ) -
          Number(
            b?.minute ??
            9999
          )
      );

  const assists =
    goals.filter(
      (goal) =>
        goal?.assist_name
    );

  const cards =
    incidents.filter(
      (incident) =>
        incident?.type ===
        "card"
    );

  const redCards =
    cards
      .filter(
        (card) => {
          const type =
            String(
              card?.card_type ??
              ""
            ).toLowerCase();

          return (
            type.includes(
              "red"
            ) ||
            type.includes(
              "second"
            )
          );
        }
      )
      .sort(
        (a, b) =>
          Number(
            a?.minute ??
            9999
          ) -
          Number(
            b?.minute ??
            9999
          )
      );

  return {
    goals,
    assists,
    redCards
  };
}

function numericPrice(value: any): number | null {
  const number = Number(value);

  return Number.isFinite(number) && number > 0
    ? number
    : null;
}

function formatOddsPrice(value: any): string {
  const price = numericPrice(value);

  return price !== null
    ? price.toFixed(2)
    : "—";
}

function hasComplete1X2(odds: any): boolean {
  return (
    numericPrice(odds?.home) !== null &&
    numericPrice(odds?.draw) !== null &&
    numericPrice(odds?.away) !== null
  );
}

function hasAnyBTTS(odds: any): boolean {
  return (
    numericPrice(odds?.yes) !== null ||
    numericPrice(odds?.no) !== null
  );
}

function hasAnyDrawNoBet(odds: any): boolean {
  return (
    numericPrice(odds?.home) !== null ||
    numericPrice(odds?.away) !== null
  );
}

function hasAnyOverUnder25(odds: any): boolean {
  return (
    numericPrice(odds?.over) !== null ||
    numericPrice(odds?.under) !== null
  );
}

function hasAnyAsianHandicap(odds: any): boolean {
  return (
    numericPrice(odds?.home) !== null ||
    numericPrice(odds?.away) !== null
  );
}

function formatAsianHandicapLabel(side: "home" | "away", odds: any): string {
  const homeLine = Number(odds?.line);
  if (!Number.isFinite(homeLine)) return side.toUpperCase();

  const sideLine = side === "home" ? homeLine : -homeLine;
  const amount = Number(Math.abs(sideLine).toFixed(2)).toString();
  const sign = sideLine > 0 ? "+" : sideLine < 0 ? "-" : "";
  return `${side.toUpperCase()} ${sign}${amount}`;
}

async function getConsensusMatchOdds(fixture: any) {
  const fixtureId = Number(fixture?.id ?? fixture?.event_id);

  if (!Number.isSafeInteger(fixtureId) || fixtureId <= 0) {
    return null;
  }

  try {
    // One cached all-markets request per fixture feeds both the next-match
    // card and the upcoming-fixtures data.
    const oddsPayload = await getEventOddsRows(fixtureId);
    if (!oddsPayload) return null;

    return {
      fixtureId,
      ...parseConsensusFootballOdds(oddsPayload)
    };
  } catch (error) {
    console.error("Consensus odds request failed:", error);
    return null;
  }
}

function appearanceSummary(
  appearance: any,
  latestStatus: any
): string {
  if (
    !latestStatus?.played
  ) {
    if (
      appearance?.summary ===
      "Not in the squad."
    ) {
      return "Not in the squad.";
    }

    if (
      appearance?.subbed_on_minute !==
        null &&
      appearance?.subbed_on_minute !==
        undefined
    ) {
      return "Didn't start. Sub in.";
    }

    return "Didn't start. Didn't come on.";
  }

  const started =
    appearance?.started ===
    true;

  const subbedOn =
    appearance
      ?.subbed_on_minute ??
    null;

  const subbedOff =
    appearance
      ?.subbed_off_minute ??
    null;

  const minutes =
    appearance?.minutes ??
    null;

  if (
    started &&
    subbedOff !== null
  ) {
    return (
      `Started. Sub out. Played ${
        minutes ??
        subbedOff
      } mins.`
    );
  }

  if (started) {
    return (
      minutes !== null
        ? `Started. Played ${minutes} mins.`
        : "Started. Played."
    );
  }

  if (
    subbedOn !== null
  ) {
    return (
      minutes !== null
        ? `Didn't start. Sub in. Played ${minutes} mins.`
        : "Didn't start. Sub in."
    );
  }

  return "Played.";
}


function buildHamzaFacebookShareUrl(
  siteUrl: string,
  fixture: any,
  status: any
): string {
  const appearance = getAppearance(fixture, status);
  const versionParts = [
    fixture?.id ?? fixture?.event_id ?? "latest",
    scoreValue(fixture, "home") ?? "na",
    scoreValue(fixture, "away") ?? "na",
    status?.played === true ? "played" : status?.played === false ? "did-not-play" : "unknown",
    appearance?.started === true ? "started" : "not-started",
    appearance?.minutes ?? "na",
    appearance?.subbed_on_minute ?? "na",
    appearance?.subbed_off_minute ?? "na"
  ];
  const version = versionParts
    .map((part) => String(part).trim().replace(/[^a-zA-Z0-9-]/g, ""))
    .join("-");

  const shareUrl = new URL("/", siteUrl);
  shareUrl.searchParams.set("share", version);
  return shareUrl.toString();
}

export async function generateMetadata(): Promise<Metadata> {
  let data: any = null;
  try {
    data = await getCachedPlayerPage();
  } catch (error) {
    console.error("Hamza social metadata lookup failed:", error);
  }

  const fixture = data?.last_fixture && !isClubFriendlyMatch(data.last_fixture) ? data.last_fixture : null;
  const latestStatus =
    fixture?.player_status ??
    data?.player_status?.latest_match ??
    null;
  const appearance = getAppearance(fixture, latestStatus);
  const played = latestStatus?.played === true;
  const home = fixture ? teamName(fixture, "home") : "";
  const away = fixture ? teamName(fixture, "away") : "";
  const homeScore = fixture ? scoreValue(fixture, "home") : null;
  const awayScore = fixture ? scoreValue(fixture, "away") : null;
  const hasScore =
    homeScore !== null &&
    homeScore !== undefined &&
    awayScore !== null &&
    awayScore !== undefined &&
    String(homeScore).trim() !== "" &&
    String(awayScore).trim() !== "";
  const score = hasScore ? `${homeScore}–${awayScore}` : "";
  const hasMatch = Boolean(fixture && home && away && home !== "Unknown" && away !== "Unknown");
  const summary = String(appearance?.summary ?? latestStatus?.summary ?? "");
  const notInSquad = /not in the squad/i.test(summary);
  const started = appearance?.started === true;
  const subbedOn = appearance?.subbed_on_minute;
  const subbedOff = appearance?.subbed_off_minute;
  const minutes = appearance?.minutes ?? subbedOff;

  const status = notInSquad
    ? "was not in the squad"
    : !played
      ? "was an unused substitute"
      : subbedOn !== null && subbedOn !== undefined
        ? "came on as a substitute"
        : started && subbedOff !== null && subbedOff !== undefined
          ? `started and was substituted off after ${minutes ?? "several"} minutes`
          : started
            ? "started"
            : "played";

  const match = hasMatch
    ? `${home} vs ${away}${score ? ` (${score})` : ""}`
    : "";
  const title = fixture
    ? `Did Hamza Choudhury play? ${played ? "Yes" : "No"}${match ? ` – ${match}` : ""}`
    : "Did Hamza Choudhury Play?";
  const description = fixture
    ? `Hamza Choudhury ${status}${match ? ` in ${match}` : ""}. See his appearance, minutes played, goals and assists on DidHamzaPlay.`
    : DEFAULT_DESCRIPTION;

  return {
    alternates: { canonical: "/" },
    title: { absolute: "Did Hamza Choudhury play?" },
    description,
    openGraph: {
      type: "website",
      siteName: "Did Hamza Play",
      url: CANONICAL_HOME_URL,
      title,
      description,
      locale: "en_GB",
      images: [{
        url: OG_IMAGE_PATH,
        width: OG_IMAGE_WIDTH,
        height: OG_IMAGE_HEIGHT,
        alt: "Did Hamza Play? Hamza Choudhury match tracker"
      }]
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [OG_IMAGE_PATH]
    }
  };
}


function isBangladeshFixture(fixture: any): boolean {
  const type = String(
    fixture?.tracked_team_type ??
      fixture?.team_type ??
      fixture?.fixture_type ??
      ""
  ).trim().toLowerCase();

  if (type === "national") return true;

  const names = [
    fixture?.tracked_team_name,
    fixture?.team_name,
    fixture?.home_name,
    fixture?.home_team_name,
    fixture?.home?.name,
    fixture?.away_name,
    fixture?.away_team_name,
    fixture?.away?.name
  ].map(value => String(value ?? "").trim().toLowerCase());

  return names.some(name =>
    name === "bangladesh" || name.startsWith("bangladesh ")
  );
}

export default async function Home() {
  let data: any = null;

  try {
    data = await getCachedPlayerPage();
  } catch (error) {
    console.error(
      "Player page data lookup failed:",
      error
    );
  }

  if (!data) {
    return (
      <main className={styles.root}>
        <div className={styles.shell}>
          <header className={styles.siteHeader}>
            <h1 className={styles.brandTitle}>DID <span>HAMZA</span> PLAY?</h1>
          </header>
          <div className={seoStyles.homeNavWrap}>
            <SiteNav current="/" />
          </div>
          <section className={styles.panel}>
            <h2>Data unavailable</h2>
            <p className={styles.sectionIntro}>Hamza's match information could not be loaded. Please try again shortly.</p>
          </section>
        </div>
      </main>
    );
  }

  const localLiveFixture = data.live_fixture ?? null;
  const localMonitorFixture = data.player_status?.post_match_refresh?.fixture ?? null;
  const nowForShared = Date.now();
  const nextStartedFixture = (Array.isArray(data.next_fixtures) ? data.next_fixtures : [])
    .filter((fixture: any) => fixture?.fixture_source !== "fotmob")
    .find((fixture: any) => {
      const id = Number(fixture?.id ?? fixture?.event_id);
      const kickoff = fixture?.time?.kickoff_at ?? fixture?.time?.start_time ??
        fixture?.kickoff_at ?? fixture?.kickoff ?? fixture?.event_date ?? fixture?.date ?? fixture?.start_time;
      const timestamp = typeof kickoff === "string" ? Date.parse(kickoff) : NaN;
      return Number.isSafeInteger(id) && id > 0 && Number.isFinite(timestamp) &&
        timestamp <= nowForShared + 2 * 60 * 60 * 1000 && timestamp >= nowForShared - 6 * 60 * 60 * 1000;
    });
  const sharedCandidate = localLiveFixture ?? localMonitorFixture ?? nextStartedFixture;
  const sharedCandidateId = Number(sharedCandidate?.id ?? sharedCandidate?.event_id);
  const sharedCandidateKickoff = sharedCandidate?.time?.kickoff_at ?? sharedCandidate?.time?.start_time ??
    sharedCandidate?.kickoff_at ?? sharedCandidate?.kickoff ?? sharedCandidate?.event_date ?? sharedCandidate?.date ?? sharedCandidate?.start_time;
  let sharedLiveSnapshot: any = null;
  let sharedLiveCheckedAt: string | null = null;
  if (Number.isSafeInteger(sharedCandidateId) && sharedCandidateId > 0 && typeof sharedCandidateKickoff === "string") {
    try {
      const { data: shared, error } = await getSupabaseAdmin().from("shared_live_fixtures")
        .select("lifecycle_state,snapshot,checked_at")
        .eq("fixture_id", sharedCandidateId)
        .eq("kickoff_at", new Date(sharedCandidateKickoff).toISOString())
        .maybeSingle();
      const sharedAge = shared?.checked_at ? Date.now() - Date.parse(shared.checked_at) : Infinity;
      if (!error && shared?.snapshot && sharedAge >= 0 && sharedAge <= 12 * 60 * 1000 &&
          ["live", "awaiting_final"].includes(shared.lifecycle_state)) {
        sharedLiveSnapshot = shared.snapshot;
        sharedLiveCheckedAt = shared.checked_at;
      }
    } catch (error) {
      console.error("Shared live fixture page read failed:", error);
    }
  }

  if (sharedLiveSnapshot) {
    data.live_fixture = {
      ...sharedLiveSnapshot,
      player_status: localLiveFixture?.player_status ?? localMonitorFixture?.player_status ?? null,
      targeted_checked_at: sharedLiveCheckedAt
    };
  } else if (sharedCandidate) {
    // The central record is authoritative. Never fall back to a stale site-local score.
    data.live_fixture = null;
  }

  const storedLiveFixture =
    data.live_fixture ??
    null;

  const postMatchRefreshState = data.player_status?.post_match_refresh ?? null;
  const storedLiveFixtureIsFresh = isFreshLiveFixture(storedLiveFixture);
  const monitoredLiveFixture = postMatchRefreshState?.active === true && postMatchRefreshState?.fixture &&
    isSameFixtureInstance(postMatchRefreshState.fixture, Number(postMatchRefreshState.fixture_id), postMatchRefreshState.kickoff_at)
    ? postMatchRefreshState.fixture : null;
  const liveFixture = sharedCandidate
    ? (sharedLiveSnapshot ? storedLiveFixture : null)
    : (storedLiveFixtureIsFresh ? storedLiveFixture : monitoredLiveFixture);
  const awaitingFullTimeResult = postMatchRefreshState?.active === true &&
    (postMatchRefreshState?.lifecycle_state === "awaiting_final" || !storedLiveFixtureIsFresh);

  const lastFixture =
    data.last_fixture && !isClubFriendlyMatch(data.last_fixture)
      ? data.last_fixture
      : null;

  const storedFixtures =
    Array.isArray(
      data.next_fixtures
    )
      ? data.next_fixtures
      : [];

  const nextFixtures =
    sortUpcomingFixtures(
      storedFixtures
    );

  const next =
    nextFixtures[0] ??
    null;

  const upcomingFixtures =
    next
      ? nextFixtures.slice(1)
      : nextFixtures;

  const fixtureLeagueIds = Array.from(new Set(
    upcomingFixtures
      .map((fixture: any) => Number(fixture?.league_id ?? fixture?.league?.id))
      .filter((id: number) => Number.isSafeInteger(id) && id > 0)
  ));
  const leagueDetails = await Promise.all(
    fixtureLeagueIds.map(async (id: number) => [id, await getLeagueById(id)] as const)
  );
  const competitionNamesByLeagueId = new Map<number, string>(
    leagueDetails
      .map(([id, league]) => [id, typeof league?.name === "string" ? league.name.trim() : ""] as const)
      .filter((entry) => entry[1].length > 0)
  );

  const latestStatus =
    lastFixture?.player_status ??
    data.player_status
      ?.latest_match ??
    null;

  const nextStatus =
    data.player_status
      ?.next_match ??
    null;

  const latestPlayed =
    latestStatus?.played ===
    true;

  const facebookShareUrl = buildHamzaFacebookShareUrl(
    getSiteUrl(),
    lastFixture,
    latestStatus
  );

  const appearance =
    getAppearance(
      lastFixture,
      latestStatus
    );

  const hamzaMatchRating =
    latestPlayed && Number(appearance?.minutes) >= 10
      ? await getEventPlayerRating(
          Number(lastFixture?.id ?? lastFixture?.event_id),
          Number(data.player_id)
        )
      : null;

  const events =
    getMatchEvents(
      lastFixture
    );

  const homeGoals = events.goals.filter(
    (goal: any) => goal?.is_home === true
  );

  const awayGoals = events.goals.filter(
    (goal: any) => goal?.is_home === false
  );

  const homeAssists = events.assists.filter(
    (goal: any) => goal?.is_home === true
  );

  const awayAssists = events.assists.filter(
    (goal: any) => goal?.is_home === false
  );
  const homeRedCards = events.redCards.filter(
    (card: any) => card?.is_home === true
  );
  const awayRedCards = events.redCards.filter(
    (card: any) => card?.is_home === false
  );
  const unassignedRedCards = events.redCards.filter(
    (card: any) => card?.is_home !== true && card?.is_home !== false
  );

  const hamzaPlayerId =
    Number(
      data.player_id
    );

  const hamzaScored =
    events.goals.some(
      (goal: any) =>
        Number(
          goal?.player_id
        ) === hamzaPlayerId &&
        !isOwnGoal(goal)
    );

  const hamzaAssisted =
    events.assists.some(
      (goal: any) =>
        Number(
          goal?.assist_id
        ) === hamzaPlayerId
    );

  const latestDate =
    dateValue(
      lastFixture
    );

  const latestHomeScore = scoreValue(lastFixture, "home");
  const latestAwayScore = scoreValue(lastFixture, "away");

  const nextDate =
    dateValue(next);

  const nextFixtureId = Number(next?.id ?? next?.event_id) || null;
  const nextKickoffMinutes = nextDate && Number.isFinite(Date.parse(nextDate))
    ? (Date.parse(nextDate) - Date.now()) / 60000
    : null;
  const selectionWindowActive = nextKickoffMinutes !== null &&
    nextKickoffMinutes <= 65 && nextKickoffMinutes >= -120;

  const fixtureGroups = groupUpcomingFixtures(
    upcomingFixtures,
    isBangladeshFixture,
    5
  );
  const clubUpcomingFixtures = fixtureGroups.club;
  const nationalUpcomingFixtures = fixtureGroups.national;
  const otherUpcomingFixtures = fixtureGroups.other;
  const listedUpcomingFixtures = [
    ...clubUpcomingFixtures,
    ...nationalUpcomingFixtures,
    ...otherUpcomingFixtures
  ];

  const fixturesForOdds = [
    ...(next ? [next] : []),
    ...listedUpcomingFixtures
  ];
  const fixtureOddsResults = await Promise.all(
    fixturesForOdds.map(async (fixture: any) => {
      const fixtureId = Number(fixture?.id ?? fixture?.event_id);
      return [
        fixtureId,
        fixtureId > 0 ? await getConsensusMatchOdds(fixture) : null
      ] as const;
    })
  );
  const fixtureOddsById = new Map<number, any>(
    fixtureOddsResults.filter(([fixtureId]) => fixtureId > 0)
  );
  const nextFixtureOdds = next
    ? fixtureOddsById.get(Number(next.id ?? next.event_id)) ?? null
    : null;

  const appearanceSummaryText =
    appearanceSummary(
      appearance,
      latestStatus
    );

  const liveStatus =
    liveFixture
      ?.player_status
      ?.status ??
    null;

  const liveFixtureId = Number(liveFixture?.id ?? liveFixture?.event_id);
  const liveFixtureKickoff = dateValue(liveFixture);
  const matchingLiveSelections = [
    data.player_status?.live_match,
    data.player_status?.next_match
  ].filter((selection: any) =>
    isSelectionForFixtureInstance(selection, liveFixtureId, liveFixtureKickoff)
  );
  const confirmedLiveSelection = matchingLiveSelections.find((selection: any) =>
    ["confirmed_start", "confirmed_bench", "confirmed_not_in_squad"].includes(
      String(selection?.status ?? selection?.type ?? "")
    )
  );
  const liveSelectionStatus = confirmedLiveSelection ?? matchingLiveSelections[0] ?? null;
  const liveSelectionType = String(liveSelectionStatus?.status ?? liveSelectionStatus?.type ?? "");
  const lineupFallbackStatus = liveSelectionType === "confirmed_start"
    ? "started"
    : ["confirmed_bench", "confirmed_not_in_squad"].includes(liveSelectionType)
      ? "not_playing"
      : "unknown";
  const liveFixtureCurrentStatus = String(liveFixture?.player_status?.current_status ?? "unknown");
  const liveCurrentStatus =
    liveFixtureCurrentStatus !== "unknown"
      ? liveFixtureCurrentStatus
      : lineupFallbackStatus;

  const liveCurrentStatusMinute =
    liveFixture
      ?.player_status
      ?.current_status_minute;

  const livePlayerStatusText = (() => {
    const messages: Record<string, string> = {
      started: "Hamza started the match and is still playing",
      subbed_on: "Hamza came on as a substitute",
      subbed_off: "Hamza was substituted off",
      sent_off: "Hamza was sent off",
      not_playing: "Hamza is not playing",
      unknown: "Hamza's playing status is unconfirmed"
    };
    const message = messages[liveCurrentStatus] ?? messages.unknown;
    return message + (
      typeof liveCurrentStatusMinute === "number" && Number.isFinite(liveCurrentStatusMinute)
        ? ` · ${liveCurrentStatusMinute}'`
        : ""
    );
  })();

  const liveDate =
    dateValue(
      liveFixture
    );

  const liveHomeScore =
    scoreValue(
      liveFixture,
      "home"
    );

  const liveAwayScore =
    scoreValue(
      liveFixture,
      "away"
    );

  const postMatchFixtureId = Number(postMatchRefreshState?.fixture_id ?? liveFixture?.id ?? liveFixture?.event_id) || null;
  const postMatchKickoff = postMatchRefreshState?.kickoff_at ?? dateValue(liveFixture);
  const postMatchRefreshActive = Boolean(postMatchFixtureId && postMatchKickoff && (liveFixture || postMatchRefreshState?.active === true));
  const showRecentMatch = Boolean(lastFixture);
  const latestMatchPage = lastFixture
    ? buildMatchRecord({
        fixture: lastFixture,
        playerId: hamzaPlayerId,
        playerName: String(data.player_name ?? "Hamza Choudhury"),
        incidents: Array.isArray(lastFixture?.incidents) ? lastFixture.incidents : []
      })
    : null;
  let recentFormMatches: Awaited<ReturnType<typeof getPublishedMatches>> = [];
  try {
    recentFormMatches = (await getPublishedMatches()).slice(0, 5);
  } catch (error) {
    console.error("Homepage recent form lookup failed:", error);
  }
  if (recentFormMatches.length === 0 && latestMatchPage) {
    recentFormMatches = [latestMatchPage];
  }
  const liveEvents = liveFixture
    ? getMatchEvents(liveFixture)
    : { goals: [], assists: [], redCards: [] };
  const liveMinute = Number(
    liveFixture?.current_minute ??
    liveFixture?.minute ??
    liveFixture?.time?.minute
  );
  const liveDetail = [
    formatDate(liveDate),
    Number.isFinite(liveMinute) && liveMinute > 0 ? `${liveMinute}'` : null,
    String(liveFixture?.status ?? liveFixture?.time?.status ?? "LIVE")
      .trim()
      .toUpperCase()
      .replace(/_/g, " ")
      .replace(/^HALFTIME$/, "HALF TIME")
      .replace(/^FULLTIME$/, "FULL TIME")
  ].filter(Boolean).join(" · ");
  const liveStatusTone =
    liveCurrentStatus === "sent_off"
      ? styles.statusRed
      : liveCurrentStatus === "subbed_off" || liveCurrentStatus === "not_playing"
        ? styles.statusAmber
        : styles.statusGreen;

  return (
    <main className={styles.root}>
      <div className={styles.shell}>
        <header className={styles.siteHeader}>
          <h1 className={styles.brandTitle}>DID <span>HAMZA</span> PLAY?</h1>
          <div className={styles.playerHeaderStatus}>
            <Image
              className={styles.playerImage}
              src={latestPlayed ? "/hamza-happy.png" : "/hamza-serious.png"}
              alt={latestPlayed ? "Happy Hamza Choudhury" : "Serious Hamza Choudhury"}
              width={126}
              height={126}
              preload
            />
            <div className={latestPlayed ? styles.answerPillYes : styles.answerPillNo}>
              {latestPlayed ? "YES" : "NO"}
            </div>
          </div>
        </header>

        <div className={styles.pageSections}>
          <div className={seoStyles.homeNavWrap}>
            <SiteNav current="/" />
          </div>
{liveFixture && (
            <section className={styles.livePanel}>
              <div className={styles.cardHeader}>
                <div>
                  <h2 className={styles.panelHeading}>Currently Playing</h2>
                  <div className={styles.cardDetail}>{liveDetail || "Live match updates"}</div>
                </div>
                <span className={awaitingFullTimeResult ? styles.awaitingFullTimeBadge : styles.liveBadge}>
                  {awaitingFullTimeResult ? "AWAITING FULL TIME" : "LIVE"}
                </span>
              </div>

              <div className={styles.scoreline + " " + styles.prominentTeams}>
                <div className={styles.team}>
                  
                  <strong>{teamName(liveFixture, "home")}</strong>
                </div>
                <strong className={styles.score}>
                  {liveHomeScore ?? "—"} – {liveAwayScore ?? "—"}
                </strong>
                <div className={styles.teamRight}>
                  <strong>{teamName(liveFixture, "away")}</strong>
                  
                </div>
              </div>

              <div className={styles.trackedPlayerRow}>
                <Image
                  className={styles.livePlayerMood}
                  src={liveCurrentStatus === "started" ? "/hamza-happy.png" : "/hamza-serious.png"}
                  alt={liveCurrentStatus === "started" ? "Happy Hamza" : "Disappointed Hamza"}
                  width={42}
                  height={42}
                />
                <span>{livePlayerStatusText}</span>
              </div>

              <div className={styles.eventList}>
                {liveEvents.goals.map((goal: any, index: number) => (
                  <div className={styles.eventRow} key={`goal-${index}`}>
                    <span>{formatMinute(goal.minute)}</span>
                    <strong>Goal · {goal.player_name || "Unknown player"}{goal.is_home === true ? ` · ${teamName(liveFixture, "home")}` : goal.is_home === false ? ` · ${teamName(liveFixture, "away")}` : ""}</strong>
                    <b>{goal.is_home === true ? "HOME" : goal.is_home === false ? "AWAY" : ""}</b>
                  </div>
                ))}
                {liveEvents.redCards.map((card: any, index: number) => (
                  <div className={styles.eventRow} key={`red-${index}`}>
                    <span>{formatMinute(card.minute)}</span>
                    <strong>Red card · {card.player_name || "Unknown player"}</strong>
                    <b>RED</b>
                  </div>
                ))}
                {liveEvents.goals.length === 0 && liveEvents.redCards.length === 0 && (
                  <div className={styles.eventRow}>
                    <span>—</span>
                    <strong>No goals or red cards recorded yet.</strong>
                    <b> </b>
                  </div>
                )}
              </div>
              <a
                className={styles.hamzaAffiliateLink}
                href="https://bw-prm.com/ipl-2026-lite/?p=%2Fregistration%2F&s1=didhamzaplay&s2=hamza-bet-button&id=3tra"
                target="_blank"
                rel="noopener noreferrer"
              >
                Bet on Hamza&apos;s current match
              </a>
            </section>
          )}

          {showRecentMatch && (
            <section className={styles.panel}>
              <div className={styles.cardHeader}>
                <div>
                  <h2 className={styles.panelHeading}>
                    {latestMatchPage ? (
                      <Link className={styles.inlineMatchLink} href={`/matches/${latestMatchPage.slug}`}>
                        Last Completed Match
                      </Link>
                    ) : (
                      "Last Completed Match"
                    )}
                  </h2>
                  <div className={styles.cardDetail}>
                    {latestDate ? formatDate(latestDate) : "Date unavailable"}
                  </div>
                </div>
              </div>
              {latestMatchPage ? (
                <Link
                  className={`${styles.scoreline} ${styles.prominentTeams} ${styles.inlineMatchLink}`}
                  href={`/matches/${latestMatchPage.slug}`}
                >
                  <div className={styles.team}>
                    <strong>{teamName(lastFixture, "home")}</strong>
                  </div>
                  <strong className={styles.score}>
                    {latestHomeScore ?? "—"} – {latestAwayScore ?? "—"}
                  </strong>
                  <div className={styles.teamRight}>
                    <strong>{teamName(lastFixture, "away")}</strong>
                  </div>
                </Link>
              ) : (
                <div className={styles.scoreline + " " + styles.prominentTeams}>
                  <div className={styles.team}>
                    <strong>{teamName(lastFixture, "home")}</strong>
                  </div>
                  <strong className={styles.score}>
                    {latestHomeScore ?? "—"} – {latestAwayScore ?? "—"}
                  </strong>
                  <div className={styles.teamRight}>
                    <strong>{teamName(lastFixture, "away")}</strong>
                  </div>
                </div>
              )}

              <div className={styles.matchDetails}>
                <div className={styles.matchDetailCard}>
                  <div className={styles.matchDetailHeading}>GOALSCORERS</div>
                  <div className={styles.matchDetailSide}>
                    <span>{teamName(lastFixture, "home")}</span>
                    <strong>{homeGoals.length > 0 ? homeGoals.map((goal: any) => formatGoal(goal)).join(" · ") : "—"}</strong>
                  </div>
                  <div className={styles.matchDetailSide}>
                    <span>{teamName(lastFixture, "away")}</span>
                    <strong>{awayGoals.length > 0 ? awayGoals.map((goal: any) => formatGoal(goal)).join(" · ") : "—"}</strong>
                  </div>
                </div>

                <div className={styles.matchDetailCard}>
                  <div className={styles.matchDetailHeading}>ASSISTS</div>
                  <div className={styles.matchDetailSide}>
                    <span>{teamName(lastFixture, "home")}</span>
                    <strong>{homeAssists.length > 0 ? homeAssists.map((goal: any) => `${surname(goal.assist_name)} ${formatMinute(goal.minute)}`).join(" · ") : "—"}</strong>
                  </div>
                  <div className={styles.matchDetailSide}>
                    <span>{teamName(lastFixture, "away")}</span>
                    <strong>{awayAssists.length > 0 ? awayAssists.map((goal: any) => `${surname(goal.assist_name)} ${formatMinute(goal.minute)}`).join(" · ") : "—"}</strong>
                  </div>
                </div>

                <div className={styles.matchDetailCard}>
                  <div className={styles.matchDetailHeading}>RED CARDS</div>
                  {homeRedCards.length + awayRedCards.length + unassignedRedCards.length > 0 ? (
                    <>
                      {homeRedCards.length > 0 && (
                        <div className={styles.matchDetailRedCardRow}>
                          <span>{teamName(lastFixture, "home")}</span>
                          <strong>{homeRedCards.map((card: any) => `${surname(card.player_name)} ${formatMinute(card.minute)}`).join(" · ")}</strong>
                        </div>
                      )}
                      {awayRedCards.length > 0 && (
                        <div className={styles.matchDetailRedCardRow}>
                          <span>{teamName(lastFixture, "away")}</span>
                          <strong>{awayRedCards.map((card: any) => `${surname(card.player_name)} ${formatMinute(card.minute)}`).join(" · ")}</strong>
                        </div>
                      )}
                      {unassignedRedCards.length > 0 && (
                        <div className={styles.matchDetailRedCardRow}>
                          <span>Team not identified</span>
                          <strong>{unassignedRedCards.map((card: any) => `${surname(card.player_name)} ${formatMinute(card.minute)}`).join(" · ")}</strong>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className={styles.matchDetailRedCardRow}>
                      <span>—</span>
                      <strong>None</strong>
                    </div>
                  )}
                </div>
              </div>

              <div className={styles.appearanceBlock}>
                <div className={styles.sectionTop}>
                  <h3>Hamza's last match summary</h3>
                </div>
                <div className={styles.appearanceGrid}>
                  <div>
                    <span>STARTED</span>
                    <strong>{appearance?.started === true ? "Yes" : "No"}</strong>
                  </div>
                  <div>
                    <span>MINUTES</span>
                    <strong>{appearance?.minutes ?? "—"}</strong>
                  </div>
                  <div>
                    <span>SUBBED OFF</span>
                    <strong>{appearance?.subbed_off_minute !== null && appearance?.subbed_off_minute !== undefined ? `${appearance.subbed_off_minute}'` : "—"}</strong>
                  </div>
                </div>
                <div className={styles.appearanceHighlights}>
                  <div>
                    <span>SCORED</span>
                    <strong>{hamzaScored ? "Yes" : "No"}</strong>
                  </div>
                  <div>
                    <span>ASSISTED</span>
                    <strong>{hamzaAssisted ? "Yes" : "No"}</strong>
                  </div>
                  <div>
                    <span>RATING</span>
                    <strong>{hamzaMatchRating !== null ? `${hamzaMatchRating.toFixed(1)}/10` : "—"}</strong>
                  </div>
                </div>
              </div>
            </section>
          )}

          {recentFormMatches.length > 0 && (
            <section className={styles.panel}>
              <div className={styles.sectionTop}>
                <h2>Recent form</h2>
              </div>
              <ul className={styles.recentFormList}>
                {recentFormMatches.map((match) => (
                  <li key={match.slug}>
                    <Link className={styles.recentFormItem} href={`/matches/${match.slug}`}>
                      <span className={styles.recentFormDate}>{formatMatchDate(match.kickoffAt)}</span>
                      <strong className={styles.recentFormScore}>{matchScoreline(match)}</strong>
                      <span className={match.played ? styles.recentFormYes : styles.recentFormNo}>
                        {match.appearanceSummary}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {showRecentMatch && (
            <ShareWidget
              homeTeam={teamName(lastFixture, "home")}
              awayTeam={teamName(lastFixture, "away")}
              homeScore={String(latestHomeScore ?? "—")}
              awayScore={String(latestAwayScore ?? "—")}
              appearance={{
                played: latestPlayed,
                started: appearance?.started === true,
                summary: appearance?.summary ?? latestStatus?.summary ?? null,
                minutes: appearance?.minutes ?? null,
                subbedOnMinute: appearance?.subbed_on_minute ?? null,
                subbedOffMinute: appearance?.subbed_off_minute ?? null
              }}
              siteUrl={getSiteUrl()}
              facebookShareUrl={facebookShareUrl}
            />
          )}

          {next && (
            <section className={styles.panel + " " + styles.nextMatchPanel}>
              <div className={styles.cardHeader}>
                <div>
                  <h2 className={styles.panelHeading}>Next Match</h2>
                  <div className={styles.cardDetail}>
                    {nextDate
                      ? `${formatDate(nextDate)} · ${formatUKTime(next)} UK · ${formatBangladeshTime(next)} Dhaka time`
                      : "Date and kick-off time to be confirmed"}
                  </div>
                </div>
              </div>

<div className={styles.scoreline + " " + styles.prominentTeams}>
                <div className={styles.team}>
                  
                  <strong>{teamName(next, "home")}</strong>
                </div>
                <strong className={styles.score}>VS</strong>
                <div className={styles.teamRight}>
                  <strong>{teamName(next, "away")}</strong>
                  
                </div>
              </div>

              {hasComplete1X2(nextFixtureOdds?.oneXTwo) && (
                <div className={styles.oddsWrap}>
                  <div className={styles.oddsGrid}>
                    <OddsButton label="HOME" price={formatOddsPrice(nextFixtureOdds?.oneXTwo?.home)} />
                    <OddsButton label="DRAW" price={formatOddsPrice(nextFixtureOdds?.oneXTwo?.draw)} />
                    <OddsButton label="AWAY" price={formatOddsPrice(nextFixtureOdds?.oneXTwo?.away)} />
                  </div>

                </div>
              )}

              <SelectionStatusCard
                key={`${nextFixtureId ?? "none"}-${nextDate ?? "none"}`}
                fixtureId={nextFixtureId}
                kickoff={nextDate}
                initialStatus={nextStatus}
                selectionWindowActive={selectionWindowActive}
                fixture={next}
                playerId={Number(data.player_id)}
                playerName={String(data.player_name ?? "Hamza Choudhury")}
              />

              {(hasAnyBTTS(nextFixtureOdds?.btts) || hasAnyAsianHandicap(nextFixtureOdds?.asianHandicap)) && (
                <div className={styles.nextMatchExtraOdds}>
                  {hasAnyBTTS(nextFixtureOdds?.btts) && (
                    <div className={styles.nextMatchExtraMarket}>
                      <div className={styles.oddsLabel}>BTTS</div>
                      <div className={styles.oddsGrid}>
                        {numericPrice(nextFixtureOdds?.btts?.yes) !== null && (
                          <OddsButton label="YES" price={formatOddsPrice(nextFixtureOdds?.btts?.yes)} />
                        )}
                        {numericPrice(nextFixtureOdds?.btts?.no) !== null && (
                          <OddsButton label="NO" price={formatOddsPrice(nextFixtureOdds?.btts?.no)} />
                        )}
                      </div>
                    </div>
                  )}


                  {hasAnyAsianHandicap(nextFixtureOdds?.asianHandicap) && (
                    <div className={styles.nextMatchExtraMarket}>
                      <div className={styles.oddsLabel}>ASIAN HANDICAP</div>
                      <div className={styles.oddsGrid}>
                        {numericPrice(nextFixtureOdds?.asianHandicap?.home) !== null && (
                          <OddsButton label={formatAsianHandicapLabel("home", nextFixtureOdds?.asianHandicap)} price={formatOddsPrice(nextFixtureOdds?.asianHandicap?.home)} />
                        )}
                        {numericPrice(nextFixtureOdds?.asianHandicap?.away) !== null && (
                          <OddsButton label={formatAsianHandicapLabel("away", nextFixtureOdds?.asianHandicap)} price={formatOddsPrice(nextFixtureOdds?.asianHandicap?.away)} />
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {(hasAnyOverUnder25(nextFixtureOdds?.overUnder25) || hasAnyDrawNoBet(nextFixtureOdds?.drawNoBet)) && (
                <div className={styles.nextMatchExtraOdds}>
                  {hasAnyOverUnder25(nextFixtureOdds?.overUnder25) && (
                    <div className={styles.nextMatchExtraMarket}>
                      <div className={styles.oddsLabel}>OVER/UNDER 2.5</div>
                      <div className={styles.oddsGrid}>
                        {numericPrice(nextFixtureOdds?.overUnder25?.over) !== null && (
                          <OddsButton label="OVER" price={formatOddsPrice(nextFixtureOdds?.overUnder25?.over)} />
                        )}
                        {numericPrice(nextFixtureOdds?.overUnder25?.under) !== null && (
                          <OddsButton label="UNDER" price={formatOddsPrice(nextFixtureOdds?.overUnder25?.under)} />
                        )}
                      </div>
                    </div>
                  )}


                  {hasAnyDrawNoBet(nextFixtureOdds?.drawNoBet) && (
                    <div className={styles.nextMatchExtraMarket}>
                      <div className={styles.oddsLabel}>DRAW NO BET</div>
                      <div className={styles.oddsGrid}>
                        {numericPrice(nextFixtureOdds?.drawNoBet?.home) !== null && (
                          <OddsButton label="HOME" price={formatOddsPrice(nextFixtureOdds?.drawNoBet?.home)} />
                        )}
                        {numericPrice(nextFixtureOdds?.drawNoBet?.away) !== null && (
                          <OddsButton label="AWAY" price={formatOddsPrice(nextFixtureOdds?.drawNoBet?.away)} />
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <a
                className={styles.hamzaAffiliateLink}
                href="https://bw-prm.com/ipl-2026-lite/?p=%2Fregistration%2F&s1=didhamzaplay&s2=hamza-bet-button&id=3tra"
                target="_blank"
                rel="noopener noreferrer"
              >
                Bet on Hamza&apos;s next match
              </a>
            </section>
          )}

          {!next && !liveFixture && (
            <section className={styles.panel}>
              <h2 className={styles.panelHeading}>Next Match</h2>
              <p className={styles.sectionIntro}>No upcoming fixture found.</p>
            </section>
          )}

          <section className={`${styles.panel} ${styles.upcomingFixturesPanel}`}>
            <div className={styles.sectionTop}>
              <h2>Upcoming matches</h2>
            </div>

            <div className={styles.fixtureGroup}>
              <div className={styles.groupTitle}><span className={styles.groupDot} /> CLUB FIXTURES</div>
              {clubUpcomingFixtures.length > 0 ? (
                clubUpcomingFixtures.map((fixture: any) => {
                  const date = dateValue(fixture);
                  const competition = fixtureCompetitionName(fixture) ||
                    competitionNamesByLeagueId.get(Number(fixture?.league_id ?? fixture?.league?.id)) ||
                    "";
                  const odds = fixtureOddsById.get(Number(fixture?.id ?? fixture?.event_id));
                  return (
                    <div className={`${styles.fixtureItem} ${
                      hasComplete1X2(odds?.oneXTwo) || hasAnyBTTS(odds?.btts)
                        ? styles.fixtureItemWithOdds
                        : ""
                    }`} key={fixture.id ?? fixture.event_id}>
                      <div className={styles.fixtureDate}>
                        <span className={styles.fixtureDateLabel}>{date ? formatDate(date) : ""}</span>
                        {date ? <span className={styles.fixtureKickoff}>{formatUKTime(fixture)} UK</span> : null}
                        {competition ? <span className={styles.fixtureCompetition}>{competition}</span> : null}
                      </div>
                      <div className={styles.fixtureTeams}>
                        <strong>{teamName(fixture, "home")}</strong>
                        <span>vs</span>
                        <strong>{teamName(fixture, "away")}</strong>
                        
                      </div>
                      {(hasComplete1X2(odds?.oneXTwo) || hasAnyBTTS(odds?.btts)) ? (
                        <div className={styles.miniOddsWrap}>
                          {hasComplete1X2(odds?.oneXTwo) ? (
                            <div className={styles.miniOdds}>
                              <span className={styles.miniOddsMarket}>1X2</span>
                              <MiniOddsLink compact label="1X2 home" price={formatOddsPrice(odds.oneXTwo.home)} />
                              <MiniOddsLink compact label="1X2 draw" price={formatOddsPrice(odds.oneXTwo.draw)} />
                              <MiniOddsLink compact label="1X2 away" price={formatOddsPrice(odds.oneXTwo.away)} />
                            </div>
                          ) : null}
                          {hasAnyBTTS(odds?.btts) ? (
                            <div className={styles.miniOdds}>
                              <span className={styles.miniOddsMarket}>BTTS</span>
                              {numericPrice(odds?.btts?.yes) !== null ? (
                                <>
                                  <span className={styles.miniOddsOutcomeYes}>Y</span>
                                  <MiniOddsLink compact label="BTTS Y" price={formatOddsPrice(odds.btts.yes)} />
                                </>
                              ) : null}
                              
                              {numericPrice(odds?.btts?.no) !== null ? (
                                <>
                                  <span className={styles.miniOddsOutcomeNo}>N</span>
                                  <MiniOddsLink compact label="BTTS N" price={formatOddsPrice(odds.btts.no)} />
                                </>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              ) : (
                <p className={styles.emptyFixtures}>No upcoming club fixtures scheduled.</p>
              )}
            </div>

            <div className={styles.fixtureGroup}>
              <div className={styles.groupTitle}><span className={styles.groupDotCountry} /> NATIONAL TEAM FIXTURES</div>
              {nationalUpcomingFixtures.length > 0 ? (
                nationalUpcomingFixtures.map((fixture: any) => {
                  const date = dateValue(fixture);
                  const competition = fixtureCompetitionName(fixture) ||
                    competitionNamesByLeagueId.get(Number(fixture?.league_id ?? fixture?.league?.id)) ||
                    "";
                  const odds = fixtureOddsById.get(Number(fixture?.id ?? fixture?.event_id));
                  return (
                    <div className={`${styles.fixtureItem} ${
                      hasComplete1X2(odds?.oneXTwo) || hasAnyBTTS(odds?.btts)
                        ? styles.fixtureItemWithOdds
                        : ""
                    }`} key={fixture.id ?? fixture.event_id}>
                      <div className={styles.fixtureDate}>
                        <span className={styles.fixtureDateLabel}>{date ? formatDate(date) : ""}</span>
                        {date ? <span className={styles.fixtureKickoff}>{formatBangladeshTime(fixture)} BAN</span> : null}
                        {competition ? <span className={styles.fixtureCompetition}>{competition}</span> : null}
                      </div>
                      <div className={styles.fixtureTeams}>
                        <strong>{teamName(fixture, "home")}</strong>
                        <span>vs</span>
                        <strong>{teamName(fixture, "away")}</strong>
                        
                      </div>
                      {(hasComplete1X2(odds?.oneXTwo) || hasAnyBTTS(odds?.btts)) ? (
                        <div className={styles.miniOddsWrap}>
                          {hasComplete1X2(odds?.oneXTwo) ? (
                            <div className={styles.miniOdds}>
                              <span className={styles.miniOddsMarket}>1X2</span>
                              <MiniOddsLink compact label="1X2 home" price={formatOddsPrice(odds.oneXTwo.home)} />
                              <MiniOddsLink compact label="1X2 draw" price={formatOddsPrice(odds.oneXTwo.draw)} />
                              <MiniOddsLink compact label="1X2 away" price={formatOddsPrice(odds.oneXTwo.away)} />
                            </div>
                          ) : null}
                          {hasAnyBTTS(odds?.btts) ? (
                            <div className={styles.miniOdds}>
                              <span className={styles.miniOddsMarket}>BTTS</span>
                              {numericPrice(odds?.btts?.yes) !== null ? (
                                <>
                                  <span className={styles.miniOddsOutcomeYes}>Y</span>
                                  <MiniOddsLink compact label="BTTS Y" price={formatOddsPrice(odds.btts.yes)} />
                                </>
                              ) : null}
                              
                              {numericPrice(odds?.btts?.no) !== null ? (
                                <>
                                  <span className={styles.miniOddsOutcomeNo}>N</span>
                                  <MiniOddsLink compact label="BTTS N" price={formatOddsPrice(odds.btts.no)} />
                                </>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })
              ) : (
                <p className={styles.emptyFixtures}>No upcoming national-team fixtures scheduled.</p>
              )}
            </div>

            {otherUpcomingFixtures.length > 0 && (
              <div className={styles.fixtureGroup}>
                <div className={styles.groupTitle}><span className={styles.groupDotCountry} /> OTHER FIXTURES</div>
                {otherUpcomingFixtures.map((fixture: any) => {
                  const date = dateValue(fixture);
                  const competition = fixtureCompetitionName(fixture) ||
                    competitionNamesByLeagueId.get(Number(fixture?.league_id ?? fixture?.league?.id)) ||
                    "";
                  const odds = fixtureOddsById.get(Number(fixture?.id ?? fixture?.event_id));
                  return (
                    <div className={`${styles.fixtureItem} ${
                      hasComplete1X2(odds?.oneXTwo) || hasAnyBTTS(odds?.btts)
                        ? styles.fixtureItemWithOdds
                        : ""
                    }`} key={fixture.id ?? fixture.event_id}>
                      <div className={styles.fixtureDate}>
                        <span className={styles.fixtureDateLabel}>{date ? formatDate(date) : ""}</span>
                      </div>
                      <div className={styles.fixtureTeams}>
                        <strong>{teamName(fixture, "home")}</strong>
                        <span>vs</span>
                        <strong>{teamName(fixture, "away")}</strong>
                      </div>
                      {(hasComplete1X2(odds?.oneXTwo) || hasAnyBTTS(odds?.btts)) ? (
                        <div className={styles.miniOddsWrap}>
                          {hasComplete1X2(odds?.oneXTwo) ? (
                            <div className={styles.miniOdds}>
                              <span className={styles.miniOddsMarket}>1X2</span>
                              <MiniOddsLink compact label="1X2 home" price={formatOddsPrice(odds.oneXTwo.home)} />
                              <MiniOddsLink compact label="1X2 draw" price={formatOddsPrice(odds.oneXTwo.draw)} />
                              <MiniOddsLink compact label="1X2 away" price={formatOddsPrice(odds.oneXTwo.away)} />
                            </div>
                          ) : null}
                          {hasAnyBTTS(odds?.btts) ? (
                            <div className={styles.miniOdds}>
                              <span className={styles.miniOddsMarket}>BTTS</span>
                              {numericPrice(odds?.btts?.yes) !== null ? (
                                <>
                                  <span className={styles.miniOddsOutcomeYes}>Y</span>
                                  <MiniOddsLink compact label="BTTS Y" price={formatOddsPrice(odds.btts.yes)} />
                                </>
                              ) : null}
                              
                              {numericPrice(odds?.btts?.no) !== null ? (
                                <>
                                  <span className={styles.miniOddsOutcomeNo}>N</span>
                                  <MiniOddsLink compact label="BTTS N" price={formatOddsPrice(odds.btts.no)} />
                                </>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}

          </section>

          <section className={styles.bioPanel}>
            <h2>About Hamza Choudhury</h2>
            <div className={styles.bioContent}>
              <Image className={styles.bioImage} src="/hamza-bio.jpg" alt="Hamza Choudhury" width={170} height={170} />
              <div className={styles.bioText}>
                <p>
              Hamza Dewan Choudhury is a professional footballer. Born in England to a Bangladeshi mother and a father from Grenada, he was raised in a traditional Bangladeshi Muslim household. His ancestral home is in Bahubal, Habiganj District, Sylhet.
            </p>
                <p>
              Born on 1 October 1997, Hamza began playing football at a very young age. He joined the Leicester City Academy at just seven years old, and by 2015, he had broken into the first-team squad. There, he attracted attention from several major European clubs.
            </p>
                <p>
              He made 123 league appearances for the Foxes and enjoyed successful loan spells at Burton Albion, Watford and Sheffield United. In 2026, he made his move to the Blades permanent, signing a one-year contract.
            </p>
                <p>
              Hamza was eligible to play for England and Grenada. In fact, he turned out for England’s under-21 side on no fewer than seven occasions. However, in August 2024, he obtained a Bangladeshi passport and switched his allegiance in December. Hamza then made his debut for the Tigers in March 2025, scoring his first goal in June of the same year in a 2–0 win over Bhutan.
            </p>
              </div>
            </div>
          </section>
          <footer className={`${styles.panel} ${styles.footer}`}>
            <div className={styles.footerLayout}>
              <div className={styles.footerCopy}>
                <div className={styles.footerFacebookRow}>
                  <a
                    className={styles.footerFacebookIcon}
                    href="https://www.facebook.com/profile.php?id=61596716102983"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Follow Did Hamza Play on Facebook"
                    title="Follow on Facebook"
                  >
                    <svg width="24" height="24" viewBox="0 0 448 512" aria-hidden="true" focusable="false">
                      <path fill="#1877F2" d="M400 32H48C21.5 32 0 53.5 0 80v352c0 26.5 21.5 48 48 48h137.3V327.7h-63V256h63v-54.6c0-62.1 37-96.5 93.7-96.5 27.1 0 55.5 4.8 55.5 4.8v61h-31.3c-30.8 0-40.4 19.1-40.4 38.7V256h68.8l-11 71.7h-57.8V480H400c26.5 0 48-21.5 48-48V80c0-26.5-21.5-48-48-48z"/>
                    </svg>
                  </a>
                  <a
                    className={styles.footerFacebookText}
                    href="https://www.facebook.com/profile.php?id=61596716102983"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Follow on Facebook
                  </a>
                </div>
              <div className={styles.footerBottom}>
              <p className={styles.footerResponsible}>
                <strong>
                  Do not attempt to bet unless gambling is legal in your jurisdiction and you are of legal age. Gamble responsibly.
                </strong>
              </p>
              <p className={styles.footerCopyright}>
                Copyright © {new Date().getFullYear()} Did Hamza Play. All rights reserved.
              </p>
            </div>
              </div>
            </div>

          </footer>
        </div>
      </div>
    </main>
  );
}
