import { describe, expect, it } from "vitest";

import { type Prisma } from "@/generated/prisma/client";
import { Allergen, IngredientCategory, TeaType } from "@/generated/prisma/enums";
import {
  EMPTY_TEA_DRAFT,
  type TeaDraft,
  type TeaProgress,
  type TeaProgressKey,
  type TeaProgressStatus,
  toTeaDraft,
  toTeaProgress,
} from "@/lib/tea-progress";

// `description` and `noAllergens` are spelled out until the generated client has the columns; afterwards the
// intersection is a no-op.
type TeaWithStoryImages = Prisma.TeaGetPayload<{
  include: { ingredients: true; story: { include: { images: true } } };
}> & {
  description: null | string;
  noAllergens: boolean | null;
};

const ITEM_ORDER: TeaProgressKey[] = ["teaName", "informate", "store", "part1", "part2", "part3", "photos", "video"];

function draft(overrides: Partial<TeaDraft> = {}): TeaDraft {
  return {
    addMilk: false,
    allergens: [],
    canReinfuse: false,
    description: "",
    hasTheine: false,
    imageIds: [],
    infusionTime: "",
    ingredientIds: [],
    moreIndications: "",
    noAllergens: false,
    onlyMusic: false,
    reinfuseNumber: "",
    storeName: "",
    storyPart1: "",
    storyPart2: "",
    storyPart3: "",
    teaName: "",
    teaType: "",
    temperature: "",
    urlStore: "",
    youtubeURL: "",
    ...overrides,
  };
}

/** A draft whose required items are filled: teaName, teaType, one ingredient, temperature, infusionTime and
 * «Sin alérgenos». */
function completeDraft(overrides: Partial<TeaDraft> = {}): TeaDraft {
  return draft({
    infusionTime: "2",
    ingredientIds: ["ing-green"],
    noAllergens: true,
    teaName: "Sencha",
    teaType: "GREEN",
    temperature: "75",
    ...overrides,
  });
}

function statusOf(progress: TeaProgress, key: TeaProgressKey): TeaProgressStatus {
  const item = progress.items.find((candidate) => candidate.key === key);
  if (!item) {
    throw new Error(`No item ${key}`);
  }
  return item.status;
}

function statuses(progress: TeaProgress): Record<TeaProgressKey, TeaProgressStatus> {
  return Object.fromEntries(progress.items.map((item) => [item.key, item.status])) as Record<
    TeaProgressKey,
    TeaProgressStatus
  >;
}

function savedTea(overrides: Partial<TeaWithStoryImages> = {}): TeaWithStoryImages {
  const createdAt = new Date("2026-11-01T10:00:00Z");
  return {
    addMilk: true,
    allergens: [Allergen.MILK, Allergen.TREE_NUTS],
    canReinfuse: true,
    createdAt,
    description: "Con bergamota y pétalos",
    hasTheine: true,
    id: "tea-1",
    infusionTime: 3,
    ingredients: [
      { category: IngredientCategory.SPICE, createdAt, id: "ing-z", name: "Canela", updatedAt: createdAt },
      { category: IngredientCategory.BASE, createdAt, id: "ing-a", name: "Té negro", updatedAt: createdAt },
    ],
    moreIndications: "Sin azúcar",
    name: "Sencha",
    noAllergens: false,
    participationId: "participation-1",
    reinfuseNumber: 2,
    storeName: "La Tetería",
    story: {
      createdAt,
      id: "story-1",
      images: [
        { createdAt, id: "image-b", order: 1, publicId: "public-b", storyTeaId: "story-1", updatedAt: createdAt },
        { createdAt, id: "image-a", order: 0, publicId: "public-a", storyTeaId: "story-1", updatedAt: createdAt },
      ],
      onlyMusic: true,
      storyPart1: "Uno",
      storyPart2: "Dos",
      storyPart3: "Tres",
      teaId: "tea-1",
      updatedAt: createdAt,
      youtubeURL: "https://youtu.be/abc",
    },
    teaType: TeaType.BLEND,
    temperature: 80,
    updatedAt: createdAt,
    url: "https://example.com/sencha",
    ...overrides,
  };
}

type SavedStory = NonNullable<TeaWithStoryImages["story"]>;

function withStory(overrides: Partial<SavedStory>): TeaWithStoryImages {
  const tea = savedTea();
  if (!tea.story) {
    throw new Error("The fixture has a story");
  }
  return savedTea({ story: { ...tea.story, ...overrides } });
}

describe("EMPTY_TEA_DRAFT", () => {
  it("has every string empty, the type included, every boolean false and no images", () => {
    expect(EMPTY_TEA_DRAFT).toEqual({
      addMilk: false,
      allergens: [],
      canReinfuse: false,
      description: "",
      hasTheine: false,
      imageIds: [],
      infusionTime: "",
      ingredientIds: [],
      moreIndications: "",
      noAllergens: false,
      onlyMusic: false,
      reinfuseNumber: "",
      storeName: "",
      storyPart1: "",
      storyPart2: "",
      storyPart3: "",
      teaName: "",
      teaType: "",
      temperature: "",
      urlStore: "",
      youtubeURL: "",
    });
  });
});

describe("toTeaDraft", () => {
  it("returns the empty draft for null", () => {
    expect(toTeaDraft(null)).toEqual(EMPTY_TEA_DRAFT);
  });

  it("maps a full Prisma tea with its story and images", () => {
    expect(toTeaDraft(savedTea())).toEqual({
      addMilk: true,
      allergens: ["MILK", "TREE_NUTS"],
      canReinfuse: true,
      description: "Con bergamota y pétalos",
      hasTheine: true,
      imageIds: ["image-a", "image-b"],
      infusionTime: "3",
      ingredientIds: ["ing-z", "ing-a"],
      moreIndications: "Sin azúcar",
      noAllergens: false,
      onlyMusic: true,
      reinfuseNumber: "2",
      storeName: "La Tetería",
      storyPart1: "Uno",
      storyPart2: "Dos",
      storyPart3: "Tres",
      teaName: "Sencha",
      teaType: "BLEND",
      temperature: "80",
      urlStore: "https://example.com/sencha",
      youtubeURL: "https://youtu.be/abc",
    });
  });

  it("accepts the minimal shape without Prisma's extra fields", () => {
    const tea = {
      addMilk: false,
      allergens: ["GLUTEN"],
      canReinfuse: false,
      description: null,
      hasTheine: true,
      infusionTime: 4,
      ingredients: [{ id: "only-ingredient" }],
      moreIndications: null,
      name: "Rooibos",
      noAllergens: false,
      reinfuseNumber: null,
      storeName: null,
      story: {
        images: [{ id: "only", order: 0 }],
        onlyMusic: false,
        storyPart1: "Hola",
        storyPart2: null,
        storyPart3: null,
        youtubeURL: null,
      },
      teaType: "MATCHA",
      temperature: 95,
      url: null,
    };

    expect(toTeaDraft(tea)).toEqual(
      draft({
        allergens: ["GLUTEN"],
        hasTheine: true,
        imageIds: ["only"],
        infusionTime: "4",
        ingredientIds: ["only-ingredient"],
        storyPart1: "Hola",
        teaName: "Rooibos",
        teaType: "MATCHA",
        temperature: "95",
      }),
    );
  });

  it("gives no ingredients and no allergens for null", () => {
    expect(toTeaDraft(null).ingredientIds).toEqual([]);
    expect(toTeaDraft(null).allergens).toEqual([]);
  });

  it("does not tick «Sin alérgenos» for null", () => {
    expect(toTeaDraft(null).noAllergens).toBe(false);
  });

  it("ticks «Sin alérgenos» when the stored value is true", () => {
    const result = toTeaDraft(savedTea({ allergens: [], noAllergens: true }));

    expect(result.noAllergens).toBe(true);
    expect(result.allergens).toEqual([]);
  });

  it("does not tick «Sin alérgenos» for a saved tea with allergens", () => {
    expect(toTeaDraft(savedTea({ allergens: [Allergen.MILK], noAllergens: false })).noAllergens).toBe(false);
    expect(toTeaDraft(savedTea()).noAllergens).toBe(false);
  });

  it("ticks nothing for a tea that never declared its allergens", () => {
    const result = toTeaDraft(savedTea({ allergens: [], noAllergens: null }));

    expect(result.noAllergens).toBe(false);
    expect(result.allergens).toEqual([]);
  });

  it("does not read an empty allergen list as «Sin alérgenos»", () => {
    expect(toTeaDraft(savedTea({ allergens: [], noAllergens: null })).noAllergens).toBe(false);
    expect(toTeaDraft(savedTea({ allergens: [], noAllergens: false })).noAllergens).toBe(false);
  });

  it("leaves the InformaTé item incomplete for a tea that never declared its allergens", () => {
    const saved = toTeaDraft(savedTea({ allergens: [], noAllergens: null }));
    const progress = toTeaProgress(saved, toTeaDraft(savedTea({ allergens: [], noAllergens: null })));

    expect(statusOf(progress, "informate")).toBe("missing");
    expect(progress.isChanged).toBe(false);
    expect(progress.isComplete).toBe(false);
  });

  it("completes the InformaTé item once «Sin alérgenos» is ticked on a tea that never declared it", () => {
    const saved = toTeaDraft(savedTea({ allergens: [], noAllergens: null }));
    const progress = toTeaProgress(saved, { ...saved, noAllergens: true });

    expect(statusOf(progress, "informate")).toBe("unsaved");
    expect(progress.isChanged).toBe(true);
  });

  it("completes the InformaTé item for a tea stored with «Sin alérgenos» or with allergens", () => {
    for (const stored of [
      savedTea({ allergens: [], noAllergens: true }),
      savedTea({ allergens: [Allergen.SOY], noAllergens: false }),
    ]) {
      const draft = toTeaDraft(stored);

      expect(statusOf(toTeaProgress(draft, toTeaDraft(stored)), "informate")).toBe("saved");
    }
  });

  it("copies the ingredient ids in their stored order, not sorted", () => {
    const createdAt = new Date("2026-11-01T10:00:00Z");
    const ingredient = (id: string) => ({
      category: IngredientCategory.HERB,
      createdAt,
      id,
      name: id,
      updatedAt: createdAt,
    });

    const result = toTeaDraft(savedTea({ ingredients: [ingredient("c"), ingredient("a"), ingredient("b")] }));

    expect(result.ingredientIds).toEqual(["c", "a", "b"]);
  });

  it("copies the allergens", () => {
    expect(toTeaDraft(savedTea({ allergens: [Allergen.SESAME, Allergen.GLUTEN] })).allergens).toEqual([
      "SESAME",
      "GLUTEN",
    ]);
  });

  it("gives empty lists for a tea without ingredients or allergens", () => {
    const result = toTeaDraft(savedTea({ allergens: [], ingredients: [] }));

    expect(result.ingredientIds).toEqual([]);
    expect(result.allergens).toEqual([]);
  });

  it("keeps the ingredients and the allergens when the story is missing", () => {
    const result = toTeaDraft(savedTea({ story: null }));

    expect(result.ingredientIds).toEqual(["ing-z", "ing-a"]);
    expect(result.allergens).toEqual(["MILK", "TREE_NUTS"]);
  });

  it("gives an empty description for null", () => {
    expect(toTeaDraft(null).description).toBe("");
  });

  it("copies the description, and a null one as an empty string", () => {
    expect(toTeaDraft(savedTea({ description: "Rooibos, canela y vainilla" })).description).toBe(
      "Rooibos, canela y vainilla",
    );
    expect(toTeaDraft(savedTea({ description: null })).description).toBe("");
  });

  it("keeps the description when the story is missing", () => {
    expect(toTeaDraft(savedTea({ description: "Ahumado", story: null })).description).toBe("Ahumado");
  });

  it("gives an empty type for null", () => {
    expect(toTeaDraft(null).teaType).toBe("");
  });

  it.each(Object.values(TeaType))("copies the type %s as its enum string", (teaType) => {
    expect(toTeaDraft(savedTea({ teaType })).teaType).toBe(teaType);
  });

  it("keeps the type when the story is missing", () => {
    expect(toTeaDraft(savedTea({ story: null, teaType: TeaType.OOLONG })).teaType).toBe("OOLONG");
  });

  it("copies the booleans as stored", () => {
    const result = toTeaDraft(savedTea({ addMilk: false, canReinfuse: false, hasTheine: false }));

    expect(result.addMilk).toBe(false);
    expect(result.canReinfuse).toBe(false);
    expect(result.hasTheine).toBe(false);
  });

  it("maps name to teaName and url to urlStore", () => {
    const result = toTeaDraft(savedTea({ name: "Earl Grey", url: "https://tienda.example/eg" }));

    expect(result.teaName).toBe("Earl Grey");
    expect(result.urlStore).toBe("https://tienda.example/eg");
  });

  it("turns temperature and infusionTime into strings", () => {
    const result = toTeaDraft(savedTea({ infusionTime: 0, temperature: 100 }));

    expect(result.temperature).toBe("100");
    expect(result.infusionTime).toBe("0");
  });

  it("turns reinfuseNumber into a string, and null into an empty string", () => {
    expect(toTeaDraft(savedTea({ reinfuseNumber: 5 })).reinfuseNumber).toBe("5");
    expect(toTeaDraft(savedTea({ reinfuseNumber: 0 })).reinfuseNumber).toBe("0");
    expect(toTeaDraft(savedTea({ reinfuseNumber: null })).reinfuseNumber).toBe("");
  });

  it("turns null tea strings into empty strings", () => {
    const result = toTeaDraft(savedTea({ moreIndications: null, storeName: null, url: null }));

    expect(result.moreIndications).toBe("");
    expect(result.storeName).toBe("");
    expect(result.urlStore).toBe("");
  });

  it("turns null story strings into empty strings", () => {
    const result = toTeaDraft(withStory({ storyPart1: null, storyPart2: null, storyPart3: null, youtubeURL: null }));

    expect(result.storyPart1).toBe("");
    expect(result.storyPart2).toBe("");
    expect(result.storyPart3).toBe("");
    expect(result.youtubeURL).toBe("");
  });

  it("turns onlyMusic null into false", () => {
    expect(toTeaDraft(withStory({ onlyMusic: null })).onlyMusic).toBe(false);
  });

  it("keeps onlyMusic true and false", () => {
    expect(toTeaDraft(withStory({ onlyMusic: true })).onlyMusic).toBe(true);
    expect(toTeaDraft(withStory({ onlyMusic: false })).onlyMusic).toBe(false);
  });

  it("gives empty story fields and no images when the story is missing", () => {
    const result = toTeaDraft(savedTea({ story: null }));

    expect(result.storyPart1).toBe("");
    expect(result.storyPart2).toBe("");
    expect(result.storyPart3).toBe("");
    expect(result.youtubeURL).toBe("");
    expect(result.onlyMusic).toBe(false);
    expect(result.imageIds).toEqual([]);
    expect(result.teaName).toBe("Sencha");
    expect(result.temperature).toBe("80");
  });

  it("gives no images when the story has none", () => {
    expect(toTeaDraft(withStory({ images: [] })).imageIds).toEqual([]);
  });

  it("sorts image ids by order ascending, whatever order they came in", () => {
    const createdAt = new Date("2026-11-01T10:00:00Z");
    const image = (id: string, order: number) => ({
      createdAt,
      id,
      order,
      publicId: `public-${id}`,
      storyTeaId: "story-1",
      updatedAt: createdAt,
    });

    const result = toTeaDraft(withStory({ images: [image("c", 7), image("a", 2), image("d", 10), image("b", 3)] }));

    expect(result.imageIds).toEqual(["a", "b", "c", "d"]);
  });

  it("does not sort image ids alphabetically", () => {
    const tea = {
      ...savedTea(),
      story: {
        images: [
          { id: "a", order: 2 },
          { id: "z", order: 0 },
          { id: "m", order: 1 },
        ],
        onlyMusic: null,
        storyPart1: null,
        storyPart2: null,
        storyPart3: null,
        youtubeURL: null,
      },
    };

    expect(toTeaDraft(tea).imageIds).toEqual(["z", "m", "a"]);
  });

  it("copies values as stored, without trimming", () => {
    const result = toTeaDraft({
      ...withStory({
        storyPart1: "  Uno",
        storyPart2: "Dos  ",
        storyPart3: " Tres ",
        youtubeURL: " https://youtu.be/x ",
      }),
      description: "  con canela ",
      moreIndications: "  agitar  ",
      name: " Sencha ",
      storeName: " Tienda ",
      url: " https://example.com ",
    });

    expect(result.teaName).toBe(" Sencha ");
    expect(result.description).toBe("  con canela ");
    expect(result.moreIndications).toBe("  agitar  ");
    expect(result.storeName).toBe(" Tienda ");
    expect(result.urlStore).toBe(" https://example.com ");
    expect(result.storyPart1).toBe("  Uno");
    expect(result.storyPart2).toBe("Dos  ");
    expect(result.storyPart3).toBe(" Tres ");
    expect(result.youtubeURL).toBe(" https://youtu.be/x ");
  });

  it("gives a draft that compares as unchanged against itself", () => {
    const saved = toTeaDraft(savedTea());

    expect(toTeaProgress(saved, toTeaDraft(savedTea())).isChanged).toBe(false);
  });
});

describe("toTeaProgress: items", () => {
  it("always returns the eight items in order", () => {
    expect(toTeaProgress(null, EMPTY_TEA_DRAFT).items.map((item) => item.key)).toEqual(ITEM_ORDER);
    expect(toTeaProgress(completeDraft(), completeDraft({ storyPart2: "x" })).items.map((item) => item.key)).toEqual(
      ITEM_ORDER,
    );
  });

  it("marks only teaName and informate as required", () => {
    const required = Object.fromEntries(
      toTeaProgress(null, EMPTY_TEA_DRAFT).items.map((item) => [item.key, item.required]),
    );

    expect(required).toEqual({
      informate: true,
      part1: false,
      part2: false,
      part3: false,
      photos: false,
      store: false,
      teaName: true,
      video: false,
    });
  });

  it("keeps the required flags whatever the drafts hold", () => {
    const progress = toTeaProgress(completeDraft(), completeDraft({ storeName: "x", teaName: "" }));

    expect(progress.items.filter((item) => item.required).map((item) => item.key)).toEqual(["teaName", "informate"]);
  });
});

describe("toTeaProgress: spec examples", () => {
  it("example 1: nothing saved and an empty form", () => {
    const progress = toTeaProgress(null, EMPTY_TEA_DRAFT);

    expect(statuses(progress)).toEqual({
      informate: "missing",
      part1: "empty",
      part2: "empty",
      part3: "empty",
      photos: "empty",
      store: "empty",
      teaName: "missing",
      video: "empty",
    });
    expect(progress.isChanged).toBe(false);
    expect(progress.isComplete).toBe(false);
  });

  it("example 2: saved and current are the same filled draft, with a type", () => {
    const tea = completeDraft({ storyPart1: "Hola" });
    const progress = toTeaProgress(tea, { ...tea });

    expect(statuses(progress)).toEqual({
      informate: "saved",
      part1: "saved",
      part2: "empty",
      part3: "empty",
      photos: "empty",
      store: "empty",
      teaName: "saved",
      video: "empty",
    });
    expect(progress.isChanged).toBe(false);
    expect(progress.isComplete).toBe(true);
  });

  it("example 3: a new part 2 is unsaved and the tea stays complete", () => {
    const saved = completeDraft({ storyPart1: "Hola" });
    const progress = toTeaProgress(saved, { ...saved, storyPart2: "Nueva" });

    expect(statuses(progress)).toEqual({
      informate: "saved",
      part1: "saved",
      part2: "unsaved",
      part3: "empty",
      photos: "empty",
      store: "empty",
      teaName: "saved",
      video: "empty",
    });
    expect(progress.isChanged).toBe(true);
    expect(progress.isComplete).toBe(true);
  });

  it("example 4: a blank tea name is missing, changed and not complete", () => {
    const saved = completeDraft({ storyPart1: "Hola" });
    const progress = toTeaProgress(saved, { ...saved, teaName: "  " });

    expect(statusOf(progress, "teaName")).toBe("missing");
    expect(statusOf(progress, "informate")).toBe("saved");
    expect(progress.isChanged).toBe(true);
    expect(progress.isComplete).toBe(false);
  });

  it("example 5: reinfuseNumber is ignored while re-infusion is off on both sides", () => {
    const saved = completeDraft({ canReinfuse: false, reinfuseNumber: "3" });
    const progress = toTeaProgress(saved, { ...saved, reinfuseNumber: "5" });

    expect(statusOf(progress, "informate")).toBe("saved");
    expect(progress.isChanged).toBe(false);
  });

  it("example 5: reinfuseNumber counts while re-infusion is on on both sides", () => {
    const saved = completeDraft({ canReinfuse: true, reinfuseNumber: "3" });
    const progress = toTeaProgress(saved, { ...saved, reinfuseNumber: "5" });

    expect(statusOf(progress, "informate")).toBe("unsaved");
    expect(progress.isChanged).toBe(true);
  });

  it("example 6: reordered images are unsaved", () => {
    const saved = completeDraft({ imageIds: ["a", "b"] });
    const progress = toTeaProgress(saved, { ...saved, imageIds: ["b", "a"] });

    expect(statusOf(progress, "photos")).toBe("unsaved");
    expect(progress.isChanged).toBe(true);
  });

  it("example 7: another type marks the tea name unsaved", () => {
    const saved = completeDraft({ storyPart1: "Hola", teaType: "GREEN" });
    const progress = toTeaProgress(saved, { ...saved, teaType: "BLACK" });

    expect(statusOf(progress, "teaName")).toBe("unsaved");
    expect(progress.isChanged).toBe(true);
    expect(progress.isComplete).toBe(false);
  });

  it("example 7: a cleared type makes the tea name missing and the tea not complete", () => {
    const saved = completeDraft({ storyPart1: "Hola", teaType: "GREEN" });
    const progress = toTeaProgress(saved, { ...saved, teaType: "" });

    expect(statusOf(progress, "teaName")).toBe("missing");
    expect(progress.isChanged).toBe(true);
    expect(progress.isComplete).toBe(false);
  });
});

describe("toTeaProgress: ingredients", () => {
  it("is missing when the tea has a name and a type but no ingredient, even unchanged", () => {
    const saved = completeDraft({ ingredientIds: [] });
    const progress = toTeaProgress(saved, { ...saved });

    expect(statusOf(progress, "teaName")).toBe("missing");
    expect(progress.isChanged).toBe(false);
    expect(progress.isComplete).toBe(false);
  });

  it("is saved with one ingredient, a name and a type", () => {
    const saved = completeDraft({ ingredientIds: ["a"] });
    const progress = toTeaProgress(saved, { ...saved, ingredientIds: ["a"] });

    expect(statusOf(progress, "teaName")).toBe("saved");
    expect(progress.isComplete).toBe(true);
  });

  it("is not filled by ingredients without a name or without a type", () => {
    const noName = completeDraft({ ingredientIds: ["a"], teaName: "  " });
    const noType = completeDraft({ ingredientIds: ["a"], teaType: "" });

    expect(statusOf(toTeaProgress(noName, { ...noName }), "teaName")).toBe("missing");
    expect(statusOf(toTeaProgress(noType, { ...noType }), "teaName")).toBe("missing");
  });

  it("is unsaved when an ingredient is added", () => {
    const saved = completeDraft({ ingredientIds: ["a"] });
    const progress = toTeaProgress(saved, { ...saved, ingredientIds: ["a", "b"] });

    expect(statusOf(progress, "teaName")).toBe("unsaved");
    expect(progress.isChanged).toBe(true);
    expect(progress.isComplete).toBe(false);
  });

  it("is unsaved when an ingredient is replaced by another", () => {
    const saved = completeDraft({ ingredientIds: ["a", "b"] });

    expect(statusOf(toTeaProgress(saved, { ...saved, ingredientIds: ["a", "c"] }), "teaName")).toBe("unsaved");
  });

  it("is unsaved when one of several ingredients is removed", () => {
    const saved = completeDraft({ ingredientIds: ["a", "b"] });

    expect(statusOf(toTeaProgress(saved, { ...saved, ingredientIds: ["b"] }), "teaName")).toBe("unsaved");
  });

  it("is missing, and changed, when every ingredient is removed", () => {
    const saved = completeDraft({ ingredientIds: ["a", "b"] });
    const progress = toTeaProgress(saved, { ...saved, ingredientIds: [] });

    expect(statusOf(progress, "teaName")).toBe("missing");
    expect(progress.isChanged).toBe(true);
    expect(progress.isComplete).toBe(false);
  });

  it("ignores the order of the ingredients", () => {
    const saved = completeDraft({ ingredientIds: ["a", "b", "c"] });
    const progress = toTeaProgress(saved, { ...saved, ingredientIds: ["c", "a", "b"] });

    expect(statusOf(progress, "teaName")).toBe("saved");
    expect(progress.isChanged).toBe(false);
  });

  it("ignores repeated ingredients", () => {
    const saved = completeDraft({ ingredientIds: ["a", "b"] });
    const progress = toTeaProgress(saved, { ...saved, ingredientIds: ["b", "a", "b", "a"] });

    expect(statusOf(progress, "teaName")).toBe("saved");
    expect(progress.isChanged).toBe(false);
  });

  it("treats a repeated ingredient as one when comparing with a different set", () => {
    const saved = completeDraft({ ingredientIds: ["a", "a"] });

    expect(toTeaProgress(saved, { ...saved, ingredientIds: ["a"] }).isChanged).toBe(false);
    expect(toTeaProgress(saved, { ...saved, ingredientIds: ["a", "b"] }).isChanged).toBe(true);
  });

  it("changes only the tea name item when the ingredients change", () => {
    const saved = completeDraft({ storyPart1: "Hola" });
    const progress = toTeaProgress(saved, { ...saved, ingredientIds: ["ing-green", "ing-mint"] });

    expect(statuses(progress)).toEqual({
      informate: "saved",
      part1: "saved",
      part2: "empty",
      part3: "empty",
      photos: "empty",
      store: "empty",
      teaName: "unsaved",
      video: "empty",
    });
  });

  it("counts an ingredient chosen alone as a change when nothing is saved, the name still missing", () => {
    const progress = toTeaProgress(null, draft({ ingredientIds: ["a"] }));

    expect(statusOf(progress, "teaName")).toBe("missing");
    expect(progress.isChanged).toBe(true);
  });

  it("is unsaved, not missing, when everything is filled and nothing is saved", () => {
    expect(statusOf(toTeaProgress(null, completeDraft()), "teaName")).toBe("unsaved");
  });
});

describe("toTeaProgress: «Sin alérgenos»", () => {
  it("is missing with neither an allergen nor «Sin alérgenos», even unchanged", () => {
    const saved = completeDraft({ allergens: [], noAllergens: false });
    const progress = toTeaProgress(saved, { ...saved });

    expect(statusOf(progress, "informate")).toBe("missing");
    expect(progress.isChanged).toBe(false);
    expect(progress.isComplete).toBe(false);
  });

  it("is saved with an allergen and «Sin alérgenos» unticked", () => {
    const saved = completeDraft({ allergens: ["MILK"], noAllergens: false });
    const progress = toTeaProgress(saved, { ...saved });

    expect(statusOf(progress, "informate")).toBe("saved");
    expect(progress.isComplete).toBe(true);
  });

  it("is not filled by «Sin alérgenos» without the temperature or the infusion time", () => {
    const noTemperature = completeDraft({ temperature: "" });
    const noTime = completeDraft({ infusionTime: " " });

    expect(statusOf(toTeaProgress(noTemperature, { ...noTemperature }), "informate")).toBe("missing");
    expect(statusOf(toTeaProgress(noTime, { ...noTime }), "informate")).toBe("missing");
  });

  it("is unsaved when «Sin alérgenos» is ticked on a saved tea that had allergens", () => {
    const saved = completeDraft({ allergens: ["MILK"], noAllergens: false });
    const progress = toTeaProgress(saved, { ...saved, allergens: [], noAllergens: true });

    expect(statusOf(progress, "informate")).toBe("unsaved");
    expect(progress.isChanged).toBe(true);
    expect(progress.isComplete).toBe(false);
  });

  it("counts a change of «Sin alérgenos» alone as a change", () => {
    const saved = completeDraft({ allergens: ["MILK"], noAllergens: false });

    expect(statusOf(toTeaProgress(saved, { ...saved, noAllergens: true }), "informate")).toBe("unsaved");
  });

  it("is missing, and changed, when «Sin alérgenos» is unticked with no allergen", () => {
    const saved = completeDraft({ allergens: [], noAllergens: true });
    const progress = toTeaProgress(saved, { ...saved, noAllergens: false });

    expect(statusOf(progress, "informate")).toBe("missing");
    expect(progress.isChanged).toBe(true);
    expect(progress.isComplete).toBe(false);
  });

  it("is unchanged against a draft from a saved tea stored with «Sin alérgenos»", () => {
    const saved = toTeaDraft(savedTea({ allergens: [], noAllergens: true }));
    const progress = toTeaProgress(saved, toTeaDraft(savedTea({ allergens: [], noAllergens: true })));

    expect(progress.isChanged).toBe(false);
    expect(statusOf(progress, "informate")).toBe("saved");
  });

  it("changes only the informate item when «Sin alérgenos» changes", () => {
    const saved = completeDraft({ allergens: ["SOY"], noAllergens: false, storyPart1: "Hola" });
    const progress = toTeaProgress(saved, { ...saved, allergens: [], noAllergens: true });

    expect(statusOf(progress, "teaName")).toBe("saved");
    expect(statusOf(progress, "part1")).toBe("saved");
    expect(statusOf(progress, "informate")).toBe("unsaved");
  });
});

describe("toTeaProgress: allergens", () => {
  it("is unsaved when an allergen is added", () => {
    const saved = completeDraft();
    const progress = toTeaProgress(saved, { ...saved, allergens: ["MILK"] });

    expect(statusOf(progress, "informate")).toBe("unsaved");
    expect(progress.isChanged).toBe(true);
    expect(progress.isComplete).toBe(false);
  });

  it("is unsaved when an allergen is removed or replaced", () => {
    const saved = completeDraft({ allergens: ["MILK", "GLUTEN"] });

    expect(statusOf(toTeaProgress(saved, { ...saved, allergens: ["MILK"] }), "informate")).toBe("unsaved");
    expect(statusOf(toTeaProgress(saved, { ...saved, allergens: ["MILK", "SOY"] }), "informate")).toBe("unsaved");
    expect(statusOf(toTeaProgress(saved, { ...saved, allergens: [] }), "informate")).toBe("unsaved");
  });

  it("ignores the order of the allergens and repeated ones", () => {
    const saved = completeDraft({ allergens: ["MILK", "GLUTEN"] });

    expect(toTeaProgress(saved, { ...saved, allergens: ["GLUTEN", "MILK"] }).isChanged).toBe(false);
    expect(toTeaProgress(saved, { ...saved, allergens: ["GLUTEN", "MILK", "GLUTEN"] }).isChanged).toBe(false);
  });

  it("is saved with «Sin alérgenos» and no allergen", () => {
    const saved = completeDraft({ allergens: [], noAllergens: true });
    const progress = toTeaProgress(saved, { ...saved, allergens: [] });

    expect(statusOf(progress, "informate")).toBe("saved");
    expect(progress.isComplete).toBe(true);
  });

  it("is not filled by allergens alone", () => {
    const saved = completeDraft({ allergens: ["MILK"], temperature: "" });

    expect(statusOf(toTeaProgress(saved, { ...saved }), "informate")).toBe("missing");
  });

  it("is missing, not unsaved, when allergens change while the temperature is blank", () => {
    const saved = completeDraft({ temperature: "" });
    const progress = toTeaProgress(saved, { ...saved, allergens: ["SOY"] });

    expect(statusOf(progress, "informate")).toBe("missing");
    expect(progress.isChanged).toBe(true);
  });

  it("changes only the informate item when the allergens change", () => {
    const saved = completeDraft({ storyPart1: "Hola" });
    const progress = toTeaProgress(saved, { ...saved, allergens: ["CELERY"] });

    expect(statuses(progress)).toEqual({
      informate: "unsaved",
      part1: "saved",
      part2: "empty",
      part3: "empty",
      photos: "empty",
      store: "empty",
      teaName: "saved",
      video: "empty",
    });
  });
});

describe("toTeaProgress: description", () => {
  it("marks the tea name unsaved when a description is added", () => {
    const saved = completeDraft({ storyPart1: "Hola" });
    const progress = toTeaProgress(saved, { ...saved, description: "Con canela" });

    expect(statuses(progress)).toEqual({
      informate: "saved",
      part1: "saved",
      part2: "empty",
      part3: "empty",
      photos: "empty",
      store: "empty",
      teaName: "unsaved",
      video: "empty",
    });
    expect(progress.isChanged).toBe(true);
    expect(progress.isComplete).toBe(false);
  });

  it("marks the tea name unsaved when the description changes", () => {
    const saved = completeDraft({ description: "Con canela" });

    expect(statusOf(toTeaProgress(saved, { ...saved, description: "Con jengibre" }), "teaName")).toBe("unsaved");
  });

  it("marks the tea name unsaved, not missing, when the description is cleared", () => {
    const saved = completeDraft({ description: "Con canela" });
    const progress = toTeaProgress(saved, { ...saved, description: "" });

    expect(statusOf(progress, "teaName")).toBe("unsaved");
    expect(progress.isChanged).toBe(true);
  });

  it("compares the description trimmed", () => {
    const saved = completeDraft({ description: "Con canela" });
    const progress = toTeaProgress(saved, { ...saved, description: "  Con canela " });

    expect(statusOf(progress, "teaName")).toBe("saved");
    expect(progress.isChanged).toBe(false);
    expect(progress.isComplete).toBe(true);
  });

  it("ignores whitespace typed into an empty description", () => {
    const saved = completeDraft();

    expect(toTeaProgress(saved, { ...saved, description: "   " }).isChanged).toBe(false);
  });

  it("keeps inner whitespace and case significant", () => {
    const saved = completeDraft({ description: "Con canela" });

    expect(statusOf(toTeaProgress(saved, { ...saved, description: "Con  canela" }), "teaName")).toBe("unsaved");
    expect(statusOf(toTeaProgress(saved, { ...saved, description: "con canela" }), "teaName")).toBe("unsaved");
  });

  it("is saved without a description when the name and the type are filled", () => {
    const saved = completeDraft({ description: "" });
    const progress = toTeaProgress(saved, { ...saved });

    expect(statusOf(progress, "teaName")).toBe("saved");
    expect(progress.isComplete).toBe(true);
  });

  it("does not fill the tea name item with a description alone", () => {
    const saved = completeDraft({ description: "Con canela", teaName: "" });
    const progress = toTeaProgress(saved, { ...saved });

    expect(statusOf(progress, "teaName")).toBe("missing");
    expect(progress.isChanged).toBe(false);
  });

  it("does not fill the tea name item with a description and a name but no type", () => {
    const saved = completeDraft({ description: "Con canela", teaType: "" });

    expect(statusOf(toTeaProgress(saved, { ...saved }), "teaName")).toBe("missing");
  });

  it("is missing, not unsaved, when the description changes while the name is blank", () => {
    const saved = completeDraft({ teaName: "" });
    const progress = toTeaProgress(saved, { ...saved, description: "Nueva" });

    expect(statusOf(progress, "teaName")).toBe("missing");
    expect(progress.isChanged).toBe(true);
  });

  it("counts a description typed alone as a change when nothing is saved", () => {
    const progress = toTeaProgress(null, draft({ description: "Con canela" }));

    expect(statusOf(progress, "teaName")).toBe("missing");
    expect(progress.isChanged).toBe(true);
  });

  it("still has eight items in the same order", () => {
    const saved = completeDraft();

    expect(toTeaProgress(saved, { ...saved, description: "x" }).items.map((item) => item.key)).toEqual(ITEM_ORDER);
  });
});

describe("toTeaProgress: tea type", () => {
  it("is missing when the tea has a name but no type, even unchanged", () => {
    const saved = completeDraft({ teaType: "" });
    const progress = toTeaProgress(saved, { ...saved });

    expect(statusOf(progress, "teaName")).toBe("missing");
    expect(progress.isChanged).toBe(false);
    expect(progress.isComplete).toBe(false);
  });

  it("is missing when the tea has a type but no name", () => {
    const saved = completeDraft({ teaName: "" });

    expect(statusOf(toTeaProgress(saved, { ...saved }), "teaName")).toBe("missing");
  });

  it("is saved when the name and the type are both filled and unchanged", () => {
    const saved = completeDraft({ teaType: "MATE" });
    const progress = toTeaProgress(saved, { ...saved });

    expect(statusOf(progress, "teaName")).toBe("saved");
    expect(progress.isComplete).toBe(true);
  });

  it("is unsaved when a type is chosen for a saved tea that had none", () => {
    const saved = completeDraft({ teaType: "" });
    const progress = toTeaProgress(saved, { ...saved, teaType: "CHAI" });

    expect(statusOf(progress, "teaName")).toBe("unsaved");
    expect(progress.isChanged).toBe(true);
    expect(progress.isComplete).toBe(false);
  });

  it("counts a type chosen alone as a change when nothing is saved, the name still missing", () => {
    const progress = toTeaProgress(null, draft({ teaType: "WHITE" }));

    expect(statusOf(progress, "teaName")).toBe("missing");
    expect(progress.isChanged).toBe(true);
  });

  it("compares the type with strict equality, without trimming or ignoring case", () => {
    const saved = completeDraft({ teaType: "GREEN" });

    expect(statusOf(toTeaProgress(saved, { ...saved, teaType: "green" }), "teaName")).toBe("unsaved");
    expect(statusOf(toTeaProgress(saved, { ...saved, teaType: "GREEN " }), "teaName")).toBe("unsaved");
  });

  it("changes only the tea name item when the type changes", () => {
    const saved = completeDraft({ storyPart1: "Hola" });
    const progress = toTeaProgress(saved, { ...saved, teaType: "RED" });

    expect(statuses(progress)).toEqual({
      informate: "saved",
      part1: "saved",
      part2: "empty",
      part3: "empty",
      photos: "empty",
      store: "empty",
      teaName: "unsaved",
      video: "empty",
    });
  });

  it("still has eight items in the same order", () => {
    const saved = completeDraft();

    expect(toTeaProgress(saved, { ...saved, teaType: "" }).items.map((item) => item.key)).toEqual(ITEM_ORDER);
  });

  it("treats a draft from a saved tea as unchanged against itself, type included", () => {
    const saved = toTeaDraft(savedTea({ teaType: TeaType.HERBAL }));
    const progress = toTeaProgress(saved, toTeaDraft(savedTea({ teaType: TeaType.HERBAL })));

    expect(progress.isChanged).toBe(false);
    expect(statusOf(progress, "teaName")).toBe("saved");
  });
});

describe("toTeaProgress: nothing saved", () => {
  it("compares a null saved tea as the empty draft", () => {
    const current = completeDraft({ storeName: "Tienda", storyPart3: "Fin" });

    expect(toTeaProgress(null, current)).toEqual(toTeaProgress(EMPTY_TEA_DRAFT, current));
  });

  it("shows filled fields as unsaved when nothing is saved", () => {
    const progress = toTeaProgress(
      null,
      completeDraft({
        imageIds: ["new-1"],
        storeName: "Tienda",
        storyPart1: "a",
        storyPart2: "b",
        storyPart3: "c",
        youtubeURL: "https://youtu.be/x",
      }),
    );

    expect(statuses(progress)).toEqual({
      informate: "unsaved",
      part1: "unsaved",
      part2: "unsaved",
      part3: "unsaved",
      photos: "unsaved",
      store: "unsaved",
      teaName: "unsaved",
      video: "unsaved",
    });
    expect(progress.isChanged).toBe(true);
    expect(progress.isComplete).toBe(false);
  });

  it("is not complete when nothing is saved, even with the required items filled", () => {
    expect(toTeaProgress(null, completeDraft()).isComplete).toBe(false);
  });

  it("is changed by a boolean alone when nothing is saved", () => {
    const progress = toTeaProgress(null, draft({ hasTheine: true }));

    expect(progress.isChanged).toBe(true);
    expect(statusOf(progress, "informate")).toBe("missing");
  });
});

describe("toTeaProgress: required items", () => {
  it("is missing when the tea name is cleared", () => {
    const saved = completeDraft();
    const progress = toTeaProgress(saved, { ...saved, teaName: "" });

    expect(statusOf(progress, "teaName")).toBe("missing");
    expect(progress.isChanged).toBe(true);
    expect(progress.isComplete).toBe(false);
  });

  it("is missing when the tea name was never filled and nothing changed", () => {
    const saved = draft({ infusionTime: "2", noAllergens: true, temperature: "75" });
    const progress = toTeaProgress(saved, { ...saved });

    expect(statusOf(progress, "teaName")).toBe("missing");
    expect(statusOf(progress, "informate")).toBe("saved");
    expect(progress.isChanged).toBe(false);
    expect(progress.isComplete).toBe(false);
  });

  it("is unsaved when the tea name changes to another filled value", () => {
    const saved = completeDraft();
    const progress = toTeaProgress(saved, { ...saved, teaName: "Matcha" });

    expect(statusOf(progress, "teaName")).toBe("unsaved");
    expect(progress.isComplete).toBe(false);
  });

  it("is saved when the tea name differs only by outer whitespace", () => {
    const saved = completeDraft({ teaName: "Sencha" });
    const progress = toTeaProgress(saved, { ...saved, teaName: "  Sencha " });

    expect(statusOf(progress, "teaName")).toBe("saved");
    expect(progress.isChanged).toBe(false);
    expect(progress.isComplete).toBe(true);
  });

  it("is missing when temperature is blank", () => {
    const saved = completeDraft();

    expect(statusOf(toTeaProgress(saved, { ...saved, temperature: "" }), "informate")).toBe("missing");
    expect(statusOf(toTeaProgress(saved, { ...saved, temperature: "   " }), "informate")).toBe("missing");
  });

  it("is missing when infusionTime is blank", () => {
    const saved = completeDraft();

    expect(statusOf(toTeaProgress(saved, { ...saved, infusionTime: "" }), "informate")).toBe("missing");
    expect(statusOf(toTeaProgress(saved, { ...saved, infusionTime: " " }), "informate")).toBe("missing");
  });

  it("is missing when informate has only one of temperature and infusionTime, even unchanged", () => {
    const saved = draft({ teaName: "Sencha", temperature: "75" });
    const progress = toTeaProgress(saved, { ...saved });

    expect(statusOf(progress, "informate")).toBe("missing");
    expect(progress.isChanged).toBe(false);
  });

  it("is filled by temperature and infusionTime alone, whatever the other informate fields hold", () => {
    const saved = completeDraft({ moreIndications: "" });
    const progress = toTeaProgress(saved, { ...saved });

    expect(statusOf(progress, "informate")).toBe("saved");
  });

  it("is missing when a required field is cleared and another informate field changed too", () => {
    const saved = completeDraft();
    const progress = toTeaProgress(saved, { ...saved, hasTheine: true, temperature: "" });

    expect(statusOf(progress, "informate")).toBe("missing");
  });

  it.each([
    ["temperature", { temperature: "90" }],
    ["infusionTime", { infusionTime: "5" }],
    ["hasTheine", { hasTheine: true }],
    ["addMilk", { addMilk: true }],
    ["canReinfuse", { canReinfuse: true }],
    ["moreIndications", { moreIndications: "Con limón" }],
  ] satisfies [string, Partial<TeaDraft>][])("marks informate unsaved when %s changes", (_field, change) => {
    const saved = completeDraft();
    const progress = toTeaProgress(saved, { ...saved, ...change });

    expect(statusOf(progress, "informate")).toBe("unsaved");
    expect(statusOf(progress, "teaName")).toBe("saved");
    expect(progress.isChanged).toBe(true);
    expect(progress.isComplete).toBe(false);
  });

  it("changes no other item when an informate field changes", () => {
    const saved = completeDraft({ storyPart1: "Hola" });
    const progress = toTeaProgress(saved, { ...saved, addMilk: true });

    expect(statuses(progress)).toEqual({
      informate: "unsaved",
      part1: "saved",
      part2: "empty",
      part3: "empty",
      photos: "empty",
      store: "empty",
      teaName: "saved",
      video: "empty",
    });
  });
});

describe("toTeaProgress: optional items", () => {
  it("is empty when not filled and unchanged", () => {
    const saved = completeDraft();
    const progress = toTeaProgress(saved, { ...saved });

    for (const key of ["store", "part1", "part2", "part3", "photos", "video"] satisfies TeaProgressKey[]) {
      expect(statusOf(progress, key), key).toBe("empty");
    }
  });

  it("is saved when filled and unchanged", () => {
    const saved = completeDraft({
      imageIds: ["a"],
      storeName: "Tienda",
      storyPart1: "a",
      storyPart2: "b",
      storyPart3: "c",
      youtubeURL: "https://youtu.be/x",
    });
    const progress = toTeaProgress(saved, { ...saved, imageIds: [...saved.imageIds] });

    for (const key of ["store", "part1", "part2", "part3", "photos", "video"] satisfies TeaProgressKey[]) {
      expect(statusOf(progress, key), key).toBe("saved");
    }
    expect(progress.isChanged).toBe(false);
    expect(progress.isComplete).toBe(true);
  });

  it.each([
    ["store", { storeName: "Tienda" }],
    ["store", { urlStore: "https://example.com" }],
    ["part1", { storyPart1: "Uno" }],
    ["part2", { storyPart2: "Dos" }],
    ["part3", { storyPart3: "Tres" }],
    ["photos", { imageIds: ["new"] }],
    ["video", { youtubeURL: "https://youtu.be/x" }],
  ] satisfies [TeaProgressKey, Partial<TeaDraft>][])("marks %s unsaved when filled anew", (key, change) => {
    const saved = completeDraft();
    const progress = toTeaProgress(saved, { ...saved, ...change });

    expect(statusOf(progress, key)).toBe("unsaved");
    expect(progress.isChanged).toBe(true);
    expect(progress.isComplete).toBe(true);
  });

  it.each([
    ["store", { storeName: "Tienda" }, { storeName: "" }],
    ["store", { urlStore: "https://example.com" }, { urlStore: "  " }],
    ["part1", { storyPart1: "Uno" }, { storyPart1: "" }],
    ["part2", { storyPart2: "Dos" }, { storyPart2: " " }],
    ["part3", { storyPart3: "Tres" }, { storyPart3: "" }],
    ["photos", { imageIds: ["a"] }, { imageIds: [] }],
    ["video", { youtubeURL: "https://youtu.be/x" }, { youtubeURL: "" }],
  ] satisfies [TeaProgressKey, Partial<TeaDraft>, Partial<TeaDraft>][])(
    "marks %s unsaved when a saved value is cleared",
    (key, savedValue, cleared) => {
      const saved = completeDraft(savedValue);
      const progress = toTeaProgress(saved, { ...saved, ...cleared });

      expect(statusOf(progress, key)).toBe("unsaved");
      expect(progress.isChanged).toBe(true);
    },
  );

  it.each([
    ["store", { storeName: "Tienda" }, { storeName: "Otra" }],
    ["part1", { storyPart1: "Uno" }, { storyPart1: "Otro" }],
    ["photos", { imageIds: ["a"] }, { imageIds: ["b"] }],
    ["video", { youtubeURL: "https://youtu.be/x" }, { youtubeURL: "https://youtu.be/y" }],
  ] satisfies [TeaProgressKey, Partial<TeaDraft>, Partial<TeaDraft>][])(
    "marks %s unsaved when a saved value is replaced",
    (key, savedValue, replaced) => {
      const saved = completeDraft(savedValue);

      expect(statusOf(toTeaProgress(saved, { ...saved, ...replaced }), key)).toBe("unsaved");
    },
  );

  it("is empty when an optional field holds only whitespace on both sides", () => {
    const saved = completeDraft({ storyPart1: "  " });
    const progress = toTeaProgress(saved, { ...saved, storyPart1: "" });

    expect(statusOf(progress, "part1")).toBe("empty");
    expect(progress.isChanged).toBe(false);
  });

  it("is empty when whitespace is typed into an empty optional field", () => {
    const saved = completeDraft();
    const progress = toTeaProgress(saved, { ...saved, storeName: "   ", youtubeURL: " " });

    expect(statusOf(progress, "store")).toBe("empty");
    expect(statusOf(progress, "video")).toBe("empty");
    expect(progress.isChanged).toBe(false);
  });

  it("counts the store as filled by storeName alone or urlStore alone", () => {
    const byName = completeDraft({ storeName: "Tienda" });
    const byUrl = completeDraft({ urlStore: "https://example.com" });

    expect(statusOf(toTeaProgress(byName, { ...byName }), "store")).toBe("saved");
    expect(statusOf(toTeaProgress(byUrl, { ...byUrl }), "store")).toBe("saved");
  });

  it("marks the store unsaved when one field is cleared while the other stays filled", () => {
    const saved = completeDraft({ storeName: "Tienda", urlStore: "https://example.com" });

    expect(statusOf(toTeaProgress(saved, { ...saved, urlStore: "" }), "store")).toBe("unsaved");
  });

  it("does not count onlyMusic as filling the video", () => {
    const saved = completeDraft({ onlyMusic: true });
    const progress = toTeaProgress(saved, { ...saved });

    expect(statusOf(progress, "video")).toBe("empty");
  });

  it("marks the video unsaved when only onlyMusic changes", () => {
    const saved = completeDraft({ youtubeURL: "https://youtu.be/x" });

    expect(statusOf(toTeaProgress(saved, { ...saved, onlyMusic: true }), "video")).toBe("unsaved");
  });

  it("marks the video unsaved when onlyMusic changes with no URL", () => {
    const saved = completeDraft();
    const progress = toTeaProgress(saved, { ...saved, onlyMusic: true });

    expect(statusOf(progress, "video")).toBe("unsaved");
    expect(progress.isChanged).toBe(true);
  });

  it("changes only the item that owns the changed field", () => {
    const saved = completeDraft({ storyPart1: "a", storyPart2: "b", storyPart3: "c" });
    const progress = toTeaProgress(saved, { ...saved, storyPart3: "otro" });

    expect(statuses(progress)).toEqual({
      informate: "saved",
      part1: "saved",
      part2: "saved",
      part3: "unsaved",
      photos: "empty",
      store: "empty",
      teaName: "saved",
      video: "empty",
    });
  });
});

describe("toTeaProgress: string comparison", () => {
  it.each([
    ["teaName", "teaName"],
    ["description", "teaName"],
    ["moreIndications", "informate"],
    ["storeName", "store"],
    ["urlStore", "store"],
    ["storyPart1", "part1"],
    ["storyPart2", "part2"],
    ["storyPart3", "part3"],
    ["youtubeURL", "video"],
  ] satisfies [keyof TeaDraft, TeaProgressKey][])("compares %s after trimming both sides", (field, key) => {
    const saved = completeDraft({ [field]: " Valor " });
    const progress = toTeaProgress(saved, { ...saved, [field]: "Valor  " });

    expect(statusOf(progress, key)).toBe("saved");
    expect(progress.isChanged).toBe(false);
  });

  it("keeps inner whitespace significant", () => {
    const saved = completeDraft({ storyPart1: "Hola mundo" });

    expect(statusOf(toTeaProgress(saved, { ...saved, storyPart1: "Hola  mundo" }), "part1")).toBe("unsaved");
  });

  it("is case sensitive", () => {
    const saved = completeDraft({ teaName: "Sencha" });

    expect(statusOf(toTeaProgress(saved, { ...saved, teaName: "sencha" }), "teaName")).toBe("unsaved");
  });
});

describe("toTeaProgress: numeric comparison", () => {
  it.each([
    ["80", "80"],
    ["80", "80.0"],
    ["80.0", "80"],
    [" 75 ", "75"],
    ["0", "0.0"],
    ["1.5", "1.50"],
    ["080", "80"],
  ])("treats temperature %j and %j as equal", (savedValue, currentValue) => {
    const saved = completeDraft({ temperature: savedValue });
    const progress = toTeaProgress(saved, { ...saved, temperature: currentValue });

    expect(statusOf(progress, "informate")).toBe("saved");
    expect(progress.isChanged).toBe(false);
  });

  it.each([
    ["80", "81"],
    ["80", "8"],
    ["1.5", "1.6"],
  ])("treats temperature %j and %j as different", (savedValue, currentValue) => {
    const saved = completeDraft({ temperature: savedValue });

    expect(statusOf(toTeaProgress(saved, { ...saved, temperature: currentValue }), "informate")).toBe("unsaved");
  });

  it("treats infusionTime 2 and 2.0 as equal", () => {
    const saved = completeDraft({ infusionTime: "2" });

    expect(toTeaProgress(saved, { ...saved, infusionTime: "2.0" }).isChanged).toBe(false);
  });

  it("treats infusionTime 2 and 3 as different", () => {
    const saved = completeDraft({ infusionTime: "2" });

    expect(statusOf(toTeaProgress(saved, { ...saved, infusionTime: "3" }), "informate")).toBe("unsaved");
  });

  it("does not treat an empty value as equal to 0", () => {
    const saved = completeDraft({ canReinfuse: true, reinfuseNumber: "" });
    const progress = toTeaProgress(saved, { ...saved, reinfuseNumber: "0" });

    expect(statusOf(progress, "informate")).toBe("unsaved");
    expect(progress.isChanged).toBe(true);
  });

  it("does not treat 0 as equal to an empty value", () => {
    const saved = completeDraft({ canReinfuse: true, reinfuseNumber: "0" });

    expect(toTeaProgress(saved, { ...saved, reinfuseNumber: "" }).isChanged).toBe(true);
  });

  it("does not treat a blank value as equal to 0", () => {
    const saved = completeDraft({ canReinfuse: true, reinfuseNumber: "0" });

    expect(toTeaProgress(saved, { ...saved, reinfuseNumber: "   " }).isChanged).toBe(true);
  });

  it("treats an empty and a blank value as equal", () => {
    const saved = completeDraft({ canReinfuse: true, reinfuseNumber: "" });

    expect(toTeaProgress(saved, { ...saved, reinfuseNumber: "  " }).isChanged).toBe(false);
  });

  it("treats equal non-numeric strings as equal", () => {
    const saved = completeDraft({ temperature: "abc" });

    expect(toTeaProgress(saved, { ...saved, temperature: " abc " }).isChanged).toBe(false);
  });

  it("treats different non-numeric strings as different", () => {
    const saved = completeDraft({ temperature: "abc" });

    expect(toTeaProgress(saved, { ...saved, temperature: "abd" }).isChanged).toBe(true);
  });

  it("treats a non-numeric string and a number as different", () => {
    const saved = completeDraft({ temperature: "80" });

    expect(toTeaProgress(saved, { ...saved, temperature: "80abc" }).isChanged).toBe(true);
  });

  it("treats reinfuseNumber 3 and 3.0 as equal while re-infusion is on", () => {
    const saved = completeDraft({ canReinfuse: true, reinfuseNumber: "3" });

    expect(toTeaProgress(saved, { ...saved, reinfuseNumber: " 3.0 " }).isChanged).toBe(false);
  });
});

describe("toTeaProgress: reinfuseNumber", () => {
  it("is ignored while re-infusion is off on both sides, even cleared", () => {
    const saved = completeDraft({ canReinfuse: false, reinfuseNumber: "3" });
    const progress = toTeaProgress(saved, { ...saved, reinfuseNumber: "" });

    expect(statusOf(progress, "informate")).toBe("saved");
    expect(progress.isChanged).toBe(false);
    expect(progress.isComplete).toBe(true);
  });

  it("is ignored while re-infusion is off on both sides, even filled anew", () => {
    const saved = completeDraft({ canReinfuse: false, reinfuseNumber: "" });

    expect(toTeaProgress(saved, { ...saved, reinfuseNumber: "4" }).isChanged).toBe(false);
  });

  it("counts while re-infusion is on on both sides", () => {
    const saved = completeDraft({ canReinfuse: true, reinfuseNumber: "3" });

    expect(statusOf(toTeaProgress(saved, { ...saved, reinfuseNumber: "" }), "informate")).toBe("unsaved");
  });

  it("is equal while re-infusion is on and the count is the same", () => {
    const saved = completeDraft({ canReinfuse: true, reinfuseNumber: "3" });
    const progress = toTeaProgress(saved, { ...saved });

    expect(statusOf(progress, "informate")).toBe("saved");
    expect(progress.isChanged).toBe(false);
  });

  it("still counts turning re-infusion on as a change, with the same count", () => {
    const saved = completeDraft({ canReinfuse: false, reinfuseNumber: "3" });
    const progress = toTeaProgress(saved, { ...saved, canReinfuse: true });

    expect(statusOf(progress, "informate")).toBe("unsaved");
    expect(progress.isChanged).toBe(true);
  });

  it("still counts turning re-infusion off as a change, with the same count", () => {
    const saved = completeDraft({ canReinfuse: true, reinfuseNumber: "3" });

    expect(statusOf(toTeaProgress(saved, { ...saved, canReinfuse: false }), "informate")).toBe("unsaved");
  });

  it("is ignored when nothing is saved and re-infusion is off", () => {
    const current = draft({ reinfuseNumber: "2" });
    const progress = toTeaProgress(null, current);

    expect(progress.isChanged).toBe(false);
    expect(statusOf(progress, "informate")).toBe("missing");
  });
});

describe("toTeaProgress: booleans", () => {
  it.each([
    ["hasTheine", "informate"],
    ["addMilk", "informate"],
    ["canReinfuse", "informate"],
    ["onlyMusic", "video"],
  ] satisfies [keyof TeaDraft, TeaProgressKey][])("counts %s turned off as a change", (field, key) => {
    const saved = completeDraft({ [field]: true });
    const progress = toTeaProgress(saved, { ...saved, [field]: false });

    expect(statusOf(progress, key)).toBe("unsaved");
    expect(progress.isChanged).toBe(true);
  });

  it("counts unchanged booleans as unchanged", () => {
    const saved = completeDraft({ addMilk: true, canReinfuse: true, hasTheine: true, onlyMusic: true });

    expect(toTeaProgress(saved, { ...saved }).isChanged).toBe(false);
  });
});

describe("toTeaProgress: imageIds", () => {
  it("is unchanged for the same ids in the same order", () => {
    const saved = completeDraft({ imageIds: ["a", "b", "c"] });
    const progress = toTeaProgress(saved, { ...saved, imageIds: ["a", "b", "c"] });

    expect(statusOf(progress, "photos")).toBe("saved");
    expect(progress.isChanged).toBe(false);
  });

  it("is changed when an image is added", () => {
    const saved = completeDraft({ imageIds: ["a"] });

    expect(statusOf(toTeaProgress(saved, { ...saved, imageIds: ["a", "new"] }), "photos")).toBe("unsaved");
  });

  it("is changed when an image is removed", () => {
    const saved = completeDraft({ imageIds: ["a", "b"] });

    expect(statusOf(toTeaProgress(saved, { ...saved, imageIds: ["a"] }), "photos")).toBe("unsaved");
  });

  it("is changed when an image is replaced at the same position", () => {
    const saved = completeDraft({ imageIds: ["a", "b"] });

    expect(statusOf(toTeaProgress(saved, { ...saved, imageIds: ["a", "new"] }), "photos")).toBe("unsaved");
  });

  it("is changed when the order changes", () => {
    const saved = completeDraft({ imageIds: ["a", "b", "c"] });

    expect(statusOf(toTeaProgress(saved, { ...saved, imageIds: ["a", "c", "b"] }), "photos")).toBe("unsaved");
  });

  it("is changed when the lengths differ with a common prefix", () => {
    const saved = completeDraft({ imageIds: ["a", "b", "c"] });

    expect(statusOf(toTeaProgress(saved, { ...saved, imageIds: ["a", "b"] }), "photos")).toBe("unsaved");
  });
});

describe("toTeaProgress: summary", () => {
  it("is complete only when both required items are saved", () => {
    const saved = completeDraft();

    expect(toTeaProgress(saved, { ...saved }).isComplete).toBe(true);
    expect(toTeaProgress(saved, { ...saved, teaName: "Otro" }).isComplete).toBe(false);
    expect(toTeaProgress(saved, { ...saved, temperature: "90" }).isComplete).toBe(false);
    expect(toTeaProgress(saved, { ...saved, teaName: "" }).isComplete).toBe(false);
  });

  it("stays complete when only optional items are unsaved or empty", () => {
    const saved = completeDraft({ storyPart1: "a" });
    const progress = toTeaProgress(saved, { ...saved, imageIds: ["x"], storyPart1: "", youtubeURL: "y" });

    expect(progress.isComplete).toBe(true);
    expect(progress.isChanged).toBe(true);
  });

  it("is changed when a required field is cleared, even though its item is missing", () => {
    const saved = completeDraft();
    const progress = toTeaProgress(saved, { ...saved, infusionTime: "" });

    expect(statusOf(progress, "informate")).toBe("missing");
    expect(progress.isChanged).toBe(true);
  });

  it("is not changed when every field compares equal", () => {
    const saved = completeDraft({
      addMilk: true,
      canReinfuse: true,
      hasTheine: true,
      imageIds: ["a", "b"],
      moreIndications: "Nota",
      onlyMusic: true,
      reinfuseNumber: "2",
      storeName: "Tienda",
      storyPart1: "a",
      storyPart2: "b",
      storyPart3: "c",
      urlStore: "https://example.com",
      youtubeURL: "https://youtu.be/x",
    });
    const current: TeaDraft = {
      ...saved,
      imageIds: ["a", "b"],
      moreIndications: " Nota ",
      reinfuseNumber: "2.0",
      teaName: "Sencha ",
      temperature: "75.0",
    };

    expect(toTeaProgress(saved, current).isChanged).toBe(false);
  });
});
