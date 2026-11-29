import Link from "next/link";

interface TeaLockedBannerProps {
  /** The participant's day, to link to it; none when they hold no day. */
  dayId?: string;
}

/** Sits above a played tea shown read-only, across the width of its card. */
function TeaLockedBanner({ dayId }: TeaLockedBannerProps) {
  return (
    <div className="mx-10 mt-10">
      <div className="alert alert-info alert-vertical sm:alert-horizontal w-full" role="status">
        <span>
          Tu día ya ha abierto y tu té ya no se puede cambiar. Si hay un error, avisa al Geren
          <span className="italic">Té</span>.
        </span>
        {dayId && (
          <Link className="btn btn-sm" href={`/teaDay/${dayId}`}>
            Ver tu día
          </Link>
        )}
      </div>
    </div>
  );
}
export default TeaLockedBanner;
