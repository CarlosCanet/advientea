"use client";

import { cn } from "cn";
import { Search, UserPlus } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { enrolUserAction } from "@/app/actions/editionActions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { toActionResponse } from "@/lib/action-response";
import { toSearchable } from "@/lib/search";

export interface EditionCandidate {
  email: string;
  name: string;
  userId: string;
}

interface EnrolUsersPanelProps {
  candidates: Array<EditionCandidate>;
  /** Called once a batch has enrolled someone, so a sheet can close. */
  onEnrolled?: () => void;
  year: number;
}

/** How many candidates show before «Ver todos»: the list grows with the page instead of scrolling inside it. */
const PREVIEW_COUNT = 8;
const ENROL_FAILURE = "No se pudo inscribir a esa persona. Inténtalo de nuevo.";

function toBatchSummary(enrolled: number, failed: number): string {
  const enrolledLabel = enrolled === 1 ? "1 inscrito" : `${enrolled} inscritos`;
  if (failed === 0) {
    return `${enrolledLabel}. Ya están en «Por colocar».`;
  }
  return `${enrolledLabel}, ${failed === 1 ? "1 fallo" : `${failed} fallos`}`;
}

/** Accounts not in the edition yet: tick them and enrol them together; they arrive without a day. */
export default function EnrolUsersPanel({ candidates, onEnrolled, year }: EnrolUsersPanelProps) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [isExpanded, setIsExpanded] = useState(false);
  const [isPending, startTransition] = useTransition();
  const countId = useId();

  const needle = toSearchable(query.trim());
  const shown = candidates.filter(
    (candidate) =>
      needle === "" || toSearchable(candidate.name).includes(needle) || toSearchable(candidate.email).includes(needle),
  );
  const visible = isExpanded ? shown : shown.slice(0, PREVIEW_COUNT);
  // A candidate enrolled meanwhile leaves the list, and with it the selection.
  const chosen = candidates.filter((candidate) => selected.has(candidate.userId));

  const toggle = (userId: string, isChecked: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      if (isChecked) {
        next.add(userId);
      } else {
        next.delete(userId);
      }
      return next;
    });
  };

  const enrolChosen = () => {
    if (isPending || chosen.length === 0) {
      return;
    }
    const queue = chosen;
    startTransition(async () => {
      const failed = new Set<string>();
      let enrolledCount = 0;
      // One at a time: each enrolment takes the edition's lock, and the summary needs every answer.
      for (const candidate of queue) {
        const result = await toActionResponse(enrolUserAction(year, candidate.userId), ENROL_FAILURE);
        if (result.success) {
          enrolledCount += 1;
        } else {
          failed.add(candidate.userId);
        }
      }
      setSelected(failed);
      const message = toBatchSummary(enrolledCount, failed.size);
      if (failed.size === 0) {
        toast.success(message);
      } else if (enrolledCount === 0) {
        toast.error(message);
      } else {
        toast.warning(message);
      }
      if (enrolledCount > 0) {
        onEnrolled?.();
      }
    });
  };

  if (candidates.length === 0) {
    return <p className="text-sm text-muted-foreground">Todas las cuentas están ya en esta edición.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <InputGroup className="bg-popover">
        <InputGroupInput
          aria-describedby={countId}
          aria-label="Buscar usuarios"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar por nombre o email"
          type="search"
          value={query}
        />
        <InputGroupAddon>
          <Search aria-hidden="true" />
        </InputGroupAddon>
      </InputGroup>
      <div className="flex items-center justify-between gap-2 text-sm">
        <p aria-live="polite" className="text-muted-foreground tabular-nums" id={countId}>
          {chosen.length === 1 ? "1 elegido" : `${chosen.length} elegidos`}
        </p>
        <Button
          disabled={shown.length === 0}
          onClick={() =>
            setSelected((current) => new Set([...current, ...(needle === "" ? shown : visible).map((c) => c.userId)]))
          }
          size="sm"
          type="button"
          variant="link"
        >
          Elegir {needle === "" ? "todos" : "los visibles"}
        </Button>
      </div>
      {shown.length === 0 ? (
        <p className="text-sm">{`Nadie coincide con «${query.trim()}».`}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {visible.map((candidate) => {
            const isChecked = selected.has(candidate.userId);
            return (
              <li key={candidate.userId}>
                <label
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 ring-1 transition-colors has-focus-visible:focus-ring",
                    isChecked
                      ? "bg-primary/15 ring-2 ring-primary"
                      : "bg-popover/60 ring-foreground/10 hover:bg-popover",
                  )}
                >
                  <Checkbox checked={isChecked} onCheckedChange={(checked) => toggle(candidate.userId, checked)} />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{candidate.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{candidate.email}</span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {shown.length > PREVIEW_COUNT && (
        <Button
          aria-expanded={isExpanded}
          className="self-start"
          onClick={() => setIsExpanded((current) => !current)}
          size="sm"
          type="button"
          variant="link"
        >
          {isExpanded ? "Ver menos" : `Ver todos (${shown.length})`}
        </Button>
      )}
      <Button disabled={isPending || chosen.length === 0} onClick={enrolChosen} type="button">
        <UserPlus aria-hidden="true" />
        {chosen.length === 0 ? "Inscribir" : `Inscribir ${chosen.length}`}
      </Button>
    </div>
  );
}
