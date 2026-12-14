import { createFileRoute } from "@tanstack/react-router";
import { buildCanonicalUrl } from "@/lib/site-config";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const AboutPage = lazyRoute(() => import("@/modules/travel/pages/AboutPage"), "AboutPage");

export const Route = createFileRoute("/about")({
  head: () => {
    const canonical = buildCanonicalUrl("/about");
    const description =
      "ROVVELA — сучасна платформа подорожей Україною: котеджі, апартаменти, садиби, глемпінги, кемпінги та маршрути для автодомів.";
    return {
      meta: [
        { title: "Про нас — ROVVELA" },
        { name: "description", content: description },
        { property: "og:title", content: "Про нас — ROVVELA" },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:url", content: canonical },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [{ rel: "canonical", href: canonical }],
    };
  },
  component: AboutPage,
});
