import { createFileRoute } from "@tanstack/react-router";
import { buildCanonicalUrl } from "@/lib/site-config";
import { HomePage } from "@/modules/travel/pages/HomePage";
import { parseHomeSearch } from "@/modules/travel/search";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  validateSearch: parseHomeSearch,
  head: () => {
    const canonical = buildCanonicalUrl("/");
    return {
      meta: [
        { title: "ROVVELA — житло, глемпінги та кемпінги на карті України" },
        { name: "description", content: "Шукайте квартири, будинки, котеджі, глемпінги, кемпінги та стоянки для автодомів на інтерактивній карті України." },
        { property: "og:title", content: "ROVVELA — житло та відпочинок на карті України" },
        { property: "og:description", content: "Квартири, котеджі, глемпінги, кемпінги й стоянки для автодомів в одному пошуку на карті." },
        { property: "og:type", content: "website" },
        { property: "og:url", content: canonical },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [{ rel: "canonical", href: canonical }],
    };
  },
  component: HomePage,
});
