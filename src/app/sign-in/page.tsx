import { redirect } from "next/navigation";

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
    <div className="flex justify-center mx-5">
      <SignInForm notice={toSignInNotice(await searchParams)} />
    </div>
  );
}
export default SignInPage;
