import { describe, expect, it } from "vitest";

import { TeaType } from "@/generated/prisma/enums";
import {
  calculateGuessScore,
  calculateIngredientsScore,
  calculatePersonScore,
  calculateTeaNameScore,
  calculateTeaTypeScore,
  calculateTimeScore,
  type GuessAnswers,
  INGREDIENTS_POINTS,
  NAME_BASE_WORDS,
  NAME_FILLER_WORDS,
  NAME_TYPE_WORDS,
  PERSON_POINTS,
  TEA_NAME_POINTS,
  TEA_POINTS,
  TEA_TYPE_POINTS,
  type TeaAnswer,
  TIME_POINTS,
  toNameWords,
  toTimeWeight,
} from "@/lib/tea-guess-scoring";

const madrid = (time: string): Date => new Date(`2026-12-03T${time}+01:00`);

describe("scoring constants", () => {
  it("gives each section its 2026 maximum", () => {
    expect(TEA_NAME_POINTS).toBe(250);
    expect(TEA_TYPE_POINTS).toBe(100);
    expect(INGREDIENTS_POINTS).toBe(250);
    expect(PERSON_POINTS).toBe(200);
    expect(TIME_POINTS).toBe(200);
  });

  it("makes the tea worth the sum of its three sections", () => {
    expect(TEA_POINTS).toBe(TEA_NAME_POINTS + TEA_TYPE_POINTS + INGREDIENTS_POINTS);
    expect(TEA_POINTS).toBe(600);
  });

  it("caps a whole guess at 1000 points", () => {
    expect(TEA_POINTS + PERSON_POINTS + TIME_POINTS).toBe(1000);
  });
});

describe("name word sets", () => {
  it("lists exactly the filler words", () => {
    expect(new Set(NAME_FILLER_WORDS)).toEqual(
      new Set([
        "a",
        "al",
        "an",
        "and",
        "con",
        "de",
        "del",
        "e",
        "el",
        "en",
        "la",
        "las",
        "los",
        "o",
        "of",
        "the",
        "u",
        "un",
        "una",
        "with",
        "y",
      ]),
    );
  });

  it("lists exactly the type words", () => {
    expect(new Set(NAME_TYPE_WORDS)).toEqual(
      new Set([
        "azul",
        "black",
        "blanco",
        "blend",
        "blue",
        "chai",
        "erh",
        "fruit",
        "frutas",
        "green",
        "herbal",
        "hierbas",
        "honeybush",
        "infusion",
        "matcha",
        "mate",
        "mezcla",
        "negro",
        "oolong",
        "pu",
        "puerh",
        "red",
        "rojo",
        "rooibos",
        "te",
        "tea",
        "tisana",
        "verde",
        "white",
      ]),
    );
  });

  it("lists exactly the base words", () => {
    expect(new Set(NAME_BASE_WORDS)).toEqual(
      new Set([
        "chai",
        "erh",
        "honeybush",
        "infusion",
        "matcha",
        "mate",
        "oolong",
        "pu",
        "puerh",
        "rooibos",
        "te",
        "tea",
        "tisana",
      ]),
    );
  });

  it("keeps every base word among the type words", () => {
    for (const word of NAME_BASE_WORDS) {
      expect(NAME_TYPE_WORDS.has(word)).toBe(true);
    }
  });

  it("holds only normalised single words", () => {
    for (const word of [...NAME_FILLER_WORDS, ...NAME_TYPE_WORDS, ...NAME_BASE_WORDS]) {
      expect(toNameWords(word)).toEqual([word]);
    }
  });
});

describe("toNameWords", () => {
  it.each([
    ["Té Oolong «Spicy-Strawberry»", ["te", "oolong", "spicy", "strawberry"]],
    ["  ", []],
    ["", []],
    ["INFUSIÓN", ["infusion"]],
    ["Piña & Coco", ["pina", "coco"]],
    ["L'Earl Grey", ["l", "earl", "grey"]],
    ["Pu-Erh", ["pu", "erh"]],
    ["Müesli, avena. ¡Sí!", ["muesli", "avena", "si"]],
    ["Rooibos 2026", ["rooibos", "2026"]],
    ["\tTé\n verde  ", ["te", "verde"]],
    ["---", []],
  ])("turns %j into %j", (text, words) => {
    expect(toNameWords(text)).toEqual(words);
  });

  it("removes no words, fillers and type words included", () => {
    expect(toNameWords("Té de la casa con hierbas")).toEqual(["te", "de", "la", "casa", "con", "hierbas"]);
  });

  it("keeps repeated words", () => {
    expect(toNameWords("Mango mango")).toEqual(["mango", "mango"]);
  });
});

describe("calculateTeaNameScore", () => {
  it.each([
    ["Té verde", "Té negro", 0],
    ["Té verde", "verde", 250],
    ["Rooibos Chai", "Rooibos chai", 250],
    ["Rooibos Chai", "Chai", 125],
    ["Rooibos Chai", "Té rooibos chai", 166],
    ["Infusión de frutas rojas", "frutas rojas", 250],
    ["Matcha", "matcha", 250],
    ["Caramel Shortbread", "caramel shortbread", 250],
    ["Caramel Shortbread", "Té caramelo", 125],
    ["Caramel Shortbread", "caramel shortbread galletas mantequilla", 125],
    ["Té Oolong Spicy Strawberry", "Spicy Strawberry", 250],
    ["Té Oolong Spicy Strawberry", "Fresa picante", 0],
    ["Violet Cupcake", "violet cupcakes", 250],
    ["Té", "Té", 250],
    ["Té Oolong Spicy Strawberry", "té", 0],
  ])("scores %j guessed as %j with %i (spec example)", (teaName, guess, points) => {
    expect(calculateTeaNameScore(teaName, guess)).toBe(points);
  });

  it("ignores accents, case and punctuation", () => {
    expect(calculateTeaNameScore("Té Pakistaní", "te PAKISTANI")).toBe(250);
    expect(calculateTeaNameScore("Spicy-Strawberry", "spicy strawberry!")).toBe(250);
  });

  describe("removal levels", () => {
    it("drops type and filler words from both sides when the name keeps a word without them", () => {
      expect(calculateTeaNameScore("Té verde Sencha", "Sencha")).toBe(250);
      expect(calculateTeaNameScore("Té verde Sencha", "sencha negro")).toBe(250);
      expect(calculateTeaNameScore("Té de la Montaña", "montaña")).toBe(250);
      expect(calculateTeaNameScore("Pu-Erh Imperial", "imperial")).toBe(250);
    });

    it("keeps qualifier words but drops base words on both sides when the name has a qualifier", () => {
      expect(calculateTeaNameScore("Té verde", "Té verde")).toBe(250);
      expect(calculateTeaNameScore("Té verde", "verde té")).toBe(250);
      expect(calculateTeaNameScore("Té verde", "Té verde negro")).toBe(125);
      expect(calculateTeaNameScore("Té verde", "infusión")).toBe(0);
      expect(calculateTeaNameScore("Rooibos verde", "rooibos verde")).toBe(250);
      expect(calculateTeaNameScore("Rooibos verde", "verde")).toBe(250);
      expect(calculateTeaNameScore("Infusión de frutas", "frutas")).toBe(250);
      expect(calculateTeaNameScore("Infusión de frutas", "infusión de frutas")).toBe(250);
      expect(calculateTeaNameScore("Infusión de frutas", "hierbas")).toBe(0);
    });

    it("keeps base words on both sides when the name is made only of base and filler words", () => {
      expect(calculateTeaNameScore("El té", "té")).toBe(250);
      expect(calculateTeaNameScore("Té", "infusión")).toBe(0);
      expect(calculateTeaNameScore("Té", "té de la casa")).toBe(125);
      expect(calculateTeaNameScore("Matcha", "té matcha")).toBe(125);
      expect(calculateTeaNameScore("Matcha", "té")).toBe(0);
      expect(calculateTeaNameScore("Rooibos Chai", "rooibos chai verde")).toBe(166);
      expect(calculateTeaNameScore("Pu-Erh", "puerh")).toBe(0);
      expect(calculateTeaNameScore("Pu-Erh", "pu erh")).toBe(250);
    });

    it("scores 0 when the name is empty even after removing only filler words", () => {
      expect(calculateTeaNameScore("de la", "de la")).toBe(0);
      expect(calculateTeaNameScore("", "Té verde")).toBe(0);
      expect(calculateTeaNameScore("  ", "")).toBe(0);
    });

    it("scores 0 when the guess is empty after the level's removal", () => {
      expect(calculateTeaNameScore("Caramel Shortbread", "")).toBe(0);
      expect(calculateTeaNameScore("Caramel Shortbread", "   ")).toBe(0);
      expect(calculateTeaNameScore("Caramel Shortbread", "de la con")).toBe(0);
      expect(calculateTeaNameScore("Caramel Shortbread", "Té negro rooibos")).toBe(0);
    });
  });

  describe("typo tolerance by the length of the real word", () => {
    it.each([
      ["Kiwi", "kiwi", 250],
      ["Kiwi", "kiwa", 0],
      ["Limón", "limen", 250],
      ["Limón", "lemen", 0],
      ["Chocolate", "chocolatt", 250],
      ["Chocolate", "chacolatt", 0],
      ["Strawberry", "strawbery", 250],
      ["Strawberry", "strowbery", 250],
      ["Strawberry", "strobery", 0],
      ["Lemongrassmint", "lemongrasmimt", 250],
      ["Lemongrassmint", "lemongrsmimt", 0],
      ["Lemongrassmints", "lemongrsmimts", 250],
    ])("scores %j guessed as %j with %i", (teaName, guess, points) => {
      expect(calculateTeaNameScore(teaName, guess)).toBe(points);
    });

    it("measures the tolerance on the real word, not the guessed one", () => {
      expect(calculateTeaNameScore("Kiwi", "kiwis")).toBe(0);
      expect(calculateTeaNameScore("Mango", "mang")).toBe(250);
    });
  });

  describe("pairing", () => {
    it("ignores word order", () => {
      expect(calculateTeaNameScore("Spicy Strawberry", "Strawberry Spicy")).toBe(250);
    });

    it("maximises the number of pairs instead of pairing greedily", () => {
      // "mango" fits both real words and "mangos" only "mango": the best pairing gives "manga" to the guessed "mango".
      expect(calculateTeaNameScore("Mango Manga", "mango mangos")).toBe(250);
    });

    it("uses each real word at most once", () => {
      expect(calculateTeaNameScore("Mango Kiwi", "mango mango")).toBe(125);
    });

    it("counts repeated words separately", () => {
      expect(calculateTeaNameScore("Mango Mango", "mango")).toBe(125);
      expect(calculateTeaNameScore("Mango Mango", "mango mango")).toBe(250);
      expect(calculateTeaNameScore("Mango Mango", "mango mango mango")).toBe(166);
    });

    it("divides the pairs by the longer side and rounds down", () => {
      expect(calculateTeaNameScore("Spicy Strawberry Mango", "mango")).toBe(83);
      expect(calculateTeaNameScore("Spicy Strawberry Mango", "mango spicy")).toBe(166);
      expect(calculateTeaNameScore("Mango", "mango kiwi papaya")).toBe(83);
    });
  });

  it("always returns an integer between 0 and the section maximum", () => {
    const cases: Array<[string, string]> = [
      ["Spicy Strawberry Mango", "mango"],
      ["Caramel Shortbread", "caramel shortbread galletas mantequilla"],
      ["Mango Mango", "mango mango mango"],
      ["Té verde", "Té negro"],
    ];
    for (const [teaName, guess] of cases) {
      const points = calculateTeaNameScore(teaName, guess);
      expect(Number.isInteger(points)).toBe(true);
      expect(points).toBeGreaterThanOrEqual(0);
      expect(points).toBeLessThanOrEqual(TEA_NAME_POINTS);
    }
  });
});

describe("calculateTeaTypeScore", () => {
  it.each(Object.values(TeaType))("gives full points for a matching %s", (teaType) => {
    expect(calculateTeaTypeScore(teaType, teaType)).toBe(TEA_TYPE_POINTS);
  });

  it.each([
    [TeaType.BLACK, TeaType.GREEN],
    [TeaType.GREEN, TeaType.BLACK],
    [TeaType.OOLONG, TeaType.BLEND],
    [TeaType.ROOIBOS, TeaType.HERBAL],
  ])("gives 0 for %s guessed as %s", (teaType, guess) => {
    expect(calculateTeaTypeScore(teaType, guess)).toBe(0);
  });
});

describe("calculateIngredientsScore", () => {
  const tea = ["a", "b", "c", "d"];
  const others = Array.from({ length: 116 }, (_, index) => `other-${index}`);

  it.each([
    [["a", "b", "c"], 187],
    [["a", "b", "c", "x"], 150],
    [["a"], 62],
    [["a", "b", "c", "d"], 250],
    [["a", "b", "c", "d", ...others], 8],
  ])("scores the guess %j with %i (spec example)", (guess, points) => {
    expect(calculateIngredientsScore(tea, guess)).toBe(points);
  });

  it("ignores the order of the ids", () => {
    expect(calculateIngredientsScore(tea, ["d", "c", "b", "a"])).toBe(250);
  });

  it("gives 0 when no id matches", () => {
    expect(calculateIngredientsScore(tea, ["x", "y"])).toBe(0);
  });

  it("counts duplicated ids once on either side", () => {
    expect(calculateIngredientsScore(["a", "a", "b"], ["a", "b", "b"])).toBe(250);
    expect(calculateIngredientsScore(tea, ["a", "a", "a"])).toBe(62);
    expect(calculateIngredientsScore(["a", "b", "c", "d", "d"], ["a", "b", "c"])).toBe(187);
  });

  it("is symmetric", () => {
    expect(calculateIngredientsScore(["a", "b", "c", "x"], tea)).toBe(150);
  });

  it("gives 0 when the tea has no ingredients", () => {
    expect(calculateIngredientsScore([], ["a"])).toBe(0);
  });

  it("gives 0 when the guess has no ingredients", () => {
    expect(calculateIngredientsScore(tea, [])).toBe(0);
  });

  it("gives 0 when both lists are empty", () => {
    expect(calculateIngredientsScore([], [])).toBe(0);
  });
});

describe("calculatePersonScore", () => {
  it("gives full points when the guessed participation is the author's", () => {
    expect(calculatePersonScore("participation-1", "participation-1")).toBe(PERSON_POINTS);
  });

  it("gives 0 for another participation", () => {
    expect(calculatePersonScore("participation-1", "participation-2")).toBe(0);
  });
});

describe("toTimeWeight", () => {
  it.each([
    ["00:00:00", 200],
    ["06:00:00", 200],
    ["12:59:59", 200],
    ["12:59:59.999", 200],
    ["13:00:00", 140],
    ["17:59:00", 140],
    ["17:59:59", 140],
    ["18:00:00", 80],
    ["19:59:00", 80],
    ["19:59:59", 80],
    ["20:00:00", 0],
    ["23:59:59", 0],
  ])("weighs an answer at %s Madrid time as %i", (time, weight) => {
    expect(toTimeWeight(madrid(time))).toBe(weight);
  });

  it("reads the Madrid hour, not the UTC one", () => {
    // 12:30 UTC is 13:30 in Madrid in December.
    expect(toTimeWeight(new Date("2026-12-03T12:30:00Z"))).toBe(140);
    // 19:30 UTC is 20:30 in Madrid in December.
    expect(toTimeWeight(new Date("2026-12-03T19:30:00Z"))).toBe(0);
  });

  it("follows Madrid's summer time", () => {
    // 11:30 UTC is 13:30 in Madrid in July (UTC+2).
    expect(toTimeWeight(new Date("2026-07-01T11:30:00Z"))).toBe(140);
  });

  it("applies to January days of the edition too", () => {
    expect(toTimeWeight(new Date("2027-01-05T06:00:00+01:00"))).toBe(200);
    expect(toTimeWeight(new Date("2027-01-05T20:00:00+01:00"))).toBe(0);
  });
});

describe("calculateTimeScore", () => {
  const atMaxima = (answeredAt: Date) => [
    { answeredAt, points: TEA_NAME_POINTS },
    { answeredAt, points: TEA_TYPE_POINTS },
    { answeredAt, points: INGREDIENTS_POINTS },
  ];

  it.each([
    ["08:00:00", 200],
    ["14:00:00", 140],
    ["19:00:00", 80],
    ["21:00:00", 0],
  ])("gives %s with every tea section at its maximum %i points", (time, points) => {
    expect(calculateTimeScore(atMaxima(madrid(time)))).toBe(points);
  });

  it("weighs each section by its own answer time (spec example)", () => {
    expect(
      calculateTimeScore([
        { answeredAt: madrid("08:00:00"), points: 125 },
        { answeredAt: madrid("15:00:00"), points: 100 },
        { answeredAt: madrid("08:00:00"), points: 0 },
      ]),
    ).toBe(65);
  });

  it("rounds down", () => {
    expect(calculateTimeScore([{ answeredAt: madrid("08:00:00"), points: 125 }])).toBe(41);
  });

  it("adds nothing for a section without an answer time", () => {
    expect(
      calculateTimeScore([
        { answeredAt: null, points: 250 },
        { answeredAt: madrid("08:00:00"), points: 100 },
        { answeredAt: madrid("08:00:00"), points: 250 },
      ]),
    ).toBe(116);
  });

  it("gives 0 when no section has an answer time", () => {
    expect(
      calculateTimeScore([
        { answeredAt: null, points: 250 },
        { answeredAt: null, points: 100 },
        { answeredAt: null, points: 250 },
      ]),
    ).toBe(0);
  });

  it("gives 0 for no sections", () => {
    expect(calculateTimeScore([])).toBe(0);
  });

  it("never exceeds the time maximum with the tea sections at their maxima", () => {
    for (const time of ["00:00:00", "07:00:00", "12:59:59", "13:00:00", "18:00:00", "20:00:00"]) {
      expect(calculateTimeScore(atMaxima(madrid(time)))).toBeLessThanOrEqual(TIME_POINTS);
    }
  });
});

describe("calculateGuessScore", () => {
  const tea: TeaAnswer = {
    authorParticipationId: "participation-author",
    ingredientIds: ["a", "b", "c", "d"],
    teaName: "Caramel Shortbread",
    teaType: TeaType.BLACK,
  };

  const perfectGuess = (answeredAt: Date): GuessAnswers => ({
    ingredientIds: ["a", "b", "c", "d"],
    ingredientsAnsweredAt: answeredAt,
    participationId: "participation-author",
    teaName: "caramel shortbread",
    teaNameAnsweredAt: answeredAt,
    teaType: TeaType.BLACK,
    teaTypeAnsweredAt: answeredAt,
  });

  it("gives 1000 to a perfect guess answered in the morning", () => {
    expect(calculateGuessScore(tea, perfectGuess(madrid("08:00:00")))).toEqual({
      ingredients: 250,
      person: 200,
      teaName: 250,
      teaType: 100,
      time: 200,
      total: 1000,
    });
  });

  it.each([
    ["14:00:00", 140, 940],
    ["19:00:00", 80, 880],
    ["20:00:00", 0, 800],
  ])("lowers only the time points for a perfect guess at %s", (time, timePoints, total) => {
    const score = calculateGuessScore(tea, perfectGuess(madrid(time)));
    expect(score.time).toBe(timePoints);
    expect(score.total).toBe(total);
  });

  it("scores every section and the time per section (spec time example)", () => {
    const score = calculateGuessScore(tea, {
      ingredientIds: ["x"],
      ingredientsAnsweredAt: madrid("08:00:00"),
      teaName: "Té caramelo",
      teaNameAnsweredAt: madrid("08:00:00"),
      teaType: TeaType.BLACK,
      teaTypeAnsweredAt: madrid("15:00:00"),
    });
    expect(score).toEqual({ ingredients: 0, person: 0, teaName: 125, teaType: 100, time: 65, total: 290 });
  });

  it("scores 0 everywhere for an empty guess", () => {
    expect(calculateGuessScore(tea, {})).toEqual({
      ingredients: 0,
      person: 0,
      teaName: 0,
      teaType: 0,
      time: 0,
      total: 0,
    });
  });

  describe("sections left out", () => {
    it("scores 0 for a tea name left out, even with an answer time", () => {
      const score = calculateGuessScore(tea, {
        teaNameAnsweredAt: madrid("08:00:00"),
        teaType: TeaType.BLACK,
        teaTypeAnsweredAt: madrid("08:00:00"),
      });
      expect(score.teaName).toBe(0);
      expect(score.teaType).toBe(100);
      expect(score.time).toBe(33);
      expect(score.total).toBe(133);
    });

    it("scores 0 for an empty tea name", () => {
      const score = calculateGuessScore(tea, { teaName: "", teaNameAnsweredAt: madrid("08:00:00") });
      expect(score.teaName).toBe(0);
      expect(score.time).toBe(0);
      expect(score.total).toBe(0);
    });

    it("scores 0 for a tea type left out", () => {
      const score = calculateGuessScore(tea, { teaName: "caramel shortbread", teaNameAnsweredAt: madrid("08:00:00") });
      expect(score.teaType).toBe(0);
      expect(score.teaName).toBe(250);
      expect(score.time).toBe(83);
      expect(score.total).toBe(333);
    });

    it("scores 0 for ingredients left out", () => {
      const score = calculateGuessScore(tea, { ingredientsAnsweredAt: madrid("08:00:00") });
      expect(score.ingredients).toBe(0);
      expect(score.total).toBe(0);
    });

    it("scores 0 for an empty ingredient list", () => {
      const score = calculateGuessScore(tea, { ingredientIds: [], ingredientsAnsweredAt: madrid("08:00:00") });
      expect(score.ingredients).toBe(0);
      expect(score.time).toBe(0);
      expect(score.total).toBe(0);
    });
  });

  describe("time per section", () => {
    it("adds no time for a scored section without an answer time", () => {
      const score = calculateGuessScore(tea, {
        ingredientIds: ["a", "b", "c", "d"],
        ingredientsAnsweredAt: madrid("08:00:00"),
        teaName: "caramel shortbread",
        teaType: TeaType.BLACK,
        teaTypeAnsweredAt: null,
      });
      expect(score.teaName).toBe(250);
      expect(score.teaType).toBe(100);
      expect(score.ingredients).toBe(250);
      expect(score.time).toBe(83);
      expect(score.total).toBe(683);
    });

    it("adds no time for a section answered wrong", () => {
      const score = calculateGuessScore(tea, {
        teaType: TeaType.GREEN,
        teaTypeAnsweredAt: madrid("08:00:00"),
      });
      expect(score.teaType).toBe(0);
      expect(score.time).toBe(0);
    });
  });

  describe("person", () => {
    it("adds the person points but no time for the author alone", () => {
      expect(calculateGuessScore(tea, { participationId: "participation-author" })).toEqual({
        ingredients: 0,
        person: 200,
        teaName: 0,
        teaType: 0,
        time: 0,
        total: 200,
      });
    });

    it("gives 0 for another participation", () => {
      const score = calculateGuessScore(tea, { participationId: "participation-other" });
      expect(score.person).toBe(0);
      expect(score.total).toBe(0);
    });

    it("gives 0 when the day has no author, whatever the guess", () => {
      const withoutAuthor: TeaAnswer = { ...tea, authorParticipationId: null };
      const score = calculateGuessScore(withoutAuthor, perfectGuess(madrid("08:00:00")));
      expect(score.person).toBe(0);
      expect(score.total).toBe(800);
    });

    it("gives 0 when the guess names nobody", () => {
      const score = calculateGuessScore(tea, { ...perfectGuess(madrid("08:00:00")), participationId: undefined });
      expect(score.person).toBe(0);
      expect(score.total).toBe(800);
    });
  });

  it("gives 0 ingredient points when the tea has no ingredients", () => {
    const score = calculateGuessScore({ ...tea, ingredientIds: [] }, { ingredientIds: ["a"] });
    expect(score.ingredients).toBe(0);
  });

  it.each(["00:00:00", "08:00:00", "12:59:59", "13:00:00", "18:00:00", "20:00:00"])(
    "keeps the total as the sum of the sections and at most 1000 at %s",
    (time) => {
      const score = calculateGuessScore(tea, perfectGuess(madrid(time)));
      expect(score.total).toBe(score.teaName + score.teaType + score.ingredients + score.person + score.time);
      expect(score.total).toBeLessThanOrEqual(1000);
    },
  );
});
