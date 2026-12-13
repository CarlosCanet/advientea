import { describe, expect, it } from "vitest";

import type { BadgeKey } from "@/lib/badge-rules";

import {
  type BadgeProgress,
  toBadgeButtonLabel,
  toBadgeMeasure,
  toProgressLine,
  toStatusLine,
  toTierStepLabel,
} from "@/lib/badge-view";

const DAYS_THRESHOLDS = [1, 9, 17] as const;
const POINTS_THRESHOLDS = [1, 401, 800] as const;
const STORY_THRESHOLDS = [1, 2, 3] as const;
const SINGLE_THRESHOLDS = [1] as const;

const DAILY_COUNT = "Cuenta cada día a las 20:00, al revelarse el té.";
const NAMES_COUNT = "Cuenta al revelarse los nombres, el último día.";
const START_COUNT = "Cuenta al empezar la edición.";

// 20:00 in Madrid (UTC+1 in December) on 9 December 2026.
const DECEMBER_9 = new Date("2026-12-09T19:00:00Z");

function badge(overrides: Partial<BadgeProgress> & Pick<BadgeProgress, "key">): BadgeProgress {
  return {
    description: "Descripción",
    isUnseen: false,
    name: "Nombre",
    progress: 0,
    thresholds: DAYS_THRESHOLDS,
    tier: 0,
    tierReachedAt: null,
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

describe("toTierStepLabel", () => {
  it("counts days, singular for one and plural otherwise", () => {
    const guessDays = { key: "guess-days" as const, thresholds: DAYS_THRESHOLDS };

    expect(toTierStepLabel(guessDays, 1)).toBe("1 día");
    expect(toTierStepLabel(guessDays, 2)).toBe("9 días");
    expect(toTierStepLabel(guessDays, 3)).toBe("17 días");
  });

  it("counts points for whole-tea, singular for one and plural otherwise", () => {
    const wholeTea = { key: "whole-tea" as const, thresholds: POINTS_THRESHOLDS };

    expect(toTierStepLabel(wholeTea, 1)).toBe("1 punto");
    expect(toTierStepLabel(wholeTea, 2)).toBe("401 puntos");
    expect(toTierStepLabel(wholeTea, 3)).toBe("800 puntos");
  });

  it("writes numbers without a thousands separator", () => {
    expect(toTierStepLabel({ key: "whole-tea", thresholds: [1, 5000, 12000] }, 3)).toBe("12000 puntos");
    expect(toTierStepLabel({ key: "guess-days", thresholds: [1, 1500, 12000] }, 2)).toBe("1500 días");
  });

  it("describes each story level in words, whatever the thresholds", () => {
    const story = { key: "story" as const, thresholds: STORY_THRESHOLDS };

    expect(toTierStepLabel(story, 1)).toBe("Algo de historia");
    expect(toTierStepLabel(story, 2)).toBe("Con imagen o vídeo");
    expect(toTierStepLabel(story, 3)).toBe("Tres partes, imagen y vídeo");
    expect(toTierStepLabel({ key: "story", thresholds: [5, 10, 20] }, 2)).toBe("Con imagen o vídeo");
  });

  it("is empty for a single-threshold badge", () => {
    expect(toTierStepLabel({ key: "participant", thresholds: SINGLE_THRESHOLDS }, 1)).toBe("");
  });
});

describe("toProgressLine", () => {
  it("is null for a single-threshold badge, earned or not", () => {
    expect(toProgressLine(badge({ key: "participant", progress: 1, thresholds: SINGLE_THRESHOLDS, tier: 1 }))).toBe(
      null,
    );
    expect(toProgressLine(badge({ key: "unguessed-tea", progress: 0, thresholds: SINGLE_THRESHOLDS, tier: 0 }))).toBe(
      null,
    );
  });

  it("is null for the story badge at any level", () => {
    expect(toProgressLine(badge({ key: "story", progress: 0, thresholds: STORY_THRESHOLDS, tier: 0 }))).toBe(null);
    expect(toProgressLine(badge({ key: "story", progress: 2, thresholds: STORY_THRESHOLDS, tier: 2 }))).toBe(null);
  });

  describe("days", () => {
    it("says how many days are missing for level 1 when nothing is counted yet", () => {
      expect(toProgressLine(badge({ key: "guess-days", progress: 0, thresholds: DAYS_THRESHOLDS, tier: 0 }))).toBe(
        "Te falta 1 día para el nivel 1.",
      );
    });

    it("uses the plural when more than one day is missing for level 1", () => {
      expect(toProgressLine(badge({ key: "tea-name", progress: 0, thresholds: [3, 5, 7], tier: 0 }))).toBe(
        "Te faltan 3 días para el nivel 1.",
      );
    });

    it("says the days counted and how many are missing for the next level", () => {
      expect(toProgressLine(badge({ key: "guess-days", progress: 10, thresholds: DAYS_THRESHOLDS, tier: 2 }))).toBe(
        "Llevas 10 días. Te faltan 7 para el nivel 3.",
      );
    });

    it("uses the singular for one day counted", () => {
      expect(toProgressLine(badge({ key: "tea-type", progress: 1, thresholds: DAYS_THRESHOLDS, tier: 1 }))).toBe(
        "Llevas 1 día. Te faltan 8 para el nivel 2.",
      );
    });

    it("uses «falta» when one is missing", () => {
      expect(toProgressLine(badge({ key: "ingredients", progress: 8, thresholds: DAYS_THRESHOLDS, tier: 1 }))).toBe(
        "Llevas 8 días. Te falta 1 para el nivel 2.",
      );
    });

    it("never says fewer than one is missing", () => {
      expect(toProgressLine(badge({ key: "author", progress: 9, thresholds: DAYS_THRESHOLDS, tier: 1 }))).toBe(
        "Llevas 9 días. Te falta 1 para el nivel 2.",
      );
    });

    it("says the level is the highest at level 3", () => {
      expect(toProgressLine(badge({ key: "early-guess", progress: 17, thresholds: DAYS_THRESHOLDS, tier: 3 }))).toBe(
        "Llevas 17 días. Nivel máximo.",
      );
    });

    it("uses the singular for one day counted at level 3", () => {
      expect(toProgressLine(badge({ key: "late-guess", progress: 1, thresholds: [1, 1, 1], tier: 3 }))).toBe(
        "Llevas 1 día. Nivel máximo.",
      );
    });

    it("counts days for daily-leader too", () => {
      expect(toProgressLine(badge({ key: "daily-leader", progress: 2, thresholds: [1, 2, 3], tier: 2 }))).toBe(
        "Llevas 2 días. Te falta 1 para el nivel 3.",
      );
    });
  });

  describe("points", () => {
    it("says how many points are missing for level 1 when nothing is counted yet", () => {
      expect(toProgressLine(badge({ key: "whole-tea", progress: 0, thresholds: POINTS_THRESHOLDS, tier: 0 }))).toBe(
        "Te falta 1 punto para el nivel 1.",
      );
    });

    it("says the best day and how many points are missing for the next level", () => {
      expect(toProgressLine(badge({ key: "whole-tea", progress: 662, thresholds: POINTS_THRESHOLDS, tier: 2 }))).toBe(
        "Tu mejor día: 662 puntos. Te faltan 138 para el nivel 3.",
      );
    });

    it("uses the singular for a best day of one point", () => {
      expect(toProgressLine(badge({ key: "whole-tea", progress: 1, thresholds: POINTS_THRESHOLDS, tier: 1 }))).toBe(
        "Tu mejor día: 1 punto. Te faltan 400 para el nivel 2.",
      );
    });

    it("uses «falta» when one point is missing", () => {
      expect(toProgressLine(badge({ key: "whole-tea", progress: 799, thresholds: POINTS_THRESHOLDS, tier: 2 }))).toBe(
        "Tu mejor día: 799 puntos. Te falta 1 para el nivel 3.",
      );
    });

    it("says the level is the highest at level 3", () => {
      expect(toProgressLine(badge({ key: "whole-tea", progress: 800, thresholds: POINTS_THRESHOLDS, tier: 3 }))).toBe(
        "Tu mejor día: 800 puntos. Nivel máximo.",
      );
    });
  });
});

describe("toStatusLine", () => {
  it("says only when a badge counts while it is not earned", () => {
    expect(toStatusLine(badge({ key: "guess-days", tier: 0, tierReachedAt: null }))).toBe(DAILY_COUNT);
  });

  it("says since when a three-level badge holds its level", () => {
    expect(toStatusLine(badge({ key: "guess-days", tier: 2, tierReachedAt: DECEMBER_9 }))).toBe(
      `Nivel 2 desde el 9 de diciembre. ${DAILY_COUNT}`,
    );
  });

  it("says when a single-threshold badge was earned", () => {
    expect(
      toStatusLine(
        badge({
          key: "participant",
          thresholds: SINGLE_THRESHOLDS,
          tier: 1,
          tierReachedAt: new Date("2026-12-01T10:00:00Z"),
        }),
      ),
    ).toBe(`Conseguido el 1 de diciembre. ${START_COUNT}`);
  });

  it("reads the date in Madrid, where 23:30 UTC is already the next day", () => {
    expect(toStatusLine(badge({ key: "tea-type", tier: 1, tierReachedAt: new Date("2026-12-09T23:30:00Z") }))).toBe(
      `Nivel 1 desde el 10 de diciembre. ${DAILY_COUNT}`,
    );
  });

  it("keeps the Madrid day until midnight there", () => {
    expect(toStatusLine(badge({ key: "tea-type", tier: 1, tierReachedAt: new Date("2026-12-09T22:59:00Z") }))).toBe(
      `Nivel 1 desde el 9 de diciembre. ${DAILY_COUNT}`,
    );
  });

  it("writes the month in lower case and no year", () => {
    expect(toStatusLine(badge({ key: "early-guess", tier: 3, tierReachedAt: new Date("2027-01-02T12:00:00Z") }))).toBe(
      `Nivel 3 desde el 2 de enero. ${DAILY_COUNT}`,
    );
  });

  it("leaves out the date when an earned badge has none", () => {
    expect(toStatusLine(badge({ key: "ingredients", tier: 1, tierReachedAt: null }))).toBe(DAILY_COUNT);
  });

  it("leaves out the date when the badge is not earned, even with one", () => {
    expect(toStatusLine(badge({ key: "ingredients", tier: 0, tierReachedAt: DECEMBER_9 }))).toBe(DAILY_COUNT);
  });

  it.each<BadgeKey>(["author", "story"])("says %s counts when the names are revealed", (key) => {
    expect(toStatusLine(badge({ key, thresholds: STORY_THRESHOLDS, tier: 0, tierReachedAt: null }))).toBe(NAMES_COUNT);
    expect(toStatusLine(badge({ key, thresholds: STORY_THRESHOLDS, tier: 1, tierReachedAt: DECEMBER_9 }))).toBe(
      `Nivel 1 desde el 9 de diciembre. ${NAMES_COUNT}`,
    );
  });

  it("says unguessed-tea counts when the names are revealed", () => {
    expect(
      toStatusLine(badge({ key: "unguessed-tea", thresholds: SINGLE_THRESHOLDS, tier: 1, tierReachedAt: DECEMBER_9 })),
    ).toBe(`Conseguido el 9 de diciembre. ${NAMES_COUNT}`);
    expect(
      toStatusLine(badge({ key: "unguessed-tea", thresholds: SINGLE_THRESHOLDS, tier: 0, tierReachedAt: null })),
    ).toBe(NAMES_COUNT);
  });

  it("says participant counts when the edition starts", () => {
    expect(
      toStatusLine(badge({ key: "participant", thresholds: SINGLE_THRESHOLDS, tier: 0, tierReachedAt: null })),
    ).toBe(START_COUNT);
  });

  it.each<BadgeKey>(["guess-days", "tea-type", "tea-name", "ingredients", "early-guess", "late-guess", "daily-leader"])(
    "says %s counts every day at the tea reveal",
    (key) => {
      expect(toStatusLine(badge({ key, tier: 0, tierReachedAt: null }))).toBe(DAILY_COUNT);
    },
  );

  it("says whole-tea counts every day at the tea reveal", () => {
    expect(
      toStatusLine(badge({ key: "whole-tea", thresholds: POINTS_THRESHOLDS, tier: 2, tierReachedAt: DECEMBER_9 })),
    ).toBe(`Nivel 2 desde el 9 de diciembre. ${DAILY_COUNT}`);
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
