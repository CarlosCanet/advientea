import type { LucideIcon } from "lucide-react";

import { AwardIcon, CalendarCogIcon, CalendarDaysIcon, LeafIcon, TimerIcon, TrophyIcon, UsersIcon } from "lucide-react";

/** `italicPrefix`, when set, is the start of `label` set in italics, the "Té" pun of the page titles. */
export type NavItem = { href: string; icon: LucideIcon; italicPrefix?: string; label: string };

/** What the navigation shows of the signed-in user; `subtitle` names a manager's role. */
export type NavUser = { image: string; name: string; subtitle: null | string; username: string };

const CALENDAR: NavItem = { href: "/teaDay", icon: CalendarDaysIcon, label: "Calendario" };
const RANKING: NavItem = { href: "/ranking", icon: TrophyIcon, label: "Ranking" };
const ACHIEVEMENTS: NavItem = { href: "/achievements", icon: AwardIcon, label: "Logros" };
const MY_TEA: NavItem = { href: "/my-tea", icon: LeafIcon, label: "Mi Té" };
const TIMER: NavItem = { href: "/timer", icon: TimerIcon, italicPrefix: "Té", label: "Témporizador" };

export const MANAGEMENT_ITEMS: Array<NavItem> = [
  { href: "/editions", icon: CalendarCogIcon, label: "Ediciones" },
  { href: "/users", icon: UsersIcon, label: "Usuarios" },
];

/** `canSeeRanking`: only those who play the active edition see its ranking (managers always, see `isEditionInsider`). */
export function toPrimaryItems(signedIn: boolean, canSeeRanking: boolean): Array<NavItem> {
  if (!signedIn) {
    return [CALENDAR, TIMER];
  }
  return canSeeRanking ? [CALENDAR, RANKING, ACHIEVEMENTS, MY_TEA, TIMER] : [CALENDAR, ACHIEVEMENTS, MY_TEA, TIMER];
}

/** Whether `href` is the current section: the page itself or any page below it (`/teaDay/abc` is Calendario). */
export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

// Text on brand is dark; a light veil keeps it above 7:1, where a dark one would drop it under 4.5:1.
export const ON_BRAND_GHOST =
  "hover:bg-white/25 hover:text-brand-foreground aria-expanded:bg-white/35 aria-expanded:text-brand-foreground";
