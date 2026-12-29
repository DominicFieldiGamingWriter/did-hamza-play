import BrandHero from "./brand-hero";
import SiteFooter from "./site-footer";
import SiteNav from "./site-nav";
import { getHamzaLatestPlayed } from "../../lib/hamza-player-page";
import styles from "../seo.module.css";

export default async function SeoShell({
  current,
  footerCurrent,
  children
}: {
  current?: string;
  footerCurrent?: string;
  children: React.ReactNode;
}) {
  const latestPlayed = await getHamzaLatestPlayed();

  return (
    <main className={styles.root}>
      <div className={styles.shell}>
        <BrandHero latestPlayed={latestPlayed} homeLink />
        <div className={styles.homeNavWrap}>
          <SiteNav current={current} />
        </div>
        {children}
        <SiteFooter
          current={footerCurrent ?? current}
          className={styles.subpageFooter}
        />
      </div>
    </main>
  );
}
