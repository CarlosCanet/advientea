// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";

import { isPreviewAllowedRecipient, PREVIEW_ALLOWED_EMAIL_DOMAINS, sendEmail, toEmailDelivery } from "@/lib/email";

const { constructResend, send } = vi.hoisted(() => ({
  constructResend: vi.fn(),
  send: vi.fn(),
}));

vi.mock("resend", () => {
  class Resend {
    emails = { send };

    constructor(key?: string) {
      constructResend(key);
    }
  }
  return { default: Resend, Resend };
});

const FROM = "GerenTés de AdvienTé <gerente@adviente.carlosca.net>";
const FROM_EMAIL = "gerente@adviente.carlosca.net";
const FROM_NAME = "GerenTés de AdvienTé";
const API_KEY = "re_unit_test_key";
const SKIP_WARNING = "[sendEmail] skipped: recipient outside the preview allowlist";
const MAILPIT_NETWORK_ERROR = "Mailpit could not send the email: is it running? (pnpm docker:up)";
const DEFAULT_MAILPIT_URL = "http://127.0.0.1:8025/api/v1/send";

const message = {
  html: '<p>Restablece tu contraseña: <a href="https://adviente.test/reset-password/html-token-123">enlace</a></p>',
  subject: "Restablece tu contraseña subject-token-456",
  text: "Restablece tu contraseña: https://adviente.test/reset-password/text-token-789",
  to: "persona@example.com",
};

const allowedMessage = { ...message, to: "carlos@carlosca.net" };

const SECRET_FRAGMENTS = [
  message.html,
  message.text,
  message.subject,
  message.to,
  "persona@example.com",
  "html-token-123",
  "text-token-789",
  "subject-token-456",
];

const fetchMock = vi.fn<typeof fetch>();

function sentPayload() {
  return send.mock.calls[0][0];
}

function toMailpitOkResponse() {
  return new Response(JSON.stringify({ ID: "mailpit-message-id" }), {
    headers: { "Content-Type": "application/json" },
    status: 200,
  });
}

async function toFetchRequest(callIndex = 0) {
  const [input, init] = fetchMock.mock.calls[callIndex];
  const request = new Request(input, init);
  return {
    body: (await request.json()) as unknown,
    contentType: request.headers.get("content-type"),
    method: request.method,
    url: request.url,
  };
}

function toMailpitBody(to: string, replyTo?: string) {
  return {
    From: { Email: FROM_EMAIL, Name: FROM_NAME },
    HTML: message.html,
    ...(replyTo === undefined ? {} : { ReplyTo: [{ Email: replyTo }] }),
    Subject: message.subject,
    Text: message.text,
    To: [{ Email: to }],
  };
}

function expectNoSecretIn(text: string) {
  for (const fragment of SECRET_FRAGMENTS) {
    expect(text).not.toContain(fragment);
  }
}

describe("PREVIEW_ALLOWED_EMAIL_DOMAINS", () => {
  it("allows only carlosca.net", () => {
    expect(PREVIEW_ALLOWED_EMAIL_DOMAINS).toStrictEqual(["carlosca.net"]);
  });
});

describe("isPreviewAllowedRecipient", () => {
  it.each([
    "carlos@carlosca.net",
    "Carlos+124@CarlosCA.net",
    " carlos@carlosca.net ",
    "\tcarlos@carlosca.net\n",
    "CARLOS@CARLOSCA.NET",
    "carlos@CARLOSCA.NET",
    "first.last@carlosca.net",
    "a@carlosca.net",
    "pruebas-2026_x@carlosca.net",
  ])("allows %j", (address) => {
    expect(isPreviewAllowedRecipient(address)).toBe(true);
  });

  it.each([
    ["a subdomain", "carlos@sub.carlosca.net"],
    ["a deeper subdomain", "carlos@a.b.carlosca.net"],
    ["the domain as a prefix of another", "carlos@carlosca.net.evil.com"],
    ["a domain ending in the allowed one", "carlos@evilcarlosca.net"],
    ["a domain ending in the allowed one after a hyphen", "carlos@evil-carlosca.net"],
    ["another domain", "carlos@carlos.com"],
    ["another top-level domain", "carlos@carlosca.org"],
    ["the domain without its top-level domain", "carlos@carlosca"],
    ["a trailing dot", "carlos@carlosca.net."],
    ["a leading dot", "carlos@.carlosca.net"],
    ["a space inside the domain", "carlos@carlosca .net"],
    ["a Cyrillic lookalike letter", "carlos@carloscа.net"],
    ["no local part", "@carlosca.net"],
    ["no domain", "carlos@"],
    ["no at sign", "carlosca.net"],
    ["two at signs", "a@b@carlosca.net"],
    ["two at signs with the allowed domain first", "a@carlosca.net@evil.com"],
    ["a display name", "Carlos <carlos@carlosca.net>"],
    ["angle brackets", "<carlos@carlosca.net>"],
    ["a trailing angle bracket", "carlos@carlosca.net>"],
    ["a comma-separated list", "a@carlosca.net, b@evil.com"],
    ["a comma-separated list without spaces", "a@carlosca.net,b@evil.com"],
    ["a list whose allowed address comes last", "b@evil.com, a@carlosca.net"],
    ["a semicolon-separated list", "a@carlosca.net;b@evil.com"],
    ["a space-separated list", "a@carlosca.net b@evil.com"],
    ["a newline-separated list", "a@carlosca.net\nb@evil.com"],
    ["a quoted local part", '"carlos"@carlosca.net'],
    ["a quoted local part with an at sign", '"a@evil.com"@carlosca.net'],
    ["a space inside the local part", "car los@carlosca.net"],
    ["the empty string", ""],
    ["only whitespace", "   \t "],
  ])("refuses %s (%j)", (_case, address) => {
    expect(isPreviewAllowedRecipient(address)).toBe(false);
  });
});

describe("toEmailDelivery", () => {
  it.each(["persona@example.com", "carlos@carlosca.net", "Carlos <carlos@carlosca.net>", ""])(
    "sends through Resend in production to %j",
    (to) => {
      expect(toEmailDelivery("production", to)).toBe("resend");
    },
  );

  it.each(["carlos@carlosca.net", "Carlos+124@CarlosCA.net", " carlos@carlosca.net "])(
    "sends through Resend in a preview to the allowed %j",
    (to) => {
      expect(toEmailDelivery("preview", to)).toBe("resend");
    },
  );

  it.each([
    "persona@example.com",
    "carlos@sub.carlosca.net",
    "carlos@carlosca.net.evil.com",
    "Carlos <carlos@carlosca.net>",
    "a@carlosca.net, b@evil.com",
    "",
  ])("skips in a preview the not allowed %j", (to) => {
    expect(toEmailDelivery("preview", to)).toBe("skip");
  });

  it.each([
    undefined,
    "development",
    "",
    "Production",
    "PRODUCTION",
    "PREVIEW",
    "Preview",
    " production",
    "production ",
    " preview",
    "staging",
    "test",
  ])("sends to Mailpit when VERCEL_ENV is %j, whatever the recipient", (vercelEnv) => {
    expect(toEmailDelivery(vercelEnv, "persona@example.com")).toBe("mailpit");
    expect(toEmailDelivery(vercelEnv, "carlos@carlosca.net")).toBe("mailpit");
    expect(toEmailDelivery(vercelEnv, "")).toBe("mailpit");
  });
});

describe("sendEmail", () => {
  let consoleSpies: MockInstance[];

  beforeEach(() => {
    constructResend.mockReset();
    send.mockReset();
    send.mockResolvedValue({ data: { id: "email-id" }, error: null });
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => toMailpitOkResponse());
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("RESEND_API_KEY", API_KEY);
    vi.stubEnv("EMAIL_REPLY_TO", undefined);
    vi.stubEnv("MAILPIT_PORT", undefined);
    consoleSpies = (["error", "warn", "log", "info", "debug"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation(() => {}),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    for (const spy of consoleSpies) {
      spy.mockRestore();
    }
  });

  function expectNoConsoleOutput() {
    for (const spy of consoleSpies) {
      expect(spy).not.toHaveBeenCalled();
    }
  }

  function expectNoSecretLogged() {
    for (const spy of consoleSpies) {
      for (const call of spy.mock.calls) {
        expectNoSecretIn(call.map((argument) => String(argument)).join(" "));
        expectNoSecretIn(JSON.stringify(call) ?? "");
      }
    }
  }

  describe("module load", () => {
    it("imports without throwing and without creating a client when no env is set", async () => {
      vi.stubEnv("VERCEL_ENV", undefined);
      vi.stubEnv("RESEND_API_KEY", undefined);
      vi.stubEnv("EMAIL_REPLY_TO", undefined);
      vi.resetModules();

      const emailModule = await import("@/lib/email");

      expect(typeof emailModule.sendEmail).toBe("function");
      expect(constructResend).not.toHaveBeenCalled();
      expect(send).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("production", () => {
    describe("API key", () => {
      it("throws an Error naming RESEND_API_KEY and never calls Resend when the key is missing", async () => {
        vi.stubEnv("RESEND_API_KEY", undefined);

        const error = await sendEmail(message).catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toContain("RESEND_API_KEY");
        expect(constructResend).not.toHaveBeenCalled();
        expect(send).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
      });

      it("throws an Error naming RESEND_API_KEY and never calls Resend when the key is empty", async () => {
        vi.stubEnv("RESEND_API_KEY", "");

        const error = await sendEmail(message).catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toContain("RESEND_API_KEY");
        expect(constructResend).not.toHaveBeenCalled();
        expect(send).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
      });

      it("passes the key to the Resend constructor", async () => {
        await sendEmail(message);

        expect(constructResend).toHaveBeenCalledTimes(1);
        expect(constructResend).toHaveBeenCalledWith(API_KEY);
      });

      it("creates a client on every call with the key read at that moment", async () => {
        vi.stubEnv("RESEND_API_KEY", "re_first_key");
        await sendEmail(message);

        vi.stubEnv("RESEND_API_KEY", "re_second_key");
        await sendEmail(message);

        expect(constructResend).toHaveBeenCalledTimes(2);
        expect(constructResend).toHaveBeenNthCalledWith(1, "re_first_key");
        expect(constructResend).toHaveBeenNthCalledWith(2, "re_second_key");
        expect(send).toHaveBeenCalledTimes(2);
      });

      it("fails on a later call once the key is removed, without calling Resend again", async () => {
        await sendEmail(message);

        vi.stubEnv("RESEND_API_KEY", undefined);

        await expect(sendEmail(message)).rejects.toThrow("RESEND_API_KEY");
        expect(constructResend).toHaveBeenCalledTimes(1);
        expect(send).toHaveBeenCalledTimes(1);
      });
    });

    describe("payload", () => {
      it("sends exactly from, to, subject, html and text, with no replyTo when EMAIL_REPLY_TO is unset", async () => {
        await sendEmail(message);

        expect(send).toHaveBeenCalledTimes(1);
        expect(sentPayload()).toStrictEqual({
          from: FROM,
          html: message.html,
          subject: message.subject,
          text: message.text,
          to: message.to,
        });
        expect(sentPayload()).not.toHaveProperty("replyTo");
      });

      it("sends to any recipient, never to Mailpit", async () => {
        await sendEmail(message);

        expect(send).toHaveBeenCalledTimes(1);
        expect(sentPayload()).toHaveProperty("to", "persona@example.com");
        expect(fetchMock).not.toHaveBeenCalled();
      });

      it("ignores MAILPIT_PORT", async () => {
        vi.stubEnv("MAILPIT_PORT", "1025");

        await sendEmail(message);

        expect(send).toHaveBeenCalledTimes(1);
        expect(fetchMock).not.toHaveBeenCalled();
      });

      it("leaves replyTo out when EMAIL_REPLY_TO is empty", async () => {
        vi.stubEnv("EMAIL_REPLY_TO", "");

        await sendEmail(message);

        expect(sentPayload()).toStrictEqual({
          from: FROM,
          html: message.html,
          subject: message.subject,
          text: message.text,
          to: message.to,
        });
        expect(sentPayload()).not.toHaveProperty("replyTo");
      });

      it("leaves replyTo out when EMAIL_REPLY_TO is only whitespace", async () => {
        vi.stubEnv("EMAIL_REPLY_TO", "   \t ");

        await sendEmail(message);

        expect(sentPayload()).not.toHaveProperty("replyTo");
        expect(sentPayload()).toStrictEqual({
          from: FROM,
          html: message.html,
          subject: message.subject,
          text: message.text,
          to: message.to,
        });
      });

      it("adds the trimmed EMAIL_REPLY_TO as replyTo", async () => {
        vi.stubEnv("EMAIL_REPLY_TO", "  respuestas@example.com  ");

        await sendEmail(message);

        expect(send).toHaveBeenCalledTimes(1);
        expect(sentPayload()).toStrictEqual({
          from: FROM,
          html: message.html,
          replyTo: "respuestas@example.com",
          subject: message.subject,
          text: message.text,
          to: message.to,
        });
      });

      it("reads EMAIL_REPLY_TO on every call", async () => {
        vi.stubEnv("EMAIL_REPLY_TO", "primero@example.com");
        await sendEmail(message);

        vi.stubEnv("EMAIL_REPLY_TO", undefined);
        await sendEmail(message);

        vi.stubEnv("EMAIL_REPLY_TO", "segundo@example.com");
        await sendEmail(message);

        expect(send).toHaveBeenCalledTimes(3);
        expect(send.mock.calls[0][0]).toHaveProperty("replyTo", "primero@example.com");
        expect(send.mock.calls[1][0]).not.toHaveProperty("replyTo");
        expect(send.mock.calls[2][0]).toHaveProperty("replyTo", "segundo@example.com");
      });

      it("passes the message fields through unchanged", async () => {
        const unusual = {
          html: "  <div>\n  Té & café «ñ»  </div>\n",
          subject: "  Asunto con espacios  ",
          text: "\n  línea uno\n  línea dos  \n",
          to: "  Mayúsculas@Example.COM ",
        };

        await sendEmail(unusual);

        expect(sentPayload()).toStrictEqual({ from: FROM, ...unusual });
      });
    });

    describe("result", () => {
      it("resolves undefined when Resend answers without an error", async () => {
        await expect(sendEmail(message)).resolves.toBeUndefined();
        expectNoConsoleOutput();
      });

      it("rejects with an Error carrying Resend's error name and message when Resend answers with an error", async () => {
        send.mockResolvedValueOnce({
          data: null,
          error: { message: "The to field is invalid.", name: "validation_error", statusCode: 422 },
        });

        const error = await sendEmail(message).catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toContain("validation_error");
        expect((error as Error).message).toContain("The to field is invalid.");
      });

      it("never puts the html, text or subject in the error message", async () => {
        send.mockResolvedValueOnce({
          data: null,
          error: { message: "API key is invalid", name: "invalid_api_key", statusCode: 403 },
        });

        const error = await sendEmail(message).catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(Error);
        const errorMessage = (error as Error).message;
        expect(errorMessage).not.toContain(message.html);
        expect(errorMessage).not.toContain(message.text);
        expect(errorMessage).not.toContain(message.subject);
        expect(errorMessage).not.toContain("html-token-123");
        expect(errorMessage).not.toContain("text-token-789");
        expect(errorMessage).not.toContain("subject-token-456");
      });

      it("propagates a rejection from send", async () => {
        send.mockRejectedValueOnce(new Error("network down"));

        await expect(sendEmail(message)).rejects.toThrow("network down");
        expect(send).toHaveBeenCalledTimes(1);
      });
    });

    describe("logging", () => {
      it("writes nothing to the console on success, Resend errors, rejections or a missing key", async () => {
        await sendEmail(message);

        send.mockResolvedValueOnce({
          data: null,
          error: { message: "Too many requests", name: "rate_limit_exceeded", statusCode: 429 },
        });
        await sendEmail(message).catch(() => {});

        send.mockRejectedValueOnce(new Error("network down"));
        await sendEmail(message).catch(() => {});

        vi.stubEnv("RESEND_API_KEY", undefined);
        await sendEmail(message).catch(() => {});

        expectNoConsoleOutput();
      });
    });
  });

  describe("preview", () => {
    beforeEach(() => {
      vi.stubEnv("VERCEL_ENV", "preview");
    });

    describe("allowed recipient", () => {
      it("sends through Resend with the exact payload", async () => {
        await expect(sendEmail(allowedMessage)).resolves.toBeUndefined();

        expect(constructResend).toHaveBeenCalledTimes(1);
        expect(constructResend).toHaveBeenCalledWith(API_KEY);
        expect(send).toHaveBeenCalledTimes(1);
        expect(sentPayload()).toStrictEqual({
          from: FROM,
          html: allowedMessage.html,
          subject: allowedMessage.subject,
          text: allowedMessage.text,
          to: allowedMessage.to,
        });
        expect(fetchMock).not.toHaveBeenCalled();
        expectNoConsoleOutput();
      });

      it("passes an allowed recipient with case and whitespace through unchanged", async () => {
        const recipient = " Carlos+124@CarlosCA.net ";

        await sendEmail({ ...message, to: recipient });

        expect(send).toHaveBeenCalledTimes(1);
        expect(sentPayload()).toHaveProperty("to", recipient);
        expect(fetchMock).not.toHaveBeenCalled();
      });

      it("adds the trimmed EMAIL_REPLY_TO as replyTo", async () => {
        vi.stubEnv("EMAIL_REPLY_TO", "  respuestas@example.com  ");

        await sendEmail(allowedMessage);

        expect(sentPayload()).toHaveProperty("replyTo", "respuestas@example.com");
      });

      it("throws an Error naming RESEND_API_KEY when the key is missing", async () => {
        vi.stubEnv("RESEND_API_KEY", undefined);

        await expect(sendEmail(allowedMessage)).rejects.toThrow("RESEND_API_KEY");
        expect(constructResend).not.toHaveBeenCalled();
        expect(send).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
      });

      it("rejects when Resend answers with an error", async () => {
        send.mockResolvedValueOnce({
          data: null,
          error: { message: "The to field is invalid.", name: "validation_error", statusCode: 422 },
        });

        await expect(sendEmail(allowedMessage)).rejects.toThrow("validation_error");
      });
    });

    describe("recipient outside the allowlist", () => {
      it.each([
        "persona@example.com",
        "carlos@sub.carlosca.net",
        "carlos@carlosca.net.evil.com",
        "carlos@evilcarlosca.net",
        "Carlos <carlos@carlosca.net>",
        "a@carlosca.net, b@evil.com",
        "",
      ])("skips %j without Resend, fetch or an error", async (to) => {
        await expect(sendEmail({ ...message, to })).resolves.toBeUndefined();

        expect(constructResend).not.toHaveBeenCalled();
        expect(send).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
      });

      it("warns exactly once with the fixed text and logs nothing else", async () => {
        await sendEmail(message);

        const [errorSpy, warnSpy, logSpy, infoSpy, debugSpy] = consoleSpies;
        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(warnSpy).toHaveBeenCalledWith(SKIP_WARNING);
        expect(errorSpy).not.toHaveBeenCalled();
        expect(logSpy).not.toHaveBeenCalled();
        expect(infoSpy).not.toHaveBeenCalled();
        expect(debugSpy).not.toHaveBeenCalled();
      });

      it("never logs the address or the content", async () => {
        vi.stubEnv("EMAIL_REPLY_TO", "respuestas@example.com");

        await sendEmail(message);

        expectNoSecretLogged();
        for (const spy of consoleSpies) {
          for (const call of spy.mock.calls) {
            expect(JSON.stringify(call)).not.toContain("respuestas@example.com");
          }
        }
      });

      it("needs no Resend key", async () => {
        vi.stubEnv("RESEND_API_KEY", undefined);

        await expect(sendEmail(message)).resolves.toBeUndefined();

        expect(constructResend).not.toHaveBeenCalled();
        expect(send).not.toHaveBeenCalled();
        expect(fetchMock).not.toHaveBeenCalled();
      });

      it("never falls back to Mailpit, even with MAILPIT_PORT set", async () => {
        vi.stubEnv("MAILPIT_PORT", "1025");

        await sendEmail(message);

        expect(fetchMock).not.toHaveBeenCalled();
      });

      it("warns once per skipped email", async () => {
        await sendEmail(message);
        await sendEmail({ ...message, to: "otra@example.com" });

        const warnSpy = consoleSpies[1];
        expect(warnSpy).toHaveBeenCalledTimes(2);
        expect(warnSpy).toHaveBeenNthCalledWith(1, SKIP_WARNING);
        expect(warnSpy).toHaveBeenNthCalledWith(2, SKIP_WARNING);
      });
    });
  });

  describe("local (Mailpit)", () => {
    beforeEach(() => {
      vi.stubEnv("VERCEL_ENV", undefined);
    });

    it.each([undefined, "development", "", "Production", "PREVIEW", "staging"])(
      "posts once to Mailpit and never builds a Resend client when VERCEL_ENV is %j",
      async (vercelEnv) => {
        vi.stubEnv("VERCEL_ENV", vercelEnv);

        await expect(sendEmail(message)).resolves.toBeUndefined();

        expect(fetchMock).toHaveBeenCalledTimes(1);
        const request = await toFetchRequest();
        expect(request.url).toBe(DEFAULT_MAILPIT_URL);
        expect(request.method).toBe("POST");
        expect(constructResend).not.toHaveBeenCalled();
        expect(send).not.toHaveBeenCalled();
      },
    );

    it("posts to the Mailpit send endpoint with the JSON header and the exact body", async () => {
      await sendEmail(message);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const request = await toFetchRequest();
      expect(request.url).toBe(DEFAULT_MAILPIT_URL);
      expect(request.method).toBe("POST");
      expect(request.contentType).toBe("application/json");
      expect(request.body).toStrictEqual(toMailpitBody(message.to));
      expect(request.body).not.toHaveProperty("ReplyTo");
    });

    it("sends to Mailpit even for an address in the preview allowlist", async () => {
      await sendEmail(allowedMessage);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect((await toFetchRequest()).body).toStrictEqual(toMailpitBody(allowedMessage.to));
      expect(send).not.toHaveBeenCalled();
    });

    it("passes the recipient through unchanged", async () => {
      const recipient = "  Mayúsculas@Example.COM ";

      await sendEmail({ ...message, to: recipient });

      expect((await toFetchRequest()).body).toHaveProperty("To", [{ Email: recipient }]);
    });

    it("depends only on VERCEL_ENV, not on NODE_ENV", async () => {
      vi.stubEnv("NODE_ENV", "production");

      await sendEmail(message);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(constructResend).not.toHaveBeenCalled();
      expect(send).not.toHaveBeenCalled();
    });

    describe("Resend key", () => {
      it("never constructs a Resend client even when RESEND_API_KEY is set", async () => {
        vi.stubEnv("RESEND_API_KEY", API_KEY);

        await sendEmail(message);

        expect(constructResend).not.toHaveBeenCalled();
        expect(send).not.toHaveBeenCalled();
        expect(fetchMock).toHaveBeenCalledTimes(1);
      });

      it("works with RESEND_API_KEY unset", async () => {
        vi.stubEnv("RESEND_API_KEY", undefined);

        await expect(sendEmail(message)).resolves.toBeUndefined();

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(constructResend).not.toHaveBeenCalled();
      });

      it("works with RESEND_API_KEY empty", async () => {
        vi.stubEnv("RESEND_API_KEY", "");

        await expect(sendEmail(message)).resolves.toBeUndefined();

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(constructResend).not.toHaveBeenCalled();
      });
    });

    describe("port", () => {
      it.each([
        ["1025", "http://127.0.0.1:1025/api/v1/send"],
        ["8026", "http://127.0.0.1:8026/api/v1/send"],
        ["8025", DEFAULT_MAILPIT_URL],
        ["5472", "http://127.0.0.1:5472/api/v1/send"],
      ])("uses MAILPIT_PORT %j", async (port, url) => {
        vi.stubEnv("MAILPIT_PORT", port);

        await sendEmail(message);

        expect((await toFetchRequest()).url).toBe(url);
      });

      it.each([
        ["unset", undefined],
        ["empty", ""],
        ["whitespace", "   "],
        ["letters", "abc"],
        ["digits followed by letters", "1025abc"],
        ["a negative number", "-1"],
        ["a decimal number", "1025.5"],
        ["a hexadecimal number", "0x401"],
        ["a padded number", " 1025 "],
        ["a host and port", "localhost:1025"],
        ["full-width digits", "１０２５"],
      ])("falls back to 8025 when MAILPIT_PORT is %s", async (_case, port) => {
        vi.stubEnv("MAILPIT_PORT", port);

        await sendEmail(message);

        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect((await toFetchRequest()).url).toBe(DEFAULT_MAILPIT_URL);
      });

      it("reads MAILPIT_PORT on every call", async () => {
        vi.stubEnv("MAILPIT_PORT", "1025");
        await sendEmail(message);

        vi.stubEnv("MAILPIT_PORT", undefined);
        await sendEmail(message);

        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect((await toFetchRequest(0)).url).toBe("http://127.0.0.1:1025/api/v1/send");
        expect((await toFetchRequest(1)).url).toBe(DEFAULT_MAILPIT_URL);
      });
    });

    describe("reply-to", () => {
      it("adds the trimmed EMAIL_REPLY_TO as ReplyTo", async () => {
        vi.stubEnv("EMAIL_REPLY_TO", "  respuestas@example.com  ");

        await sendEmail(message);

        expect((await toFetchRequest()).body).toStrictEqual(toMailpitBody(message.to, "respuestas@example.com"));
      });

      it.each([
        ["empty", ""],
        ["only whitespace", "   \t "],
      ])("leaves ReplyTo out when EMAIL_REPLY_TO is %s", async (_case, replyTo) => {
        vi.stubEnv("EMAIL_REPLY_TO", replyTo);

        await sendEmail(message);

        const { body } = await toFetchRequest();
        expect(body).toStrictEqual(toMailpitBody(message.to));
        expect(body).not.toHaveProperty("ReplyTo");
      });

      it("reads EMAIL_REPLY_TO on every call", async () => {
        vi.stubEnv("EMAIL_REPLY_TO", "primero@example.com");
        await sendEmail(message);

        vi.stubEnv("EMAIL_REPLY_TO", undefined);
        await sendEmail(message);

        expect((await toFetchRequest(0)).body).toHaveProperty("ReplyTo", [{ Email: "primero@example.com" }]);
        expect((await toFetchRequest(1)).body).not.toHaveProperty("ReplyTo");
      });
    });

    describe("failures", () => {
      it.each([400, 404, 422, 500, 503])("rejects with the status when Mailpit answers %i", async (status) => {
        fetchMock.mockImplementationOnce(async () => new Response(`error for ${message.to}`, { status }));

        const error = await sendEmail(message).catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toBe(`Mailpit could not send the email: ${status}`);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(constructResend).not.toHaveBeenCalled();
      });

      it("rejects with the fixed message and the network error as cause when fetch fails", async () => {
        const networkError = new TypeError("fetch failed");
        fetchMock.mockRejectedValueOnce(networkError);

        const error = await sendEmail(message).catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toBe(MAILPIT_NETWORK_ERROR);
        expect((error as Error).cause).toBe(networkError);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(constructResend).not.toHaveBeenCalled();
        expect(send).not.toHaveBeenCalled();
      });

      it("keeps the address and the content out of both error messages", async () => {
        fetchMock.mockImplementationOnce(async () => new Response(null, { status: 500 }));
        const statusError = await sendEmail(message).catch((caught: unknown) => caught);

        fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
        const networkError = await sendEmail(message).catch((caught: unknown) => caught);

        expect(statusError).toBeInstanceOf(Error);
        expect(networkError).toBeInstanceOf(Error);
        expectNoSecretIn((statusError as Error).message);
        expectNoSecretIn((networkError as Error).message);
      });
    });

    describe("logging", () => {
      it("never logs the address or the content on success or failure", async () => {
        await sendEmail(message);

        fetchMock.mockImplementationOnce(async () => new Response(null, { status: 500 }));
        await sendEmail(message).catch(() => {});

        fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
        await sendEmail(message).catch(() => {});

        expectNoSecretLogged();
      });
    });
  });
});
