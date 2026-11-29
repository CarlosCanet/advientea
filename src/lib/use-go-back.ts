"use client";

import { useRouter } from "next/navigation";

/** TypeScript's DOM library does not declare the Navigation API yet. */
type WindowWithNavigation = Window & { navigation?: { canGoBack: boolean } };

/**
 * The click handler of a back link: it goes back when this app has an entry to go back to, and otherwise lets the
 * link follow its href, as it also does when the click opens a new tab or window.
 */
export function useGoBack(): (event: React.MouseEvent<HTMLAnchorElement>) => void {
  const router = useRouter();
  return (event) => {
    const opensElsewhere = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0;
    // canGoBack counts only this app's entries, so a tab opened here from another site falls back to the href;
    // history.length, for browsers without the Navigation API, also counts other sites.
    const canGoBack = (window as WindowWithNavigation).navigation?.canGoBack ?? window.history.length > 1;
    if (!opensElsewhere && canGoBack) {
      event.preventDefault();
      router.back();
    }
  };
}
