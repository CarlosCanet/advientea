import { sendEmail } from "@/lib/email";
import { toExistingAccountEmail } from "@/lib/email-templates/existing-account";
import { toEmailVerificationEmail } from "@/lib/email-templates/verify-email";
import { reportError } from "@/lib/report-error";

interface EmailRecipient {
  email: string;
  name: string;
  username?: unknown;
}

// better-auth types the user without additional fields, but the row it passes has them. `name` is written only at
// sign-up and goes stale when the username changes.
function toGreetingName(user: EmailRecipient): string {
  return typeof user.username === "string" && user.username ? user.username : user.name;
}

// Both run after the response has been sent, so nobody can handle a failure: it is logged and swallowed. The
// verification url carries its token, so neither it nor the email content nor the address ever reaches the log.
export async function sendVerificationEmail({ url, user }: { url: string; user: EmailRecipient }): Promise<void> {
  try {
    const email = await toEmailVerificationEmail({ url, username: toGreetingName(user) });
    await sendEmail({ ...email, to: user.email });
  } catch (error) {
    reportError("[sendVerificationEmail] failed", error);
  }
}

export async function sendExistingAccountEmail({
  appUrl,
  user,
}: {
  appUrl: string;
  user: EmailRecipient;
}): Promise<void> {
  try {
    const email = await toExistingAccountEmail({ appUrl, username: toGreetingName(user) });
    await sendEmail({ ...email, to: user.email });
  } catch (error) {
    reportError("[sendExistingAccountEmail] failed", error);
  }
}
