"use client";

import { ChevronDownIcon } from "lucide-react";
import { motion, MotionConfig } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { isActivePath, MANAGEMENT_ITEMS, ON_BRAND_GHOST, toPrimaryItems } from "@/components/navigation/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLinkItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const BAR_ITEM = "relative isolate h-10 px-2.5 lg:px-3 lg:text-base";

/** The light pill behind the current section. One `layoutId`, so it slides from the old section to the new one. */
function CurrentPill() {
  return (
    <motion.span
      aria-hidden
      className="absolute inset-0 -z-10 rounded-4xl bg-card shadow-xs"
      layoutId="nav-current"
      transition={{ bounce: 0.15, duration: 0.35, type: "spring" }}
    />
  );
}

/** The inline section links of the bar from `md` up, with the "Gestión" menu for managers. */
function DesktopNav({ canManage, signedIn }: { canManage: boolean; signedIn: boolean }) {
  const pathname = usePathname();
  const managing = MANAGEMENT_ITEMS.some((item) => isActivePath(pathname, item.href));

  return (
    <MotionConfig reducedMotion="user">
      <ul className="hidden items-center gap-0.5 md:flex lg:gap-1">
        {toPrimaryItems(signedIn).map((item) => {
          const active = isActivePath(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                aria-current={active ? "page" : undefined}
                className={cn(
                  buttonVariants({ variant: "ghost" }),
                  BAR_ITEM,
                  ON_BRAND_GHOST,
                  active && "font-semibold",
                )}
                href={item.href}
              >
                {active && <CurrentPill />}
                {item.label}
              </Link>
            </li>
          );
        })}
        {canManage && (
          <li>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button className={cn(BAR_ITEM, ON_BRAND_GHOST, managing && "font-semibold")} variant="ghost" />
                }
              >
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
    </MotionConfig>
  );
}
export default DesktopNav;
