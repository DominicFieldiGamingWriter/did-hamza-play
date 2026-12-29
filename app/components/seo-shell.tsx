import BrandHero from "./brand-hero";
import SiteFooterNav from "./site-footer-nav";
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
        <footer className={styles.footer}>
          <p>Hamza Choudhury appearances, minutes and match stats for club and Bangladesh.</p>
          <p>Copyright © {new Date().getFullYear()} Did Hamza Play.</p>
          <SiteFooterNav
            current={footerCurrent ?? current}
            className={styles.footerNav}
            linkClassName={styles.footerNavLink}
          />
        </footer>
      </div>
    </main>
  );
}
