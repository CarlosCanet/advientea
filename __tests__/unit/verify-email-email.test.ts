// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { toEmailVerificationEmail } from "@/lib/email-templates/verify-email";

// A JWT-looking token, dots, dashes and underscores included, followed by the encoded callbackURL.
const TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJlbWFpbCI6ImFuYUBleGFtcGxlLmNvbSJ9.c2ln-bmF0_dXJl";
const URL = `https://adviente.carlosca.net/api/auth/verify-email?token=${TOKEN}&callbackURL=%2Fsign-in%3Femail-verified%3Dok`;
const ESCAPED_URL = URL.replace("&", "&amp;");
const LOCAL_URL = `http://localhost:3700/api/auth/verify-email?token=${TOKEN}&callbackURL=%2Fsign-in%3Femail-verified%3Dok`;

const SUBJECT = "Confirma tu email en Advienté";
const PREVIEW = "Confirma tu email para entrar en Advienté. El enlace caduca en una hora.";
const THANKS = "Gracias por apuntarte a Advienté.";
const IF_YOU = "Si has sido tú, pulsa el botón para confirmar que este email es tuyo:";
const BUTTON = "Confirmar mi email";
const EXPIRY =
  "El enlace caduca en una hora. Si caduca, inicia sesión con tu email y tu contraseña y te enviaremos otro.";
const FALLBACK = "Si el botón no funciona, copia esta dirección en el navegador:";
const NOT_YOU =
  "¿No has sido tú? Alguien ha escrito tu email al registrarse. No pulses el botón: sin confirmar, esa cuenta no se puede usar.";
// The wording before the second review: an owner told to do nothing could still press the button.
const OLD_INTRO = "Gracias por apuntarte a Advienté. Pulsa el botón";
const OLD_NOT_YOU = "No tienes que hacer nada";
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

describe("toEmailVerificationEmail", () => {
  it("uses the exact subject, whatever the user", async () => {
    const forAna = await toEmailVerificationEmail({ url: URL, username: "Ana" });
    const forLuis = await toEmailVerificationEmail({ url: LOCAL_URL, username: "Luis" });

    expect(forAna.subject).toBe(SUBJECT);
    expect(forLuis.subject).toBe(SUBJECT);
  });

  it("answers html, subject and text only: the address is added by the caller", async () => {
    const email = await toEmailVerificationEmail({ url: URL, username: "Ana" });

    expect(Object.keys(email).toSorted()).toEqual(["html", "subject", "text"]);
  });

  describe("html", () => {
    it("is a full HTML document in Spanish, on the html and on the body", async () => {
      const { html } = await toEmailVerificationEmail({ url: URL, username: "Ana" });

      expect(html).toMatch(/<!DOCTYPE html/i);
      expect(html).toMatch(/<html[^>]*\slang="es"/);
      expect(html).toMatch(/<body[^>]*\slang="es"/);
      expect(html).not.toContain('lang="en"');
      expect(html).toMatch(/<\/html>\s*$/);
    });

    it("has the preview text", async () => {
      const { html } = await toEmailVerificationEmail({ url: URL, username: "Ana" });

      expect(toVisibleText(html)).toContain(PREVIEW);
    });

    it("greets the user by name", async () => {
      const { html } = await toEmailVerificationEmail({ url: URL, username: "Ana" });

      expect(toVisibleText(html)).toContain("¡Hola, Ana!");
    });

    it("escapes a username that contains markup", async () => {
      const { html } = await toEmailVerificationEmail({ url: URL, username: "<b>Ana</b>" });

      expect(html).not.toContain("<b>Ana</b>");
      expect(toVisibleText(html)).toContain("¡Hola, &lt;b&gt;Ana&lt;/b&gt;!");
    });

    it("says every line of the copy, in order", async () => {
      const { html } = await toEmailVerificationEmail({ url: URL, username: "Ana" });
      const visible = toVisibleText(html);

      const positions = ["¡Hola, Ana!", THANKS, NOT_YOU, IF_YOU, BUTTON, EXPIRY, FALLBACK, NO_REPLY].map((line) =>
        visible.indexOf(line),
      );
      for (const position of positions) {
        expect(position).toBeGreaterThanOrEqual(0);
      }
      expect(positions).toEqual(positions.toSorted((a, b) => a - b));
    });

    it("asks only the person who signed up to press the button, and tells anyone else not to", async () => {
      const { html } = await toEmailVerificationEmail({ url: URL, username: "Ana" });
      const visible = toVisibleText(html);

      expect(visible).toContain(IF_YOU);
      expect(visible).toContain(NOT_YOU);
      expect(visible.indexOf(NOT_YOU)).toBeLessThan(visible.indexOf(IF_YOU));
      expect(visible).not.toContain(OLD_INTRO);
      expect(visible).not.toContain(OLD_NOT_YOU);
    });

    it("links the button to the url", async () => {
      const { html } = await toEmailVerificationEmail({ url: URL, username: "Ana" });

      expect(toAnchors(html)).toContainEqual({ href: URL, text: BUTTON });
    });

    it("links the url itself as the fallback, showing it as text", async () => {
      const { html } = await toEmailVerificationEmail({ url: URL, username: "Ana" });

      const anchors = toAnchors(html).filter((anchor) => anchor.href === URL);
      expect(anchors.length).toBeGreaterThanOrEqual(2);
      expect(anchors.map((anchor) => anchor.text)).toContain(ESCAPED_URL);
    });

    it("escapes the ampersand of the url everywhere", async () => {
      const { html } = await toEmailVerificationEmail({ url: URL, username: "Ana" });

      expect(html).not.toContain(`${TOKEN}&callbackURL`);
      expect(html).toContain(`${TOKEN}&amp;callbackURL`);
    });

    it("puts the 'not you' line in the body, before the button and before any separator", async () => {
      const { html } = await toEmailVerificationEmail({ url: URL, username: "Ana" });
      const notYou = html.indexOf("¿No has sido tú?");
      const button = html.indexOf(BUTTON);
      const firstSeparator = html.search(/<hr[\s>/]/);

      expect(notYou).toBeGreaterThanOrEqual(0);
      expect(notYou).toBeLessThan(button);
      expect(firstSeparator).toBeGreaterThan(notYou);
    });

    it("puts the fallback with the url last in the card, after a separator below the expiry notice", async () => {
      const { html } = await toEmailVerificationEmail({ url: URL, username: "Ana" });
      const expiry = html.indexOf("El enlace caduca en una hora");
      const fallback = html.indexOf(FALLBACK);
      const separatorBetween = html.slice(expiry, fallback).search(/<hr[\s>/]/);

      expect(expiry).toBeGreaterThanOrEqual(0);
      expect(fallback).toBeGreaterThan(expiry);
      expect(separatorBetween).toBeGreaterThanOrEqual(0);
      // After the fallback come only its link and the footer.
      const visibleAfter = toVisibleText(html.slice(fallback + FALLBACK.length));
      expect(visibleAfter).toContain(ESCAPED_URL);
      expect(visibleAfter).not.toContain(BUTTON);
      expect(visibleAfter).not.toContain("¿No has sido tú?");
      expect(visibleAfter).not.toContain("El enlace caduca");
    });

    it("ends with the no-reply notice and then the name of the app", async () => {
      const { html } = await toEmailVerificationEmail({ url: URL, username: "Ana" });
      const visible = toVisibleText(html);

      const notice = visible.indexOf(NO_REPLY);
      expect(notice).toBeGreaterThanOrEqual(0);
      expect(visible.indexOf("Advienté", notice + NO_REPLY.length)).toBeGreaterThan(notice);
    });

    it("takes the logo from the origin of the url", async () => {
      const { html } = await toEmailVerificationEmail({ url: URL, username: "Ana" });

      expect(html).toMatch(/<img[^>]*\ssrc="https:\/\/adviente\.carlosca\.net\/LogoAdvientea\.png"/);
    });

    it("keeps the scheme and port of the url's origin for the logo", async () => {
      const { html } = await toEmailVerificationEmail({ url: LOCAL_URL, username: "Ana" });

      expect(html).toMatch(/<img[^>]*\ssrc="http:\/\/localhost:3700\/LogoAdvientea\.png"/);
      expect(html).not.toContain("adviente.carlosca.net");
    });
  });

  describe("text", () => {
    it("contains the raw url, unescaped", async () => {
      const { text } = await toEmailVerificationEmail({ url: URL, username: "Ana" });

      expect(text).toContain(URL);
      expect(text).not.toContain("&amp;");
    });

    it("greets without upper-casing the heading", async () => {
      const { text } = await toEmailVerificationEmail({ url: URL, username: "Ana" });

      expect(text).toContain("¡Hola, Ana!");
      expect(text).not.toContain("¡HOLA");
    });

    it("says the copy and the footer", async () => {
      const { text } = await toEmailVerificationEmail({ url: URL, username: "Ana" });
      const collapsed = toCollapsed(text);

      const positions = [THANKS, NOT_YOU, IF_YOU, EXPIRY, FALLBACK, NO_REPLY].map((line) => collapsed.indexOf(line));
      for (const position of positions) {
        expect(position).toBeGreaterThanOrEqual(0);
      }
      expect(positions).toEqual(positions.toSorted((a, b) => a - b));
      const notice = collapsed.indexOf(NO_REPLY);
      expect(collapsed.indexOf("Advienté", notice + NO_REPLY.length)).toBeGreaterThan(notice);
    });

    it("asks only the person who signed up to press the button, and tells anyone else not to", async () => {
      const { text } = await toEmailVerificationEmail({ url: URL, username: "Ana" });
      const collapsed = toCollapsed(text);

      expect(collapsed).toContain(IF_YOU);
      expect(collapsed).toContain(NOT_YOU);
      expect(collapsed).not.toContain(OLD_INTRO);
      expect(collapsed).not.toContain(OLD_NOT_YOU);
      expect(collapsed.indexOf(NOT_YOU)).toBeLessThan(collapsed.indexOf(IF_YOU));
    });

    it("contains no HTML tags", async () => {
      const { text } = await toEmailVerificationEmail({ url: URL, username: "Ana" });

      expect(text).not.toMatch(/<[a-zA-Z/]/);
    });

    it("keeps a username with markup as typed", async () => {
      const username = "<b>Ana</b>";
      const { text } = await toEmailVerificationEmail({ url: URL, username });

      expect(text).toContain(`Hola, ${username}`);
      expect(text.replaceAll(username, "")).not.toMatch(/<[a-zA-Z/]/);
    });
  });

  it("returns the same email for the same input", async () => {
    const input = { url: URL, username: "Ana" };

    expect(await toEmailVerificationEmail(input)).toEqual(await toEmailVerificationEmail(input));
  });

  it("does not depend on the environment or the network", async () => {
    const input = { url: URL, username: "Ana" };
    const baseline = await toEmailVerificationEmail(input);

    const fetchSpy = vi.fn(() => Promise.reject(new Error("network is not allowed")));
    vi.stubGlobal("fetch", fetchSpy);
    vi.stubEnv("BETTER_AUTH_URL", "https://other.example");
    vi.stubEnv("VERCEL_URL", "other.example");
    vi.stubEnv("VERCEL_ENV", "preview");

    const withOtherEnvironment = await toEmailVerificationEmail(input);

    expect(withOtherEnvironment).toEqual(baseline);
    expect(withOtherEnvironment.html).not.toContain("other.example");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
