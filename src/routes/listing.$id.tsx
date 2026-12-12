import { createFileRoute } from "@tanstack/react-router";
import { buildCanonicalUrl } from "@/lib/site-config";
import { ListingPage } from "@/modules/travel/pages/ListingPage";

export const Route = createFileRoute("/listing/$id")({
  head: ({ params }) => {
    const canonical = buildCanonicalUrl(`/listing/${encodeURIComponent(params.id)}`);
    return {
      meta: [
        { title: "Об'єкт розміщення — ROVVELA" },
        { name: "description", content: "Фото, опис, зручності, умови проживання та бронювання об'єкта на ROVVELA." },
        { property: "og:title", content: "Об'єкт розміщення — ROVVELA" },
        { property: "og:description", content: "Фото, опис, зручності, умови проживання та бронювання об'єкта на ROVVELA." },
        { property: "og:type", content: "website" },
        { property: "og:url", content: canonical },
        { name: "twitter:card", content: "summary" },
        { name: "robots", content: "noindex" },
      ],
      links: [{ rel: "canonical", href: canonical }],
    };
  },
  component: ListingPage,
});
