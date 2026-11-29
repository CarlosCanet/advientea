// @vitest-environment node
import { describe, expect, it } from "vitest";

import { toSignInNotice } from "@/lib/sign-in-notice";

const EMAIL_VERIFIED = { text: "Email confirmado. Ya puedes iniciar sesión.", tone: "success" };
const EMAIL_LINK_FAILED = {
  text: "El enlace para confirmar el email no es válido o ha caducado. Inicia sesión y te enviaremos otro.",
  tone: "error",
};
const PASSWORD_RESET = { text: "Contraseña cambiada. Inicia sesión con la nueva.", tone: "success" };

type Params = Record<string, string | string[] | undefined>;

describe("toSignInNotice", () => {
  it("confirms the email after a verification link that worked", () => {
    expect(toSignInNotice({ "email-verified": "ok" })).toEqual(EMAIL_VERIFIED);
  });

  it.each(["TOKEN_EXPIRED", "INVALID_TOKEN", "USER_NOT_FOUND", "ANYTHING_ELSE"])(
    "tells a verification link with error=%s did not work",
    (error) => {
      expect(toSignInNotice({ "email-verified": "ok", error })).toEqual(EMAIL_LINK_FAILED);
    },
  );

  it("tells the link did not work when the error comes as an array", () => {
    expect(toSignInNotice({ "email-verified": "ok", error: ["TOKEN_EXPIRED", "INVALID_TOKEN"] })).toEqual(
      EMAIL_LINK_FAILED,
    );
  });

  it("treats an error key without a value as no error", () => {
    expect(toSignInNotice({ "email-verified": "ok", error: undefined })).toEqual(EMAIL_VERIFIED);
  });

  it("confirms a password reset with today's text", () => {
    expect(toSignInNotice({ "password-reset": "ok" })).toEqual(PASSWORD_RESET);
  });

  it("lets email-verified win over password-reset", () => {
    expect(toSignInNotice({ "email-verified": "ok", "password-reset": "ok" })).toEqual(EMAIL_VERIFIED);
    expect(toSignInNotice({ "email-verified": "ok", error: "TOKEN_EXPIRED", "password-reset": "ok" })).toEqual(
      EMAIL_LINK_FAILED,
    );
  });

  it("uses the first value of an array", () => {
    expect(toSignInNotice({ "email-verified": ["ok", "no"] })).toEqual(EMAIL_VERIFIED);
    expect(toSignInNotice({ "password-reset": ["ok", "no"] })).toEqual(PASSWORD_RESET);
    expect(toSignInNotice({ "email-verified": ["no", "ok"] })).toBeUndefined();
    expect(toSignInNotice({ "password-reset": ["no", "ok"] })).toBeUndefined();
  });

  it("falls through to the password reset when email-verified is not ok", () => {
    expect(toSignInNotice({ "email-verified": "no", "password-reset": "ok" })).toEqual(PASSWORD_RESET);
  });

  it.each<[string, Params]>([
    ["no params", {}],
    ["an error alone", { error: "TOKEN_EXPIRED" }],
    ["email-verified with another value", { "email-verified": "yes" }],
    ["email-verified empty", { "email-verified": "" }],
    ["email-verified as an empty array", { "email-verified": [] }],
    ["email-verified undefined", { "email-verified": undefined }],
    ["password-reset with another value", { "password-reset": "done" }],
    ["password-reset with an error", { error: "x", "password-reset": "nope" }],
    ["unrelated params", { callbackURL: "/", token: "abc" }],
  ])("answers undefined for %s", (_label, params) => {
    expect(toSignInNotice(params)).toBeUndefined();
  });

  it("answers exactly text and tone", () => {
    const notice = toSignInNotice({ "email-verified": "ok" });

    expect(Object.keys(notice ?? {}).toSorted()).toEqual(["text", "tone"]);
  });
});
