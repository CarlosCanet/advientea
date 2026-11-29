import { redirect } from "next/navigation";

import PageContainer from "@/components/PageContainer";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
    <PageContainer width="wide">
      <Card className="w-full max-sm:[--card-spacing:--spacing(4)]">
        <CardHeader>
          <h1 className="text-center font-display text-2xl sm:text-3xl">Usuarios</h1>
        </CardHeader>
        <CardContent>
          <UsersDirectory
            canChangeRoles={session.user.role === Role.ADMIN}
            users={users.map((user) => ({ email: user.email, id: user.id, role: user.role, username: user.username }))}
          />
        </CardContent>
      </Card>
    </PageContainer>
  );
}
