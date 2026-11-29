import { redirect } from "next/navigation";

import PageContainer from "@/components/PageContainer";
import SignInForm from "@/components/SignInForm";
import { getSession } from "@/lib/dal";
import { toSignInNotice } from "@/lib/sign-in-notice";

interface SignInPageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

async function SignInPage({ searchParams }: SignInPageProps) {
  const session = await getSession();
  if (session) {
    redirect("/");
  }
  return (
    <PageContainer outerClassName="sm:pt-16" width="narrow">
      <SignInForm notice={toSignInNotice(await searchParams)} />
    </PageContainer>
  );
}
export default SignInPage;
