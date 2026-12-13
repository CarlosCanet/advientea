import { Award } from "lucide-react";
import { notFound } from "next/navigation";

import BadgeEditionSection from "@/components/badges/BadgeEditionSection";
import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { getSession } from "@/lib/dal";
import { getBadgePage } from "@/lib/services/badge-service";
import { toViewer } from "@/lib/services/edition-access-service";

export default async function AchievementsPage() {
  const session = await getSession();
  if (!session) {
    notFound();
  }
  const sections = await getBadgePage(toViewer(session)!);
  return (
    <PageContainer className="flex flex-col gap-4" width="reading">
      <PageHeader icon={<Award />} title="Logros" />
      {sections.length === 0 ? (
        <p className="text-center">Todavía no hay logros.</p>
      ) : (
        sections.map((section) => <BadgeEditionSection key={section.year} section={section} />)
      )}
    </PageContainer>
  );
}
