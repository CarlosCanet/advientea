import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BadgeKey } from "@/lib/badge-rules";
import type { BadgeProgress } from "@/lib/badge-view";
import type { BadgeSection } from "@/lib/services/badge-service";

import { markBadgeSeenAction } from "@/app/actions/badgeActions";
import BadgeEditionSection from "@/components/badges/BadgeEditionSection";
import { useMediaQuery } from "@/lib/use-media-query";

vi.mock("@/app/actions/badgeActions", () => ({ markBadgeSeenAction: vi.fn() }));
vi.mock("@/lib/use-media-query", () => ({ useMediaQuery: vi.fn(() => true) }));

const YEAR = 2026;
const DAYS = [1, 9, 17] as const;

function badge(
  key: BadgeKey,
  name: string,
  description: string,
  overrides: Partial<Omit<BadgeProgress, "description" | "key" | "name">> = {},
): BadgeProgress {
  return {
    description,
    isUnseen: false,
    key,
    name,
    progress: 0,
    thresholds: DAYS,
    tier: 0,
    ...overrides,
    tierReachedAt: overrides.tierReachedAt ?? (overrides.thresholds ?? DAYS).map(() => null),
  };
}

/** The reveal of a December day of 2026, 20:00 Madrid. */
function reveal(day: number): Date {
  return new Date(`2026-12-${String(day).padStart(2, "0")}T20:00:00+01:00`);
}

/** Six earned (two of them unseen) and six not, in the catalogue's order. */
const BADGES: ReadonlyArray<BadgeProgress> = [
  badge("participant", "ParticipanTé", "Té inscribisTé en la edición", {
    progress: 1,
    thresholds: [1],
    tier: 1,
    tierReachedAt: [reveal(1)],
  }),
  badge("story", "HistorianTé", "ContasTé la historia de tu Té", { thresholds: [1, 2, 3] }),
  badge("guess-days", "AdivinanTé", "InTéntasTé adivinar", {
    isUnseen: true,
    progress: 10,
    tier: 2,
    tierReachedAt: [reveal(1), reveal(9), null],
  }),
  badge("tea-type", "InfusanTé", "AcertasTé el tipo de té", {
    progress: 3,
    tier: 1,
    tierReachedAt: [reveal(2), null, null],
  }),
  badge("tea-name", "NombranTé", "AcertasTé el nombre del té", { thresholds: [1, 3, 7] }),
  badge("ingredients", "IngredianTé", "AcertasTé ingredienTés"),
  badge("early-guess", "MadruganTé", "AcertasTé algo del Té antes de las 13:00 h", {
    progress: 2,
    tier: 1,
    tierReachedAt: [reveal(3), null, null],
  }),
  badge("late-guess", "ApuranTé", "AcertasTé algo del Té en los últimos 15 minutos"),
  badge("whole-tea", "InTéligenTé", "Tu mejor día en puntos del Té", {
    isUnseen: true,
    progress: 662,
    thresholds: [1, 401, 800],
    tier: 2,
    tierReachedAt: [reveal(2), reveal(11), null],
  }),
  badge("author", "DeTéctive", "AcertasTé quién era le ProponenTé"),
  badge("daily-leader", "Tétera", "EncabezasTé el ranking del día", {
    progress: 1,
    thresholds: [1, 2, 3],
    tier: 1,
    tierReachedAt: [reveal(4), null, null],
  }),
  badge("unguessed-tea", "PaqueTé", "Nadie acertó nada de tu Té", { thresholds: [1] }),
];

const LABELS = [
  "ParticipanTé: conseguido",
  "HistorianTé: sin conseguir",
  "AdivinanTé: nivel 2 de 3, nuevo",
  "InfusanTé: nivel 1 de 3",
  "NombranTé: sin conseguir",
  "IngredianTé: sin conseguir",
  "MadruganTé: nivel 1 de 3",
  "ApuranTé: sin conseguir",
  "InTéligenTé: nivel 2 de 3, nuevo",
  "DeTéctive: sin conseguir",
  "Tétera: nivel 1 de 3",
  "PaqueTé: sin conseguir",
];

/** What the service gives someone who does not play: every badge at tier 0. */
const OUTSIDER_BADGES: ReadonlyArray<BadgeProgress> = BADGES.map((entry) => ({
  ...entry,
  isUnseen: false,
  progress: 0,
  tier: 0,
  tierReachedAt: entry.thresholds.map(() => null),
}));

const DATE_PATTERN = /\d{2}\/\d{2}\/\d{4}/;

const HINT = "Toca un logro para ver cómo sube de nivel.";
const OUTSIDER_NOTE = "Los logros son para quienes juegan la edición.";

function section(overrides: Partial<BadgeSection> = {}): BadgeSection {
  return {
    badges: [...BADGES],
    earnedCount: 6,
    isActive: true,
    isFinished: false,
    isInsider: true,
    isNameReleased: false,
    // The names reveal of an edition whose last day is the 24th: no date in the texts may be fixed.
    lastRevealAt: new Date("2026-12-24T20:00:00+01:00"),
    year: YEAR,
    ...overrides,
  };
}

function renderSection(overrides: Partial<BadgeSection> = {}) {
  return render(<BadgeEditionSection section={section(overrides)} />);
}

function shelfButtons() {
  return within(screen.getByRole("list")).getAllByRole("button");
}

/** The shelf button of a badge, found even while a modal detail hides the rest of the page. */
function shelfButton(key: BadgeKey) {
  const button = document.querySelector(`[data-slot="badge-button"][data-badge-key="${key}"]`);
  if (!(button instanceof HTMLButtonElement)) {
    throw new Error(`no shelf button for ${key}`);
  }
  return button;
}

function unseenDot(button: HTMLElement) {
  return button.querySelector('[data-slot="badge-unseen-dot"]');
}

/** An element's text as one line, whatever inline markup (an italic «té», a screen-reader span) splits it. */
function textOf(element: Element | undefined): string {
  return (element?.textContent ?? "").replace(/\s+/g, " ").trim();
}

function levelsOf(dialog: HTMLElement) {
  return dialog.querySelector('[data-slot="badge-levels"]');
}

function levelRows(dialog: HTMLElement): Array<HTMLElement> {
  return Array.from(levelsOf(dialog)?.querySelectorAll<HTMLElement>('[data-slot="badge-level"]') ?? []);
}

function nextRows(dialog: HTMLElement): Array<HTMLElement> {
  return levelRows(dialog).filter((row) => row.getAttribute("data-next") === "true");
}

function clockLineOf(dialog: HTMLElement): null | string {
  const line = dialog.querySelector('[data-slot="badge-clock-line"]');
  return line ? textOf(line) : null;
}

async function openBadge(label: string) {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: label }));
  const dialog = await screen.findByRole("dialog");
  return { dialog, user };
}

beforeEach(() => {
  vi.mocked(markBadgeSeenAction).mockReset().mockResolvedValue({ message: "", success: true });
  vi.mocked(useMediaQuery).mockReset().mockReturnValue(true);
});

describe("BadgeEditionSection", () => {
  describe("shelf", () => {
    it("shows an insider's active edition with its title, count, badges in order and hint", () => {
      renderSection();

      expect(screen.getByRole("heading", { level: 2, name: `Edición ${YEAR}` })).toBeInTheDocument();
      const count = document.querySelector('[data-slot="badge-count"]');
      expect(count).not.toBeNull();
      expect(count).toHaveTextContent("6 de 12 logros conseguidos");
      expect(screen.getByText(HINT)).toBeInTheDocument();
      expect(screen.queryByText(OUTSIDER_NOTE)).not.toBeInTheDocument();

      const list = screen.getByRole("list");
      expect(within(list).getAllByRole("listitem")).toHaveLength(BADGES.length);
      const buttons = shelfButtons();
      expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual(LABELS);
      for (const [index, button] of buttons.entries()) {
        expect(button).toHaveAttribute("type", "button");
        expect(button).toHaveAttribute("aria-haspopup", "dialog");
        expect(button).toHaveAttribute("data-slot", "badge-button");
        expect(button).toHaveAttribute("data-badge-key", BADGES[index].key);
      }
    });

    it("leaves out the hint but keeps the count when the edition is not active", () => {
      renderSection({ isActive: false });

      expect(screen.queryByText(HINT)).not.toBeInTheDocument();
      expect(document.querySelector('[data-slot="badge-count"]')).toHaveTextContent("6 de 12");
      expect(screen.queryByText(OUTSIDER_NOTE)).not.toBeInTheDocument();
    });

    it("tells an outsider the badges are for players, with no count and no hint", () => {
      renderSection({ isInsider: false });

      expect(screen.getByRole("heading", { level: 2, name: `Edición ${YEAR}` })).toBeInTheDocument();
      expect(screen.getByText(OUTSIDER_NOTE)).toBeInTheDocument();
      expect(document.querySelector('[data-slot="badge-count"]')).toBeNull();
      expect(screen.queryByText(HINT)).not.toBeInTheDocument();
      expect(shelfButtons()).toHaveLength(BADGES.length);
    });

    it("marks only the unseen badges with the amber dot", () => {
      renderSection();

      const withDot = shelfButtons()
        .filter((button) => unseenDot(button) !== null)
        .map((button) => button.getAttribute("data-badge-key"));
      expect(withDot).toEqual(["guess-days", "whole-tea"]);
      expect(unseenDot(shelfButton("guess-days"))).toHaveAttribute("aria-hidden", "true");
    });
  });

  describe("marking as seen", () => {
    it("marks an unseen badge as seen once when it is opened, and drops its dot and «, nuevo»", async () => {
      renderSection();
      const button = shelfButton("guess-days");

      await openBadge("AdivinanTé: nivel 2 de 3, nuevo");

      await waitFor(() => {
        expect(markBadgeSeenAction).toHaveBeenCalledTimes(1);
      });
      expect(markBadgeSeenAction).toHaveBeenCalledWith(YEAR, "guess-days");
      expect(unseenDot(button)).toBeNull();
      expect(button).toHaveAttribute("aria-label", "AdivinanTé: nivel 2 de 3");
      expect(unseenDot(shelfButton("whole-tea"))).not.toBeNull();
    });

    it("does not call the action for a badge already seen", async () => {
      renderSection();

      await openBadge("InfusanTé: nivel 1 de 3");

      expect(markBadgeSeenAction).not.toHaveBeenCalled();
    });

    it("does not call the action again when the same badge is closed and opened again", async () => {
      renderSection();

      const { user } = await openBadge("AdivinanTé: nivel 2 de 3, nuevo");
      await waitFor(() => {
        expect(markBadgeSeenAction).toHaveBeenCalledTimes(1);
      });
      await user.keyboard("{Escape}");
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });

      await user.click(screen.getByRole("button", { name: "AdivinanTé: nivel 2 de 3" }));
      await screen.findByRole("dialog");

      expect(markBadgeSeenAction).toHaveBeenCalledTimes(1);
    });

    it("shows a badge seen at one level as unseen again when it arrives at a higher level, and marks it again", async () => {
      const { rerender } = renderSection();

      const { user } = await openBadge("AdivinanTé: nivel 2 de 3, nuevo");
      await waitFor(() => {
        expect(markBadgeSeenAction).toHaveBeenCalledTimes(1);
      });
      await user.keyboard("{Escape}");
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
      expect(unseenDot(shelfButton("guess-days"))).toBeNull();

      const levelledUp = BADGES.map((entry) =>
        entry.key === "guess-days"
          ? {
              ...entry,
              isUnseen: true,
              progress: 17,
              tier: 3 as const,
              tierReachedAt: [reveal(1), reveal(9), reveal(12)],
            }
          : entry,
      );
      rerender(<BadgeEditionSection section={section({ badges: levelledUp })} />);

      const button = shelfButton("guess-days");
      expect(unseenDot(button)).not.toBeNull();
      expect(button).toHaveAttribute("aria-label", "AdivinanTé: nivel 3 de 3, nuevo");

      await user.click(button);
      await screen.findByRole("dialog");

      await waitFor(() => {
        expect(markBadgeSeenAction).toHaveBeenCalledTimes(2);
      });
      expect(markBadgeSeenAction).toHaveBeenLastCalledWith(YEAR, "guess-days");
      expect(unseenDot(shelfButton("guess-days"))).toBeNull();
    });
  });

  describe("detail", () => {
    it("shows an insider a days badge: name, phrase, figure, three dated levels, the next one and the clock line", async () => {
      renderSection();

      const { dialog } = await openBadge("AdivinanTé: nivel 2 de 3, nuevo");

      expect(dialog).toHaveAccessibleName("AdivinanTé");
      expect(dialog).toHaveAccessibleDescription("InTéntasTé adivinar");
      expect(textOf(dialog)).toMatch(/Llevas 10\s*días/);

      const levels = levelsOf(dialog);
      expect(levels?.tagName).toBe("OL");
      const rows = levelRows(dialog);
      expect(rows.map((row) => row.getAttribute("data-tier"))).toEqual(["1", "2", "3"]);
      expect(rows.map((row) => row.getAttribute("data-reached"))).toEqual(["true", "true", "false"]);
      expect(textOf(rows[0])).toContain("Nivel 1");
      expect(textOf(rows[0])).toContain("1 día");
      expect(textOf(rows[0])).toContain("Conseguido el 01/12/2026");
      expect(textOf(rows[1])).toContain("Nivel 2");
      expect(textOf(rows[1])).toContain("9 días");
      expect(textOf(rows[1])).toContain("Conseguido el 09/12/2026");
      expect(textOf(rows[2])).toContain("Nivel 3");
      expect(textOf(rows[2])).toContain("17 días");
      expect(textOf(rows[2])).toContain("sin conseguir");
      expect(textOf(rows[2])).not.toMatch(DATE_PATTERN);

      expect(nextRows(dialog)).toEqual([rows[2]]);
      expect(textOf(rows[2])).toContain("Faltan 7 días");

      expect(clockLineOf(dialog)).toBe("Se actualiza cada día a las 20:00 h.");
    });

    it("drops the old ladder and the old two lines", async () => {
      renderSection();

      const { dialog } = await openBadge("AdivinanTé: nivel 2 de 3, nuevo");

      expect(dialog.querySelector('[data-slot="badge-ladder"]')).toBeNull();
      expect(textOf(dialog)).not.toContain("Nivel máximo");
      expect(textOf(dialog)).not.toContain("Cuenta ");
      expect(textOf(dialog)).not.toContain("Te faltan");
    });

    it("shows InTéligenTé in points: the best day, the levels and what is missing", async () => {
      renderSection();

      const { dialog } = await openBadge("InTéligenTé: nivel 2 de 3, nuevo");

      expect(textOf(dialog)).toMatch(/Tu mejor día: 662\s*puntos/);
      const rows = levelRows(dialog);
      expect(textOf(rows[0])).toContain("1 punto en un día");
      expect(textOf(rows[1])).toContain("401 puntos en un día");
      expect(textOf(rows[2])).toContain("800 puntos en un día");
      expect(rows.map((row) => row.getAttribute("data-reached"))).toEqual(["true", "true", "false"]);
      expect(textOf(rows[0])).toContain("02/12/2026");
      expect(textOf(rows[1])).toContain("11/12/2026");
      expect(nextRows(dialog)).toEqual([rows[2]]);
      expect(textOf(rows[2])).toContain("Faltan 138 puntos");
    });

    it("highlights level 1 as the next one of a badge not earned yet", async () => {
      renderSection();

      const { dialog } = await openBadge("NombranTé: sin conseguir");

      const rows = levelRows(dialog);
      expect(rows.map((row) => row.getAttribute("data-reached"))).toEqual(["false", "false", "false"]);
      expect(nextRows(dialog)).toEqual([rows[0]]);
      expect(textOf(rows[0])).toContain("Falta 1 día");
      expect(textOf(dialog)).toMatch(/Llevas 0\s*días/);
    });

    it("shows a single-tier badge with one level and no label, no figure and no next level", async () => {
      renderSection();

      const { dialog } = await openBadge("ParticipanTé: conseguido");

      expect(dialog).toHaveAccessibleName("ParticipanTé");
      const rows = levelRows(dialog);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toHaveAttribute("data-tier", "1");
      expect(rows[0]).toHaveAttribute("data-reached", "true");
      expect(textOf(rows[0])).toContain("Nivel 1");
      expect(textOf(rows[0])).not.toContain("·");
      expect(textOf(rows[0])).toContain("Conseguido el 01/12/2026");
      expect(nextRows(dialog)).toEqual([]);
      expect(textOf(dialog)).not.toContain("Llevas");
      expect(clockLineOf(dialog)).toBe("Se actualiza al empezar la edición.");
    });

    it("shows HistorianTé's levels in words, with no figure and no next level", async () => {
      renderSection();

      const { dialog } = await openBadge("HistorianTé: sin conseguir");

      const rows = levelRows(dialog);
      expect(textOf(rows[0])).toContain("algo de historia");
      expect(textOf(rows[1])).toContain("texto con imagen o vídeo");
      expect(textOf(rows[2])).toContain("tres partes, imagen y vídeo");
      expect(nextRows(dialog)).toEqual([]);
      expect(textOf(dialog)).not.toContain("Llevas");
      expect(clockLineOf(dialog)).toBe("Se actualiza el 24 de diciembre a las 20:00 h.");
    });

    it("keeps DeTéctive's figure and next level hidden until the names are out", async () => {
      renderSection();

      const { dialog } = await openBadge("DeTéctive: sin conseguir");

      expect(levelRows(dialog)).toHaveLength(3);
      expect(nextRows(dialog)).toEqual([]);
      expect(textOf(dialog)).not.toContain("Llevas");
      expect(clockLineOf(dialog)).toBe("Se actualiza el 24 de diciembre a las 20:00 h.");
    });

    it("shows DeTéctive's figure once the names are out, but never a next level", async () => {
      renderSection({ isActive: true, isFinished: true, isNameReleased: true });

      const { dialog } = await openBadge("DeTéctive: sin conseguir");

      expect(textOf(dialog)).toMatch(/Llevas 0\s*días/);
      expect(nextRows(dialog)).toEqual([]);
    });

    it("once the edition is over, keeps the figure and dates, drops the next level and says when it last updated", async () => {
      renderSection({ isActive: false, isFinished: true, isNameReleased: true });

      const { dialog } = await openBadge("AdivinanTé: nivel 2 de 3, nuevo");

      expect(textOf(dialog)).toMatch(/Llevas 10\s*días/);
      expect(textOf(levelRows(dialog)[1])).toContain("09/12/2026");
      expect(nextRows(dialog)).toEqual([]);
      expect(textOf(dialog)).not.toMatch(/Faltan? /);
      expect(clockLineOf(dialog)).toBe("Se actualizó por última vez el 24 de diciembre a las 20:00 h.");
    });

    it("says when ParticipanTé last updated once the edition is over, like every other badge", async () => {
      renderSection({ isActive: false, isFinished: true, isNameReleased: true });

      const { dialog } = await openBadge("ParticipanTé: conseguido");

      expect(clockLineOf(dialog)).toBe("Se actualizó por última vez el 24 de diciembre a las 20:00 h.");
    });

    it("takes the clock line's date from the edition, not a fixed one", async () => {
      renderSection({ lastRevealAt: new Date("2027-01-02T19:00:00Z") });

      const { dialog } = await openBadge("HistorianTé: sin conseguir");

      expect(clockLineOf(dialog)).toBe("Se actualiza el 2 de enero a las 20:00 h.");
    });

    it("shows someone who does not play the levels with their thresholds, none reached, and nothing else", async () => {
      renderSection({ badges: [...OUTSIDER_BADGES], earnedCount: 0, isInsider: false });

      const { dialog } = await openBadge("InfusanTé: sin conseguir");

      expect(dialog).toHaveAccessibleName("InfusanTé");
      expect(dialog).toHaveAccessibleDescription("AcertasTé el tipo de té");
      const rows = levelRows(dialog);
      expect(rows).toHaveLength(3);
      expect(rows.map((row) => row.getAttribute("data-reached"))).toEqual(["false", "false", "false"]);
      expect(textOf(rows[1])).toContain("9 días");
      expect(textOf(dialog)).not.toMatch(DATE_PATTERN);
      expect(nextRows(dialog)).toEqual([]);
      expect(textOf(dialog)).not.toContain("Llevas");
      expect(textOf(dialog)).not.toMatch(/Faltan? /);
      expect(dialog.querySelector('[data-slot="badge-clock-line"]')).toBeNull();
    });

    it("shows no date to someone who does not play, even on a badge marked as reached", async () => {
      renderSection({ isInsider: false });

      const { dialog } = await openBadge("InfusanTé: nivel 1 de 3");

      expect(textOf(dialog)).not.toMatch(DATE_PATTERN);
      expect(dialog.querySelector('[data-slot="badge-clock-line"]')).toBeNull();
    });

    it("has no «previous» on the first badge and moves to the next one without closing", async () => {
      renderSection();

      const { dialog, user } = await openBadge("ParticipanTé: conseguido");

      expect(within(dialog).queryByRole("button", { name: /^Logro anterior: / })).not.toBeInTheDocument();
      expect(markBadgeSeenAction).not.toHaveBeenCalled();

      await user.click(within(dialog).getByRole("button", { name: "Logro siguiente: HistorianTé" }));

      await waitFor(() => {
        expect(screen.getByRole("dialog")).toHaveAccessibleName("HistorianTé");
      });
      expect(screen.getAllByRole("dialog")).toHaveLength(1);
      expect(markBadgeSeenAction).not.toHaveBeenCalled();
      expect(
        within(screen.getByRole("dialog")).getByRole("button", { name: "Logro anterior: ParticipanTé" }),
      ).toBeInTheDocument();

      await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Logro siguiente: AdivinanTé" }));

      await waitFor(() => {
        expect(screen.getByRole("dialog")).toHaveAccessibleName("AdivinanTé");
      });
      expect(screen.getAllByRole("dialog")).toHaveLength(1);
      await waitFor(() => {
        expect(markBadgeSeenAction).toHaveBeenCalledTimes(1);
      });
      expect(markBadgeSeenAction).toHaveBeenCalledWith(YEAR, "guess-days");
      expect(
        within(screen.getByRole("dialog")).getByRole("button", { name: "Logro anterior: HistorianTé" }),
      ).toBeInTheDocument();
      expect(
        within(screen.getByRole("dialog")).getByRole("button", { name: "Logro siguiente: InfusanTé" }),
      ).toBeInTheDocument();
    });

    it("has no «next» on the last badge", async () => {
      renderSection();

      const { dialog } = await openBadge("PaqueTé: sin conseguir");

      expect(within(dialog).queryByRole("button", { name: /^Logro siguiente: / })).not.toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: "Logro anterior: Tétera" })).toBeInTheDocument();
    });

    it("closes with Escape", async () => {
      renderSection();

      const { user } = await openBadge("InfusanTé: nivel 1 de 3");
      await user.keyboard("{Escape}");

      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
    });

    it("closes with its ✕ button", async () => {
      renderSection();

      const { dialog, user } = await openBadge("InfusanTé: nivel 1 de 3");
      await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));

      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
    });

    it("opens as a dialog on a wide screen", async () => {
      renderSection();

      const { dialog } = await openBadge("InfusanTé: nivel 1 de 3");

      expect(dialog).toHaveAttribute("data-slot", "dialog-content");
    });

    it("opens as a bottom sheet on a narrow screen, with the same content", async () => {
      vi.mocked(useMediaQuery).mockReturnValue(false);
      renderSection();

      const { dialog, user } = await openBadge("AdivinanTé: nivel 2 de 3, nuevo");

      expect(useMediaQuery).toHaveBeenCalledWith("(min-width: 640px)", false);
      expect(dialog).toHaveAttribute("data-slot", "sheet-content");
      expect(dialog).toHaveAttribute("data-side", "bottom");
      expect(dialog).toHaveAccessibleName("AdivinanTé");
      expect(levelRows(dialog)).toHaveLength(3);
      expect(textOf(levelRows(dialog)[2])).toContain("Faltan 7 días");

      await user.keyboard("{Escape}");
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
    });
  });
});
