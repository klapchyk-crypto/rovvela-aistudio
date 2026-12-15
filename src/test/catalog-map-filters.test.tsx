import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as supabaseLib from "@/lib/supabase";
import {
  getState,
  resetDemo,
  setCatalogSyncForTests,
  setState,
} from "@/modules/shared/store";
import { loadPublicCatalog } from "@/modules/shared/supabase-service";
import { routeTree } from "@/routeTree.gen";

async function renderHomeAt(initialEntry: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree,
    context: { queryClient },
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  });
  await router.load();
  const rendered = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, ...rendered };
}

beforeEach(() => {
  resetDemo();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetDemo();
});

describe("ROVVELA Catalog, Map/List switching, Filter Reset, and Sync States", () => {
  it("switches smoothly between Map and List with identical listing count and preserved filters", async () => {
    const { router } = await renderHomeAt("/");

    const initialMapCountText = (await screen.findByTestId("result-count")).textContent ?? "";
    const initialMapCount = Number.parseInt(initialMapCountText, 10);
    expect(initialMapCount).toBeGreaterThan(0);
    expect(screen.queryByTestId("map-empty-overlay")).toBeNull();
    expect(screen.queryByTestId("map-error-overlay")).toBeNull();

    // Switch to List mode
    fireEvent.click(screen.getByRole("button", { name: /Список/i }));
    await waitFor(() => {
      expect(router.state.location.href).toContain("view=list");
    });

    const listCountText = screen.getByTestId("result-count").textContent ?? "";
    expect(Number.parseInt(listCountText, 10)).toBe(initialMapCount);
    expect(screen.queryByText(/Нічого не знайдено/i)).toBeNull();

    // Listing cards actually render in List view
    const listingLinks = screen
      .getAllByRole("link")
      .filter((el) => el.getAttribute("href")?.startsWith("/listing/"));
    expect(listingLinks.length).toBeGreaterThan(0);

    // Pick first available category tab and verify count stays identical across List -> Map
    const firstListingCategory = getState().listings[0]?.category;
    expect(firstListingCategory).toBeTruthy();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.length).toBeGreaterThan(1);
    fireEvent.click(tabs[1]!);

    await waitFor(() => {
      expect(router.state.location.href).toContain("cat=");
    });
    const filteredListCount = Number.parseInt(
      screen.getByTestId("result-count").textContent ?? "",
      10,
    );
    expect(filteredListCount).toBeGreaterThan(0);
    expect(filteredListCount).toBeLessThanOrEqual(initialMapCount);

    // Switch back to Map -> filter and count remain synchronized
    fireEvent.click(screen.getByRole("button", { name: /Карта/i }));
    await waitFor(() => {
      expect(router.state.location.href).not.toContain("view=list");
      expect(router.state.location.href).toContain("cat=");
    });
    const filteredMapCount = Number.parseInt(
      screen.getByTestId("result-count").textContent ?? "",
      10,
    );
    expect(filteredMapCount).toBe(filteredListCount);
  });

  it("resets 100% of filters from the Filters popover (including cat, q, max, guests, amenities) and restores listings", async () => {
    const { router } = await renderHomeAt(
      "/?cat=glamping&q=%D0%9D%D0%B5%D1%96%D1%81%D0%BD%D1%83%D1%8E%D1%87%D0%B5%D0%9C%D1%96%D1%81%D1%86%D0%B5999&max=200&guests=10&amenities=sauna",
    );

    // Empty filtered overlay is shown on Map
    expect(await screen.findByTestId("map-empty-overlay")).toBeTruthy();
    expect(screen.getByText("За цими умовами об'єктів немає")).toBeTruthy();
    expect(screen.getByTestId("result-count").textContent).toContain("0");

    // Open Filters popover and click its "Скинути фільтри" button
    fireEvent.click(screen.getByTestId("filters-popover-trigger"));
    const popoverResetBtn = await screen.findByTestId("popover-reset-filters");
    fireEvent.click(popoverResetBtn);

    await waitFor(() => {
      expect(router.state.location.searchStr).toBe("");
      expect(screen.queryByTestId("map-empty-overlay")).toBeNull();
    });

    const restoredCount = Number.parseInt(
      screen.getByTestId("result-count").textContent ?? "",
      10,
    );
    expect(restoredCount).toBeGreaterThan(0);
    expect(screen.getByTestId("search-trigger-destination").textContent).toContain("Куди їдемо?");
  });

  it("resets all filters from Map empty overlay and hides the empty banner immediately", async () => {
    const { router } = await renderHomeAt("/?q=NoSuchPlaceXYZ&max=200");

    expect(await screen.findByTestId("map-empty-overlay")).toBeTruthy();
    fireEvent.click(screen.getByTestId("map-reset-filters"));

    await waitFor(() => {
      expect(router.state.location.searchStr).toBe("");
      expect(screen.queryByTestId("map-empty-overlay")).toBeNull();
    });

    const restoredCount = Number.parseInt(
      screen.getByTestId("result-count").textContent ?? "",
      10,
    );
    expect(restoredCount).toBeGreaterThan(0);
  });

  it("resets all filters from List empty state while keeping List mode active", async () => {
    const { router } = await renderHomeAt("/?view=list&q=NoSuchPlaceXYZ&max=200&cat=glamping");

    expect(await screen.findByText("Нічого не знайдено")).toBeTruthy();
    fireEvent.click(screen.getByTestId("list-reset-filters"));

    await waitFor(() => {
      expect(router.state.location.href).toBe("/?view=list");
      expect(screen.queryByText("Нічого не знайдено")).toBeNull();
    });

    const restoredCount = Number.parseInt(
      screen.getByTestId("result-count").textContent ?? "",
      10,
    );
    expect(restoredCount).toBeGreaterThan(0);
  });

  it("keeps the main Map screen clean (no empty banner) when catalog has 0 listings without filters, while List distinguishes empty catalog from filtered empty", async () => {
    setState((prev) => ({ ...prev, listings: [] }));

    // Map view: no floating banner over the map when no filters are active
    await renderHomeAt("/");
    await screen.findByTestId("result-count");
    expect(screen.queryByTestId("map-empty-overlay")).toBeNull();
    expect(screen.queryByText("Наразі немає доступних об'єктів")).toBeNull();
    expect(screen.queryByText("За цими умовами об'єктів немає")).toBeNull();
    expect(screen.queryByTestId("map-reset-filters")).toBeNull();

    // Switch to List view: shows empty catalog message + Refresh, not "Нічого не знайдено"
    fireEvent.click(screen.getByRole("button", { name: /Список/i }));
    expect(await screen.findByText("Наразі немає доступних об'єктів")).toBeTruthy();
    expect(screen.getByTestId("catalog-refresh-button")).toBeTruthy();
    expect(screen.queryByText("Нічого не знайдено")).toBeNull();
    expect(screen.queryByTestId("list-reset-filters")).toBeNull();
  });

  it("renders dedicated Loading state without false empty banners in Map and List modes", async () => {
    await renderHomeAt("/");
    await screen.findByTestId("result-count");

    act(() => {
      setCatalogSyncForTests({
        status: "loading",
        refreshing: true,
        error: null,
        lastLoadedAt: null,
      });
    });

    expect(await screen.findByTestId("map-loading-overlay")).toBeTruthy();
    expect(screen.getByTestId("result-count").textContent).toContain("завантаження");
    expect(screen.queryByTestId("map-empty-overlay")).toBeNull();
    expect(screen.queryByText("За цими умовами об'єктів немає")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Список/i }));
    expect(await screen.findByTestId("catalog-loading-state")).toBeTruthy();
    expect(screen.queryByText("Нічого не знайдено")).toBeNull();
  });

  it("renders dedicated Database Error state with retry button (never false empty message) in Map and List modes", async () => {
    await renderHomeAt("/");
    await screen.findByTestId("result-count");

    act(() => {
      setCatalogSyncForTests({
        status: "error",
        refreshing: false,
        error: "Не вдалося завантажити каталог об'єктів із бази даних: network timeout",
        lastLoadedAt: null,
      });
    });

    expect(await screen.findByTestId("map-error-overlay")).toBeTruthy();
    expect(screen.getByText("Не вдалося завантажити об'єкти")).toBeTruthy();
    expect(screen.getByTestId("map-retry-button")).toBeTruthy();
    expect(screen.queryByText("За цими умовами об'єктів немає")).toBeNull();
    expect(screen.queryByTestId("map-empty-overlay")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Список/i }));
    expect(await screen.findByTestId("catalog-retry-button")).toBeTruthy();
    expect(screen.getByText("Не вдалося завантажити об'єкти")).toBeTruthy();
    expect(screen.queryByText("Нічого не знайдено")).toBeNull();
  });

  it("propagates Supabase listings query errors from loadPublicCatalog instead of silently returning empty listings", async () => {
    vi.spyOn(supabaseLib, "isSupabaseConfigured").mockReturnValue(true);

    const mockFrom = (table: string) => {
      if (table === "platform_settings") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: "platform", commission_pct: 10 }, error: null }),
            }),
          }),
        };
      }
      if (table === "listings") {
        return {
          select: () => ({
            in: async () => ({
              data: null,
              error: { message: "permission denied for table listings" },
            }),
          }),
        };
      }
      if (table === "reviews") {
        return {
          select: () => ({
            eq: () => ({
              order: async () => ({ data: [], error: null }),
            }),
          }),
        };
      }
      return {
        select: async () => ({ data: [], error: null }),
      };
    };

    vi.spyOn(supabaseLib, "getSupabaseBrowserClient").mockReturnValue({
      from: mockFrom,
    } as unknown as ReturnType<typeof supabaseLib.getSupabaseBrowserClient>);

    await expect(loadPublicCatalog()).rejects.toThrow(/permission denied for table listings/i);
  });
});
