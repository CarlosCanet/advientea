// @vitest-environment node
import { headers } from "next/headers";
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RateLimitError } from "@/lib/errors";
import {
  assertWithinRateLimit,
  getClientIP,
  getRateLimitRemaining,
  toRateLimitIP,
} from "@/lib/services/rate-limit-service";
import { MAX_RESENDS } from "@/lib/verification-resend";

const { consumeRateLimit, peekRateLimit } = vi.hoisted(() => ({ consumeRateLimit: vi.fn(), peekRateLimit: vi.fn() }));

vi.mock("@/lib/dal", () => ({ consumeRateLimit, peekRateLimit }));
vi.mock("@/lib/dal/dal-rate-limit", () => ({ consumeRateLimit, peekRateLimit }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));

const SECRET = "unit-test-secret";
const IP = "203.0.113.7";
const TOO_MANY = "Demasiados intentos. Espera unos minutos y vuelve a intentarlo.";
const TOO_MANY_HOUR = "Demasiados intentos. Vuelve a intentarlo dentro de una hora.";

function hmac(value: string, secret = SECRET) {
  return createHmac("sha256", secret).update(value).digest("hex");
}

function requestHeaders(values: Record<string, string>) {
  vi.mocked(headers).mockResolvedValue(new Headers(values) as Awaited<ReturnType<typeof headers>>);
}

/** Answers each consumed rule in order; a rule past the list is let through. */
function rulesAnswer(...answers: boolean[]) {
  for (const answer of answers) {
    consumeRateLimit.mockResolvedValueOnce(answer);
  }
}

describe("RateLimitError", () => {
  it("is an Error named RateLimitError with the Spanish message by default", () => {
    const error = new RateLimitError();

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("RateLimitError");
    expect(error.message).toBe(TOO_MANY);
  });

  it("keeps a custom message", () => {
    const error = new RateLimitError(TOO_MANY_HOUR);

    expect(error).toBeInstanceOf(RateLimitError);
    expect(error.name).toBe("RateLimitError");
    expect(error.message).toBe(TOO_MANY_HOUR);
  });
});

describe("getClientIP", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the x-real-ip header, trimmed", async () => {
    requestHeaders({ "x-real-ip": `  ${IP}  ` });

    expect(await getClientIP()).toBe(IP);
  });

  it("returns null when the header is missing", async () => {
    requestHeaders({});

    expect(await getClientIP()).toBeNull();
  });

  it("returns null when the header is blank", async () => {
    requestHeaders({ "x-real-ip": "   " });

    expect(await getClientIP()).toBeNull();
  });

  it("does not fall back to x-forwarded-for, which the client can write", async () => {
    requestHeaders({ "x-forwarded-for": "198.51.100.1" });

    expect(await getClientIP()).toBeNull();
  });
});

describe("toRateLimitIP", () => {
  it.each([["203.0.113.7"], ["10.0.0.1"], ["0.0.0.0"], ["255.255.255.255"]])("returns the IPv4 %s unchanged", (ip) => {
    expect(toRateLimitIP(ip)).toBe(ip);
  });

  it("trims an IPv4 address", () => {
    expect(toRateLimitIP(`  ${IP}\t`)).toBe(IP);
  });

  it.each([
    ["2001:DB8::1", "2001:0db8:0000:0000::/64"],
    ["2001:db8:abcd:12:1:2:3:4", "2001:0db8:abcd:0012::/64"],
    ["2001:db8:abcd:12::ffff", "2001:0db8:abcd:0012::/64"],
    ["2001:0DB8:ABCD:0012:0000:0000:0000:0001", "2001:0db8:abcd:0012::/64"],
    ["1:2:3:4:5:6:7:8", "0001:0002:0003:0004::/64"],
    ["::1", "0000:0000:0000:0000::/64"],
    ["::", "0000:0000:0000:0000::/64"],
    ["fe80::1", "fe80:0000:0000:0000::/64"],
    ["2001:db8:1::", "2001:0db8:0001:0000::/64"],
  ])("reduces the IPv6 %s to its /64, %s", (ip, expected) => {
    expect(toRateLimitIP(ip)).toBe(expected);
  });

  it("trims an IPv6 address before reducing it", () => {
    expect(toRateLimitIP("  2001:DB8::1 \n")).toBe("2001:0db8:0000:0000::/64");
  });

  it.each([
    ["fe80::1%eth0", "fe80:0000:0000:0000::/64"],
    ["fe80::abcd:1%en0", "fe80:0000:0000:0000::/64"],
    ["  fe80::1%25  ", "fe80:0000:0000:0000::/64"],
  ])("drops the zone index of %s before reducing it", (ip, expected) => {
    expect(toRateLimitIP(ip)).toBe(expected);
  });

  it.each([["::ffff:203.0.113.7"], ["::FFFF:cb00:7107"], ["0:0:0:0:0:ffff:203.0.113.7"], ["::ffff:CB00:7107"]])(
    "turns the IPv4-mapped %s into its dotted IPv4",
    (ip) => {
      expect(toRateLimitIP(ip)).toBe("203.0.113.7");
    },
  );

  it("turns a fully written IPv4-mapped address into its dotted IPv4", () => {
    expect(toRateLimitIP("0000:0000:0000:0000:0000:ffff:0a00:0001")).toBe("10.0.0.1");
  });

  it.each([
    ["64:ff9b::1.2.3.4", "0064:ff9b:0000:0000::/64"],
    ["::1.2.3.4", "0000:0000:0000:0000::/64"],
    ["::ffff:0:1.2.3.4", "0000:0000:0000:0000::/64"],
    ["2001:db8::ffff:1.2.3.4", "2001:0db8:0000:0000::/64"],
  ])("reads %s, with an embedded dotted IPv4 that is not IPv4-mapped, as IPv6: %s", (ip, expected) => {
    expect(toRateLimitIP(ip)).toBe(expected);
  });

  it("gives every address of one /64 the same subject, and another /64 a different one", () => {
    const first = toRateLimitIP("2001:db8:abcd:12:1:2:3:4");

    expect(toRateLimitIP("2001:db8:abcd:12:ffff:ffff:ffff:ffff")).toBe(first);
    expect(toRateLimitIP("2001:db8:abcd:13:1:2:3:4")).not.toBe(first);
  });

  it.each([["not-an-ip"], ["999.1.1.1"], ["1.2.3"], ["01.2.3.4"], ["2001:db8::g"], ["1:2:3:4:5:6:7:8:9"]])(
    "returns the invalid input %s unchanged",
    (ip) => {
      expect(toRateLimitIP(ip)).toBe(ip);
    },
  );

  it("returns an invalid input trimmed", () => {
    expect(toRateLimitIP("  unknown  ")).toBe("unknown");
  });

  it("returns the empty string for an empty or blank input", () => {
    expect(toRateLimitIP("")).toBe("");
    expect(toRateLimitIP("   ")).toBe("");
  });
});

describe("assertWithinRateLimit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // clearAllMocks keeps queued Once answers; a test that stops at the first refusal leaves some unconsumed.
    consumeRateLimit.mockReset();
    vi.stubEnv("BETTER_AUTH_SECRET", SECRET);
    consumeRateLimit.mockResolvedValue(true);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("signin", () => {
    it("consumes the ip rule (30 in 900 s) and then the email rule (5 in 900 s), with hashed keys", async () => {
      await assertWithinRateLimit("signin", { email: "ana@example.com", ip: IP });

      expect(consumeRateLimit).toHaveBeenCalledTimes(2);
      expect(consumeRateLimit).toHaveBeenNthCalledWith(1, `signin:ip:${hmac(IP)}`, 30, 900);
      expect(consumeRateLimit).toHaveBeenNthCalledWith(2, `signin:email:${hmac("ana@example.com")}`, 5, 900);
    });

    it("resolves when every rule lets the attempt through", async () => {
      await expect(assertWithinRateLimit("signin", { email: "ana@example.com", ip: IP })).resolves.toBeUndefined();
    });

    it("hashes the email trimmed and in lower case, so its spelling does not open a new count", async () => {
      await assertWithinRateLimit("signin", { email: "  Ana@Example.COM ", ip: IP });

      expect(consumeRateLimit).toHaveBeenCalledWith(`signin:email:${hmac("ana@example.com")}`, 5, 900);
    });

    it("hashes with BETTER_AUTH_SECRET, so the stored key is neither the email nor the ip", async () => {
      vi.stubEnv("BETTER_AUTH_SECRET", "another-secret");

      await assertWithinRateLimit("signin", { email: "ana@example.com", ip: IP });

      expect(consumeRateLimit).toHaveBeenNthCalledWith(1, `signin:ip:${hmac(IP, "another-secret")}`, 30, 900);
      expect(consumeRateLimit).toHaveBeenNthCalledWith(
        2,
        `signin:email:${hmac("ana@example.com", "another-secret")}`,
        5,
        900,
      );
      for (const [key] of consumeRateLimit.mock.calls) {
        expect(key).not.toContain(IP);
        expect(key).not.toContain("ana@example.com");
      }
    });

    it("throws RateLimitError when the ip rule is exceeded, and stops there without consuming the email rule", async () => {
      rulesAnswer(false, true);

      const attempt = assertWithinRateLimit("signin", { email: "ana@example.com", ip: IP });

      await expect(attempt).rejects.toBeInstanceOf(RateLimitError);
      await expect(attempt).rejects.toThrow(TOO_MANY);
      expect(consumeRateLimit).toHaveBeenCalledOnce();
      expect(consumeRateLimit).toHaveBeenCalledWith(`signin:ip:${hmac(IP)}`, 30, 900);
    });

    it("throws RateLimitError with the signin message when only the email rule is exceeded", async () => {
      rulesAnswer(true, false);

      const attempt = assertWithinRateLimit("signin", { email: "ana@example.com", ip: IP });

      await expect(attempt).rejects.toBeInstanceOf(RateLimitError);
      await expect(attempt).rejects.toThrow(TOO_MANY);
      expect(consumeRateLimit).toHaveBeenCalledTimes(2);
    });

    it("throws RateLimitError when both rules would refuse, consuming only the ip rule", async () => {
      rulesAnswer(false, false);

      await expect(assertWithinRateLimit("signin", { email: "ana@example.com", ip: IP })).rejects.toBeInstanceOf(
        RateLimitError,
      );
      expect(consumeRateLimit).toHaveBeenCalledOnce();
    });

    it("refuses on the email rule alone when there is no ip", async () => {
      rulesAnswer(false);

      await expect(assertWithinRateLimit("signin", { email: "ana@example.com", ip: null })).rejects.toThrow(TOO_MANY);
      expect(consumeRateLimit).toHaveBeenCalledOnce();
    });

    it("skips the ip rule when there is no ip", async () => {
      await assertWithinRateLimit("signin", { email: "ana@example.com", ip: null });

      expect(consumeRateLimit).toHaveBeenCalledOnce();
      expect(consumeRateLimit).toHaveBeenCalledWith(`signin:email:${hmac("ana@example.com")}`, 5, 900);
    });

    it("skips the email rule when the email is missing or blank", async () => {
      await assertWithinRateLimit("signin", { ip: IP });
      await assertWithinRateLimit("signin", { email: "   ", ip: IP });
      await assertWithinRateLimit("signin", { email: "", ip: IP });

      expect(consumeRateLimit).toHaveBeenCalledTimes(3);
      for (const call of consumeRateLimit.mock.calls) {
        expect(call).toEqual([`signin:ip:${hmac(IP)}`, 30, 900]);
      }
    });

    it("consumes nothing and resolves with neither an ip nor an email", async () => {
      await expect(assertWithinRateLimit("signin", { email: " ", ip: null })).resolves.toBeUndefined();

      expect(consumeRateLimit).not.toHaveBeenCalled();
    });
  });

  describe("signup", () => {
    it("consumes the ip rule (20 in 3600 s) and then the email rule (3 in 3600 s), with hashed keys", async () => {
      await assertWithinRateLimit("signup", { email: " Ana@Example.com", ip: IP });

      expect(consumeRateLimit).toHaveBeenCalledTimes(2);
      expect(consumeRateLimit).toHaveBeenNthCalledWith(1, `signup:ip:${hmac(IP)}`, 20, 3600);
      expect(consumeRateLimit).toHaveBeenNthCalledWith(2, `signup:email:${hmac("ana@example.com")}`, 3, 3600);
    });

    it("keeps the email out of the key", async () => {
      await assertWithinRateLimit("signup", { email: "ana@example.com", ip: IP });

      for (const [key] of consumeRateLimit.mock.calls) {
        expect(key).not.toContain("ana@example.com");
      }
    });

    it("throws RateLimitError with the one-hour message when the email rule is exceeded", async () => {
      rulesAnswer(true, false);

      const attempt = assertWithinRateLimit("signup", { email: "ana@example.com", ip: IP });

      await expect(attempt).rejects.toBeInstanceOf(RateLimitError);
      await expect(attempt).rejects.toThrow(TOO_MANY_HOUR);
      expect(consumeRateLimit).toHaveBeenCalledTimes(2);
    });

    it("throws RateLimitError with the one-hour message when the ip rule is exceeded, without consuming the email rule", async () => {
      rulesAnswer(false, true);

      const attempt = assertWithinRateLimit("signup", { email: "ana@example.com", ip: IP });

      await expect(attempt).rejects.toBeInstanceOf(RateLimitError);
      await expect(attempt).rejects.toThrow(TOO_MANY_HOUR);
      expect(consumeRateLimit).toHaveBeenCalledOnce();
      expect(consumeRateLimit).toHaveBeenCalledWith(`signup:ip:${hmac(IP)}`, 20, 3600);
    });

    it("still applies the email rule when there is no ip", async () => {
      await assertWithinRateLimit("signup", { email: "ana@example.com", ip: null });

      expect(consumeRateLimit).toHaveBeenCalledOnce();
      expect(consumeRateLimit).toHaveBeenCalledWith(`signup:email:${hmac("ana@example.com")}`, 3, 3600);
    });

    it("throws RateLimitError with the one-hour message when the ip rule is exceeded", async () => {
      rulesAnswer(false);

      const attempt = assertWithinRateLimit("signup", { ip: IP });

      await expect(attempt).rejects.toBeInstanceOf(RateLimitError);
      await expect(attempt).rejects.toThrow(TOO_MANY_HOUR);
    });

    it("consumes nothing and resolves when there is no ip", async () => {
      await expect(assertWithinRateLimit("signup", { ip: null })).resolves.toBeUndefined();

      expect(consumeRateLimit).not.toHaveBeenCalled();
    });
  });

  describe("passwordReset", () => {
    it("consumes the ip rule (10 in 3600 s) and then the email rule (3 in 3600 s)", async () => {
      await assertWithinRateLimit("passwordReset", { email: " Ana@Example.com", ip: IP });

      expect(consumeRateLimit).toHaveBeenCalledTimes(2);
      expect(consumeRateLimit).toHaveBeenNthCalledWith(1, `passwordReset:ip:${hmac(IP)}`, 10, 3600);
      expect(consumeRateLimit).toHaveBeenNthCalledWith(2, `passwordReset:email:${hmac("ana@example.com")}`, 3, 3600);
    });

    it("throws RateLimitError with the one-hour message when the email rule is exceeded", async () => {
      rulesAnswer(true, false);

      const attempt = assertWithinRateLimit("passwordReset", { email: "ana@example.com", ip: IP });

      await expect(attempt).rejects.toBeInstanceOf(RateLimitError);
      await expect(attempt).rejects.toThrow(TOO_MANY_HOUR);
      expect(consumeRateLimit).toHaveBeenCalledTimes(2);
    });

    it("throws RateLimitError with the one-hour message when the ip rule is exceeded, without consuming the email rule", async () => {
      rulesAnswer(false, true);

      const attempt = assertWithinRateLimit("passwordReset", { email: "ana@example.com", ip: IP });

      await expect(attempt).rejects.toBeInstanceOf(RateLimitError);
      await expect(attempt).rejects.toThrow(TOO_MANY_HOUR);
      expect(consumeRateLimit).toHaveBeenCalledOnce();
      expect(consumeRateLimit).toHaveBeenCalledWith(`passwordReset:ip:${hmac(IP)}`, 10, 3600);
    });
  });

  describe("verificationResend", () => {
    it("consumes the ip rule (10 in 3600 s) and then the email rule (3 in 3600 s), with hashed keys", async () => {
      await assertWithinRateLimit("verificationResend", { email: " Ana@Example.com", ip: IP });

      expect(consumeRateLimit).toHaveBeenCalledTimes(2);
      expect(consumeRateLimit).toHaveBeenNthCalledWith(1, `verificationResend:ip:${hmac(IP)}`, 10, 3600);
      expect(consumeRateLimit).toHaveBeenNthCalledWith(
        2,
        `verificationResend:email:${hmac("ana@example.com")}`,
        3,
        3600,
      );
    });

    it("allows per email exactly the resends the page allows", async () => {
      await assertWithinRateLimit("verificationResend", { email: "ana@example.com", ip: null });

      expect(MAX_RESENDS).toBe(3);
      expect(consumeRateLimit).toHaveBeenCalledWith(
        `verificationResend:email:${hmac("ana@example.com")}`,
        MAX_RESENDS,
        3600,
      );
    });

    it("resolves when every rule lets the attempt through", async () => {
      await expect(
        assertWithinRateLimit("verificationResend", { email: "ana@example.com", ip: IP }),
      ).resolves.toBeUndefined();
    });

    it("keeps the email and the ip out of the keys", async () => {
      await assertWithinRateLimit("verificationResend", { email: "ana@example.com", ip: IP });

      for (const [key] of consumeRateLimit.mock.calls) {
        expect(key).not.toContain("ana@example.com");
        expect(key).not.toContain(IP);
      }
    });

    it("throws RateLimitError with the one-hour message when the email rule is exceeded", async () => {
      rulesAnswer(true, false);

      const attempt = assertWithinRateLimit("verificationResend", { email: "ana@example.com", ip: IP });

      await expect(attempt).rejects.toBeInstanceOf(RateLimitError);
      await expect(attempt).rejects.toThrow(TOO_MANY_HOUR);
      expect(consumeRateLimit).toHaveBeenCalledTimes(2);
    });

    it("throws RateLimitError with the one-hour message when the ip rule is exceeded, without consuming the email rule", async () => {
      rulesAnswer(false, true);

      const attempt = assertWithinRateLimit("verificationResend", { email: "ana@example.com", ip: IP });

      await expect(attempt).rejects.toBeInstanceOf(RateLimitError);
      await expect(attempt).rejects.toThrow(TOO_MANY_HOUR);
      expect(consumeRateLimit).toHaveBeenCalledOnce();
      expect(consumeRateLimit).toHaveBeenCalledWith(`verificationResend:ip:${hmac(IP)}`, 10, 3600);
    });

    it("still applies the email rule when there is no ip", async () => {
      await assertWithinRateLimit("verificationResend", { email: "ana@example.com", ip: null });

      expect(consumeRateLimit).toHaveBeenCalledOnce();
      expect(consumeRateLimit).toHaveBeenCalledWith(`verificationResend:email:${hmac("ana@example.com")}`, 3, 3600);
    });

    it("never applies the user rule", async () => {
      await assertWithinRateLimit("verificationResend", { email: "ana@example.com", ip: IP, userId: "user-1" });

      expect(consumeRateLimit.mock.calls.map(([key]) => key)).toEqual([
        `verificationResend:ip:${hmac(IP)}`,
        `verificationResend:email:${hmac("ana@example.com")}`,
      ]);
    });

    it("counts apart from the other actions: the same email and ip get other keys", async () => {
      await assertWithinRateLimit("verificationResend", { email: "ana@example.com", ip: IP });
      await assertWithinRateLimit("signin", { email: "ana@example.com", ip: IP });
      await assertWithinRateLimit("passwordReset", { email: "ana@example.com", ip: IP });

      const keys = consumeRateLimit.mock.calls.map(([key]) => key as string);
      expect(new Set(keys).size).toBe(keys.length);
    });
  });

  describe("ip subject", () => {
    it("hashes the /64 of an IPv6 address, not the address itself", async () => {
      await assertWithinRateLimit("signin", { ip: "2001:db8:abcd:12:1:2:3:4" });

      expect(consumeRateLimit).toHaveBeenCalledOnce();
      expect(consumeRateLimit).toHaveBeenCalledWith(`signin:ip:${hmac("2001:0db8:abcd:0012::/64")}`, 30, 900);
    });

    it("gives two IPv6 addresses of the same /64 the same key", async () => {
      await assertWithinRateLimit("signup", { ip: "2001:db8:abcd:12:1:2:3:4" });
      await assertWithinRateLimit("signup", { ip: "2001:DB8:ABCD:12::ffff" });

      expect(consumeRateLimit).toHaveBeenCalledTimes(2);
      const [[first], [second]] = consumeRateLimit.mock.calls;
      expect(second).toBe(first);
    });

    it("gives IPv6 addresses of different /64 different keys", async () => {
      await assertWithinRateLimit("signup", { ip: "2001:db8:abcd:12::1" });
      await assertWithinRateLimit("signup", { ip: "2001:db8:abcd:13::1" });

      const [[first], [second]] = consumeRateLimit.mock.calls;
      expect(second).not.toBe(first);
    });

    it("gives an IPv4-mapped address the key of its IPv4", async () => {
      await assertWithinRateLimit("passwordReset", { ip: `::ffff:${IP}` });
      await assertWithinRateLimit("passwordReset", { ip: "::FFFF:cb00:7107" });
      await assertWithinRateLimit("passwordReset", { ip: IP });

      expect(consumeRateLimit).toHaveBeenCalledTimes(3);
      for (const call of consumeRateLimit.mock.calls) {
        expect(call).toEqual([`passwordReset:ip:${hmac(IP)}`, 10, 3600]);
      }
    });

    it("hashes the trimmed IPv4 address", async () => {
      await assertWithinRateLimit("signup", { ip: `  ${IP} ` });

      expect(consumeRateLimit).toHaveBeenCalledWith(`signup:ip:${hmac(IP)}`, 20, 3600);
    });

    it("hashes an address without its zone index", async () => {
      await assertWithinRateLimit("signup", { ip: "fe80::1%eth0" });

      expect(consumeRateLimit).toHaveBeenCalledWith(`signup:ip:${hmac("fe80:0000:0000:0000::/64")}`, 20, 3600);
    });

    it("still counts an ip it cannot parse, under its trimmed value", async () => {
      await assertWithinRateLimit("signup", { ip: " unknown " });

      expect(consumeRateLimit).toHaveBeenCalledOnce();
      expect(consumeRateLimit).toHaveBeenCalledWith(`signup:ip:${hmac("unknown")}`, 20, 3600);
    });

    it("keeps the IPv6 address and its /64 out of the key", async () => {
      await assertWithinRateLimit("signup", { ip: "2001:db8:abcd:12::1" });

      const [[key]] = consumeRateLimit.mock.calls;
      expect(key).not.toContain("2001");
    });

    it("skips the ip rule when the ip is empty or blank", async () => {
      await assertWithinRateLimit("signup", { ip: "" });
      await assertWithinRateLimit("signup", { ip: "   " });
      await assertWithinRateLimit("signin", { email: "ana@example.com", ip: "  " });

      expect(consumeRateLimit).toHaveBeenCalledOnce();
      expect(consumeRateLimit).toHaveBeenCalledWith(`signin:email:${hmac("ana@example.com")}`, 5, 900);
    });

    it("treats a subject without an ip like one whose ip is null", async () => {
      await expect(assertWithinRateLimit("signup", {})).resolves.toBeUndefined();
      await assertWithinRateLimit("signin", { email: "ana@example.com" });

      expect(consumeRateLimit).toHaveBeenCalledOnce();
      expect(consumeRateLimit).toHaveBeenCalledWith(`signin:email:${hmac("ana@example.com")}`, 5, 900);
    });
  });

  describe("changePassword", () => {
    it("consumes only the user rule (5 in 900 s), keyed by the hashed user id", async () => {
      await assertWithinRateLimit("changePassword", { userId: "user-1" });

      expect(consumeRateLimit).toHaveBeenCalledOnce();
      expect(consumeRateLimit).toHaveBeenCalledWith(`changePassword:user:${hmac("user-1")}`, 5, 900);
    });

    it("resolves when the user rule lets the attempt through", async () => {
      await expect(assertWithinRateLimit("changePassword", { userId: "user-1" })).resolves.toBeUndefined();
    });

    it("hashes the user id trimmed", async () => {
      await assertWithinRateLimit("changePassword", { userId: "  user-1 " });

      expect(consumeRateLimit).toHaveBeenCalledWith(`changePassword:user:${hmac("user-1")}`, 5, 900);
    });

    it("keeps the user id out of the key", async () => {
      await assertWithinRateLimit("changePassword", { userId: "user-1" });

      const [[key]] = consumeRateLimit.mock.calls;
      expect(key).not.toContain("user-1");
    });

    it("ignores the ip and the email, which have no rule for this action", async () => {
      await assertWithinRateLimit("changePassword", { email: "ana@example.com", ip: IP, userId: "user-1" });

      expect(consumeRateLimit).toHaveBeenCalledOnce();
      expect(consumeRateLimit).toHaveBeenCalledWith(`changePassword:user:${hmac("user-1")}`, 5, 900);
    });

    it("throws RateLimitError with the default message when the user rule is exceeded", async () => {
      rulesAnswer(false);

      const attempt = assertWithinRateLimit("changePassword", { userId: "user-1" });

      await expect(attempt).rejects.toBeInstanceOf(RateLimitError);
      await expect(attempt).rejects.toThrow(TOO_MANY);
    });

    it("consumes nothing and resolves when the user id is missing or blank", async () => {
      await expect(assertWithinRateLimit("changePassword", {})).resolves.toBeUndefined();
      await expect(assertWithinRateLimit("changePassword", { userId: "" })).resolves.toBeUndefined();
      await expect(assertWithinRateLimit("changePassword", { ip: IP, userId: "   " })).resolves.toBeUndefined();

      expect(consumeRateLimit).not.toHaveBeenCalled();
    });

    it("gives different users different keys", async () => {
      await assertWithinRateLimit("changePassword", { userId: "user-1" });
      await assertWithinRateLimit("changePassword", { userId: "user-2" });

      const [[first], [second]] = consumeRateLimit.mock.calls;
      expect(second).not.toBe(first);
    });
  });

  describe("rules of other actions", () => {
    it("never applies the user rule to signin, signup or passwordReset, and consumes ip before email", async () => {
      await assertWithinRateLimit("signin", { email: "ana@example.com", ip: IP, userId: "user-1" });
      await assertWithinRateLimit("signup", { ip: IP, userId: "user-1" });
      await assertWithinRateLimit("passwordReset", { email: "ana@example.com", ip: IP, userId: "user-1" });

      expect(consumeRateLimit.mock.calls.map(([key]) => key)).toEqual([
        `signin:ip:${hmac(IP)}`,
        `signin:email:${hmac("ana@example.com")}`,
        `signup:ip:${hmac(IP)}`,
        `passwordReset:ip:${hmac(IP)}`,
        `passwordReset:email:${hmac("ana@example.com")}`,
      ]);
    });

    it("consumes nothing for signin with only a user id", async () => {
      await expect(assertWithinRateLimit("signin", { userId: "user-1" })).resolves.toBeUndefined();

      expect(consumeRateLimit).not.toHaveBeenCalled();
    });
  });

  describe("without BETTER_AUTH_SECRET", () => {
    it("fails closed with a plain Error and consumes nothing", async () => {
      vi.stubEnv("BETTER_AUTH_SECRET", undefined);

      const attempt = assertWithinRateLimit("signin", { email: "ana@example.com", ip: IP });

      await expect(attempt).rejects.toBeInstanceOf(Error);
      await expect(attempt).rejects.not.toBeInstanceOf(RateLimitError);
      expect(consumeRateLimit).not.toHaveBeenCalled();
    });

    it("treats an empty secret as unset: plain Error, nothing consumed", async () => {
      vi.stubEnv("BETTER_AUTH_SECRET", "");

      const attempt = assertWithinRateLimit("signin", { email: "ana@example.com", ip: IP });

      await expect(attempt).rejects.toBeInstanceOf(Error);
      await expect(attempt).rejects.not.toBeInstanceOf(RateLimitError);
      expect(consumeRateLimit).not.toHaveBeenCalled();
    });

    it("fails closed for changePassword too, consuming nothing", async () => {
      vi.stubEnv("BETTER_AUTH_SECRET", undefined);

      const attempt = assertWithinRateLimit("changePassword", { userId: "user-1" });

      await expect(attempt).rejects.toBeInstanceOf(Error);
      await expect(attempt).rejects.not.toBeInstanceOf(RateLimitError);
      expect(consumeRateLimit).not.toHaveBeenCalled();
    });

    it("reads the secret on every call, so removing it later fails closed too", async () => {
      await assertWithinRateLimit("signup", { ip: IP });
      expect(consumeRateLimit).toHaveBeenCalledOnce();
      vi.stubEnv("BETTER_AUTH_SECRET", undefined);

      await expect(assertWithinRateLimit("signup", { ip: IP })).rejects.not.toBeInstanceOf(RateLimitError);
      expect(consumeRateLimit).toHaveBeenCalledOnce();
    });
  });
});

describe("getRateLimitRemaining", () => {
  type Action = Parameters<typeof assertWithinRateLimit>[0];
  type Subject = Parameters<typeof assertWithinRateLimit>[1];

  const EMAIL = "ana@example.com";

  /** Each peeked key answers the count given for its rule ("ip", "email" or "user"); any other rule counts 0. */
  function countsPerRule(counts: Partial<Record<"email" | "ip" | "user", number>>) {
    peekRateLimit.mockImplementation(async (key: string) => {
      const rule = key.split(":")[1] as "email" | "ip" | "user";
      return counts[rule] ?? 0;
    });
  }

  function sortedPairs(pairs: Array<[unknown, unknown]>) {
    return pairs.map(([key, windowSeconds]) => `${String(key)} ${String(windowSeconds)}`).toSorted();
  }

  beforeEach(() => {
    vi.clearAllMocks();
    consumeRateLimit.mockReset();
    peekRateLimit.mockReset();
    vi.stubEnv("BETTER_AUTH_SECRET", SECRET);
    consumeRateLimit.mockResolvedValue(true);
    peekRateLimit.mockResolvedValue(0);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("reads exactly the keys and windows assertWithinRateLimit counts", () => {
    it.each<[string, Action, Subject]>([
      ["signin with an email and an ip", "signin", { email: EMAIL, ip: IP }],
      ["signin with an email to normalise", "signin", { email: "  Ana@Example.COM ", ip: IP }],
      ["signin without an ip", "signin", { email: EMAIL, ip: null }],
      ["signin with a blank email", "signin", { email: "   ", ip: IP }],
      ["signin with a user id, which has no rule", "signin", { email: EMAIL, ip: IP, userId: "user-1" }],
      ["signup with an email and an ip", "signup", { email: " Ana@Example.com", ip: IP }],
      ["signup with an ip only", "signup", { ip: IP }],
      ["signup with an email only", "signup", { email: EMAIL }],
      ["passwordReset with an email and an ip", "passwordReset", { email: EMAIL, ip: IP }],
      ["verificationResend with an email and an ip", "verificationResend", { email: " Ana@Example.com", ip: IP }],
      [
        "verificationResend with a user id, which has no rule",
        "verificationResend",
        { email: EMAIL, ip: IP, userId: "u" },
      ],
      ["an IPv6 address, grouped by its /64", "signup", { ip: "2001:db8:abcd:12:1:2:3:4" }],
      ["an IPv4-mapped address", "passwordReset", { email: EMAIL, ip: `::ffff:${IP}` }],
      ["an ip with a zone index", "signup", { ip: "fe80::1%eth0" }],
      ["an ip it cannot parse", "signup", { ip: " unknown " }],
      ["a blank ip", "signin", { email: EMAIL, ip: "  " }],
      ["changePassword with a user id to trim", "changePassword", { userId: "  user-1 " }],
      [
        "changePassword with an ip and an email, which have no rule",
        "changePassword",
        { email: EMAIL, ip: IP, userId: "user-1" },
      ],
    ])("for %s", async (_label, action, subject) => {
      await assertWithinRateLimit(action, subject);
      const consumed = consumeRateLimit.mock.calls.map(
        ([key, , windowSeconds]) => [key, windowSeconds] as [unknown, unknown],
      );

      await getRateLimitRemaining(action, subject);
      const peeked = peekRateLimit.mock.calls.map(([key, windowSeconds]) => [key, windowSeconds] as [unknown, unknown]);

      expect(consumed.length).toBeGreaterThan(0);
      expect(sortedPairs(peeked)).toEqual(sortedPairs(consumed));
      for (const call of peekRateLimit.mock.calls) {
        expect(call).toHaveLength(2);
      }
    });

    it("hashes the subjects with BETTER_AUTH_SECRET, keeping the email and the ip out of the keys", async () => {
      await getRateLimitRemaining("verificationResend", { email: " Ana@Example.com", ip: IP });

      expect(sortedPairs(peekRateLimit.mock.calls as Array<[unknown, unknown]>)).toEqual(
        sortedPairs([
          [`verificationResend:email:${hmac(EMAIL)}`, 3600],
          [`verificationResend:ip:${hmac(IP)}`, 3600],
        ]),
      );
      for (const [key] of peekRateLimit.mock.calls) {
        expect(key).not.toContain(EMAIL);
        expect(key).not.toContain(IP);
      }
    });

    it("reads the changePassword user rule with its own window", async () => {
      await getRateLimitRemaining("changePassword", { userId: "user-1" });

      expect(peekRateLimit.mock.calls).toEqual([[`changePassword:user:${hmac("user-1")}`, 900]]);
    });
  });

  describe("with nothing counted yet", () => {
    it.each<[string, Action, Subject, number]>([
      ["signin, the email rule (5) under the ip rule (30)", "signin", { email: EMAIL, ip: IP }, 5],
      ["signin with an ip only", "signin", { ip: IP }, 30],
      ["signup, the email rule (3) under the ip rule (20)", "signup", { email: EMAIL, ip: IP }, 3],
      ["signup with an ip only", "signup", { ip: IP }, 20],
      ["passwordReset with an ip only", "passwordReset", { ip: IP }, 10],
      [
        "verificationResend, the email rule under the ip rule",
        "verificationResend",
        { email: EMAIL, ip: IP },
        MAX_RESENDS,
      ],
      ["verificationResend with an ip only", "verificationResend", { ip: IP }, 10],
      ["changePassword", "changePassword", { userId: "user-1" }, 5],
    ])("answers the whole budget for %s", async (_label, action, subject, expected) => {
      await expect(getRateLimitRemaining(action, subject)).resolves.toBe(expected);
    });
  });

  describe("with attempts already counted", () => {
    it("answers each rule's max minus its count, and the smallest of them", async () => {
      countsPerRule({ email: 1, ip: 28 });

      await expect(getRateLimitRemaining("signin", { email: EMAIL, ip: IP })).resolves.toBe(2);
    });

    it("answers the email rule when it is the tighter one", async () => {
      countsPerRule({ email: 2, ip: 5 });

      await expect(getRateLimitRemaining("verificationResend", { email: EMAIL, ip: IP })).resolves.toBe(1);
    });

    it("answers 0 when a rule is used up, without throwing", async () => {
      countsPerRule({ email: 3, ip: 0 });

      await expect(getRateLimitRemaining("verificationResend", { email: EMAIL, ip: IP })).resolves.toBe(0);
    });

    it("never answers below 0, however far past its max a rule was counted", async () => {
      countsPerRule({ email: 9, ip: 50 });

      await expect(getRateLimitRemaining("signin", { email: EMAIL, ip: IP })).resolves.toBe(0);
    });

    it("floors each rule at 0 before taking the smallest", async () => {
      countsPerRule({ ip: 45 });

      await expect(getRateLimitRemaining("signup", { ip: IP })).resolves.toBe(0);
    });

    it("answers the user rule's remainder for changePassword", async () => {
      countsPerRule({ user: 4 });

      await expect(getRateLimitRemaining("changePassword", { userId: "user-1" })).resolves.toBe(1);
    });
  });

  describe("when no rule applies", () => {
    it.each<[string, Action, Subject]>([
      ["signin with neither an ip nor an email", "signin", { email: " ", ip: null }],
      ["signup without an ip or an email", "signup", {}],
      ["signin with only a user id", "signin", { userId: "user-1" }],
      ["changePassword without a user id", "changePassword", { ip: IP, userId: "   " }],
      ["verificationResend with a blank email and no ip", "verificationResend", { email: "", ip: "" }],
    ])("answers infinity and reads nothing, for %s", async (_label, action, subject) => {
      await expect(getRateLimitRemaining(action, subject)).resolves.toBe(Number.POSITIVE_INFINITY);
      expect(peekRateLimit).not.toHaveBeenCalled();
    });
  });

  describe("consumes nothing", () => {
    it("never consumes a rule, whatever the counts", async () => {
      await getRateLimitRemaining("signin", { email: EMAIL, ip: IP });
      countsPerRule({ email: 99, ip: 99 });
      await getRateLimitRemaining("verificationResend", { email: EMAIL, ip: IP });
      await getRateLimitRemaining("changePassword", { userId: "user-1" });

      expect(consumeRateLimit).not.toHaveBeenCalled();
    });

    it("answers the same however many times it is asked", async () => {
      countsPerRule({ email: 1 });

      const answers = [
        await getRateLimitRemaining("signup", { email: EMAIL, ip: IP }),
        await getRateLimitRemaining("signup", { email: EMAIL, ip: IP }),
        await getRateLimitRemaining("signup", { email: EMAIL, ip: IP }),
      ];

      expect(answers).toEqual([2, 2, 2]);
      expect(consumeRateLimit).not.toHaveBeenCalled();
    });
  });

  describe("without BETTER_AUTH_SECRET", () => {
    it.each([
      ["unset", undefined],
      ["empty", ""],
    ])("fails with a plain Error and reads nothing when the secret is %s", async (_label, secret) => {
      vi.stubEnv("BETTER_AUTH_SECRET", secret);

      const lookup = getRateLimitRemaining("verificationResend", { email: EMAIL, ip: IP });

      await expect(lookup).rejects.toBeInstanceOf(Error);
      await expect(lookup).rejects.not.toBeInstanceOf(RateLimitError);
      expect(peekRateLimit).not.toHaveBeenCalled();
      expect(consumeRateLimit).not.toHaveBeenCalled();
    });

    it("fails with the very error assertWithinRateLimit throws", async () => {
      vi.stubEnv("BETTER_AUTH_SECRET", undefined);

      const asserted = await assertWithinRateLimit("signin", { email: EMAIL, ip: IP }).then(
        () => undefined,
        (reason: unknown) => reason,
      );
      const looked = await getRateLimitRemaining("signin", { email: EMAIL, ip: IP }).then(
        () => undefined,
        (reason: unknown) => reason,
      );

      expect(asserted).toBeInstanceOf(Error);
      expect(looked).toBeInstanceOf(Error);
      expect((looked as Error).constructor).toBe((asserted as Error).constructor);
      expect((looked as Error).message).toBe((asserted as Error).message);
    });
  });
});
