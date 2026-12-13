import { describe, expect, it } from "vitest";

import { BADGE_KEYS, type BadgeKey } from "@/lib/badge-rules";
import {
  type BadgeProgress,
  toBadgeButtonLabel,
  toBadgeMeasure,
  toBadgeTally,
  toClockLine,
  toNextTier,
  toTierDateText,
  toTierStepLabel,
} from "@/lib/badge-view";

const DAYS_THRESHOLDS = [1, 9, 17] as const;
const POINTS_THRESHOLDS = [1, 401, 800] as const;
const STORY_THRESHOLDS = [1, 2, 3] as const;
const SINGLE_THRESHOLDS = [1] as const;

function badge(overrides: Partial<BadgeProgress> & Pick<BadgeProgress, "key">): BadgeProgress {
  const thresholds = overrides.thresholds ?? DAYS_THRESHOLDS;
  return {
    description: "Descripción",
    isUnseen: false,
    name: "Nombre",
    progress: 0,
    thresholds,
    tier: 0,
    tierReachedAt: thresholds.map(() => null),
    ...overrides,
  };
}

describe("toBadgeMeasure", () => {
  it.each<BadgeKey>(["participant", "unguessed-tea", "whole-tea", "story", "guess-days"])(
    "is «single» for %s when it has one threshold",
    (key) => {
      expect(toBadgeMeasure({ key, thresholds: SINGLE_THRESHOLDS })).toBe("single");
    },
  );

  it("is «points» for whole-tea with three thresholds", () => {
    expect(toBadgeMeasure({ key: "whole-tea", thresholds: POINTS_THRESHOLDS })).toBe("points");
  });

  it("is «story» for story with three thresholds", () => {
    expect(toBadgeMeasure({ key: "story", thresholds: STORY_THRESHOLDS })).toBe("story");
  });

  it.each<BadgeKey>([
    "guess-days",
    "tea-type",
    "tea-name",
    "ingredients",
    "early-guess",
    "late-guess",
    "author",
    "daily-leader",
  ])("is «days» for %s with three thresholds", (key) => {
    expect(toBadgeMeasure({ key, thresholds: DAYS_THRESHOLDS })).toBe("days");
  });
});

// The texts of the detail. The spec fixes the texts, not the names of the functions that build them: the names below
// are assumed and live only in this file, so a rename touches nothing else.

// 20:00 in Madrid (UTC+1 in December) on 9 December 2026.
const DECEMBER_9 = new Date("2026-12-09T19:00:00Z");
// The names reveal of an edition whose last day is the 24th, and of one that runs into January.
const LAST_REVEAL = new Date("2026-12-24T19:00:00Z");
const LAST_REVEAL_IN_JANUARY = new Date("2027-01-02T19:00:00Z");

const NAMES_KEYS: ReadonlyArray<BadgeKey> = ["author", "unguessed-tea", "story"];
const DAILY_KEYS: ReadonlyArray<BadgeKey> = [
  "guess-days",
  "tea-type",
  "tea-name",
  "ingredients",
  "early-guess",
  "late-guess",
  "whole-tea",
  "daily-leader",
];

interface DetailView {
  isActive: boolean;
  isFinished: boolean;
  isInsider: boolean;
  isNameReleased: boolean;
  lastRevealAt: Date;
}

function view(overrides: Partial<DetailView> = {}): DetailView {
  return {
    isActive: true,
    isFinished: false,
    isInsider: true,
    isNameReleased: false,
    lastRevealAt: LAST_REVEAL,
    ...overrides,
  };
}

describe("toTierStepLabel", () => {
  it("counts days, singular for one and plural otherwise", () => {
    const guessDays = badge({ key: "guess-days", thresholds: DAYS_THRESHOLDS });

    expect(toTierStepLabel(guessDays, 1)).toBe("1 día");
    expect(toTierStepLabel(guessDays, 2)).toBe("9 días");
    expect(toTierStepLabel(guessDays, 3)).toBe("17 días");
  });

  it("counts the points of one day for InTéligenTé", () => {
    const wholeTea = badge({ key: "whole-tea", thresholds: POINTS_THRESHOLDS });

    expect(toTierStepLabel(wholeTea, 1)).toBe("1 punto en un día");
    expect(toTierStepLabel(wholeTea, 2)).toBe("401 puntos en un día");
    expect(toTierStepLabel(wholeTea, 3)).toBe("800 puntos en un día");
  });

  it("writes numbers without a thousands separator", () => {
    expect(toTierStepLabel(badge({ key: "whole-tea", thresholds: [1, 5000, 12000] }), 3)).toBe(
      "12000 puntos en un día",
    );
    expect(toTierStepLabel(badge({ key: "guess-days", thresholds: [1, 1500, 12000] }), 2)).toBe("1500 días");
  });

  it("describes each HistorianTé level in words, in lower case, whatever the thresholds", () => {
    const story = badge({ key: "story", thresholds: STORY_THRESHOLDS });

    expect(toTierStepLabel(story, 1)).toBe("algo de historia");
    expect(toTierStepLabel(story, 2)).toBe("texto con imagen o vídeo");
    expect(toTierStepLabel(story, 3)).toBe("tres partes, imagen y vídeo");
    expect(toTierStepLabel(badge({ key: "story", thresholds: [5, 10, 20] }), 2)).toBe("texto con imagen o vídeo");
  });

  it.each<BadgeKey>(["participant", "unguessed-tea"])("gives no label to %s, which has one threshold", (key) => {
    expect(toTierStepLabel(badge({ key, thresholds: SINGLE_THRESHOLDS }), 1)).toBeFalsy();
  });
});

describe("toTierDateText", () => {
  it("writes the date as dd/mm/aaaa", () => {
    expect(toTierDateText(DECEMBER_9)).toBe("09/12/2026");
    expect(toTierDateText(new Date("2026-12-01T19:00:00Z"))).toBe("01/12/2026");
    expect(toTierDateText(new Date("2027-01-02T19:00:00Z"))).toBe("02/01/2027");
  });

  it("reads the date in Madrid, where 23:30 UTC is already the next day", () => {
    expect(toTierDateText(new Date("2026-12-09T23:30:00Z"))).toBe("10/12/2026");
    expect(toTierDateText(new Date("2026-12-09T22:59:00Z"))).toBe("09/12/2026");
    expect(toTierDateText(new Date("2026-12-31T23:30:00Z"))).toBe("01/01/2027");
  });
});

describe("toBadgeTally", () => {
  it("shows the days counted, with «Llevas » for screen readers", () => {
    expect(toBadgeTally(badge({ key: "guess-days", progress: 10, tier: 2 }), view())).toEqual({
      lead: "Llevas ",
      unit: "días",
      value: 10,
    });
  });

  it("uses the singular for one day and the plural for none", () => {
    expect(toBadgeTally(badge({ key: "tea-type", progress: 1, tier: 1 }), view())).toMatchObject({
      unit: "día",
      value: 1,
    });
    expect(toBadgeTally(badge({ key: "tea-name", progress: 0, thresholds: [1, 3, 7], tier: 0 }), view())).toMatchObject(
      { unit: "días", value: 0 },
    );
  });

  it("shows the best day's points of InTéligenTé, with «Tu mejor día: » for screen readers", () => {
    expect(
      toBadgeTally(badge({ key: "whole-tea", progress: 662, thresholds: POINTS_THRESHOLDS, tier: 2 }), view()),
    ).toEqual({ lead: "Tu mejor día: ", unit: "puntos", value: 662 });
    expect(
      toBadgeTally(badge({ key: "whole-tea", progress: 1, thresholds: POINTS_THRESHOLDS, tier: 1 }), view()),
    ).toMatchObject({ unit: "punto", value: 1 });
  });

  it("is shown at the highest tier and once the edition is over", () => {
    const top = badge({ key: "early-guess", progress: 17, tier: 3 });

    expect(toBadgeTally(top, view())).toMatchObject({ value: 17 });
    expect(toBadgeTally(top, view({ isActive: false, isFinished: true, isNameReleased: true }))).toMatchObject({
      value: 17,
    });
  });

  it("is not shown to someone who does not play the edition", () => {
    expect(toBadgeTally(badge({ key: "guess-days", progress: 10, tier: 2 }), view({ isInsider: false }))).toBeNull();
  });

  it.each<[BadgeKey, ReadonlyArray<number>]>([
    ["story", STORY_THRESHOLDS],
    ["participant", SINGLE_THRESHOLDS],
    ["unguessed-tea", SINGLE_THRESHOLDS],
  ])("is not shown for %s", (key, thresholds) => {
    expect(toBadgeTally(badge({ key, progress: 1, thresholds, tier: 1 }), view({ isNameReleased: true }))).toBeNull();
  });

  it("is not shown for DeTéctive until the names are out, and is from then on", () => {
    const author = badge({ key: "author", progress: 0, tier: 0 });

    expect(toBadgeTally(author, view({ isNameReleased: false }))).toBeNull();
    expect(toBadgeTally(author, view({ isNameReleased: true }))).toMatchObject({ unit: "días", value: 0 });
  });
});

describe("toNextTier", () => {
  it("is the tier above, with what is missing and the bar", () => {
    const next = toNextTier(badge({ key: "guess-days", progress: 10, tier: 2 }), view());

    expect(next).toMatchObject({ missingText: "Faltan 7 días", tier: 3 });
    expect(next?.fraction).toBeCloseTo(10 / 17);
  });

  it("is tier 1 when nothing is earned yet, with an empty bar", () => {
    const next = toNextTier(badge({ key: "guess-days", progress: 0, tier: 0 }), view());

    expect(next).toMatchObject({ missingText: "Falta 1 día", tier: 1 });
    expect(next?.fraction).toBe(0);
  });

  it("agrees «falta» and «día» with what is missing", () => {
    expect(toNextTier(badge({ key: "tea-type", progress: 8, tier: 1 }), view())).toMatchObject({
      missingText: "Falta 1 día",
      tier: 2,
    });
    expect(toNextTier(badge({ key: "tea-type", progress: 12, tier: 2 }), view())).toMatchObject({
      missingText: "Faltan 5 días",
      tier: 3,
    });
  });

  it("never says fewer than one is missing and never fills the bar past the end", () => {
    const next = toNextTier(badge({ key: "ingredients", progress: 12, tier: 1 }), view());

    expect(next).toMatchObject({ missingText: "Falta 1 día", tier: 2 });
    expect(next?.fraction).toBe(1);
  });

  it("counts points for InTéligenTé", () => {
    const next = toNextTier(badge({ key: "whole-tea", progress: 662, thresholds: POINTS_THRESHOLDS, tier: 2 }), view());

    expect(next).toMatchObject({ missingText: "Faltan 138 puntos", tier: 3 });
    expect(next?.fraction).toBeCloseTo(662 / 800);
    expect(
      toNextTier(badge({ key: "whole-tea", progress: 0, thresholds: POINTS_THRESHOLDS, tier: 0 }), view()),
    ).toMatchObject({ missingText: "Falta 1 punto", tier: 1 });
    expect(
      toNextTier(badge({ key: "whole-tea", progress: 1, thresholds: POINTS_THRESHOLDS, tier: 1 }), view()),
    ).toMatchObject({ missingText: "Faltan 400 puntos", tier: 2 });
  });

  it("is absent at the highest tier", () => {
    expect(toNextTier(badge({ key: "guess-days", progress: 17, tier: 3 }), view())).toBeNull();
  });

  it("is absent once the edition is over", () => {
    expect(
      toNextTier(badge({ key: "guess-days", progress: 10, tier: 2 }), view({ isFinished: true, isNameReleased: true })),
    ).toBeNull();
  });

  it("is absent for someone who does not play the edition", () => {
    expect(toNextTier(badge({ key: "guess-days", progress: 0, tier: 0 }), view({ isInsider: false }))).toBeNull();
  });

  it("is absent for the badges that wait for the names, released or not", () => {
    for (const isNameReleased of [false, true]) {
      expect(toNextTier(badge({ key: "author", progress: 3, tier: 1 }), view({ isNameReleased }))).toBeNull();
      expect(
        toNextTier(
          badge({ key: "story", progress: 1, thresholds: STORY_THRESHOLDS, tier: 1 }),
          view({ isNameReleased }),
        ),
      ).toBeNull();
      expect(
        toNextTier(
          badge({ key: "unguessed-tea", progress: 0, thresholds: SINGLE_THRESHOLDS, tier: 0 }),
          view({ isNameReleased }),
        ),
      ).toBeNull();
    }
  });

  it("is absent for ParticipanTé", () => {
    expect(
      toNextTier(badge({ key: "participant", progress: 0, thresholds: SINGLE_THRESHOLDS, tier: 0 }), view()),
    ).toBeNull();
  });
});

describe("toClockLine", () => {
  it("says ParticipanTé is updated when the edition starts", () => {
    expect(toClockLine(badge({ key: "participant", thresholds: SINGLE_THRESHOLDS }), view())).toBe(
      "Se actualiza al empezar la edición.",
    );
  });

  it.each(NAMES_KEYS)("says %s is updated on the day and hour of the names reveal", (key) => {
    expect(toClockLine(badge({ key }), view())).toBe("Se actualiza el 24 de diciembre a las 20:00 h.");
  });

  it.each(DAILY_KEYS)("says %s is updated every day at the tea reveal", (key) => {
    expect(toClockLine(badge({ key }), view())).toBe("Se actualiza cada día a las 20:00 h.");
  });

  it.each(BADGE_KEYS)("says when %s was last updated once the edition is over", (key) => {
    expect(toClockLine(badge({ key }), view({ isActive: false, isFinished: true, isNameReleased: true }))).toBe(
      "Se actualizó por última vez el 24 de diciembre a las 20:00 h.",
    );
  });

  it("takes the date from the edition's names reveal, never a fixed one", () => {
    expect(toClockLine(badge({ key: "author" }), view({ lastRevealAt: LAST_REVEAL_IN_JANUARY }))).toBe(
      "Se actualiza el 2 de enero a las 20:00 h.",
    );
    expect(
      toClockLine(
        badge({ key: "guess-days" }),
        view({ isFinished: true, isNameReleased: true, lastRevealAt: new Date("2026-12-31T19:00:00Z") }),
      ),
    ).toBe("Se actualizó por última vez el 31 de diciembre a las 20:00 h.");
  });

  it("reads that date in Madrid", () => {
    expect(toClockLine(badge({ key: "story" }), view({ lastRevealAt: new Date("2026-12-24T23:30:00Z") }))).toMatch(
      /^Se actualiza el 25 de diciembre a las /,
    );
  });

  it("is absent for someone who does not play the edition, finished or not", () => {
    expect(toClockLine(badge({ key: "guess-days" }), view({ isInsider: false }))).toBeNull();
    expect(
      toClockLine(badge({ key: "participant" }), view({ isFinished: true, isInsider: false, isNameReleased: true })),
    ).toBeNull();
  });
});

describe("toBadgeButtonLabel", () => {
  it("says a badge is not earned", () => {
    expect(toBadgeButtonLabel({ isUnseen: false, name: "NombranTé", thresholds: DAYS_THRESHOLDS, tier: 0 })).toBe(
      "NombranTé: sin conseguir",
    );
    expect(toBadgeButtonLabel({ isUnseen: false, name: "PaqueTé", thresholds: SINGLE_THRESHOLDS, tier: 0 })).toBe(
      "PaqueTé: sin conseguir",
    );
  });

  it("says a single-threshold badge is earned", () => {
    expect(toBadgeButtonLabel({ isUnseen: false, name: "ParticipanTé", thresholds: SINGLE_THRESHOLDS, tier: 1 })).toBe(
      "ParticipanTé: conseguido",
    );
  });

  it("says the level of a three-level badge", () => {
    expect(toBadgeButtonLabel({ isUnseen: false, name: "AdivinanTé", thresholds: DAYS_THRESHOLDS, tier: 1 })).toBe(
      "AdivinanTé: nivel 1 de 3",
    );
    expect(toBadgeButtonLabel({ isUnseen: false, name: "InTéligenTé", thresholds: POINTS_THRESHOLDS, tier: 3 })).toBe(
      "InTéligenTé: nivel 3 de 3",
    );
  });

  it("adds «, nuevo» to an unseen badge", () => {
    expect(toBadgeButtonLabel({ isUnseen: true, name: "AdivinanTé", thresholds: DAYS_THRESHOLDS, tier: 2 })).toBe(
      "AdivinanTé: nivel 2 de 3, nuevo",
    );
    expect(toBadgeButtonLabel({ isUnseen: true, name: "ParticipanTé", thresholds: SINGLE_THRESHOLDS, tier: 1 })).toBe(
      "ParticipanTé: conseguido, nuevo",
    );
  });
});
