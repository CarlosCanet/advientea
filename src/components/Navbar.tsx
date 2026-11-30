import Image from "next/image";
import Link from "next/link";

import type { NavUser } from "@/components/navigation/navigation";

import { signout } from "@/app/actions/authActions";
import DesktopNav from "@/components/navigation/DesktopNav";
import MobileNav from "@/components/navigation/MobileNav";
import NavbarHeader from "@/components/navigation/NavbarHeader";
import { ON_BRAND_GHOST } from "@/components/navigation/navigation";
import ProfileMenu from "@/components/navigation/ProfileMenu";
import { buttonVariants } from "@/components/ui/button";
import { Role } from "@/generated/prisma/enums";
import { getActiveEdition, getSession } from "@/lib/dal";
import { isEditionInsider, toViewer } from "@/lib/services/edition-access-service";
import { DEFAULT_IMAGE_PROFILE } from "@/lib/types";
import { cn } from "@/lib/utils";

const SIGNOUT_FORM_ID = "signout";

// Only managers get a subtitle: for everyone else the role says nothing they don't know.
const ROLE_SUBTITLES: Partial<Record<Role, string>> = {
  [Role.ADMIN]: "Administración",
  [Role.EXECUTEAVE]: "Gestión del calendario",
};

async function Navbar() {
  const session = await getSession();
  const edition = await getActiveEdition();
  const viewer = toViewer(session);
  const canManage = viewer?.role === Role.ADMIN || viewer?.role === Role.EXECUTEAVE;
  const canSeeRanking = edition ? await isEditionInsider(viewer, edition.year) : canManage;
  const user: NavUser | null = session
    ? {
        image: session.user.image || DEFAULT_IMAGE_PROFILE,
        name: session.user.name,
        subtitle: ROLE_SUBTITLES[session.user.role] ?? null,
        username: session.user.username,
      }
    : null;

  return (
    <NavbarHeader className="fixed inset-x-0 top-0 z-50 h-(--navbar-height) bg-brand px-4 text-brand-foreground shadow-sm sm:px-6">
      <nav
        aria-label="Principal"
        className="mx-auto flex h-full max-w-shell items-center gap-2 md:gap-4 lg:grid lg:grid-cols-[1fr_auto_1fr]"
      >
        <Link
          className={cn(
            buttonVariants({ variant: "ghost" }),
            "h-12 min-w-0 shrink gap-2 pr-3 pl-1.5 font-display text-2xl font-normal md:text-xl lg:min-w-fit lg:justify-self-start lg:text-2xl pointer-coarse:h-12",
            ON_BRAND_GHOST,
          )}
          href="/"
        >
          <Image alt="" className="size-9" height={36} src="/LogoAdvientea.png" width={36} />
          {/* Griffy has no italic: the slanted "té" overhangs its box, and the padding keeps truncate from clipping it. */}
          <span className="truncate pr-[0.2em]">
            Advien<i>té</i> {edition?.year}
          </span>
        </Link>

        <DesktopNav canManage={canManage} canSeeRanking={canSeeRanking} signedIn={user !== null} />

        <div className="ml-auto flex shrink-0 items-center gap-2 lg:justify-self-end">
          {user ? (
            <div className="hidden md:block">
              <ProfileMenu signoutFormId={SIGNOUT_FORM_ID} user={user} />
            </div>
          ) : (
            <div className="hidden items-center gap-2 md:flex">
              <Link
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "border-brand-foreground/60 text-brand-foreground",
                  ON_BRAND_GHOST,
                )}
                href="/sign-up"
              >
                Crear cuenta
              </Link>
              <Link
                className={cn(buttonVariants(), "bg-honey text-honey-foreground hover:bg-honey/85")}
                href="/sign-in"
              >
                Entrar
              </Link>
            </div>
          )}
          <MobileNav canManage={canManage} canSeeRanking={canSeeRanking} signoutFormId={SIGNOUT_FORM_ID} user={user} />
        </div>

        {/* The form lives outside the popups: a menu or sheet unmounts its content before a nested form could submit. */}
        {user && <form action={signout} className="hidden" id={SIGNOUT_FORM_ID} />}
      </nav>
    </NavbarHeader>
  );
}
export default Navbar;
