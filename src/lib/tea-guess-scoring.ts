import { distance } from "fastest-levenshtein";

import { TeaType } from "@/generated/prisma/client";

import { toMadridDateTime } from "./advientea-time";
import { TeaGuessFormData } from "./types";
import { cleanGuessName } from "./utils";

function calculateNameScore(originalName: string, guessName: string): number {
  const cleantOriginalName = cleanGuessName(originalName);
  const cleanNameGuess = cleanGuessName(guessName);
  const d = distance(cleantOriginalName, cleanNameGuess);
  const normalizedD = Math.min(1, d / cleantOriginalName.length);
  const score = (1 - normalizedD) * 200;
  return Math.floor(score);
}

export function calculateTeaNameScore(teaName: string, teaNameGuess: string): number {
  return calculateNameScore(teaName, teaNameGuess);
}

export function calculateTeaTypeScore(teaType: TeaType, teaTypeGuess: TeaType): number {
  return teaType === teaTypeGuess ? 200 : 0;
}

export function calculatePersonNameScore(personName: string, personNameGuess: string): number {
  return calculateNameScore(personName, personNameGuess);
}

export function calculateIngredientsScore(ingredients: Array<string>, ingredientsGuess: Array<string>): number {
  if (ingredients.length === 0) return 0;
  const ingredientsGuessSet = new Set(ingredientsGuess);
  const matches = ingredients.filter((ingredient) => ingredientsGuessSet.has(ingredient)).length;
  const score = (matches / ingredients.length) * 200;
  return Math.floor(score);
}

export function calculateTimeScore(timestamp: Date): number {
  const START_HOUR = 10;
  const END_HOUR = 20;
  const { hour } = toMadridDateTime(timestamp);
  const normalizedH = Math.min(1, (hour - START_HOUR) / (END_HOUR - START_HOUR));
  const score = (1 - normalizedH) * 200;
  // Rounded because the points are stored as integers: at 17:00 the float gives 60.00000000000001.
  return Math.round(hour < START_HOUR ? 200 : score);
}

export interface GuessScore {
  ingredients: number;
  person: number;
  teaName: number;
  teaType: number;
  time: number;
  total: number;
}

export function hasTeaPart(guess: TeaGuessFormData): boolean {
  return Boolean(guess.teaName || guess.teaType || (guess.ingredients && guess.ingredients.length > 0));
}

/** Each section scored on its own; the time points only reward a guess that says something about the tea. */
export function calculateGuessScore(teaData: TeaGuessFormData, guess: TeaGuessFormData, timestamp: Date): GuessScore {
  const teaName = teaData.teaName && guess.teaName ? calculateTeaNameScore(teaData.teaName, guess.teaName) : 0;
  const teaType = teaData.teaType && guess.teaType ? calculateTeaTypeScore(teaData.teaType, guess.teaType) : 0;
  const ingredients =
    teaData.ingredients && guess.ingredients ? calculateIngredientsScore(teaData.ingredients, guess.ingredients) : 0;
  const person =
    teaData.personName && guess.personName ? calculatePersonNameScore(teaData.personName, guess.personName) : 0;
  const time = hasTeaPart(guess) ? calculateTimeScore(timestamp) : 0;
  return { ingredients, person, teaName, teaType, time, total: teaName + teaType + ingredients + person + time };
}

export function calculateDailyScore(
  teaData: TeaGuessFormData,
  teaGuess: TeaGuessFormData,
  guessTimestamp: Date,
): number {
  return calculateGuessScore(teaData, teaGuess, guessTimestamp).total;
}
