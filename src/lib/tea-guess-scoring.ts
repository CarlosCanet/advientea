import { distance } from "fastest-levenshtein";

import { TeaType } from "@/generated/prisma/enums";
import { toMadridDateTime } from "@/lib/advientea-time";

export const TEA_NAME_POINTS = 250;
export const TEA_TYPE_POINTS = 100;
export const INGREDIENTS_POINTS = 250;
export const PERSON_POINTS = 200;
export const TIME_POINTS = 200;
export const TEA_POINTS = TEA_NAME_POINTS + TEA_TYPE_POINTS + INGREDIENTS_POINTS;

export const NAME_FILLER_WORDS: ReadonlySet<string> = new Set([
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
]);

export const NAME_TYPE_WORDS: ReadonlySet<string> = new Set([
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
]);

export const NAME_BASE_WORDS: ReadonlySet<string> = new Set([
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
]);

// Tried in order on the real name: a name made only of type words («Té verde», «Rooibos Chai») is still compared by them.
const NAME_REMOVAL_LEVELS: Array<ReadonlyArray<ReadonlySet<string>>> = [
  [NAME_FILLER_WORDS, NAME_TYPE_WORDS],
  [NAME_FILLER_WORDS, NAME_BASE_WORDS],
  [NAME_FILLER_WORDS],
];

export function toNameWords(text: string): Array<string> {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, " ")
    .split(/\s+/)
    .filter((word) => word !== "");
}

function toWordsWithout(words: Array<string>, removed: ReadonlyArray<ReadonlySet<string>>): Array<string> {
  return words.filter((word) => !removed.some((set) => set.has(word)));
}

function isTypoOf(guessedWord: string, realWord: string): boolean {
  return distance(guessedWord, realWord) <= Math.floor(realWord.length / 5);
}

/** Maximum bipartite matching by augmenting paths: a greedy pairing can miss pairs when a word fits two others. */
function toPairCount(real: Array<string>, guessed: Array<string>): number {
  const candidates = guessed.map((guessedWord) =>
    real.flatMap((realWord, realIndex) => (isTypoOf(guessedWord, realWord) ? [realIndex] : [])),
  );
  const guessedByReal: Array<null | number> = real.map(() => null);

  const tryPair = (guessedIndex: number, visited: Set<number>): boolean => {
    for (const realIndex of candidates[guessedIndex]) {
      if (visited.has(realIndex)) {
        continue;
      }
      visited.add(realIndex);
      const holder = guessedByReal[realIndex];
      if (holder === null || tryPair(holder, visited)) {
        guessedByReal[realIndex] = guessedIndex;
        return true;
      }
    }
    return false;
  };

  return guessed.reduce((pairs, _, guessedIndex) => (tryPair(guessedIndex, new Set()) ? pairs + 1 : pairs), 0);
}

export function calculateTeaNameScore(teaName: string, guess: string): number {
  const realWords = toNameWords(teaName);
  const removed = NAME_REMOVAL_LEVELS.find((level) => toWordsWithout(realWords, level).length > 0);
  if (!removed) {
    return 0;
  }
  const real = toWordsWithout(realWords, removed);
  const guessed = toWordsWithout(toNameWords(guess), removed);
  if (guessed.length === 0) {
    return 0;
  }
  const pairs = toPairCount(real, guessed);
  return Math.floor((TEA_NAME_POINTS * pairs) / Math.max(real.length, guessed.length));
}

export function calculateTeaTypeScore(teaType: TeaType, guess: TeaType): number {
  return teaType === guess ? TEA_TYPE_POINTS : 0;
}

export function calculateIngredientsScore(teaIngredientIds: Array<string>, guessIds: Array<string>): number {
  const teaIds = new Set(teaIngredientIds);
  const guessedIds = new Set(guessIds);
  if (teaIds.size === 0 || guessedIds.size === 0) {
    return 0;
  }
  const shared = [...guessedIds].filter((id) => teaIds.has(id)).length;
  const union = teaIds.size + guessedIds.size - shared;
  return Math.floor((INGREDIENTS_POINTS * shared) / union);
}

export function calculatePersonScore(authorParticipationId: string, guessParticipationId: string): number {
  return authorParticipationId === guessParticipationId ? PERSON_POINTS : 0;
}

export function toTimeWeight(answeredAt: Date): number {
  const { hour } = toMadridDateTime(answeredAt);
  if (hour < 13) {
    return 200;
  }
  if (hour < 18) {
    return 140;
  }
  if (hour < 20) {
    return 80;
  }
  return 0;
}

/** Each section brings time in proportion to its own points. */
export function calculateTimeScore(sections: Array<{ answeredAt: Date | null; points: number }>): number {
  const weighted = sections.reduce(
    (sum, section) => (section.answeredAt ? sum + section.points * toTimeWeight(section.answeredAt) : sum),
    0,
  );
  return Math.min(TIME_POINTS, Math.floor(weighted / TEA_POINTS));
}

export interface TeaAnswer {
  // null when the day has no participation: the person then never scores.
  authorParticipationId: null | string;
  ingredientIds: Array<string>;
  teaName: string;
  teaType: TeaType;
}

export interface GuessAnswers {
  ingredientIds?: Array<string>;
  ingredientsAnsweredAt?: Date | null;
  participationId?: string;
  teaName?: string;
  teaNameAnsweredAt?: Date | null;
  teaType?: TeaType;
  teaTypeAnsweredAt?: Date | null;
}

export interface GuessScore {
  ingredients: number;
  person: number;
  teaName: number;
  teaType: number;
  time: number;
  total: number;
}

/** Each section scored on its own; the person never adds time. */
export function calculateGuessScore(tea: TeaAnswer, guess: GuessAnswers): GuessScore {
  const teaName = guess.teaName ? calculateTeaNameScore(tea.teaName, guess.teaName) : 0;
  const teaType = guess.teaType ? calculateTeaTypeScore(tea.teaType, guess.teaType) : 0;
  const ingredients =
    guess.ingredientIds && guess.ingredientIds.length > 0
      ? calculateIngredientsScore(tea.ingredientIds, guess.ingredientIds)
      : 0;
  const person =
    tea.authorParticipationId && guess.participationId
      ? calculatePersonScore(tea.authorParticipationId, guess.participationId)
      : 0;
  const time = calculateTimeScore([
    { answeredAt: guess.teaNameAnsweredAt ?? null, points: teaName },
    { answeredAt: guess.teaTypeAnsweredAt ?? null, points: teaType },
    { answeredAt: guess.ingredientsAnsweredAt ?? null, points: ingredients },
  ]);
  return { ingredients, person, teaName, teaType, time, total: teaName + teaType + ingredients + person + time };
}
