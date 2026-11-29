import "@/envConfig";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { after } from "next/server";

import { Role } from "@/generated/prisma/enums";
import { LOCAL_ALLOWED_HOSTS, PREVIEW_ALLOWED_HOSTS, toAppUrl } from "@/lib/app-url";
import { markEmailVerified } from "@/lib/dal/dal-user";
import { prisma } from "@/lib/prisma";
import { reportError } from "@/lib/report-error";
import { sendExistingAccountEmail, sendVerificationEmail } from "@/lib/services/email-verification-service";
import { sendResetPasswordEmail } from "@/lib/services/password-reset-service";

// The app calls better-auth only through auth.api from the server, so its HTTP routes would be a second door
// past the app's rate limit and validation (POST /update-user let a signed-in user write any image or username
// on their row). Every static path better-auth 1.7.27 routes with this config is closed except GET /ok,
// GET /error and the two emailed links, GET /reset-password/:token and GET /verify-email. A new verification link
// is sent only through auth.api, by signing in with the right password and by resendVerificationEmailAction from
// /check-email (authorised by the signed pending cookie and rate limited), so the HTTP route
// /send-verification-email stays closed. disabledPaths
// matches the exact path, so the other parameterised route, /callback/:id, cannot be listed; it is inert without
// social providers. An upgrade can add endpoints, and the integration test catches them.
const DISABLED_AUTH_PATHS = [
  "/account-info",
  "/change-email",
  "/change-password",
  "/delete-user",
  "/delete-user/callback",
  "/get-access-token",
  "/get-session",
  "/link-social",
  "/list-accounts",
  "/list-sessions",
  "/refresh-token",
  "/request-password-reset",
  "/reset-password",
  "/revoke-other-sessions",
  "/revoke-session",
  "/revoke-sessions",
  "/send-verification-email",
  "/sign-in/email",
  "/sign-in/social",
  "/sign-out",
  "/sign-up/email",
  "/unlink-account",
  "/update-session",
  "/update-user",
  "/verify-password",
];

// Links in emails (the reset and verification links) are built from this base. Production never takes it from the
// request: a fixed URL cannot be poisoned through the Host header. Staging and previews each have their own host, so
// there it comes from the request, limited to an allowlist (x-forwarded-host is ignored, trustedProxyHeaders stays
// off) and falling back to BETTER_AUTH_URL for anything else. toAppUrl applies the same rules to the other links.
function toAuthBaseURL() {
  const fallback = process.env.BETTER_AUTH_URL;
  if (process.env.VERCEL_ENV === "production") {
    return fallback;
  }
  const allowedHosts = [...(process.env.VERCEL_ENV === "preview" ? PREVIEW_ALLOWED_HOSTS : LOCAL_ALLOWED_HOSTS)];
  return { allowedHosts, fallback };
}

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  disabledPaths: DISABLED_AUTH_PATHS,
  emailAndPassword: {
    enabled: true,
    // better-auth answers a sign-up for a taken email as if it were new and creates nothing; the owner hears about
    // it by email. auth.api passes no request here, so the host comes from Next's, still in scope.
    onExistingUserSignUp: async ({ user }) => {
      const appUrl = toAppUrl((await headers()).get("host"));
      after(() => sendExistingAccountEmail({ appUrl, user }));
    },
    // A reset needs the emailed link, which proves the mailbox is theirs; it also hands an account someone else
    // registered with this email, never verified, back to its owner. It runs once the password is saved and the
    // sessions revoked, so a failure here must not turn the reset into an error.
    onPasswordReset: async ({ user }) => {
      try {
        await markEmailVerified(user.id);
      } catch (error) {
        reportError("[onPasswordReset] could not mark the email verified", error);
      }
    },
    requireEmailVerification: true,
    // The email says one hour.
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    // Not awaited: the response must take as long for an unknown address as for a real account, and Resend's
    // latency must not hold it up.
    sendResetPassword: async ({ url, user }) => {
      after(() => sendResetPasswordEmail({ url, user }));
    },
  },
  emailVerification: {
    autoSignInAfterVerification: false,
    // The email says one hour.
    expiresIn: 60 * 60,
    sendOnSignIn: true,
    sendOnSignUp: true,
    // Not awaited, like the reset email: neither Resend's latency nor its failures may show in the response.
    sendVerificationEmail: async ({ url, user }) => {
      after(() => sendVerificationEmail({ url, user }));
    },
  },
  user: {
    additionalFields: {
      role: {
        defaultValue: Role.USER,
        input: false,
        required: true,
        type: Object.values(Role),
      },
      username: {
        input: true,
        required: true,
        type: "string",
      },
    },
  },
  // socialProviders: {
  //   google: {
  //     prompt: "select_account",
  //     clientId: process.env.GOOGLE_CLIENT_ID as string,
  //     clientSecret: process.env.GOOGLE_CLIENT_SECRET as string
  //   }
  // },
  advanced: {
    cookiePrefix: "advientea",
  },
  rateLimit: {
    max: 100,
    window: 10,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 31,
    updateAge: 60 * 60 * 24,
  },
  // trustedOrigins: ["http://localhost:3000", "https://adviente.netlify.app/"],
  baseURL: toAuthBaseURL(),
  plugins: [nextCookies()],
  secret: process.env.BETTER_AUTH_SECRET,
});
