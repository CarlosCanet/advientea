/** What the tea form holds, or what was saved, as the form's own strings and switches. */
export interface TeaDraft {
  addMilk: boolean;
  /** `Allergen` values; compared as a set. */
  allergens: string[];
  canReinfuse: boolean;
  description: string;
  hasTheine: boolean;
  /** Images in display order: a saved image by its id, a new one by any id that is not a saved image's id. */
  imageIds: string[];
  /** Catalogue ids; compared as a set. */
  infusionTime: string;
  ingredientIds: string[];
  moreIndications: string;
  /** «Sin alérgenos» ticked; a saved tea reads as ticked only when it was saved so, never when it was not declared. */
  noAllergens: boolean;
  onlyMusic: boolean;
  reinfuseNumber: string;
  storeName: string;
  storyPart1: string;
  storyPart2: string;
  storyPart3: string;
  teaName: string;
  /** The `TeaType` value, or "" while none is chosen. */
  teaType: string;
  temperature: string;
  urlStore: string;
  youtubeURL: string;
}

export type TeaProgressKey = "informate" | "part1" | "part2" | "part3" | "photos" | "store" | "teaName" | "video";
export type TeaProgressStatus = "empty" | "missing" | "saved" | "unsaved";

export interface TeaProgressItem {
  key: TeaProgressKey;
  required: boolean;
  status: TeaProgressStatus;
}

export interface TeaProgress {
  /** True when any field differs from the saved tea. */
  isChanged: boolean;
  /** True when every required item has status "saved". */
  isComplete: boolean;
  /** Always eight items, in this order: teaName, informate, store, part1, part2, part3, photos, video. */
  items: TeaProgressItem[];
}

/** A saved tea as `toTeaDraft` reads it; Prisma's `Tea` with `story: { images }` included fits. */
export interface SavedTeaForDraft {
  addMilk: boolean;
  allergens: string[];
  canReinfuse: boolean;
  description: null | string;
  hasTheine: boolean;
  infusionTime: number;
  ingredients: { id: string }[];
  moreIndications: null | string;
  name: string;
  /** Null when the allergens were never declared, as on every tea saved before they were asked. */
  noAllergens: boolean | null;
  reinfuseNumber: null | number;
  storeName: null | string;
  story: null | {
    images: { id: string; order: number }[];
    onlyMusic: boolean | null;
    storyPart1: null | string;
    storyPart2: null | string;
    storyPart3: null | string;
    youtubeURL: null | string;
  };
  teaType: string;
  temperature: number;
  url: null | string;
}

export const EMPTY_TEA_DRAFT: TeaDraft = {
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
};

export function toTeaDraft(tea: null | SavedTeaForDraft): TeaDraft {
  if (!tea) {
    return { ...EMPTY_TEA_DRAFT, allergens: [], imageIds: [], ingredientIds: [] };
  }
  const story = tea.story;
  return {
    addMilk: tea.addMilk,
    allergens: [...tea.allergens],
    canReinfuse: tea.canReinfuse,
    description: tea.description ?? "",
    hasTheine: tea.hasTheine,
    imageIds: story
      ? story.images.toSorted((first, second) => first.order - second.order).map((image) => image.id)
      : [],
    infusionTime: String(tea.infusionTime),
    ingredientIds: tea.ingredients.map((ingredient) => ingredient.id),
    moreIndications: tea.moreIndications ?? "",
    noAllergens: tea.noAllergens === true,
    onlyMusic: story?.onlyMusic ?? false,
    reinfuseNumber: tea.reinfuseNumber === null ? "" : String(tea.reinfuseNumber),
    storeName: tea.storeName ?? "",
    storyPart1: story?.storyPart1 ?? "",
    storyPart2: story?.storyPart2 ?? "",
    storyPart3: story?.storyPart3 ?? "",
    teaName: tea.name,
    teaType: tea.teaType,
    temperature: String(tea.temperature),
    urlStore: tea.url ?? "",
    youtubeURL: story?.youtubeURL ?? "",
  };
}

function isFilledText(value: string): boolean {
  return value.trim() !== "";
}

function isSameText(saved: string, current: string): boolean {
  return saved.trim() === current.trim();
}

function isSameNumber(saved: string, current: string): boolean {
  const savedText = saved.trim();
  const currentText = current.trim();
  if (savedText === currentText) {
    return true;
  }
  if (savedText === "" || currentText === "") {
    return false;
  }
  const savedNumber = Number(savedText);
  const currentNumber = Number(currentText);
  return Number.isFinite(savedNumber) && Number.isFinite(currentNumber) && savedNumber === currentNumber;
}

function isSameList(saved: string[], current: string[]): boolean {
  return saved.length === current.length && saved.every((id, i) => id === current[i]);
}

function isSameSet(saved: string[], current: string[]): boolean {
  const savedSet = new Set(saved);
  const currentSet = new Set(current);
  return savedSet.size === currentSet.size && [...currentSet].every((value) => savedSet.has(value));
}

interface ItemRule {
  isChanged: (saved: TeaDraft, current: TeaDraft) => boolean;
  isFilled: (draft: TeaDraft) => boolean;
  key: TeaProgressKey;
  required: boolean;
}

const ITEM_RULES: ItemRule[] = [
  {
    isChanged: (saved, current) =>
      !isSameText(saved.teaName, current.teaName) ||
      saved.teaType !== current.teaType ||
      !isSameText(saved.description, current.description) ||
      !isSameSet(saved.ingredientIds, current.ingredientIds),
    isFilled: (draft) => isFilledText(draft.teaName) && draft.teaType !== "" && draft.ingredientIds.length > 0,
    key: "teaName",
    required: true,
  },
  {
    isChanged: (saved, current) =>
      !isSameNumber(saved.temperature, current.temperature) ||
      !isSameNumber(saved.infusionTime, current.infusionTime) ||
      saved.hasTheine !== current.hasTheine ||
      saved.addMilk !== current.addMilk ||
      saved.canReinfuse !== current.canReinfuse ||
      // The count is kept but not submitted while re-infusion is off, so only then does it count.
      (saved.canReinfuse && current.canReinfuse && !isSameNumber(saved.reinfuseNumber, current.reinfuseNumber)) ||
      !isSameText(saved.moreIndications, current.moreIndications) ||
      !isSameSet(saved.allergens, current.allergens) ||
      saved.noAllergens !== current.noAllergens,
    isFilled: (draft) =>
      isFilledText(draft.temperature) &&
      isFilledText(draft.infusionTime) &&
      (draft.allergens.length > 0 || draft.noAllergens),
    key: "informate",
    required: true,
  },
  {
    isChanged: (saved, current) =>
      !isSameText(saved.storeName, current.storeName) || !isSameText(saved.urlStore, current.urlStore),
    isFilled: (draft) => isFilledText(draft.storeName) || isFilledText(draft.urlStore),
    key: "store",
    required: false,
  },
  {
    isChanged: (saved, current) => !isSameText(saved.storyPart1, current.storyPart1),
    isFilled: (draft) => isFilledText(draft.storyPart1),
    key: "part1",
    required: false,
  },
  {
    isChanged: (saved, current) => !isSameText(saved.storyPart2, current.storyPart2),
    isFilled: (draft) => isFilledText(draft.storyPart2),
    key: "part2",
    required: false,
  },
  {
    isChanged: (saved, current) => !isSameText(saved.storyPart3, current.storyPart3),
    isFilled: (draft) => isFilledText(draft.storyPart3),
    key: "part3",
    required: false,
  },
  {
    isChanged: (saved, current) => !isSameList(saved.imageIds, current.imageIds),
    isFilled: (draft) => draft.imageIds.length > 0,
    key: "photos",
    required: false,
  },
  {
    isChanged: (saved, current) =>
      !isSameText(saved.youtubeURL, current.youtubeURL) || saved.onlyMusic !== current.onlyMusic,
    isFilled: (draft) => isFilledText(draft.youtubeURL),
    key: "video",
    required: false,
  },
];

function toStatus(rule: ItemRule, isChanged: boolean, current: TeaDraft): TeaProgressStatus {
  const isFilled = rule.isFilled(current);
  if (rule.required) {
    if (!isFilled) {
      return "missing";
    }
    return isChanged ? "unsaved" : "saved";
  }
  if (isChanged) {
    return "unsaved";
  }
  return isFilled ? "saved" : "empty";
}

/** How far the tea is: each part saved, changed and not saved yet, missing (required) or empty (optional). */
export function toTeaProgress(saved: null | TeaDraft, current: TeaDraft): TeaProgress {
  const baseline = saved ?? EMPTY_TEA_DRAFT;
  let isChanged = false;
  const items = ITEM_RULES.map((rule): TeaProgressItem => {
    const isItemChanged = rule.isChanged(baseline, current);
    isChanged ||= isItemChanged;
    return { key: rule.key, required: rule.required, status: toStatus(rule, isItemChanged, current) };
  });
  const isComplete = items.every((item) => !item.required || item.status === "saved");
  return { isChanged, isComplete, items };
}
