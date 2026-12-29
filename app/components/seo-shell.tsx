import Link from "next/link";
import SiteFooterNav from "./site-footer-nav";
import SiteNav from "./site-nav";
import styles from "../seo.module.css";

export default function SeoShell({
  current,
  footerCurrent,
  children
}: {
  current?: string;
  footerCurrent?: string;
  children: React.ReactNode;
}) {
  return (
    <main className={styles.root}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <p className={styles.brand}>
            <Link href="/">
              DID <span>HAMZA</span> PLAY?
            </Link>
          </p>
          <SiteNav current={current} />
        </header>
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
