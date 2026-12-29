import Link from "next/link";
import SiteNav from "./site-nav";
import styles from "../seo.module.css";

export default function SeoShell({
  current,
  children
}: {
  current?: string;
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
          <SiteNav />
          <p>Hamza Choudhury appearances, minutes and match stats for club and Bangladesh.</p>
          <p>Copyright © {new Date().getFullYear()} Did Hamza Play.</p>
        </footer>
      </div>
    </main>
  );
}
