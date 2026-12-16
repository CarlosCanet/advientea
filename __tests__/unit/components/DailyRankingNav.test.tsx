import type { ComponentProps, MouseEvent } from "react";

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import DailyRankingNav from "@/components/ranking/DailyRankingNav";

// There is no app router in jsdom, so a click on next/link could not navigate; a plain anchor keeps href, the
// accessible name and any onClick, and stops jsdom's own navigation.
vi.mock("next/link", () => ({
  default: ({
    href,
    onClick,
    ...props
  }: Omit<ComponentProps<"a">, "href"> & {
    href: string | { pathname?: string };
    prefetch?: boolean | null;
    replace?: boolean;
    scroll?: boolean;
  }) => {
    const anchorProps = Object.fromEntries(
      Object.entries(props).filter(([key]) => !["prefetch", "replace", "scroll"].includes(key)),
    );
    return (
      <a
        href={typeof href === "string" ? href : href.pathname}
        onClick={(event: MouseEvent<HTMLAnchorElement>) => {
          onClick?.(event);
          event.preventDefault();
        }}
        {...anchorProps}
      />
    );
  },
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  usePathname: () => "/ranking/day/3",
  useRouter: () => ({ back: vi.fn(), prefetch: vi.fn(), push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

/** The props as specified, kept here so the test does not lean on the component's own types. */
type Status = "open" | "pending" | "upcoming";
interface Day {
  dayNumber: number;
  status: Status;
}
interface DailyRankingNavProps {
  dayNumber: number;
  days: ReadonlyArray<Day>;
  relativeLabel: string;
  teaDayHref: string;
}

const TEA_DAY_HREF = "/teaDay/day-id-3";
/** Any wording of the note that tonight's ranking is coming, so its absence is checked whatever the day number. */
const ANY_PENDING_NOTE = /El ranking de(l día \d+| hoy) se desvela/;
const TITLE = "Ranking diario · elige un día";
const GENERIC_FOOTER = "Cada ranking se desvela a las 20:00 h de su día.";

/** Ten days: 1 to 5 open, 6 pending (it is that day, before 20:00), 7 to 10 upcoming. */
const DAYS: ReadonlyArray<Day> = Array.from({ length: 10 }, (_, index) => {
  const dayNumber = index + 1;
  if (dayNumber <= 5) {
    return { dayNumber, status: "open" };
  }
  return { dayNumber, status: dayNumber === 6 ? "pending" : "upcoming" };
});

/** Ten days: 1 to 5 open, 6 to 10 upcoming, none pending (it is past 20:00). */
const DAYS_WITHOUT_PENDING: ReadonlyArray<Day> = DAYS.map((day) =>
  day.status === "pending" ? { ...day, status: "upcoming" } : day,
);

/** Ten days, all open: the edition is over. */
const ALL_OPEN: ReadonlyArray<Day> = DAYS.map((day) => ({ ...day, status: "open" }));

function renderNav(overrides: Partial<DailyRankingNavProps> = {}) {
  const props: DailyRankingNavProps = {
    dayNumber: 3,
    days: DAYS,
    relativeLabel: "martes",
    teaDayHref: TEA_DAY_HREF,
    ...overrides,
  };
  return render(<DailyRankingNav {...props} />);
}

function trigger(dayNumber: number, relativeLabel: string) {
  return screen.getByRole("button", { name: `Día ${dayNumber}, ${relativeLabel}. Elegir otro día` });
}

/**
 * The accessible name of a day's link in the picker, «Día n». jsdom's name computation drops the space between a
 * visually hidden «Día » and the visible number that browsers keep, so the space is optional here; the link's
 * textContent is checked exactly where it matters.
 */
function dayLinkName(dayNumber: number): RegExp {
  return new RegExp(`^Día ?${dayNumber}$`);
}

function teaLinkName(dayNumber: number) {
  return `Ver el Té del día ${dayNumber}`;
}

/** How long a tooltip would take to open after hover or focus, with room to spare. */
const TOOLTIP_WAIT_MS = 1000;

/**
 * Any innermost element outside the link whose text is the link's name, as a tooltip would show it. The link holds
 * its name only in `aria-label`, so its own content never matches.
 */
function isTooltipText(text: string) {
  return (_: string, element: Element | null) =>
    element !== null &&
    element.closest("a") === null &&
    element.textContent === text &&
    ![...element.children].some((child) => child.textContent === text);
}

async function expectNoTooltipAfterAWhile(dayNumber: number) {
  await new Promise((resolve) => setTimeout(resolve, TOOLTIP_WAIT_MS));
  expect(screen.queryByText(isTooltipText(teaLinkName(dayNumber)))).not.toBeInTheDocument();
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
}

async function openPicker(user: ReturnType<typeof userEvent.setup>, dayNumber: number, relativeLabel: string) {
  await user.click(trigger(dayNumber, relativeLabel));
  return screen.findByRole("dialog");
}

describe("DailyRankingNav", () => {
  describe("arrows", () => {
    it("links to the previous and the next day when both are open", () => {
      renderNav({ dayNumber: 3, days: ALL_OPEN });

      expect(screen.getByRole("link", { name: "Ranking del día 2" })).toHaveAttribute("href", "/ranking/day/2");
      expect(screen.getByRole("link", { name: "Ranking del día 4" })).toHaveAttribute("href", "/ranking/day/4");
      expect(screen.queryAllByRole("link", { name: /^Ranking del día \d+$/ })).toHaveLength(2);
    });

    it("has no previous arrow on day 1", () => {
      renderNav({ dayNumber: 1, relativeLabel: "domingo" });

      expect(screen.getByRole("link", { name: "Ranking del día 2" })).toHaveAttribute("href", "/ranking/day/2");
      expect(screen.queryAllByRole("link", { name: /^Ranking del día \d+$/ })).toHaveLength(1);
    });

    it("has no next arrow when the next day is pending", () => {
      renderNav({ dayNumber: 5, relativeLabel: "ayer" });

      expect(screen.getByRole("link", { name: "Ranking del día 4" })).toHaveAttribute("href", "/ranking/day/4");
      expect(screen.queryByRole("link", { name: "Ranking del día 6" })).not.toBeInTheDocument();
      expect(screen.queryAllByRole("link", { name: /^Ranking del día \d+$/ })).toHaveLength(1);
    });

    it("has no next arrow when the next day is upcoming", () => {
      renderNav({ dayNumber: 5, days: DAYS_WITHOUT_PENDING, relativeLabel: "hoy" });

      expect(screen.queryByRole("link", { name: "Ranking del día 6" })).not.toBeInTheDocument();
      expect(screen.queryAllByRole("link", { name: /^Ranking del día \d+$/ })).toHaveLength(1);
    });

    it("has no next arrow on the last day", () => {
      renderNav({ dayNumber: 10, days: ALL_OPEN, relativeLabel: "jueves" });

      expect(screen.getByRole("link", { name: "Ranking del día 9" })).toHaveAttribute("href", "/ranking/day/9");
      expect(screen.queryAllByRole("link", { name: /^Ranking del día \d+$/ })).toHaveLength(1);
    });

    it("skips a previous day that is not open and points to the open one before it", () => {
      const days = ALL_OPEN.map((day) => (day.dayNumber === 2 ? { ...day, status: "upcoming" as const } : day));

      renderNav({ dayNumber: 3, days });

      expect(screen.queryByRole("link", { name: "Ranking del día 2" })).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Ranking del día 1" })).toHaveAttribute("href", "/ranking/day/1");
      expect(screen.getByRole("link", { name: "Ranking del día 4" })).toHaveAttribute("href", "/ranking/day/4");
      expect(screen.queryAllByRole("link", { name: /^Ranking del día \d+$/ })).toHaveLength(2);
    });

    it("has no previous arrow when no day before is open", () => {
      const days = ALL_OPEN.map((day) => (day.dayNumber <= 2 ? { ...day, status: "upcoming" as const } : day));

      renderNav({ dayNumber: 3, days });

      expect(screen.getByRole("link", { name: "Ranking del día 4" })).toHaveAttribute("href", "/ranking/day/4");
      expect(screen.queryAllByRole("link", { name: /^Ranking del día \d+$/ })).toHaveLength(1);
    });

    describe("across a day with no ranking", () => {
      /** Ten days: 1 to 4 open, 5 upcoming (no row), 6 to 10 open. */
      const WITH_GAP: ReadonlyArray<Day> = ALL_OPEN.map((day) =>
        day.dayNumber === 5 ? { ...day, status: "upcoming" } : day,
      );

      it("points back to the nearest open day before the gap", () => {
        renderNav({ dayNumber: 6, days: WITH_GAP, relativeLabel: "lunes" });

        expect(screen.getByRole("link", { name: "Ranking del día 4" })).toHaveAttribute("href", "/ranking/day/4");
        expect(screen.getByRole("link", { name: "Ranking del día 7" })).toHaveAttribute("href", "/ranking/day/7");
        expect(screen.queryByRole("link", { name: "Ranking del día 5" })).not.toBeInTheDocument();
        expect(screen.queryAllByRole("link", { name: /^Ranking del día \d+$/ })).toHaveLength(2);
      });

      it("points forward to the nearest open day after the gap", () => {
        renderNav({ dayNumber: 4, days: WITH_GAP, relativeLabel: "viernes" });

        expect(screen.getByRole("link", { name: "Ranking del día 3" })).toHaveAttribute("href", "/ranking/day/3");
        expect(screen.getByRole("link", { name: "Ranking del día 6" })).toHaveAttribute("href", "/ranking/day/6");
        expect(screen.queryByRole("link", { name: "Ranking del día 5" })).not.toBeInTheDocument();
        expect(screen.queryAllByRole("link", { name: /^Ranking del día \d+$/ })).toHaveLength(2);
      });
    });

    it("skips several days in a row that are not open, whatever their status", () => {
      const days: ReadonlyArray<Day> = [
        { dayNumber: 1, status: "open" },
        { dayNumber: 2, status: "upcoming" },
        { dayNumber: 3, status: "pending" },
        { dayNumber: 4, status: "upcoming" },
        { dayNumber: 5, status: "open" },
      ];

      renderNav({ dayNumber: 5, days, relativeLabel: "lunes" });
      expect(screen.getByRole("link", { name: "Ranking del día 1" })).toHaveAttribute("href", "/ranking/day/1");
      expect(screen.queryAllByRole("link", { name: /^Ranking del día \d+$/ })).toHaveLength(1);
    });

    it("skips several days in a row that are not open on the way forward", () => {
      const days: ReadonlyArray<Day> = [
        { dayNumber: 1, status: "open" },
        { dayNumber: 2, status: "upcoming" },
        { dayNumber: 3, status: "pending" },
        { dayNumber: 4, status: "upcoming" },
        { dayNumber: 5, status: "open" },
      ];

      renderNav({ dayNumber: 1, days, relativeLabel: "lunes" });
      expect(screen.getByRole("link", { name: "Ranking del día 5" })).toHaveAttribute("href", "/ranking/day/5");
      expect(screen.queryAllByRole("link", { name: /^Ranking del día \d+$/ })).toHaveLength(1);
    });

    it("has no next arrow when every later day is upcoming or pending", () => {
      /** Days 1 to 4 open, 5 upcoming (no row), 6 pending, 7 to 10 upcoming. */
      const days = DAYS.map((day) => (day.dayNumber === 5 ? { ...day, status: "upcoming" as const } : day));

      renderNav({ dayNumber: 4, days, relativeLabel: "viernes" });

      expect(screen.getByRole("link", { name: "Ranking del día 3" })).toHaveAttribute("href", "/ranking/day/3");
      expect(screen.queryAllByRole("link", { name: /^Ranking del día \d+$/ })).toHaveLength(1);
    });

    it("has no arrows around a pending day shown with no open neighbours", () => {
      const days: ReadonlyArray<Day> = [
        { dayNumber: 1, status: "pending" },
        { dayNumber: 2, status: "upcoming" },
      ];

      renderNav({ dayNumber: 1, days, relativeLabel: "hoy" });

      expect(screen.queryAllByRole("link", { name: /^Ranking del día \d+$/ })).toHaveLength(0);
    });
  });

  describe("trigger", () => {
    it("names the day shown, how it reads, and what it does", () => {
      renderNav({ dayNumber: 3, relativeLabel: "martes" });

      expect(trigger(3, "martes")).toBeInTheDocument();
    });

    it("uses the relative label it is given", () => {
      renderNav({ dayNumber: 5, relativeLabel: "ayer" });

      expect(trigger(5, "ayer")).toBeInTheDocument();
    });
  });

  describe("link to the day's tea", () => {
    it.each([
      { dayNumber: 3, relativeLabel: "martes", teaDayHref: TEA_DAY_HREF },
      { dayNumber: 6, relativeLabel: "hoy", teaDayHref: "/teaDay/another-id" },
      { dayNumber: 10, relativeLabel: "jueves", teaDayHref: "/teaDay/last" },
    ])("links day $dayNumber to $teaDayHref, once", ({ dayNumber, relativeLabel, teaDayHref }) => {
      renderNav({ dayNumber, days: ALL_OPEN, relativeLabel, teaDayHref });

      const links = screen.getAllByRole("link", { name: teaLinkName(dayNumber) });
      expect(links).toHaveLength(1);
      expect(links[0]).toHaveAttribute("href", teaDayHref);
    });

    it("shows the word Té in the brand's italics after an icon hidden from assistive tech", () => {
      renderNav({ dayNumber: 3 });

      const link = screen.getByRole("link", { name: teaLinkName(3) });
      expect(link.textContent).toBe("Té");
      const italics = [...link.querySelectorAll(".italic")];
      expect(italics.map((element) => element.textContent)).toEqual(["Té"]);
      const icon = link.querySelector("svg");
      expect(icon).not.toBeNull();
      expect(icon).toHaveAttribute("aria-hidden", "true");
    });

    it.each([
      { arrows: "only a next arrow", dayNumber: 1, days: ALL_OPEN, relativeLabel: "domingo" },
      { arrows: "both arrows", dayNumber: 3, days: ALL_OPEN, relativeLabel: "martes" },
      { arrows: "only a previous arrow", dayNumber: 10, days: ALL_OPEN, relativeLabel: "jueves" },
      {
        arrows: "no arrows",
        dayNumber: 1,
        days: [
          { dayNumber: 1, status: "pending" },
          { dayNumber: 2, status: "upcoming" },
        ] satisfies ReadonlyArray<Day>,
        relativeLabel: "hoy",
      },
    ])("is there with $arrows", ({ dayNumber, days, relativeLabel }) => {
      renderNav({ dayNumber, days, relativeLabel, teaDayHref: "/teaDay/any" });

      expect(screen.getByRole("link", { name: teaLinkName(dayNumber) })).toHaveAttribute("href", "/teaDay/any");
    });

    it("opens no tooltip when focused from the keyboard", async () => {
      const user = userEvent.setup();
      renderNav({ dayNumber: 3 });
      const link = screen.getByRole("link", { name: teaLinkName(3) });

      for (let presses = 0; presses < 10 && document.activeElement !== link; presses++) {
        await user.tab();
      }
      expect(link).toHaveFocus();

      await expectNoTooltipAfterAWhile(3);
    });

    it("opens no tooltip on pointer hover", async () => {
      const user = userEvent.setup();
      renderNav({ dayNumber: 6, relativeLabel: "hoy" });

      await user.hover(screen.getByRole("link", { name: teaLinkName(6) }));

      await expectNoTooltipAfterAWhile(6);
    });
  });

  describe("pending note", () => {
    it("says the next day's ranking comes out tonight when the next day is pending", () => {
      const { container } = renderNav({ dayNumber: 5, relativeLabel: "ayer" });

      expect(container.textContent).toContain("El ranking del día 6 se desvela hoy a las 20:00 h");
    });

    it("puts the hourglass inside the note's text, so it stays right before the words when they wrap", () => {
      renderNav({ dayNumber: 5, relativeLabel: "ayer" });

      const note = screen.getByText("El ranking del día 6 se desvela hoy a las 20:00 h");
      const icon = note.querySelector("svg");
      expect(icon).not.toBeNull();
      expect(icon).toHaveAttribute("aria-hidden", "true");
    });

    it("says nothing on an older day, even with a day pending", () => {
      const { container } = renderNav({ dayNumber: 3 });

      expect(container.textContent).not.toMatch(ANY_PENDING_NOTE);
    });

    it("says nothing when the day shown is the pending one", () => {
      const { container } = renderNav({ dayNumber: 6, relativeLabel: "hoy" });

      expect(container.textContent).not.toMatch(ANY_PENDING_NOTE);
    });

    it("says nothing when the day after next is pending but the next one has no ranking", () => {
      /** Days 1 to 4 open, 5 upcoming (no row), 6 pending, 7 to 10 upcoming. */
      const days = DAYS.map((day) => (day.dayNumber === 5 ? { ...day, status: "upcoming" as const } : day));

      const { container } = renderNav({ dayNumber: 4, days, relativeLabel: "viernes" });

      expect(container.textContent).not.toMatch(ANY_PENDING_NOTE);
    });

    it("says nothing when the next day is upcoming and none is pending", () => {
      const { container } = renderNav({ dayNumber: 5, days: DAYS_WITHOUT_PENDING, relativeLabel: "hoy" });

      expect(container.textContent).not.toMatch(ANY_PENDING_NOTE);
    });
  });

  describe("picker", () => {
    it("is closed until the trigger is activated", () => {
      renderNav();

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    });

    it("opens with its title and one list item per day, in order", async () => {
      const user = userEvent.setup();
      renderNav();

      const dialog = await openPicker(user, 3, "martes");

      expect(dialog.textContent).toContain(TITLE);
      const items = within(within(dialog).getByRole("list")).getAllByRole("listitem");
      expect(items.map((item) => item.textContent)).toEqual([
        "Día 1",
        "Día 2",
        "Día 3",
        "Día 4",
        "Día 5",
        "Día 6: se desvela hoy a las 20:00 h",
        "Día 7: aún sin ranking",
        "Día 8: aún sin ranking",
        "Día 9: aún sin ranking",
        "Día 10: aún sin ranking",
      ]);
    });

    it("links every open day to its ranking and no other day", async () => {
      const user = userEvent.setup();
      renderNav();

      const dialog = await openPicker(user, 3, "martes");

      const items = within(within(dialog).getByRole("list")).getAllByRole("listitem");
      items.slice(0, 5).forEach((item, index) => {
        const dayNumber = index + 1;
        const links = within(item).getAllByRole("link");
        expect(links).toHaveLength(1);
        expect(links[0]).toHaveAccessibleName(dayLinkName(dayNumber));
        expect(links[0]).toHaveTextContent(`Día ${dayNumber}`, { normalizeWhitespace: false });
        expect(links[0]).toHaveAttribute("href", `/ranking/day/${dayNumber}`);
      });
      for (const item of items.slice(5)) {
        expect(within(item).queryByRole("link")).not.toBeInTheDocument();
      }
    });

    it("marks the day shown as the current page and only that one", async () => {
      const user = userEvent.setup();
      renderNav();

      const dialog = await openPicker(user, 3, "martes");

      expect(within(dialog).getByRole("link", { name: dayLinkName(3) })).toHaveAttribute("aria-current", "page");
      for (const dayNumber of [1, 2, 4, 5]) {
        expect(within(dialog).getByRole("link", { name: dayLinkName(dayNumber) })).not.toHaveAttribute("aria-current");
      }
    });

    it("does not link the day shown when it is the pending one", async () => {
      const user = userEvent.setup();
      renderNav({ dayNumber: 6, relativeLabel: "hoy" });

      const dialog = await openPicker(user, 6, "hoy");

      const items = within(within(dialog).getByRole("list")).getAllByRole("listitem");
      expect(items[5].textContent).toBe("Día 6: se desvela hoy a las 20:00 h");
      expect(within(items[5]).queryByRole("link")).not.toBeInTheDocument();
    });

    it("names the pending day in its footer", async () => {
      const user = userEvent.setup();
      renderNav();

      const dialog = await openPicker(user, 3, "martes");

      expect(dialog.textContent).toContain("El de hoy (día 6) se desvela a las 20:00 h.");
      expect(dialog.textContent).not.toContain(GENERIC_FOOTER);
    });

    it("explains when each ranking comes out when no day is pending", async () => {
      const user = userEvent.setup();
      renderNav({ days: DAYS_WITHOUT_PENDING });

      const dialog = await openPicker(user, 3, "martes");

      expect(dialog.textContent).toContain(GENERIC_FOOTER);
      expect(dialog.textContent).not.toContain("El de hoy");
    });

    it("closes when a day is chosen", async () => {
      const user = userEvent.setup();
      renderNav();

      const dialog = await openPicker(user, 3, "martes");
      await user.click(within(dialog).getByRole("link", { name: dayLinkName(2) }));

      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
    });
  });
});
