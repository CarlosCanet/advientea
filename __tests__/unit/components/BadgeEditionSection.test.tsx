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
    tierReachedAt: null,
    ...overrides,
  };
}

/** Six earned (two of them unseen) and six not, in the catalogue's order. */
const BADGES: ReadonlyArray<BadgeProgress> = [
  badge("participant", "ParticipanTé", "Té inscribisTé en la edición", {
    progress: 1,
    thresholds: [1],
    tier: 1,
    tierReachedAt: new Date("2026-11-20T10:00:00Z"),
  }),
  badge("story", "HistorianTé", "ConTasTé la historia de tu Té", { thresholds: [1, 2, 3] }),
  badge("guess-days", "AdivinanTé", "InTéntasTé adivinar", {
    isUnseen: true,
    progress: 10,
    tier: 2,
    tierReachedAt: new Date("2026-12-09T19:00:00Z"),
  }),
  badge("tea-type", "InfusanTé", "AcertasTé el tipo de té", {
    progress: 3,
    tier: 1,
    tierReachedAt: new Date("2026-12-02T19:00:00Z"),
  }),
  badge("tea-name", "NombranTé", "AcertasTé el nombre del té", { thresholds: [1, 3, 7] }),
  badge("ingredients", "IngredianTé", "AcertasTé ingredienTés"),
  badge("early-guess", "MadruganTé", "AcertasTé algo del Té antes de las 13:00 h", {
    progress: 2,
    tier: 1,
    tierReachedAt: new Date("2026-12-03T19:00:00Z"),
  }),
  badge("late-guess", "ApuranTé", "AcertasTé algo del Té en los últimos 15 minutos"),
  badge("whole-tea", "InTéligenTé", "Tu mejor día en puntos del Té", {
    isUnseen: true,
    progress: 662,
    thresholds: [1, 401, 800],
    tier: 2,
    tierReachedAt: new Date("2026-12-11T19:00:00Z"),
  }),
  badge("author", "DeTéctive", "AcertasTé quién era le ProponenTé"),
  badge("daily-leader", "Tétera", "EncabezasTé el ranking del día", {
    progress: 1,
    thresholds: [1, 2, 3],
    tier: 1,
    tierReachedAt: new Date("2026-12-04T19:00:00Z"),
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

const HINT = "Toca un logro para ver cómo sube de nivel.";
const OUTSIDER_NOTE = "Los logros son para quienes juegan la edición.";

function section(overrides: Partial<BadgeSection> = {}): BadgeSection {
  return {
    badges: [...BADGES],
    earnedCount: 6,
    isActive: true,
    isInsider: true,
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

/** The full text of each paragraph in the detail, whatever inline markup (an italic «té») splits it. */
function paragraphsOf(dialog: HTMLElement) {
  return Array.from(dialog.querySelectorAll("p")).map((paragraph) => (paragraph.textContent ?? "").trim());
}

function ladderOf(dialog: HTMLElement) {
  return dialog.querySelector('[data-slot="badge-ladder"]');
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
              tierReachedAt: new Date("2026-12-12T19:00:00Z"),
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
    it("shows an insider the name, description, ladder and both lines of a three-level badge", async () => {
      renderSection();

      const { dialog } = await openBadge("AdivinanTé: nivel 2 de 3, nuevo");

      expect(dialog).toHaveAccessibleName("AdivinanTé");
      expect(dialog).toHaveAccessibleDescription("InTéntasTé adivinar");
      const ladder = ladderOf(dialog);
      expect(ladder).not.toBeNull();
      expect(ladder?.tagName).toBe("OL");
      const steps = Array.from(ladder?.querySelectorAll(":scope > li") ?? []);
      expect(steps).toHaveLength(3);
      expect(steps.map((step) => step.getAttribute("data-reached"))).toEqual(["true", "true", "false"]);
      expect(steps[0]).toHaveTextContent("Nivel 1");
      expect(steps[0]).toHaveTextContent("1 día");
      expect(steps[1]).toHaveTextContent("Nivel 2");
      expect(steps[1]).toHaveTextContent("9 días");
      expect(steps[2]).toHaveTextContent("Nivel 3");
      expect(steps[2]).toHaveTextContent("17 días");
      expect(paragraphsOf(dialog)).toContain("Llevas 10 días. Te faltan 7 para el nivel 3.");
      expect(paragraphsOf(dialog)).toContain(
        "Nivel 2 desde el 9 de diciembre. Cuenta cada día a las 20:00, al revelarse el té.",
      );
    });

    it("shows the points of whole-tea in the ladder and the progress line", async () => {
      renderSection();

      const { dialog } = await openBadge("InTéligenTé: nivel 2 de 3, nuevo");

      const steps = Array.from(ladderOf(dialog)?.querySelectorAll(":scope > li") ?? []);
      expect(steps.map((step) => step.textContent)).toEqual([
        expect.stringContaining("1 punto"),
        expect.stringContaining("401 puntos"),
        expect.stringContaining("800 puntos"),
      ]);
      expect(paragraphsOf(dialog)).toContain("Tu mejor día: 662 puntos. Te faltan 138 para el nivel 3.");
    });

    it("shows an outsider only the name and description", async () => {
      renderSection({ isInsider: false });

      const { dialog } = await openBadge("InfusanTé: nivel 1 de 3");

      expect(dialog).toHaveAccessibleName("InfusanTé");
      expect(dialog).toHaveAccessibleDescription("AcertasTé el tipo de té");
      expect(ladderOf(dialog)).toBeNull();
      expect(dialog.textContent).not.toContain("Llevas");
      expect(dialog.textContent).not.toContain("Cuenta cada día");
      expect(dialog.textContent).not.toContain("desde el");
    });

    it("shows no ladder and no progress line for a single-threshold badge", async () => {
      renderSection();

      const { dialog } = await openBadge("ParticipanTé: conseguido");

      expect(dialog).toHaveAccessibleName("ParticipanTé");
      expect(ladderOf(dialog)).toBeNull();
      expect(dialog.textContent).not.toContain("Llevas");
      expect(dialog.textContent).not.toContain("Te falta");
      expect(paragraphsOf(dialog)).toContain("Conseguido el 20 de noviembre. Cuenta al empezar la edición.");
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
      expect(ladderOf(dialog)).not.toBeNull();
      expect(paragraphsOf(dialog)).toContain("Llevas 10 días. Te faltan 7 para el nivel 3.");

      await user.keyboard("{Escape}");
      await waitFor(() => {
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      });
    });
  });
});
