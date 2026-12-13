import {
  AlarmClockCheck,
  BookOpenText,
  Brain,
  CalendarCheck,
  ChefHat,
  ClockExclamationPoint,
  Coffee,
  Leaf,
  SearchCheck,
  TrashLeaf,
  UserCheck,
} from "lucide-react";

import type { BadgeIcon, BadgeIconOffset } from "@/components/badges/BadgeCake";
import type { BadgeKey } from "@/lib/badge-rules";

import TeapotIcon from "@/components/badges/TeapotIcon";

/** Each badge's icon on its cake, with the optical offset that centres it there (icon units, `[dx, dy]`). */
export const BADGE_ICONS: Record<BadgeKey, { icon: BadgeIcon; offset: BadgeIconOffset }> = {
  author: { icon: SearchCheck, offset: [0.14, 0.13] },
  "daily-leader": { icon: TeapotIcon, offset: [0, 0] },
  "early-guess": { icon: AlarmClockCheck, offset: [0.03, -0.16] },
  "guess-days": { icon: CalendarCheck, offset: [0.03, 0.58] },
  ingredients: { icon: ChefHat, offset: [0.03, 0.16] },
  "late-guess": { icon: ClockExclamationPoint, offset: [0, 0] },
  participant: { icon: Coffee, offset: [0.8, 0.18] },
  story: { icon: BookOpenText, offset: [0, 0] },
  "tea-name": { icon: UserCheck, offset: [1.2, 0.2] },
  "tea-type": { icon: Leaf, offset: [0.32, 0.11] },
  "unguessed-tea": { icon: TrashLeaf, offset: [-0.5, -0.14] },
  "whole-tea": { icon: Brain, offset: [0.03, -0.12] },
};
