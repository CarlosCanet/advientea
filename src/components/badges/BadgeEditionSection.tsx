"use client";

import { useState, useTransition } from "react";

import type { BadgeSection } from "@/lib/services/badge-service";

import { markBadgeSeenAction } from "@/app/actions/badgeActions";
import { BADGE_ICONS } from "@/components/badges/badge-icons";
import BadgeCake from "@/components/badges/BadgeCake";
import BadgeDetail from "@/components/badges/BadgeDetail";
import TinLabel from "@/components/day/TinLabel";
import { toActionResponse } from "@/lib/action-response";
import { type BadgeProgress, toBadgeButtonLabel, toBadgeCakeProps } from "@/lib/badge-view";

/** One edition's shelf of badges; pressing one opens its detail, which marks it as seen. */
export default function BadgeEditionSection({ section }: Readonly<{ section: BadgeSection }>) {
  const { badges, earnedCount, isActive, isInsider, year } = section;
  const [openIndex, setOpenIndex] = useState<null | number>(null);
  // Seen in this visit: the page's data still says unseen until the next render from the server.
  // Keyed by tier too, so a badge that reaches a higher tier while mounted is new again.
  const [seenTiers, setSeenTiers] = useState<ReadonlySet<string>>(() => new Set());
  const [, startTransition] = useTransition();

  const isUnseen = (badge: BadgeProgress) => badge.isUnseen && !seenTiers.has(toSeenTier(badge));

  const show = (index: null | number) => {
    setOpenIndex(index);
    const badge = index === null ? undefined : badges[index];
    if (!badge || !isUnseen(badge)) {
      return;
    }
    setSeenTiers((seen) => new Set(seen).add(toSeenTier(badge)));
    startTransition(async () => {
      // Nothing to tell the viewer if it fails: the action reports it, and the badge shows as new next visit.
      await toActionResponse(markBadgeSeenAction(year, badge.key), "");
    });
  };

  return (
    <TinLabel className="w-full">
      <div className="flex w-full flex-col gap-4 text-left">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-3xl">{`Edición ${year}`}</h2>
          {isInsider && (
            <span
              className="shrink-0 rounded-full border border-label-line bg-honey px-3 py-0.5 font-semibold text-honey-foreground"
              data-slot="badge-count"
            >
              {`${earnedCount} de ${badges.length}`}
              <span className="sr-only"> logros conseguidos</span>
            </span>
          )}
        </div>
        {!isInsider && <p>Los logros son para quienes juegan la edición.</p>}
        <ul className="grid grid-cols-4 gap-y-4 sm:grid-cols-6">
          {badges.map((badge, index) => {
            const { icon, offset } = BADGE_ICONS[badge.key];
            const isNew = isUnseen(badge);
            return (
              <li className="flex justify-center border-b-4 border-label-line/50 px-1 pb-2" key={badge.key}>
                <button
                  aria-haspopup="dialog"
                  aria-label={toBadgeButtonLabel({ ...badge, isUnseen: isNew })}
                  className="relative w-full max-w-24 rounded-full focus-visible:focus-ring"
                  data-badge-key={badge.key}
                  data-badge-year={year}
                  data-slot="badge-button"
                  onClick={() => show(index)}
                  type="button"
                >
                  <BadgeCake
                    className="h-auto w-full max-w-24"
                    icon={icon}
                    iconOffset={offset}
                    year={year}
                    {...toBadgeCakeProps(badge)}
                  />
                  {isNew && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0.5 right-0.5 size-3.5 rounded-full border-2 border-label bg-honey"
                      data-slot="badge-unseen-dot"
                    />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        {isActive && isInsider && <p className="text-center">Toca un logro para ver cómo sube de nivel.</p>}
      </div>
      <BadgeDetail
        badges={badges}
        isFinished={section.isFinished}
        isInsider={isInsider}
        isNameReleased={section.isNameReleased}
        lastRevealAt={section.lastRevealAt}
        onOpenIndexChange={show}
        openIndex={openIndex}
        year={year}
      />
    </TinLabel>
  );
}

function toSeenTier(badge: Pick<BadgeProgress, "key" | "tier">): string {
  return `${badge.key}:${badge.tier}`;
}
