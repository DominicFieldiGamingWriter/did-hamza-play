import Image from "next/image";
import Link from "next/link";
import mockup from "../mockup/mockup.module.css";

export default function BrandHero({
  latestPlayed,
  homeLink = false
}: {
  latestPlayed: boolean | null;
  homeLink?: boolean;
}) {
  const title = (
    <>
      DID <span>HAMZA</span> PLAY?
    </>
  );

  return (
    <header className={mockup.siteHeader}>
      {homeLink ? (
        <p className={mockup.brandTitle}>
          <Link className={mockup.brandHomeLink} href="/">
            {title}
          </Link>
        </p>
      ) : (
        <h1 className={mockup.brandTitle}>{title}</h1>
      )}
      {latestPlayed !== null && (
        <div className={mockup.playerHeaderStatus}>
          <Image
            className={mockup.playerImage}
            src={latestPlayed ? "/hamza-happy.png" : "/hamza-serious.png"}
            alt={latestPlayed ? "Happy Hamza Choudhury" : "Serious Hamza Choudhury"}
            width={126}
            height={126}
            preload
          />
          <div className={latestPlayed ? mockup.answerPillYes : mockup.answerPillNo}>
            {latestPlayed ? "YES" : "NO"}
          </div>
        </div>
      )}
    </header>
  );
}
