import { Award } from "lucide-react";
import { notFound } from "next/navigation";

import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { getSession } from "@/lib/dal";

// Empty until the page ships: it exists so the recalculation's revalidatePath points at a real route.
export default async function AchievementsPage() {
  const session = await getSession();
  if (!session) {
    notFound();
  }
  return (
    <PageContainer className="flex flex-col gap-4" width="reading">
      <PageHeader icon={<Award />} title="Logros" />
    </PageContainer>
  );
}
