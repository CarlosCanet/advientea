import { toMadridDateTime } from "./advientea-time";

export type UserSortKey = "createdAt" | "email" | "username";
export type UserSortDirection = "asc" | "desc";
export interface UserSort {
  direction: UserSortDirection;
  key: UserSortKey;
}

export const DEFAULT_USER_SORT: UserSort = { direction: "asc", key: "username" };

const SORT_PARAMS: Record<UserSortKey, string> = { createdAt: "registro", email: "email", username: "usuario" };

// Spelled out rather than taken from Intl: engines disagree on September («sep», «sept», «sept.»), and the label
// renders on the server and again in the browser.
const SHORT_MONTH_NAMES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];

// The list is sorted on the server and again in the browser, each with its own ICU. For Latin letters, accents and
// «ñ» every engine follows the same CLDR Spanish rules; a name in another script could order differently and cost a
// hydration warning, accepted for a managers-only page.
const collator = new Intl.Collator("es", { numeric: true, sensitivity: "base" });

interface SortableUser {
  createdAt: Date;
  email: string;
  id: string;
  username: string;
}

function compareByKey(a: SortableUser, b: SortableUser, key: UserSortKey): number {
  if (key === "createdAt") {
    return a.createdAt.getTime() - b.createdAt.getTime();
  }
  return collator.compare(a[key], b[key]);
}

/** A new array, never the input mutated. */
export function toSortedUsers<T extends SortableUser>(users: ReadonlyArray<T>, sort: UserSort): Array<T> {
  const sign = sort.direction === "asc" ? 1 : -1;
  return [...users].sort((a, b) => {
    const byKey = compareByKey(a, b, sort.key) * sign;
    if (byKey !== 0) {
      return byKey;
    }
    // The tie-break stays ascending whatever the direction, so equal rows never swap when the direction flips.
    const byUsername = collator.compare(a.username, b.username);
    if (byUsername !== 0) {
      return byUsername;
    }
    if (a.id === b.id) {
      return 0;
    }
    return a.id < b.id ? -1 : 1;
  });
}

/** The `orden` search parameter → a sort; anything unknown or missing → DEFAULT_USER_SORT. */
export function toUserSort(param: null | string | undefined): UserSort {
  if (!param) {
    return DEFAULT_USER_SORT;
  }
  const direction: UserSortDirection = param.startsWith("-") ? "desc" : "asc";
  const name = direction === "desc" ? param.slice(1) : param;
  const key = (Object.keys(SORT_PARAMS) as Array<UserSortKey>).find((candidate) => SORT_PARAMS[candidate] === name);
  if (!key) {
    return DEFAULT_USER_SORT;
  }
  return { direction, key };
}

/** The inverse: the `orden` value for a sort. */
export function toUserSortParam(sort: UserSort): string {
  return `${sort.direction === "desc" ? "-" : ""}${SORT_PARAMS[sort.key]}`;
}

/** The creation date as shown: «30 nov 2026», Madrid's calendar day. */
export function toAccountDateLabel(date: Date): string {
  const { day, month, year } = toMadridDateTime(date);
  return `${day} ${SHORT_MONTH_NAMES[month - 1]} ${year}`;
}
