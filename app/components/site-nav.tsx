import Link from "next/link";
import styles from "../seo.module.css";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/matches", label: "Matches" },
  { href: "/stats", label: "Season stats" },
  { href: "/faq", label: "FAQ" },
  { href: "/about", label: "About Hamza" },
  { href: "/privacy", label: "Privacy" }
];

export default function SiteNav({ current }: { current?: string }) {
  return (
    <nav className={styles.nav} aria-label="Site">
      {LINKS.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className={current === link.href ? styles.navLinkActive : styles.navLink}
          aria-current={current === link.href ? "page" : undefined}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
