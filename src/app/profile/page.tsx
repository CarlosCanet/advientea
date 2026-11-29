import { redirect } from "next/navigation";

import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import ProfileForm from "@/components/profile/ProfileForm";
import { Card, CardContent } from "@/components/ui/card";
import { getSession } from "@/lib/dal";
import { DEFAULT_IMAGE_PROFILE } from "@/lib/types";

export default async function ProfilePage() {
  const session = await getSession();
  if (!session) {
    redirect("/");
  }
  const user = session.user;

  return (
    <PageContainer className="flex flex-col gap-3" width="reading">
      <PageHeader
        title={
          <>
            Tu Cuen<span className="italic">Té</span>
          </>
        }
      />
      <Card className="w-full shadow-sm [--card-spacing:--spacing(4)] sm:[--card-spacing:--spacing(8)]">
        <CardContent>
          <ProfileForm email={user.email} imageId={user.image || DEFAULT_IMAGE_PROFILE} username={user.username} />
        </CardContent>
      </Card>
    </PageContainer>
  );
}
