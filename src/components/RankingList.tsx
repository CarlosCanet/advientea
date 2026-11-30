import { cn } from "cn";
import { Trophy } from "lucide-react";

import ProfileImage from "@/components/profile/ProfileImage";
import PodiumStep from "@/components/ranking/PodiumStep";
import RankingPositionBar from "@/components/ranking/RankingPositionBar";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Item, ItemActions, ItemContent, ItemMedia } from "@/components/ui/item";
import { toRankingView } from "@/lib/ranking-view";
import { RankingEntry } from "@/lib/types";

interface RankingListProps {
  currentUserId: string;
  ranking: Array<RankingEntry>;
}

const CURRENT_USER_ANCHOR = "tu-posicion";

/** Where the first, second and third podium entries stand: the centre, then the left, then the right. */
const PODIUM_COLUMNS = ["col-start-2", "col-start-1", "col-start-3"];

// Styled by rank, not by position, so players tied on a rank stand on steps of the same height and colour.
const PODIUM_STEPS: Record<number, { avatar: string; step: string; surface: string }> = {
  1: { avatar: "size-16", step: "h-20 text-4xl", surface: "bg-honey text-honey-foreground" },
  2: { avatar: "size-12", step: "h-14 text-3xl", surface: "bg-card text-card-foreground" },
  3: { avatar: "size-12", step: "h-10 text-2xl", surface: "bg-card text-card-foreground" },
};

/** Marks the managers' rows, which come last and unranked: they run the calendar, so they play out of the contest. */
function ManagerPill() {
  return (
    <Badge variant="secondary">
      {/* One text box: the badge spaces its children apart, which split «Geren» from its «Té». */}
      <span>
        Geren<span className="italic">Té</span>
      </span>
    </Badge>
  );
}

function toPointsLabel(points: number): string {
  return points === 1 ? "1 punto" : `${points} puntos`;
}

function toPositionLabel(entry: RankingEntry): string {
  const place = entry.rank === null ? "sin puesto" : `${entry.rank}º`;
  return `Tu posición: ${place} · ${toPointsLabel(entry.points)}`;
}

export default function RankingList({ currentUserId, ranking }: RankingListProps) {
  if (ranking.length === 0) {
    return (
      <Empty className="rounded-2xl bg-card p-8 text-card-foreground shadow-sm">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Trophy />
          </EmptyMedia>
          <EmptyTitle className="text-base">Nadie ha adivinado en este ranking.</EmptyTitle>
        </EmptyHeader>
      </Empty>
    );
  }

  // Managers come last without a place, so they never stand on the podium, even when fewer than three are ranked.
  const ranked = ranking.filter((entry) => entry.rank !== null);
  const unranked = ranking.filter((entry) => entry.rank === null);
  const { currentUser, isCurrentUserOnPodium, podium, rest } = toRankingView(ranked, currentUserId);
  const currentUnranked = unranked.find((entry) => entry.userId === currentUserId) ?? null;
  const currentRow = currentUser && !isCurrentUserOnPodium ? currentUser : currentUnranked;

  return (
    <div className="flex flex-col gap-4">
      {/* `role="list"`: Safari drops list semantics once `list-style` is none. */}
      <ol aria-label="Clasificación" className="grid grid-cols-3 items-end gap-2 sm:gap-3" role="list">
        {podium.map((entry, index) => {
          const place = { column: PODIUM_COLUMNS[index], ...(PODIUM_STEPS[entry.rank ?? 3] ?? PODIUM_STEPS[3]) };
          const isCurrentUser = entry.userId === currentUserId;
          return (
            <PodiumStep
              className={cn(
                "row-start-1 flex min-w-0 flex-col items-center rounded-t-2xl rounded-b-md px-1.5 pt-4 text-center shadow-sm",
                place.column,
                place.surface,
              )}
              key={entry.userId}
              position={index}
            >
              <span className="sr-only">{`Puesto ${entry.rank}: `}</span>
              <div className="relative">
                <ProfileImage className={place.avatar} image={entry.avatar} isDecorative name={entry.username} />
                {isCurrentUser && <Badge className="absolute -bottom-2 left-1/2 -translate-x-1/2 shadow-sm">Tú</Badge>}
              </div>
              <p className="mt-3 w-full text-sm font-semibold break-words sm:text-base">{entry.username}</p>
              <p className="text-xs font-medium tabular-nums sm:text-sm">{toPointsLabel(entry.points)}</p>
              <p aria-hidden="true" className={cn("flex items-center font-bold tabular-nums", place.step)}>
                {entry.rank}º
              </p>
            </PodiumStep>
          );
        })}

        {[...rest, ...unranked].map((entry, index) => {
          const isCurrentUser = entry.userId === currentUserId;
          const pointsLabel = toPointsLabel(entry.points);
          return (
            <Item
              className={cn(
                "col-span-3 scroll-mt-20 scroll-mb-24 flex-nowrap bg-card text-card-foreground shadow-sm",
                index === 0 && "mt-2",
                isCurrentUser && "border-foreground bg-popover",
              )}
              id={isCurrentUser ? CURRENT_USER_ANCHOR : undefined}
              key={entry.userId}
              render={<li />}
              size="sm"
              tabIndex={isCurrentUser ? -1 : undefined}
            >
              <span className="w-9 shrink-0 text-right text-lg font-semibold tabular-nums">
                {entry.rank === null ? (
                  <>
                    <span className="sr-only">Sin puesto</span>
                    <span aria-hidden="true">—</span>
                  </>
                ) : (
                  <>
                    <span className="sr-only">Puesto </span>
                    {entry.rank}º
                  </>
                )}
              </span>
              <ItemMedia>
                <ProfileImage className="size-10" image={entry.avatar} isDecorative name={entry.username} />
              </ItemMedia>
              <ItemContent className="min-w-0 gap-0.5">
                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 text-base font-semibold break-words">{entry.username}</span>
                  {entry.isManager && <ManagerPill />}
                </span>
                {/* On phones the points go under the name, so a long name keeps the row's width. */}
                <span
                  className={cn(
                    "flex flex-wrap items-center gap-2 text-sm font-semibold tabular-nums",
                    !isCurrentUser && "sm:hidden",
                  )}
                >
                  <span className="sm:hidden">{pointsLabel}</span>
                  {isCurrentUser && <Badge>Tú</Badge>}
                </span>
              </ItemContent>
              <ItemActions className="hidden shrink-0 text-sm font-semibold tabular-nums sm:flex">
                {pointsLabel}
              </ItemActions>
            </Item>
          );
        })}
      </ol>

      {currentRow && <RankingPositionBar label={toPositionLabel(currentRow)} targetId={CURRENT_USER_ANCHOR} />}
    </div>
  );
}
