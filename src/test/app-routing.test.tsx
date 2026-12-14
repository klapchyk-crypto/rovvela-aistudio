import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  const routes = [
    "/",
    "/about",
    "/login",
    "/favorites",
    "/trips",
    "/profile",
    "/listing/l-1",
    "/host",
    "/host/listings",
    "/host/add",
    "/host/calendar",
    "/host/bookings",
    "/host/income",
    "/host/messages",
    "/host/notifications",
    "/host/reviews",
    "/host/settings",
    "/control",
    "/control/moderation",
    "/control/listings",
    "/control/users",
    "/control/bookings",
    "/control/payments",
    "/control/reviews",
    "/control/support",
    "/control/categories",
    "/control/regions",
    "/control/settings",
    "/control/analytics",
    "/control/audit",
  ];

  it.each(routes)("matches %s without falling back to not found", (path) => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes(path);

    expect(matches.length).toBeGreaterThan(0);
    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });
});
