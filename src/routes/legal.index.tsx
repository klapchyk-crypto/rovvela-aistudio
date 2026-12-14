import { createFileRoute } from "@tanstack/react-router";
import { buildCanonicalUrl } from "@/lib/site-config";
import { lazyRoute } from "@/modules/shared/ui/lazy-route";

const LegalIndexPage = lazyRoute(
  () => import("@/modules/shared/pages/LegalPages"),
  "LegalIndexPage",
);

export const Route = createFileRoute("/legal/")({
  head: () => {
    const canonical = buildCanonicalUrl("/legal");
    const description =
      "Угода користувача, політика конфіденційності, правила бронювання, скасування та комісії ROVVELA.";
    return {
      meta: [
        { title: "Юридичні документи — ROVVELA" },
        { name: "description", content: description },
        { property: "og:title", content: "Юридичні документи — ROVVELA" },
        { property: "og:description", content: description },
        { property: "og:type", content: "website" },
        { property: "og:url", content: canonical },
      ],
      links: [{ rel: "canonical", href: canonical }],
    };
  },
  component: LegalIndexPage,
});
