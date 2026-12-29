import type { Metadata } from "next";
import Link from "next/link";
import SeoShell from "./components/seo-shell";
import styles from "./seo.module.css";

export const metadata: Metadata = {
  title: "Page not found",
  robots: {
    index: false
  },
  alternates: {
    canonical: null
  }
};

export default function NotFound() {
  return (
    <SeoShell>
      <section className={styles.panel}>
        <h1>Page not found</h1>
        <p className={styles.lead}>
          That page is not available. Use the links above to return to the homepage or browse
          completed Hamza Choudhury matches.
        </p>
        <p className={styles.muted}>
          <Link href="/">Home</Link>
          {" · "}
          <Link href="/matches">Matches</Link>
        </p>
      </section>
    </SeoShell>
  );
}
