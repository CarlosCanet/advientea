import { redirect } from "next/navigation";

import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import UsersDirectory from "@/components/users/UsersDirectory";
import { Role } from "@/generated/prisma/enums";
import { getAllUsers, getSession } from "@/lib/dal";

export default async function Users() {
  const session = await getSession();
  const isUserPrivileged = session?.user.role === Role.ADMIN || session?.user.role === Role.EXECUTEAVE;
  if (!session || !isUserPrivileged) {
    redirect("/");
  }
  const users = await getAllUsers();

  return (
    <PageContainer className="flex flex-col gap-4" width="wide">
      <PageHeader title="Usuarios" />
      <Card className="w-full max-sm:[--card-spacing:--spacing(4)]">
        <CardContent>
          <UsersDirectory
            canChangeRoles={session.user.role === Role.ADMIN}
            users={users.map((user) => ({
              createdAt: user.createdAt,
              email: user.email,
              id: user.id,
              role: user.role,
              username: user.username,
            }))}
          />
        </CardContent>
      </Card>
    </PageContainer>
  );
}
