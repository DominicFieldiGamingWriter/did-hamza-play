"use client";

import Link from "next/link";
import { SITE_NAV_LINKS } from "./site-nav";

export default function SiteFooterNav({
  current,
  className,
  linkClassName
}: {
  current?: string;
  className?: string;
  linkClassName?: string;
}) {
  const links = SITE_NAV_LINKS.filter(
    (link) => link.href === "/" || link.href !== current
  );

  if (links.length === 0) return null;

  return (
    <nav className={className} aria-label="Footer">
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className={linkClassName}
          onClick={(event) => {
            if (link.href !== "/" || current !== "/") return;
            event.preventDefault();
            window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
          }}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
