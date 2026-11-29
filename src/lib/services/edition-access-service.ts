import { Role } from "@/generated/prisma/enums";

import { hasParticipation } from "../dal";

export type Viewer = { role: Role; userId: string };

/** The viewer as the access rules take it, from the request's session. */
export function toViewer(session: null | undefined | { user: { id: string; role: Role } }): null | Viewer {
  return session ? { role: session.user.role, userId: session.user.id } : null;
}

/**
 * Whether the viewer plays this edition: its participants do, and managers always do. Everyone else, signed in
 * or not, sees the edition as a visitor without an account.
 */
export async function isEditionInsider(viewer: null | undefined | Viewer, year: number): Promise<boolean> {
  if (!viewer) {
    return false;
  }
  if (viewer.role === Role.ADMIN || viewer.role === Role.EXECUTEAVE) {
    return true;
  }
  return hasParticipation(viewer.userId, year);
}

/** The role the day rules see: none for an outsider, so author names stay hidden as for an anonymous visitor. */
export function toViewerRole(viewer: null | undefined | { role: Role }, isInsider: boolean): Role | undefined {
  return isInsider ? viewer?.role : undefined;
}
