import { redirect } from "next/navigation";

import PageContainer from "@/components/PageContainer";
import SignUpForm from "@/components/SignUpForm";
import { getSession } from "@/lib/dal";

export default async function SignUpPage() {
  const session = await getSession();
  if (session) {
    redirect("/");
  }
  return (
    <PageContainer outerClassName="sm:pt-16" width="narrow">
      <SignUpForm />
    </PageContainer>
  );
}
