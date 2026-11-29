import Link from "next/link";

/** What the ranking pages show, instead of the ranking, to someone who does not play that edition. */
export default function RankingForParticipantsOnly() {
  return (
    <div className="bg-base-100 w-full max-w-xl p-5 rounded-2xl flex flex-col justify-center items-center text-center text-xl font-[Griffy] gap-4">
      <div>El ranking es solo para quienes participan en esta edición.</div>
      <Link className="btn btn-primary" href="/teaDay">
        Ver el calendario
      </Link>
    </div>
  );
}
