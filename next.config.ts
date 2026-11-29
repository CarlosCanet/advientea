import type { NextConfig } from "next";

import { withSentryConfig } from "@sentry/nextjs/config";

// Report-Only on purpose: the browser logs violations to the console instead of blocking.
// Click through staging with devtools open, add any missing origin, then rename the header to
// Content-Security-Policy to enforce it. The nonce-based version Next recommends lives in proxy.ts
// and replaces 'unsafe-inline' for scripts when the proxy is rewritten.
const isDev = process.env.NODE_ENV === "development";
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`, // React needs eval in dev for error stacks
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https://res.cloudinary.com",
  "media-src 'self'",
  "connect-src 'self'",
  "frame-src https://www.youtube.com https://www.youtube-nocookie.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// HSTS is set by Vercel.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicy },
];

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      bodySizeLimit: "3mb",
    },
  },
  async headers() {
    return [
      { headers: securityHeaders, source: "/:path*" },
      // The guest's secret link is in this URL: no Referer may carry it anywhere. A later entry overrides the
      // same key of an earlier one, and the other security headers stay.
      { headers: [{ key: "Referrer-Policy", value: "no-referrer" }], source: "/invitado/:token" },
      // The password reset token is in the emailed link and in the page it redirects to (?token=).
      { headers: [{ key: "Referrer-Policy", value: "no-referrer" }], source: "/reset-password" },
      { headers: [{ key: "Referrer-Policy", value: "no-referrer" }], source: "/api/auth/reset-password/:token" },
      // The email verification token is in the query of the emailed link.
      { headers: [{ key: "Referrer-Policy", value: "no-referrer" }], source: "/api/auth/verify-email" },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  // For all available options, see:
  // https://www.npmjs.com/package/@sentry/webpack-plugin#options

  org: "carlos-canet",

  project: "advientea",

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,

  // For all available options, see:
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

  // Upload a larger set of source maps for prettier stack traces (increases build time)
  widenClientFileUpload: true,

  // The tunnel is set in both Sentry.init calls and served by src/app/monitoring/route.ts. false, not omitted:
  // left undefined, Vercel builds generate a second /sentry-tunnel route and a catch-all rewrite to it. The
  // option is deprecated in @sentry/nextjs 11, so the build prints a deprecation notice; that is expected.
  tunnelRoute: false,

  // disableLogger and automaticVercelMonitors were removed: deprecated in @sentry/nextjs 10.x and
  // their replacements are webpack-only, so they never applied to this Turbopack build.
});
