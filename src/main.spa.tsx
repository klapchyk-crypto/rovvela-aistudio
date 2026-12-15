import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";

import "./styles.css";
import { getRouter } from "./router";

const router = getRouter();

function syncDocumentTitle() {
  const matches = router.state.matches;
  for (let i = matches.length - 1; i >= 0; i -= 1) {
    const metaList = matches[i]?.meta;
    if (!Array.isArray(metaList)) continue;
    for (const item of metaList) {
      if (item && typeof item === "object" && "title" in item && typeof item.title === "string") {
        document.title = item.title;
        return;
      }
    }
  }
}

router.subscribe("onResolved", syncDocumentTitle);

const container = document.getElementById("root");
if (!container) {
  throw new Error("Root element #root not found");
}

createRoot(container).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
