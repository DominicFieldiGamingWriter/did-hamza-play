"use client";

import styles from "./share-widget.module.css";

type Appearance = {
  played: boolean;
  started: boolean;
  summary?: string | null;
  minutes?: number | null;
  subbedOnMinute?: number | null;
  subbedOffMinute?: number | null;
};

type Props = {
  homeTeam: string;
  awayTeam: string;
  homeScore: string;
  awayScore: string;
  appearance: Appearance;
  siteUrl: string;
};

function appearancePhrase(appearance: Appearance) {
  const notInSquad = /not in the squad/i.test(appearance.summary ?? "");
  if (notInSquad) return "was not in the squad";
  if (appearance.subbedOnMinute !== null && appearance.subbedOnMinute !== undefined) {
    return "came on as a substitute";
  }
  if (!appearance.played) {
    return "was an unused substitute";
  }
  if (appearance.started && appearance.subbedOffMinute !== null && appearance.subbedOffMinute !== undefined) {
    const minutes = appearance.minutes ?? appearance.subbedOffMinute;
    return `started and was substituted off after ${minutes} minutes`;
  }
  if (appearance.started) return "started";
  return "played";
}

function trackShare(platform: "facebook" | "x") {
  if (typeof window === "undefined") return;
  const gtag = (window as typeof window & {
    gtag?: (command: string, action: string, params?: Record<string, unknown>) => void;
  }).gtag;
  gtag?.("event", "share_click", { platform, player: "Hamza Choudhury", language: "en" });
}

export default function ShareWidget({
  homeTeam,
  awayTeam,
  homeScore,
  awayScore,
  appearance,
  siteUrl
}: Props) {
  const playerName = "Hamza Choudhury";
  const status = appearancePhrase(appearance);
  const playedText = appearance.played ? "Yes" : "No";
  const score = homeScore !== "—" && awayScore !== "—"
    ? `${homeScore}–${awayScore}`
    : "score pending";

  const facebookText =
    `Did Hamza play? ${playedText}. ${playerName} ${status} in ${homeTeam} vs ${awayTeam} (${score}). See his appearance, minutes played, goals and assists on DidHamzaPlay: ${siteUrl}`;

  const xText =
    `Did Hamza play? ${playedText}. ${playerName} ${status} in ${homeTeam} vs ${awayTeam} (${score}). ${siteUrl}`;

  const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(siteUrl)}&quote=${encodeURIComponent(facebookText)}`;
  const xUrl = `https://x.com/intent/post?text=${encodeURIComponent(xText)}`;

  return (
    <section className={styles.section} aria-labelledby="hamza-share-title">
      <div className={styles.widget}>
        <div className={styles.header}>
          <h2 className={styles.title} id="hamza-share-title">
            Show your support for Hamza – share his latest match
          </h2>
        </div>
        <div className={styles.buttons}>
          <a
            className={styles.button}
            href={facebookUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Share this match on Facebook"
            onClick={() => trackShare("facebook")}
          >
            FACEBOOK
          </a>
          <a
            className={styles.button}
            href={xUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Share this match on X"
            onClick={() => trackShare("x")}
          >
            X (TWITTER)
          </a>
        </div>
      </div>
    </section>
  );
}
