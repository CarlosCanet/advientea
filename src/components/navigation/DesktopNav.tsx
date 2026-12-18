"use client";

import { ChevronDownIcon } from "lucide-react";
import * as m from "motion/react-m";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { isActivePath, MANAGEMENT_ITEMS, ON_BRAND_GHOST, toPrimaryItems } from "@/components/navigation/navigation";
import NavLabel from "@/components/navigation/NavLabel";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLinkItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const BAR_ITEM = "relative h-10 px-2.5 lg:px-3 lg:text-base";

/** The light pill behind the current section. One `layoutId`, so it slides from the old section to the new one; `NavbarHeader` provides motion. */
function CurrentPill() {
  return (
    <m.span
      aria-hidden
      className="absolute inset-0 -z-10 rounded-4xl bg-card shadow-xs"
      layoutId="nav-current"
      transition={{ bounce: 0.15, duration: 0.35, type: "spring" }}
    />
  );
}

/** The inline section links of the bar from `md` up, with the "Gestión" menu for managers. */
function DesktopNav({
  canManage,
  canSeeRanking,
  signedIn,
}: {
  canManage: boolean;
  canSeeRanking: boolean;
  signedIn: boolean;
}) {
  const pathname = usePathname();
  const managing = MANAGEMENT_ITEMS.some((item) => isActivePath(pathname, item.href));

  return (
    // One stacking context for the whole list: the pill (-z-10) slides under every label and hover veil, not over the ones before it.
    <ul className="isolate hidden items-center gap-0.5 md:flex lg:gap-1.5">
      {toPrimaryItems(signedIn, canSeeRanking).map((item) => {
        const active = isActivePath(pathname, item.href);
        return (
          <li key={item.href}>
            <Link
              aria-current={active ? "page" : undefined}
              className={cn(buttonVariants({ variant: "ghost" }), BAR_ITEM, ON_BRAND_GHOST)}
              href={item.href}
            >
              {active && <CurrentPill />}
              <NavLabel item={item} />
            </Link>
          </li>
        );
      })}
      {canManage && (
        <li>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button className={cn(BAR_ITEM, ON_BRAND_GHOST)} variant="ghost" />}>
              {managing && <CurrentPill />}
              Gestión
              <ChevronDownIcon aria-hidden data-icon="inline-end" />
            </DropdownMenuTrigger>
            <DropdownMenuContent className="min-w-48">
              <DropdownMenuGroup>
                {MANAGEMENT_ITEMS.map((item) => {
                  const active = isActivePath(pathname, item.href);
                  return (
                    <DropdownMenuLinkItem
                      aria-current={active ? "page" : undefined}
                      className="aria-[current=page]:font-semibold aria-[current=page]:not-focus:bg-secondary"
                      closeOnClick
                      key={item.href}
                      render={<Link href={item.href} />}
                    >
                      <item.icon aria-hidden />
                      {item.label}
                    </DropdownMenuLinkItem>
                  );
                })}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </li>
      )}
    </ul>
  );
}
export default DesktopNav;
