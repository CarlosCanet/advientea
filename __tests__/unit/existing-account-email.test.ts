// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { toExistingAccountEmail } from "@/lib/email-templates/existing-account";

const APP_URL = "https://adviente.carlosca.net";
const LOCAL_APP_URL = "http://localhost:3700";

const SUBJECT = "Ya tienes una cuenta en Advienté";
const PREVIEW = "Alguien ha intentado crear otra cuenta con tu email.";
const INTRO = "Alguien, seguramente tú, ha intentado crear una cuenta en Advienté con este email, pero ya tienes una.";
const IF_YOU = "Si has sido tú, entra con tu cuenta:";
const BUTTON = "Iniciar sesión";
const FORGOT = "Si no recuerdas la contraseña, pide un enlace para elegir una nueva:";
const NOT_YOU = "¿No has sido tú? No tienes que hacer nada: tu cuenta y tu contraseña siguen igual.";
const NO_REPLY = "No respondas a este correo. Si necesitas ayuda, habla con quien gestione el calendario este año.";

/** What a reader sees: no tags, no React text separators, whitespace collapsed. */
function toVisibleText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ");
}

function toCollapsed(text: string): string {
  return text.replace(/\s+/g, " ");
}

/** Every anchor, with its href decoded from &amp; and its visible text. */
function toAnchors(html: string): Array<{ href: string; text: string }> {
  return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(([, attributes, inner]) => ({
    href: (/\shref="([^"]*)"/.exec(attributes)?.[1] ?? "").replaceAll("&amp;", "&"),
    text: toVisibleText(inner).trim(),
  }));
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("toExistingAccountEmail", () => {
  it("uses the exact subject, whatever the user", async () => {
    const forAna = await toExistingAccountEmail({ appUrl: APP_URL, username: "Ana" });
    const forLuis = await toExistingAccountEmail({ appUrl: LOCAL_APP_URL, username: "Luis" });

    expect(forAna.subject).toBe(SUBJECT);
    expect(forLuis.subject).toBe(SUBJECT);
  });

  it("answers html, subject and text only: the address is added by the caller", async () => {
    const email = await toExistingAccountEmail({ appUrl: APP_URL, username: "Ana" });

    expect(Object.keys(email).toSorted()).toEqual(["html", "subject", "text"]);
  });

  describe("html", () => {
    it("is a full HTML document in Spanish, on the html and on the body", async () => {
      const { html } = await toExistingAccountEmail({ appUrl: APP_URL, username: "Ana" });

      expect(html).toMatch(/<!DOCTYPE html/i);
      expect(html).toMatch(/<html[^>]*\slang="es"/);
      expect(html).toMatch(/<body[^>]*\slang="es"/);
      expect(html).not.toContain('lang="en"');
      expect(html).toMatch(/<\/html>\s*$/);
    });

    it("has the preview text", async () => {
      const { html } = await toExistingAccountEmail({ appUrl: APP_URL, username: "Ana" });

      expect(toVisibleText(html)).toContain(PREVIEW);
    });

    it("greets the user by name", async () => {
      const { html } = await toExistingAccountEmail({ appUrl: APP_URL, username: "Ana" });

      expect(toVisibleText(html)).toContain("¡Hola, Ana!");
    });

    it("escapes a username that contains markup", async () => {
      const { html } = await toExistingAccountEmail({ appUrl: APP_URL, username: "<b>Ana</b>" });

      expect(html).not.toContain("<b>Ana</b>");
      expect(toVisibleText(html)).toContain("¡Hola, &lt;b&gt;Ana&lt;/b&gt;!");
    });

    it("says every line of the copy, in order", async () => {
      const { html } = await toExistingAccountEmail({ appUrl: APP_URL, username: "Ana" });
      const visible = toVisibleText(html);

      const positions = ["¡Hola, Ana!", INTRO, NOT_YOU, IF_YOU, BUTTON, FORGOT, NO_REPLY].map((line) =>
        visible.indexOf(line),
      );
      for (const position of positions) {
        expect(position).toBeGreaterThanOrEqual(0);
      }
      expect(positions).toEqual(positions.toSorted((a, b) => a - b));
    });

    it("links the button to the sign-in page of the app", async () => {
      const { html } = await toExistingAccountEmail({ appUrl: APP_URL, username: "Ana" });

      expect(toAnchors(html)).toContainEqual({ href: `${APP_URL}/sign-in`, text: BUTTON });
    });

    it("links the reset password page of the app", async () => {
      const { html } = await toExistingAccountEmail({ appUrl: APP_URL, username: "Ana" });

      expect(toAnchors(html).map((anchor) => anchor.href)).toContain(`${APP_URL}/reset-password`);
    });

    it("links nothing outside the app", async () => {
      const { html } = await toExistingAccountEmail({ appUrl: LOCAL_APP_URL, username: "Ana" });

      for (const { href } of toAnchors(html)) {
        expect(href === LOCAL_APP_URL || href.startsWith(`${LOCAL_APP_URL}/`), href).toBe(true);
      }
    });

    it("puts the 'not you' line in the body, before the button", async () => {
      const { html } = await toExistingAccountEmail({ appUrl: APP_URL, username: "Ana" });
      const notYou = html.indexOf("¿No has sido tú?");

      expect(notYou).toBeGreaterThanOrEqual(0);
      expect(notYou).toBeLessThan(html.indexOf(BUTTON));
    });

    it("has no separator in the card and no fallback line", async () => {
      const { html } = await toExistingAccountEmail({ appUrl: APP_URL, username: "Ana" });
      const resetLink = html.indexOf(`${APP_URL}/reset-password`);

      expect(resetLink).toBeGreaterThanOrEqual(0);
      expect(html.slice(0, resetLink).search(/<hr[\s>/]/)).toBe(-1);
      expect(toVisibleText(html)).not.toContain("Si el botón no funciona");
    });

    it("shows the reset password link in full", async () => {
      const { html } = await toExistingAccountEmail({ appUrl: APP_URL, username: "Ana" });

      expect(toAnchors(html)).toContainEqual({ href: `${APP_URL}/reset-password`, text: `${APP_URL}/reset-password` });
    });

    it("ends with the no-reply notice and then the name of the app", async () => {
      const { html } = await toExistingAccountEmail({ appUrl: APP_URL, username: "Ana" });
      const visible = toVisibleText(html);

      const notice = visible.indexOf(NO_REPLY);
      expect(notice).toBeGreaterThanOrEqual(0);
      expect(visible.indexOf("Advienté", notice + NO_REPLY.length)).toBeGreaterThan(notice);
    });

    it("takes the logo from the app url", async () => {
      const { html } = await toExistingAccountEmail({ appUrl: APP_URL, username: "Ana" });

      expect(html).toMatch(/<img[^>]*\ssrc="https:\/\/adviente\.carlosca\.net\/LogoAdvientea\.png"/);
    });

    it("keeps the scheme and port of the app url for the logo and the links", async () => {
      const { html } = await toExistingAccountEmail({ appUrl: LOCAL_APP_URL, username: "Ana" });

      expect(html).toMatch(/<img[^>]*\ssrc="http:\/\/localhost:3700\/LogoAdvientea\.png"/);
      expect(toAnchors(html)).toContainEqual({ href: `${LOCAL_APP_URL}/sign-in`, text: BUTTON });
      expect(html).not.toContain("adviente.carlosca.net");
    });
  });

  describe("text", () => {
    it("contains both links", async () => {
      const { text } = await toExistingAccountEmail({ appUrl: APP_URL, username: "Ana" });

      expect(text).toContain(`${APP_URL}/sign-in`);
      expect(text).toContain(`${APP_URL}/reset-password`);
    });

    it("greets without upper-casing the heading", async () => {
      const { text } = await toExistingAccountEmail({ appUrl: APP_URL, username: "Ana" });

      expect(text).toContain("¡Hola, Ana!");
      expect(text).not.toContain("¡HOLA");
    });

    it("says the copy and the footer", async () => {
      const { text } = await toExistingAccountEmail({ appUrl: APP_URL, username: "Ana" });
      const collapsed = toCollapsed(text);

      const positions = [INTRO, NOT_YOU, IF_YOU, FORGOT, NO_REPLY].map((line) => collapsed.indexOf(line));
      for (const position of positions) {
        expect(position).toBeGreaterThanOrEqual(0);
      }
      expect(positions).toEqual(positions.toSorted((a, b) => a - b));
      expect(collapsed).not.toContain("Si el botón no funciona");
      const notice = collapsed.indexOf(NO_REPLY);
      expect(collapsed.indexOf("Advienté", notice + NO_REPLY.length)).toBeGreaterThan(notice);
    });

    it("contains no HTML tags", async () => {
      const { text } = await toExistingAccountEmail({ appUrl: APP_URL, username: "Ana" });

      expect(text).not.toMatch(/<[a-zA-Z/]/);
    });
  });

  it("returns the same email for the same input", async () => {
    const input = { appUrl: APP_URL, username: "Ana" };

    expect(await toExistingAccountEmail(input)).toEqual(await toExistingAccountEmail(input));
  });

  it("does not depend on the environment or the network", async () => {
    const input = { appUrl: APP_URL, username: "Ana" };
    const baseline = await toExistingAccountEmail(input);

    const fetchSpy = vi.fn(() => Promise.reject(new Error("network is not allowed")));
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubEnv("BETTER_AUTH_URL", "https://other.example");
    vi.stubEnv("VERCEL_URL", "other.example");
    vi.stubEnv("VERCEL_ENV", "preview");

    const withOtherEnvironment = await toExistingAccountEmail(input);

    expect(withOtherEnvironment).toEqual(baseline);
    expect(withOtherEnvironment.html).not.toContain("other.example");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
