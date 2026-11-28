"use client";

import { useState } from "react";
import Image from "next/image";
import styles from "./mockup.module.css";

type Phase = "before" | "started" | "during" | "finished";
type PlayerStatus = "started" | "subbed" | "sentOff";

const phases: { id: Phase; label: string }[] = [
  { id: "before", label: "Before kick-off" },
  { id: "started", label: "Match starts" },
  { id: "during", label: "During the match" },
  { id: "finished", label: "Full time" }
];

function Odds({ home, draw, away }: { home: string; draw: string; away: string }) {
  return (
    <div className={styles.oddsWrap}>
      <div className={styles.oddsLabel}>MATCH ODDS <span>1X2</span></div>
      <div className={styles.oddsGrid}>
        <div className={styles.odd}><span>HOME</span><strong>{home}</strong></div>
        <div className={styles.odd}><span>DRAW</span><strong>{draw}</strong></div>
        <div className={styles.odd}><span>AWAY</span><strong>{away}</strong></div>
      </div>
      <div className={styles.demoNote}>Illustrative prices for the design preview</div>
    </div>
  );
}

function Team({ name, code, right = false }: { name: string; code: string; right?: boolean }) {
  return (
    <div className={right ? styles.teamRight : styles.team}>
      <span className={styles.teamCrest}>{code}</span>
      <strong>{name}</strong>
    </div>
  );
}

function Scoreline({ home, away, score, homeCode, awayCode }: {
  home: string; away: string; score?: string; homeCode: string; awayCode: string;
}) {
  return (
    <div className={styles.scoreline}>
      <Team name={home} code={homeCode} />
      <strong className={styles.score}>{score ?? "VS"}</strong>
      <Team name={away} code={awayCode} right />
    </div>
  );
}

function CardHeader({ label, detail, badge, badgeType = "upcoming" }: {
  label: string; detail: string; badge: string; badgeType?: "upcoming" | "live" | "finished";
}) {
  return (
    <div className={styles.cardHeader}>
      <div>
        <div className={styles.kicker}>{label}</div>
        <div className={styles.cardDetail}>{detail}</div>
      </div>
      <span className={
        badgeType === "live" ? styles.liveBadge :
        badgeType === "finished" ? styles.finishedBadge : styles.upcomingBadge
      }>{badge}</span>
    </div>
  );
}

function StartingXI() {
  const names = [
    "Hamza Choudhury",
    "Player 02",
    "Player 03",
    "Player 04",
    "Player 05",
    "Player 06",
    "Player 07",
    "Player 08",
    "Player 09",
    "Player 10",
    "Player 11"
  ];
  return (
    <div className={styles.lineupBlock}>
      <div className={styles.sectionTop}>
        <div>
          <div className={styles.kicker}>TEAM LINE-UP</div>
          <h3>Starting XI confirmed</h3>
        </div>
        <span className={styles.confirmedBadge}>CONFIRMED</span>
      </div>
      <ol className={styles.playerList}>
        {names.map((name, index) => (
          <li key={name} className={index === 0 ? styles.trackedPlayer : ""}>
            <span className={styles.playerNumber}>{String(index + 1).padStart(2, "0")}</span>
            <strong>{name}</strong>
            {index === 0 && <span className={styles.playerTag}>STARTING XI</span>}
          </li>
        ))}
      </ol>
      <p className={styles.lineupNote}>Names only. No positional labels.</p>
    </div>
  );
}

function FixtureRow({ date, home, away, kind, odds }: {
  date: string; home: string; away: string; kind: string; odds?: [string, string, string];
}) {
  return (
    <div className={styles.fixtureItem}>
      <div className={styles.fixtureDate}>{date}</div>
      <div className={styles.fixtureTeams}>
        <strong>{home}</strong>
        <span>vs</span>
        <strong>{away}</strong>
        <span className={styles.fixtureKind}>{kind}</span>
      </div>
      {odds ? (
        <div className={styles.miniOdds}>
          <span>1</span><strong>{odds[0]}</strong>
          <span>X</span><strong>{odds[1]}</strong>
          <span>2</span><strong>{odds[2]}</strong>
        </div>
      ) : null}
    </div>
  );
}

function UpcomingMatches({ phase }: { phase: Phase }) {
  return (
    <section className={styles.panel}>
      <div className={styles.sectionTop}>
        <div>
          <div className={styles.kicker}>CLUB AND COUNTRY</div>
          <h2>Upcoming matches</h2>
          <p className={styles.sectionIntro}>Fixtures are collected from both the club and national-team schedules.</p>
        </div>
        <span className={styles.countBadge}>3 FIXTURES</span>
      </div>
      <div className={styles.fixtureGroup}>
        <div className={styles.groupTitle}><span className={styles.groupDot} /> CLUB FIXTURES</div>
        <FixtureRow date="SAT · 15:00" home="Club team" away="Rivals FC" kind="Club" odds={["2.20", "3.10", "3.25"]} />
        <FixtureRow date="WED · 19:45" home="Club team" away="City FC" kind="Club" />
      </div>
      <div className={styles.fixtureGroup}>
        <div className={styles.groupTitle}><span className={styles.groupDotCountry} /> NATIONAL-TEAM FIXTURES</div>
        <FixtureRow date="TUE · 20:00" home="Bangladesh" away="Nepal" kind="International" odds={["2.05", "3.20", "3.60"]} />
      </div>
      <p className={styles.oddsDisclosure}>Odds appear only for fixtures where the provider returns a usable market. Fixtures without odds remain listed.</p>
    </section>
  );
}

function PlayerBio() {
  return (
    <section className={styles.bioPanel}>
      <div className={styles.kicker}>PLAYER PROFILE</div>
      <h2>About Hamza Choudhury</h2>
      <div className={styles.bioContent}>
        <Image className={styles.bioImage} src="/hamza-bio.jpg" alt="Hamza Choudhury" width={170} height={170} />
        <div className={styles.bioText}>
          <p>Hamza Dewan Choudhury is a professional footballer. Born in England to a Bangladeshi mother and a father from Grenada, he was raised in a traditional Bangladeshi Muslim household. His ancestral home is in Bahubal, Habiganj District, Sylhet.</p>
          <p>Born on 1 October 1997, Hamza began playing football at a very young age. He joined the Leicester City Academy at just seven years old, and by 2015, he had broken into the first-team squad. There, he attracted attention from several major European clubs.</p>
          <p>He made 123 league appearances for the Foxes and enjoyed successful loan spells at Burton Albion, Watford and Sheffield United. In 2026, he made his move to the Blades permanent, signing a one-year contract.</p>
          <p>Hamza was eligible to play for England and Grenada. In fact, he turned out for England’s under-21 side on no fewer than seven occasions. However, in August 2024, he obtained a Bangladeshi passport and switched his allegiance in December. Hamza then made his debut for the Tigers in March 2025, scoring his first goal in June of the same year in a 2–0 win over Bhutan.</p>
        </div>
      </div>
    </section>
  );
}

function NextMatch({ source = "CLUB" }: { source?: "CLUB" | "NATIONAL TEAM" }) {
  const national = source === "NATIONAL TEAM";
  return (
    <section className={styles.panel}>
      <CardHeader label="NEXT MATCH" detail={national ? "INTERNATIONAL FIXTURE · TUE · 20:00" : "CLUB FIXTURE · SAT · 20:00"} badge="UPCOMING" />
      <Scoreline
        home={national ? "Bangladesh" : "Club team"}
        away={national ? "Nepal" : "Opposition FC"}
        homeCode={national ? "BAN" : "CLB"}
        awayCode={national ? "INT" : "OPP"}
      />
      <div className={styles.nextMatchFoot}>
        <span>{national ? "National-team fixture" : "Club fixture"}</span>
        <span>The next match is the earliest eligible club or country fixture.</span>
      </div>
      <Odds home="2.10" draw="3.25" away="3.40" />
      {!national ? <StartingXI /> : null}
    </section>
  );
}

function RecentMatch() {
  return (
    <section className={styles.panel}>
      <CardHeader label="MOST RECENT MATCH" detail="SATURDAY · FULL TIME" badge="COMPLETED" badgeType="finished" />
      <Scoreline home="Club team" away="Opposition FC" score="2 – 1" homeCode="CLB" awayCode="OPP" />
      <div className={styles.resultCaption}>Final score · Result confirmed</div>
      <div className={styles.appearanceBlock}>
        <div className={styles.sectionTop}>
          <div>
            <div className={styles.kicker}>PLAYER APPEARANCE</div>
            <h3>Hamza · Match summary</h3>
          </div>
          <span className={styles.confirmedBadge}>RECONCILED</span>
        </div>
        <div className={styles.appearanceGrid}>
          <div><span>STARTED</span><strong>Yes</strong></div>
          <div><span>MINUTES</span><strong>72</strong></div>
          <div><span>SUBBED OFF</span><strong>72'</strong></div>
        </div>
      </div>
    </section>
  );
}

function LiveMatch({ status, statusClass, feedDelayed, controls }: {
  status: string; statusClass: string; feedDelayed: boolean; controls: React.ReactNode;
}) {
  return (
    <section className={styles.livePanel}>
      <CardHeader label="LIVE MATCH" detail="72' · SECOND HALF" badge="LIVE" badgeType="live" />
      <Scoreline home="Club team" away="Opposition FC" score="1 – 1" homeCode="CLB" awayCode="OPP" />
      <div className={styles.livePlayerRow}>
        <div>
          <div className={styles.kicker}>PLAYER STATUS</div>
          <strong>Hamza</strong>
          <span>{feedDelayed ? "Feed temporarily unavailable · last confirmed status retained" : "Match events and team-sheet evidence update this status"}</span>
        </div>
        <span className={statusClass}>{status}</span>
      </div>
      {controls}
      <div className={styles.eventList}>
        <div className={styles.eventRow}><span>56'</span><strong>Goal · Club team</strong><b>1–0</b></div>
        <div className={styles.eventRow}><span>68'</span><strong>Goal · Opposition</strong><b>1–1</b></div>
        {status === "SUBSTITUTED OFF" && <div className={styles.eventRow}><span>72'</span><strong>Hamza substituted off</strong><b>OFF</b></div>}
        {status === "SENT OFF" && <div className={styles.eventRow}><span>70'</span><strong>Hamza shown a red card</strong><b>RED</b></div>}
      </div>
      <p className={styles.liveFootnote}>The live fixture is not repeated in Upcoming Matches. The next scheduled club or national-team fixture appears there instead.</p>
    </section>
  );
}

export default function LifecyclePreview() {
  const [phase, setPhase] = useState<Phase>("before");
  const [playerStatus, setPlayerStatus] = useState<PlayerStatus>("started");
  const [feedDelayed, setFeedDelayed] = useState(false);

  const status = playerStatus === "sentOff" ? "SENT OFF" :
    playerStatus === "subbed" ? "SUBSTITUTED OFF" : "STARTED";
  const statusClass = playerStatus === "sentOff" ? styles.statusRed :
    playerStatus === "subbed" ? styles.statusAmber : styles.statusGreen;

  const controls = (
    <div className={styles.statusControls} aria-label="Simulate match events">
      <button type="button" className={playerStatus === "started" ? styles.controlSelected : styles.controlButton} onClick={() => setPlayerStatus("started")}>In starting XI</button>
      <button type="button" className={playerStatus === "subbed" ? styles.controlSelected : styles.controlButton} onClick={() => setPlayerStatus("subbed")}>Substituted off</button>
      <button type="button" className={playerStatus === "sentOff" ? styles.controlSelected : styles.controlButton} onClick={() => setPlayerStatus("sentOff")}>Red card</button>
      <button type="button" className={feedDelayed ? styles.controlSelected : styles.controlButton} onClick={() => setFeedDelayed(!feedDelayed)}>{feedDelayed ? "Resume feed" : "Simulate feed delay"}</button>
    </div>
  );

  return (
    <main className={styles.root}>
      <div className={styles.shell}>
        <header className={styles.siteHeader}>
          <div>
            <div className={styles.brandEyebrow}>FOOTBALL PLAYER TRACKER</div>
            <h1 className={styles.brandTitle}>DID <span>HAMZA</span> PLAY?</h1>
            <p className={styles.brandSub}>A proposed match-centre experience</p>
          </div>
          <Image className={styles.playerImage} src="/hamza-happy.png" alt="Hamza" width={126} height={126} priority />
        </header>

        <div className={styles.previewNotice}>
          <span className={styles.noticeDot} />
          <div>
            <strong>INTERACTIVE MOCK-UP</strong>
            <span>Illustrative fixtures, scores and odds · Live match data is not affected</span>
          </div>
          <a href="/" className={styles.backLink}>Back to live site ↗</a>
        </div>

        <section className={styles.stageSection} aria-label="Match lifecycle stages">
          <div className={styles.stageHeading}>
            <div>
              <div className={styles.kicker}>EXPLORE THE MATCH LIFECYCLE</div>
              <h2>See how the page changes</h2>
            </div>
            <span className={styles.stageCount}>01 — 04</span>
          </div>
          <div className={styles.stageTabs} role="tablist" aria-label="Choose match stage">
            {phases.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={phase === item.id}
                className={phase === item.id ? styles.stageActive : styles.stageButton}
                onClick={() => setPhase(item.id)}
              >
                <span className={styles.tabNumber}>0{index + 1}</span>
                {item.label}
              </button>
            ))}
          </div>
        </section>

        {phase === "before" && (
          <div className={styles.pageSections}>
            <NextMatch source="CLUB" />
            <UpcomingMatches phase={phase} />
            <PlayerBio />
          </div>
        )}

        {phase === "started" && (
          <div className={styles.pageSections}>
            <LiveMatch status="STARTED" statusClass={styles.statusGreen} feedDelayed={false} controls={null} />
            <NextMatch source="NATIONAL TEAM" />
            <UpcomingMatches phase={phase} />
            <PlayerBio />
          </div>
        )}

        {phase === "during" && (
          <div className={styles.pageSections}>
            <LiveMatch status={status} statusClass={statusClass} feedDelayed={feedDelayed} controls={controls} />
            <NextMatch source="NATIONAL TEAM" />
            <UpcomingMatches phase={phase} />
            <PlayerBio />
          </div>
        )}

        {phase === "finished" && (
          <div className={styles.pageSections}>
            <RecentMatch />
            <NextMatch source="NATIONAL TEAM" />
            <UpcomingMatches phase={phase} />
            <PlayerBio />
          </div>
        )}

        <footer className={styles.footer}>
          <span>DESIGN PREVIEW · NOT LIVE MATCH DATA</span>
          <span>Club and national-team fixtures are shown separately. Odds are illustrative where available.</span>
        </footer>
      </div>
    </main>
  );
}
