"use client";

import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import ManagerRoleSwitch from "@/components/users/ManagerRoleSwitch";
import { Role } from "@/generated/prisma/enums";
import { toSearchable } from "@/lib/search";
import {
  toAccountDateLabel,
  toSortedUsers,
  toUserSort,
  toUserSortParam,
  type UserSort,
  type UserSortKey,
} from "@/lib/users-view";

interface DirectoryUser {
  createdAt: Date;
  email: string;
  id: string;
  role: Role;
  username: string;
}

interface UsersDirectoryProps {
  /** Only an admin changes roles; everyone else sees the list without the switches. */
  canChangeRoles: boolean;
  users: Array<DirectoryUser>;
}

const SORT_PARAM = "orden";

const SORT_OPTIONS: Array<{ label: string; sort: UserSort }> = [
  { label: "Usuario (A-Z)", sort: { direction: "asc", key: "username" } },
  { label: "Usuario (Z-A)", sort: { direction: "desc", key: "username" } },
  { label: "Alta (más recientes)", sort: { direction: "desc", key: "createdAt" } },
  { label: "Alta (más antiguas)", sort: { direction: "asc", key: "createdAt" } },
  { label: "Email (A-Z)", sort: { direction: "asc", key: "email" } },
  { label: "Email (Z-A)", sort: { direction: "desc", key: "email" } },
];

const SORT_ITEMS = SORT_OPTIONS.map((option) => ({ label: option.label, value: toUserSortParam(option.sort) }));

// A column's first press: names A to Z, but the newest accounts first, which is what a manager looks for.
const FIRST_DIRECTION: Record<UserSortKey, UserSort["direction"]> = {
  createdAt: "desc",
  email: "asc",
  username: "asc",
};

const SORTABLE_COLUMNS: Array<{ key: UserSortKey; label: string }> = [
  { key: "username", label: "Usuario" },
  { key: "email", label: "Email" },
  { key: "createdAt", label: "Alta" },
];

function toCountLabel(shown: number, total: number): string {
  const totalLabel = total === 1 ? "1 usuario" : `${total} usuarios`;
  return shown === total ? totalLabel : `${shown} de ${totalLabel}`;
}

function toAriaSort(sort: UserSort, key: UserSortKey): "ascending" | "descending" | "none" {
  if (sort.key !== key) {
    return "none";
  }
  return sort.direction === "asc" ? "ascending" : "descending";
}

function SortIcon({ direction }: Readonly<{ direction: "ascending" | "descending" | "none" }>) {
  if (direction === "ascending") {
    return <ArrowUp aria-hidden="true" />;
  }
  if (direction === "descending") {
    return <ArrowDown aria-hidden="true" />;
  }
  return <ArrowUpDown aria-hidden="true" className="opacity-40" />;
}

export default function UsersDirectory({ canChangeRoles, users }: UsersDirectoryProps) {
  const [query, setQuery] = useState("");
  const countId = useId();
  const sortId = useId();
  const searchParams = useSearchParams();
  const sort = toUserSort(searchParams.get(SORT_PARAM));

  // The native history API, which Next folds into useSearchParams: router.replace would render the page on the
  // server again, session and user query included, for an order the browser already has.
  const changeSort = (next: UserSort) => {
    const params = new URLSearchParams(window.location.search);
    params.set(SORT_PARAM, toUserSortParam(next));
    window.history.replaceState(null, "", `?${params.toString()}`);
  };

  const onColumnPress = (key: UserSortKey) => {
    if (sort.key === key) {
      changeSort({ direction: sort.direction === "asc" ? "desc" : "asc", key });
    } else {
      changeSort({ direction: FIRST_DIRECTION[key], key });
    }
  };

  const needle = toSearchable(query.trim());
  const sorted = toSortedUsers(users, sort);
  const shown =
    needle === ""
      ? sorted
      : sorted.filter(
          (user) => toSearchable(user.username).includes(needle) || toSearchable(user.email).includes(needle),
        );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 rounded-xl bg-muted p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <InputGroup className="bg-popover sm:max-w-xs">
          <InputGroupInput
            aria-describedby={countId}
            aria-label="Buscar usuarios"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar por usuario o email"
            type="search"
            value={query}
          />
          <InputGroupAddon>
            <Search aria-hidden="true" />
          </InputGroupAddon>
        </InputGroup>
        <div className="flex items-center gap-2 md:hidden">
          <label className="text-sm font-semibold whitespace-nowrap" htmlFor={sortId}>
            Ordenar por
          </label>
          <Select
            items={SORT_ITEMS}
            onValueChange={(value) => {
              if (value !== null) {
                changeSort(toUserSort(value));
              }
            }}
            value={toUserSortParam(sort)}
          >
            <SelectTrigger className="min-w-0 flex-1 bg-popover sm:w-52 sm:flex-none" id={sortId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <p aria-live="polite" className="text-sm text-muted-foreground tabular-nums" id={countId}>
          {toCountLabel(shown.length, users.length)}
        </p>
      </div>

      {shown.length === 0 ? (
        <p className="text-base">Ningún usuario coincide con «{query.trim()}».</p>
      ) : (
        <>
          <ItemGroup className="gap-2 md:hidden">
            {shown.map((user) => (
              <Item className="bg-popover ring-1 ring-foreground/10" key={user.id} role="listitem" size="sm">
                <ItemContent className="min-w-0">
                  <ItemTitle className="w-full text-base">
                    <span className="truncate">{user.username}</span>
                  </ItemTitle>
                  <ItemDescription className="truncate" title={user.email}>
                    {user.email}
                  </ItemDescription>
                  <p className="text-sm text-muted-foreground tabular-nums">
                    Alta: <time dateTime={user.createdAt.toISOString()}>{toAccountDateLabel(user.createdAt)}</time>
                  </p>
                </ItemContent>
                {canChangeRoles && user.role !== Role.ADMIN && (
                  <ItemActions>
                    <ManagerRoleSwitch label="Gerente" role={user.role} userId={user.id} username={user.username} />
                  </ItemActions>
                )}
              </Item>
            ))}
          </ItemGroup>

          <div className="hidden md:block">
            <Table className="w-full">
              <TableHeader className="bg-muted">
                <TableRow className="hover:bg-transparent">
                  {SORTABLE_COLUMNS.map((column) => {
                    const ariaSort = toAriaSort(sort, column.key);
                    return (
                      <TableHead aria-sort={ariaSort} key={column.key}>
                        <Button
                          className="-ml-2 px-2 hover:bg-popover"
                          onClick={() => onColumnPress(column.key)}
                          size="sm"
                          variant="ghost"
                        >
                          {column.label}
                          <SortIcon direction={ariaSort} />
                        </Button>
                      </TableHead>
                    );
                  })}
                  {canChangeRoles && <TableHead className="w-1 text-center">Gerente</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((user) => (
                  <TableRow className="even:bg-popover/70" key={user.id}>
                    <TableCell className="font-medium">{user.username}</TableCell>
                    <TableCell className="max-w-80 truncate text-muted-foreground" title={user.email}>
                      {user.email}
                    </TableCell>
                    <TableCell className="text-muted-foreground tabular-nums">
                      <time dateTime={user.createdAt.toISOString()}>{toAccountDateLabel(user.createdAt)}</time>
                    </TableCell>
                    {canChangeRoles && (
                      <TableCell className="text-center">
                        <ManagerRoleSwitch role={user.role} userId={user.id} username={user.username} />
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
