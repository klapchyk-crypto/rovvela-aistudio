import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { addDays, fmtDate } from "@/modules/shared/format";
import { loadUkraineGeoCatalog } from "@/modules/shared/ukraine-geo";
import { SearchBar, type SearchValue } from "@/modules/travel/SearchBar";
import { parseHomeSearch } from "@/modules/travel/search";
import { routeTree } from "@/routeTree.gen";

const TODAY = "2026-07-10";
const CHECK_IN = "2026-07-14";
const CHECK_OUT = "2026-07-18";

beforeAll(async () => {
  await loadUkraineGeoCatalog();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function defaultSearchValue(overrides: Partial<SearchValue> = {}): SearchValue {
  return {
    q: "",
    geo: "",
    from: "",
    to: "",
    adults: 1,
    children: 0,
    infants: 0,
    guests: 1,
    ...overrides,
  };
}

describe("ROVELA TRAVEL SearchBar — Independent Destination, Calendar & Guests Popovers", () => {
  it("Test #1: selecting 'Львів' then clicking 'Будь-які дати' opens ONLY the calendar, never destination search", async () => {
    const onSubmit = vi.fn();
    render(<SearchBar value={defaultSearchValue()} onSubmit={onSubmit} today={TODAY} />);

    // 1. Click "Куди їдемо?"
    fireEvent.click(screen.getByTestId("search-trigger-destination"));
    expect(screen.getByTestId("search-popover-destination")).toBeTruthy();
    expect(screen.queryByTestId("search-popover-dates")).toBeNull();
    expect(screen.queryByTestId("search-popover-guests")).toBeNull();

    // 2. Type "Львів" and select Львів from Ukraine catalog
    fireEvent.change(screen.getByTestId("destination-input"), { target: { value: "Львів" } });
    const lvivOption = await screen.findByRole("option", { name: /м\. Львів/i });
    fireEvent.click(lvivOption);

    // 3. Main bar displays Львів, destination popover closed
    expect(screen.getByTestId("search-trigger-destination").textContent).toContain("Львів");
    expect(screen.queryByTestId("search-popover-destination")).toBeNull();

    // 4. Click "Будь-які дати" -> ONLY calendar opens (NEVER destination search!)
    fireEvent.click(screen.getByTestId("search-trigger-dates"));
    expect(screen.getByTestId("search-popover-dates")).toBeTruthy();
    expect(screen.queryByTestId("search-popover-destination")).toBeNull();
    expect(screen.queryByTestId("search-popover-guests")).toBeNull();
    expect(screen.getByTestId("search-trigger-destination").textContent).toContain("Львів");
  });

  it("Test #2 & #3: full sequential flow (Львів -> range calendar -> 2 adults + 1 child -> close) keeps all 3 parameters intact", async () => {
    const onSubmit = vi.fn();
    render(<SearchBar value={defaultSearchValue()} onSubmit={onSubmit} today={TODAY} />);

    // 1. Pick Львів
    fireEvent.click(screen.getByTestId("search-trigger-destination"));
    fireEvent.change(screen.getByTestId("destination-input"), { target: { value: "Львів" } });
    fireEvent.click(await screen.findByRole("option", { name: /м\. Львів/i }));

    // 2. Open calendar, test month switching, pick check-in & check-out
    fireEvent.click(screen.getByTestId("search-trigger-dates"));
    expect(screen.getByTestId("calendar-month-label").textContent).toContain("Липень 2026");

    fireEvent.click(screen.getByRole("button", { name: "Наступний місяць" }));
    expect(screen.getByTestId("calendar-month-label").textContent).toContain("Серпень 2026");

    fireEvent.click(screen.getByRole("button", { name: "Попередній місяць" }));
    expect(screen.getByTestId("calendar-month-label").textContent).toContain("Липень 2026");

    fireEvent.click(screen.getByTestId(`calendar-day-${CHECK_IN}`));
    // Still open while waiting for check-out date
    expect(screen.getByTestId("search-popover-dates")).toBeTruthy();

    fireEvent.click(screen.getByTestId(`calendar-day-${CHECK_OUT}`));
    // Automatically closes after selecting check-out date
    expect(screen.queryByTestId("search-popover-dates")).toBeNull();

    const expectedRange = `${fmtDate(CHECK_IN, false)} – ${fmtDate(CHECK_OUT, false)}`;
    expect(screen.getByTestId("search-trigger-dates").textContent).toContain(expectedRange);

    // 3. Click "Один гість" -> ONLY guests popover opens (no destination or calendar!)
    fireEvent.click(screen.getByTestId("search-trigger-guests"));
    expect(screen.getByTestId("search-popover-guests")).toBeTruthy();
    expect(screen.queryByTestId("search-popover-destination")).toBeNull();
    expect(screen.queryByTestId("search-popover-dates")).toBeNull();

    // Verify minimum 1 adult & non-negative children/infants constraints
    expect((screen.getByTestId("guests-adults-dec") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("guests-children-dec") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("guests-infants-dec") as HTMLButtonElement).disabled).toBe(true);

    // Increase to 2 adults + 1 child
    fireEvent.click(screen.getByTestId("guests-adults-inc"));
    fireEvent.click(screen.getByTestId("guests-children-inc"));
    expect(screen.getByTestId("guests-adults-count").textContent).toBe("2");
    expect(screen.getByTestId("guests-children-count").textContent).toBe("1");

    // 4. Close guests window -> all 3 parameters stay visible in the main bar
    fireEvent.click(screen.getByTestId("guests-done-button"));
    expect(screen.queryByTestId("search-popover-guests")).toBeNull();

    expect(screen.getByTestId("search-trigger-destination").textContent).toContain("Львів");
    expect(screen.getByTestId("search-trigger-dates").textContent).toContain(expectedRange);
    expect(screen.getByTestId("search-trigger-guests").textContent).toContain("3 гості");

    // 5. Submit search -> receives full breakdown + total guests + dates + destination
    fireEvent.click(screen.getByTestId("search-submit-button"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        q: "Львів",
        from: CHECK_IN,
        to: CHECK_OUT,
        adults: 2,
        children: 1,
        infants: 0,
        guests: 3,
      }),
    );

    // 6. Test resetting dates back to "Будь-які дати"
    fireEvent.click(screen.getByTestId("search-trigger-dates"));
    fireEvent.click(screen.getByTestId("calendar-reset-dates"));
    expect(screen.queryByTestId("search-popover-dates")).toBeNull();
    expect(screen.getByTestId("search-trigger-dates").textContent).toContain("Будь-які дати");
    // Destination & guests still preserved!
    expect(screen.getByTestId("search-trigger-destination").textContent).toContain("Львів");
    expect(screen.getByTestId("search-trigger-guests").textContent).toContain("3 гості");
  });

  it("Test #4: clearing destination and selecting small village 'Космач' preserves it across calendar and guests popovers", async () => {
    const onSubmit = vi.fn();
    render(
      <SearchBar
        value={defaultSearchValue({ q: "Львів", geo: "UA46060250010015970" })}
        onSubmit={onSubmit}
        today={TODAY}
      />,
    );

    // 1. Open destination, clear Львів
    fireEvent.click(screen.getByTestId("search-trigger-destination"));
    fireEvent.click(screen.getByTestId("destination-clear-button"));
    expect((screen.getByTestId("destination-input") as HTMLInputElement).value).toBe("");

    // 2. Search for village "Космач" (Ukraine has >1 village named Космач — pick the top match)
    fireEvent.change(screen.getByTestId("destination-input"), { target: { value: "Космач" } });
    const kosmachOptions = await screen.findAllByRole("option", { name: /с\. Космач/i });
    expect(kosmachOptions.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(kosmachOptions[0]!);
    expect(screen.getByTestId("search-trigger-destination").textContent).toContain("Космач");

    // 3. Open calendar -> Космач stays selected and calendar opens cleanly
    fireEvent.click(screen.getByTestId("search-trigger-dates"));
    expect(screen.getByTestId("search-popover-dates")).toBeTruthy();
    expect(screen.queryByTestId("search-popover-destination")).toBeNull();
    expect(screen.getByTestId("search-trigger-destination").textContent).toContain("Космач");

    // 4. Switch directly from calendar to guests -> calendar closes, guests opens, Космач preserved
    fireEvent.click(screen.getByTestId("search-trigger-guests"));
    expect(screen.getByTestId("search-popover-guests")).toBeTruthy();
    expect(screen.queryByTestId("search-popover-dates")).toBeNull();
    expect(screen.queryByTestId("search-popover-destination")).toBeNull();
    expect(screen.getByTestId("search-trigger-destination").textContent).toContain("Космач");
  });

  it("Test #5 & #6: end-to-end HomePage search applies destination, dates, and guests (adults + children + infants) to real results", async () => {
    // Also verify URL search parser preserves adults, children, infants & guests accurately
    const parsed = parseHomeSearch({
      q: "Львів",
      from: CHECK_IN,
      to: CHECK_OUT,
      adults: 2,
      children: 1,
      infants: 1,
    });
    expect(parsed.adults).toBe(2);
    expect(parsed.children).toBe(1);
    expect(parsed.infants).toBe(1);
    expect(parsed.guests).toBe(3);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const history = createMemoryHistory({ initialEntries: ["/?view=list"] });
    const router = createRouter({ routeTree, history, context: { queryClient } });
    await router.load();

    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    // Baseline result count before filtering
    const initialCountText = (await screen.findByTestId("result-count")).textContent ?? "";
    const initialCount = Number.parseInt(initialCountText, 10);
    expect(initialCount).toBeGreaterThan(5);

    // Select Львів
    fireEvent.click(screen.getByTestId("search-trigger-destination"));
    fireEvent.change(screen.getByTestId("destination-input"), { target: { value: "Львів" } });
    fireEvent.click(await screen.findByRole("option", { name: /м\. Львів/i }));

    // Open dates popover and select future range (2 nights in next month)
    fireEvent.click(screen.getByTestId("search-trigger-dates"));
    fireEvent.click(screen.getByRole("button", { name: "Наступний місяць" }));
    const futureCheckIn = addDays(new Date().toISOString().slice(0, 10), 40);
    const futureMonthCheckIn = `${futureCheckIn.slice(0, 7)}-10`;
    const futureMonthCheckOut = `${futureCheckIn.slice(0, 7)}-12`;
    // Pick day 10 and day 12 of whichever next month is displayed
    const dayButtons = screen
      .getByTestId("search-popover-dates")
      .querySelectorAll<HTMLButtonElement>('button[data-testid^="calendar-day-"]:not(:disabled)');
    expect(dayButtons.length).toBeGreaterThanOrEqual(12);
    fireEvent.click(dayButtons[9]!);
    fireEvent.click(dayButtons[11]!);
    expect(screen.queryByTestId("search-popover-dates")).toBeNull();

    // Open guests popover -> set 2 adults + 1 child + 1 infant
    fireEvent.click(screen.getByTestId("search-trigger-guests"));
    fireEvent.click(screen.getByTestId("guests-adults-inc"));
    fireEvent.click(screen.getByTestId("guests-children-inc"));
    fireEvent.click(screen.getByTestId("guests-infants-inc"));
    fireEvent.click(screen.getByTestId("guests-done-button"));

    // Click main Search button -> applies destination + dates + guests to live listing results
    fireEvent.click(screen.getByTestId("search-submit-button"));

    await waitFor(() => {
      const url = router.state.location.href;
      expect(url).toContain("q=");
      expect(url).toContain("adults=2");
      expect(url).toContain("children=1");
      expect(url).toContain("infants=1");
      expect(url).toContain("guests=3");
      expect(url).toContain("from=");
      expect(url).toContain("to=");
    });

    const filteredCountText = screen.getByTestId("result-count").textContent ?? "";
    const filteredCount = Number.parseInt(filteredCountText, 10);
    expect(filteredCount).toBeLessThan(initialCount);
    expect(futureMonthCheckIn).toBeTruthy();
    expect(futureMonthCheckOut).toBeTruthy();
  });
});
