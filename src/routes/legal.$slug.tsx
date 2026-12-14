import { createFileRoute } from "@tanstack/react-router";
import { buildCanonicalUrl } from "@/lib/site-config";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const LegalDocPage = lazyRoute(() => import("@/modules/shared/pages/LegalPages"), "LegalDocPage");

export const Route = createFileRoute("/legal/$slug")({
  head: ({ params }) => {
    const canonical = buildCanonicalUrl(`/legal/${encodeURIComponent(params.slug)}`);
    const description =
      "Правила та політики платформи ROVVELA (Україна та відповідність GDPR).";
    return {
      meta: [
        { title: "Юридичний документ — ROVVELA" },
        { name: "description", content: description },
        { property: "og:title", content: "Юридичний документ — ROVVELA" },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:url", content: canonical },
      ],
      links: [{ rel: "canonical", href: canonical }],
    };
  },
  component: LegalDocPage,
});
