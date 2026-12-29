import SiteFooterNav from "./site-footer-nav";
import styles from "./site-footer.module.css";

const FACEBOOK_URL = "https://www.facebook.com/profile.php?id=61596716102983";

export default function SiteFooter({
  current,
  className
}: {
  current?: string;
  className?: string;
}) {
  return (
    <footer className={className ? `${styles.footer} ${className}` : styles.footer}>
      <div className={styles.footerLayout}>
        <div className={styles.footerCopy}>
          <div className={styles.footerFacebookRow}>
            <a
              className={styles.footerFacebookIcon}
              href={FACEBOOK_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Follow Did Hamza Play on Facebook"
              title="Follow on Facebook"
            >
              <svg width="24" height="24" viewBox="0 0 448 512" aria-hidden="true" focusable="false">
                <path fill="#1877F2" d="M400 32H48C21.5 32 0 53.5 0 80v352c0 26.5 21.5 48 48 48h137.3V327.7h-63V256h63v-54.6c0-62.1 37-96.5 93.7-96.5 27.1 0 55.5 4.8 55.5 4.8v61h-31.3c-30.8 0-40.4 19.1-40.4 38.7V256h68.8l-11 71.7h-57.8V480H400c26.5 0 48-21.5 48-48V80c0-26.5-21.5-48-48-48z" />
              </svg>
            </a>
            <a
              className={styles.footerFacebookText}
              href={FACEBOOK_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              Follow on Facebook
            </a>
          </div>
          <div className={styles.footerBottom}>
            <p className={styles.footerResponsible}>
              <strong>
                Do not attempt to bet unless gambling is legal in your jurisdiction and you are of legal age. Gamble responsibly.
              </strong>
            </p>
            <p className={styles.footerCopyright}>
              Copyright © {new Date().getFullYear()} Did Hamza Play. All rights reserved.
            </p>
            <SiteFooterNav
              current={current}
              className={styles.footerNav}
              linkClassName={styles.footerNavLink}
            />
          </div>
        </div>
      </div>
    </footer>
  );
}
