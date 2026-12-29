import type { Metadata } from "next";
import SeoShell from "../components/seo-shell";
import JsonLd from "../components/json-ld";
import { FAQ_ITEMS } from "../../lib/faq";
import { absoluteUrl, ogImages, SITE_NAME } from "../../lib/site";
import styles from "../seo.module.css";

export const revalidate = 60;

export const metadata: Metadata = {
  title: { absolute: "Hamza Choudhury FAQ | Did Hamza Play?" },
  description:
    "Answers about Did Hamza Play: how to check if Hamza Choudhury played today, where to find minutes and stats, and how club and Bangladesh matches are covered.",
  alternates: { canonical: "/faq" },
  openGraph: {
    title: "Did Hamza Play FAQ",
    description: "How to check Hamza Choudhury appearances, minutes and match stats.",
    url: "/faq",
    siteName: SITE_NAME,
    images: ogImages()
  },
  twitter: {
    card: "summary_large_image",
    images: ogImages()
  }
};

export default function FaqPage() {
  return (
    <SeoShell current="/faq">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          url: absoluteUrl("/faq"),
          mainEntity: FAQ_ITEMS.map((item) => ({
            "@type": "Question",
            name: item.question,
            acceptedAnswer: {
              "@type": "Answer",
              text: item.answer
            }
          }))
        }}
      />
      <section className={styles.panel}>
        <h1>Frequently asked questions</h1>
        <p className={styles.lead}>
          Quick answers for people searching whether Hamza Choudhury played, how many minutes he
          got, and where the match stats live.
        </p>
        {FAQ_ITEMS.map((item) => (
          <article className={styles.faqItem} key={item.question}>
            <h2>{item.question}</h2>
            <p>{item.answer}</p>
          </article>
        ))}
      </section>
    </SeoShell>
  );
}
