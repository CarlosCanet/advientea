import Image from "next/image";
import Link from "next/link";
import { RxHamburgerMenu } from "react-icons/rx";

import { signout } from "@/app/actions/authActions";
import { Role } from "@/generated/prisma/enums";
import { getActiveEdition, getSession } from "@/lib/dal";
import { isEditionInsider, toViewer } from "@/lib/services/edition-access-service";
import { DEFAULT_IMAGE_PROFILE } from "@/lib/types";

import ProfileImage from "./ui/ProfileImage";

async function Navbar() {
  const session = await getSession();
  const edition = await getActiveEdition();
  const viewer = toViewer(session);
  const isManager = viewer?.role === Role.ADMIN || viewer?.role === Role.EXECUTEAVE;
  const canSeeRanking = edition ? await isEditionInsider(viewer, edition.year) : isManager;

  return (
    <nav className="navbar bg-neutral shadow-sm fixed z-50 h-16">
      <div className="navbar-start ml-4">
        <Link className="btn btn-ghost btn-circle btn-xl text-xl text-neutral-content w-12 h-12" href="/">
          <Image alt="Logo de advienté" height={48} src="/LogoAdvientea.png" width={48} />
        </Link>
      </div>
      <div className="navbar-center">
        <Link className="btn btn-ghost text-xl text-neutral-content" href="/">
          <div>
            Advien<i>té</i> {edition?.year}
          </div>
        </Link>
      </div>
      <div className="navbar-end mr-4">
        <div className="dropdown dropdown-end">
          <div className="btn btn-ghost btn-circle text-neutral-content" role="button" tabIndex={0}>
            {session ? (
              <div>
                <ProfileImage image={session.user.image || DEFAULT_IMAGE_PROFILE} name={session.user.name} />
              </div>
            ) : (
              <RxHamburgerMenu />
            )}
          </div>
          {/* <ul tabIndex={-1} className="menu menu-sm dropdown-content bg-base-100 rounded-box z-1 mt-3 w-30 p-2 shadow"> */}
          <ul
            className="menu menu-sm dropdown-content bg-base-100 rounded-box z-1 mt-3 w-max min-w-28 whitespace-nowrap px-2 py-2 shadow items-end"
            tabIndex={-1}
          >
            {session && (
              <li className="menu-title -ml-2 px-4">
                <Link href="/profile">¡Hola, {session.user.username}!</Link>
              </li>
            )}
            <li>
              <Link href="/teaDay">Advienté</Link>
            </li>
            {!session && (
              <li>
                <Link href="/sign-in">Login</Link>
              </li>
            )}
            {!session && (
              <li>
                <Link href="/sign-up">Registro</Link>
              </li>
            )}
            {canSeeRanking && (
              <li>
                <Link href="/ranking">Ranking</Link>
              </li>
            )}
            {session && (
              <li>
                <Link href="/profile">Perfil</Link>
              </li>
            )}
            {/* <li><Link href="/teaDay">Té del día</Link></li> */}
            {session && (
              <li>
                <Link href="/my-tea">Mi té</Link>
              </li>
            )}
            {session && (session.user.role === Role.ADMIN || session.user.role === Role.EXECUTEAVE) && (
              <li>
                <Link href="/editions">Ediciones</Link>
              </li>
            )}
            <li>
              <Link href="/timer">Temporizador</Link>
            </li>
            {session && (
              <li>
                <form action={signout}>
                  <button type="submit">Cerrar sesión</button>
                </form>
              </li>
            )}
          </ul>
        </div>
      </div>
    </nav>
  );
}
export default Navbar;
