// @vitest-environment node
import { describe, expect, it } from "vitest";

import { TeaFormDefaults, toTeaFormDefaults } from "@/lib/tea-form-defaults";
import { TeaFormInputs } from "@/lib/types";

type SavedTea = NonNullable<Parameters<typeof toTeaFormDefaults>[1]>;

const createdAt = new Date("2026-11-01T10:00:00Z");

function savedTea(overrides: Partial<SavedTea> = {}): SavedTea {
  return {
    addMilk: true,
    canReinfuse: true,
    createdAt,
    hasTheine: true,
    id: "tea-1",
    infusionTime: 4,
    moreIndications: "Mejor sin azúcar",
    name: "Sencha de la casa",
    participationId: "participation-1",
    reinfuseNumber: 2,
    storeName: "La Tetería",
    story: {
      createdAt,
      id: "story-1",
      onlyMusic: true,
      storyPart1: "Érase una vez",
      storyPart2: "un té",
      storyPart3: "muy rico",
      teaId: "tea-1",
      updatedAt: createdAt,
      youtubeURL: "https://www.youtube.com/watch?v=abc",
    },
    teaType: "BLEND",
    temperature: 80,
    updatedAt: createdAt,
    url: "https://tienda.example/sencha",
    ...overrides,
  } as SavedTea;
}

function refusedInputs(overrides: Partial<TeaFormInputs> = {}): TeaFormInputs {
  return {
    addMilk: false,
    allergens: ["MILK"],
    canReinfuse: false,
    hasTheine: false,
    infusionTime: 3,
    ingredientIds: ["mint-id"],
    moreIndications: "Lo que escribí",
    noAllergens: false,
    onlyMusic: false,
    reinfuseNumber: 5,
    storeName: "Mi tienda",
    storyPart1: "Parte uno",
    storyPart2: "Parte dos",
    storyPart3: "Parte tres",
    teaName: "Té escrito",
    teaType: "GREEN",
    temperature: 90,
    urlStore: "https://mitienda.example",
    youtubeURL: "https://youtu.be/xyz",
    ...overrides,
  };
}

const emptyDefaults: TeaFormDefaults = {
  addMilk: false,
  canReinfuse: false,
  hasTheine: false,
  infusionTime: "",
  moreIndications: "",
  onlyMusic: false,
  reinfuseNumber: "",
  storeName: "",
  storyPart1: "",
  storyPart2: "",
  storyPart3: "",
  teaName: "",
  temperature: "",
  urlStore: "",
  youtubeURL: "",
};

describe("toTeaFormDefaults", () => {
  describe("a new tea (no inputs, no tea)", () => {
    it("leaves every field empty when the tea is undefined", () => {
      expect(toTeaFormDefaults(undefined, undefined)).toEqual(emptyDefaults);
    });

    it("leaves every field empty when the tea is null", () => {
      expect(toTeaFormDefaults(undefined, null)).toEqual(emptyDefaults);
    });
  });

  describe("the saved tea (no inputs)", () => {
    it("takes every field from the tea and its story", () => {
      expect(toTeaFormDefaults(undefined, savedTea())).toEqual({
        addMilk: true,
        canReinfuse: true,
        hasTheine: true,
        infusionTime: 4,
        moreIndications: "Mejor sin azúcar",
        onlyMusic: true,
        reinfuseNumber: 2,
        storeName: "La Tetería",
        storyPart1: "Érase una vez",
        storyPart2: "un té",
        storyPart3: "muy rico",
        teaName: "Sencha de la casa",
        temperature: 80,
        urlStore: "https://tienda.example/sencha",
        youtubeURL: "https://www.youtube.com/watch?v=abc",
      });
    });

    it("turns null text fields and a null reinfuse number into empty strings", () => {
      const tea = savedTea({
        moreIndications: null,
        reinfuseNumber: null,
        storeName: null,
        story: {
          createdAt,
          id: "story-1",
          onlyMusic: null,
          storyPart1: null,
          storyPart2: null,
          storyPart3: null,
          teaId: "tea-1",
          updatedAt: createdAt,
          youtubeURL: null,
        },
        url: null,
      } as Partial<SavedTea>);

      expect(toTeaFormDefaults(undefined, tea)).toEqual({
        addMilk: true,
        canReinfuse: true,
        hasTheine: true,
        infusionTime: 4,
        moreIndications: "",
        onlyMusic: false,
        reinfuseNumber: "",
        storeName: "",
        storyPart1: "",
        storyPart2: "",
        storyPart3: "",
        teaName: "Sencha de la casa",
        temperature: 80,
        urlStore: "",
        youtubeURL: "",
      });
    });

    it("leaves the story fields empty and onlyMusic false when the tea has no story", () => {
      const result = toTeaFormDefaults(undefined, savedTea({ story: null } as Partial<SavedTea>));

      expect(result.storyPart1).toBe("");
      expect(result.storyPart2).toBe("");
      expect(result.storyPart3).toBe("");
      expect(result.youtubeURL).toBe("");
      expect(result.onlyMusic).toBe(false);
      expect(result.teaName).toBe("Sencha de la casa");
    });

    it("keeps false booleans of the tea as false", () => {
      const result = toTeaFormDefaults(
        undefined,
        savedTea({ addMilk: false, canReinfuse: false, hasTheine: false } as Partial<SavedTea>),
      );

      expect(result.addMilk).toBe(false);
      expect(result.canReinfuse).toBe(false);
      expect(result.hasTheine).toBe(false);
    });
  });

  describe("a save refused by the server (inputs present)", () => {
    it("takes every field from the inputs, not from the tea", () => {
      expect(toTeaFormDefaults(refusedInputs(), savedTea())).toEqual({
        addMilk: false,
        canReinfuse: false,
        hasTheine: false,
        infusionTime: 3,
        moreIndications: "Lo que escribí",
        onlyMusic: false,
        reinfuseNumber: 5,
        storeName: "Mi tienda",
        storyPart1: "Parte uno",
        storyPart2: "Parte dos",
        storyPart3: "Parte tres",
        teaName: "Té escrito",
        temperature: 90,
        urlStore: "https://mitienda.example",
        youtubeURL: "https://youtu.be/xyz",
      });
    });

    it("works the same without a saved tea", () => {
      const inputs = refusedInputs();

      expect(toTeaFormDefaults(inputs, undefined)).toEqual(toTeaFormDefaults(inputs, savedTea()));
      expect(toTeaFormDefaults(inputs, null)).toEqual(toTeaFormDefaults(inputs, savedTea()));
    });

    it("keeps cleared text fields empty instead of falling back to the tea", () => {
      const inputs = refusedInputs({
        moreIndications: "",
        storeName: "",
        storyPart1: "",
        storyPart2: "",
        storyPart3: "",
        teaName: "",
        urlStore: "",
        youtubeURL: "",
      });

      const result = toTeaFormDefaults(inputs, savedTea());

      expect(result.teaName).toBe("");
      expect(result.moreIndications).toBe("");
      expect(result.storeName).toBe("");
      expect(result.urlStore).toBe("");
      expect(result.storyPart1).toBe("");
      expect(result.storyPart2).toBe("");
      expect(result.storyPart3).toBe("");
      expect(result.youtubeURL).toBe("");
    });

    it("turns undefined optional text fields into empty strings instead of falling back to the tea", () => {
      const inputs = refusedInputs({
        moreIndications: undefined,
        storeName: undefined,
        urlStore: undefined,
        youtubeURL: undefined,
      });

      const result = toTeaFormDefaults(inputs, savedTea());

      expect(result.moreIndications).toBe("");
      expect(result.storeName).toBe("");
      expect(result.urlStore).toBe("");
      expect(result.youtubeURL).toBe("");
    });

    it("turns a temperature of 0 into an empty string instead of falling back to the tea", () => {
      expect(toTeaFormDefaults(refusedInputs({ temperature: 0 }), savedTea()).temperature).toBe("");
    });

    it("turns an infusion time of 0 into an empty string instead of falling back to the tea", () => {
      expect(toTeaFormDefaults(refusedInputs({ infusionTime: 0 }), savedTea()).infusionTime).toBe("");
    });

    it("keeps non-zero numbers as numbers", () => {
      const result = toTeaFormDefaults(
        refusedInputs({ infusionTime: 1, reinfuseNumber: 1, temperature: 1 }),
        savedTea(),
      );

      expect(result.temperature).toBe(1);
      expect(result.infusionTime).toBe(1);
      expect(result.reinfuseNumber).toBe(1);
    });

    it("turns an undefined reinfuse number into an empty string instead of falling back to the tea", () => {
      expect(toTeaFormDefaults(refusedInputs({ reinfuseNumber: undefined }), savedTea()).reinfuseNumber).toBe("");
    });

    it("turns a reinfuse number of 0 into an empty string instead of falling back to the tea", () => {
      expect(toTeaFormDefaults(refusedInputs({ reinfuseNumber: 0 }), savedTea()).reinfuseNumber).toBe("");
    });

    it("takes false booleans from the inputs even when the tea has them true", () => {
      const result = toTeaFormDefaults(
        refusedInputs({ addMilk: false, canReinfuse: false, hasTheine: false, onlyMusic: false }),
        savedTea(),
      );

      expect(result.addMilk).toBe(false);
      expect(result.canReinfuse).toBe(false);
      expect(result.hasTheine).toBe(false);
      expect(result.onlyMusic).toBe(false);
    });

    it("takes true booleans from the inputs even when the tea has them false", () => {
      const tea = savedTea({ addMilk: false, canReinfuse: false, hasTheine: false } as Partial<SavedTea>);
      const result = toTeaFormDefaults(
        refusedInputs({ addMilk: true, canReinfuse: true, hasTheine: true, onlyMusic: true }),
        tea,
      );

      expect(result.addMilk).toBe(true);
      expect(result.canReinfuse).toBe(true);
      expect(result.hasTheine).toBe(true);
      expect(result.onlyMusic).toBe(true);
    });

    it("gives an empty form when everything was cleared, whatever the tea holds", () => {
      const inputs: TeaFormInputs = {
        addMilk: false,
        allergens: [],
        canReinfuse: false,
        hasTheine: false,
        infusionTime: 0,
        ingredientIds: [],
        noAllergens: false,
        onlyMusic: false,
        storyPart1: "",
        storyPart2: "",
        storyPart3: "",
        teaName: "",
        teaType: "",
        temperature: 0,
      };

      expect(toTeaFormDefaults(inputs, savedTea())).toEqual(emptyDefaults);
    });
  });

  describe("purity", () => {
    it("does not change the inputs or the tea", () => {
      const inputs = refusedInputs({ reinfuseNumber: 0, temperature: 0, youtubeURL: undefined });
      const tea = savedTea();
      const inputsSnapshot = structuredClone(inputs);
      const teaSnapshot = structuredClone(tea);

      toTeaFormDefaults(inputs, tea);
      toTeaFormDefaults(undefined, tea);

      expect(inputs).toEqual(inputsSnapshot);
      expect(tea).toEqual(teaSnapshot);
    });
  });
});
