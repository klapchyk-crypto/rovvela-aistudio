import { createFileRoute } from "@tanstack/react-router";
import { buildCanonicalUrl } from "@/lib/site-config";
import { LoginPage } from "@/modules/travel/pages/AccountPages";

export const Route = createFileRoute("/login")({
  head: () => {
    const canonical = buildCanonicalUrl("/login");
    return {
      meta: [
        { title: "Вхід — ROVVELA" },
        { name: "description", content: "Авторизація через Google та перемикання ролей на платформі ROVVELA." },
        { property: "og:title", content: "Вхід — ROVVELA" },
        { property: "og:description", content: "Авторизація через Google та перемикання ролей на платформі ROVVELA." },
        { property: "og:type", content: "website" },
        { property: "og:url", content: canonical },
        { name: "twitter:card", content: "summary" },
        { name: "robots", content: "noindex" },
      ],
      links: [{ rel: "canonical", href: canonical }],
    };
  },
  component: LoginPage,
});
