"use client";

import Form from "next/form";
import Link from "next/link";
import { useActionState, useState } from "react";
import { FaEye, FaEyeSlash, FaUser } from "react-icons/fa";
import { GiBrainLeak } from "react-icons/gi";
import { IoKeySharp } from "react-icons/io5";
import { MdEmail } from "react-icons/md";

import { signup } from "@/app/actions/authActions";
import { initialSignUpActionResponse } from "@/lib/types";

export default function SignUpForm() {
  const [state, action, isPending] = useActionState(signup, initialSignUpActionResponse);
  // Kept in state: React resets the form after the action, and the server never sends passwords back.
  const [password, setPassword] = useState("");
  const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState<boolean>(false);

  const passwordError =
    password && passwordConfirmation && password !== passwordConfirmation ? "Las contraseñas no coinciden." : "";

  return (
    <div className="card w-full max-w-xl bg-base-100 shadow-xl mt-20 mb-20">
      <Form action={action} className="card-body">
        <h2 className="card-title">Registro</h2>
        {/* Mounted from the start, so a screen reader announces each answer; the visible ones appear with it. */}
        <p aria-live="polite" className="sr-only">
          {state.message}
        </p>
        <div className="items-center mt-2">
          <label className="input input-bordered flex items-center gap-2 mb-2 w-full">
            <FaUser />
            <input
              className="grow"
              defaultValue={state?.inputs?.username}
              name="username"
              placeholder="Username"
              required
              type="text"
            />
          </label>
          {state?.errors?.properties?.username && (
            <p className="text-xs text-error font-bold -mt-2 mb-2">
              {state.errors.properties.username.errors.join(" ")}
            </p>
          )}

          <label className="input input-bordered flex items-center gap-2 mb-2 w-full">
            <MdEmail />
            <input
              autoComplete="username"
              className="grow"
              defaultValue={state?.inputs?.email}
              name="email"
              placeholder="Email"
              required
              type="email"
            />
          </label>
          {state?.errors?.properties?.email && (
            <p className="text-xs text-error font-bold -mt-2 mb-2">{state.errors.properties.email.errors.join(" ")}</p>
          )}

          <label className="input input-bordered flex items-center gap-2 mb-2 w-full">
            <IoKeySharp />
            <input
              autoComplete="new-password"
              className="grow"
              name="password"
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Introduce tu contraseña"
              required
              type={showPassword ? "text" : "password"}
              value={password}
            />
            <button className="cursor-pointer" onClick={() => setShowPassword(!showPassword)} type="button">
              {showPassword ? <FaEyeSlash /> : <FaEye />}
            </button>
          </label>
          {state?.errors?.properties?.password && (
            <p className="text-xs text-error font-bold -mt-2 mb-2">
              {state.errors.properties.password.errors.join(" ")}
            </p>
          )}

          <label className="input input-bordered flex items-center gap-2 mb-2 w-full">
            <IoKeySharp />
            <input
              autoComplete="new-password"
              className="grow"
              name="passwordConfirmation"
              onChange={(e) => setPasswordConfirmation(e.target.value)}
              placeholder="Confirma tu contraseña"
              required
              type={showPassword ? "text" : "password"}
              value={passwordConfirmation}
            />
          </label>
          {passwordError && <p className="text-xs text-error font-bold -mt-2 mb-2">{passwordError}</p>}
          {!passwordError && state.errors?.properties?.passwordConfirmation && (
            <p className="text-xs text-error font-bold -mt-2 mb-2">
              {state.errors.properties.passwordConfirmation.errors.join(" ")}
            </p>
          )}
        </div>
        <div className="card-actions justify-center mt-4">
          <button className="btn btn-primary w-full" disabled={isPending || !!passwordError} type="submit">
            {isPending ? <span className="loading loading-spinner"></span> : "Registrarme"}
          </button>
        </div>
        <p className="text-sm text-error">{state.errors?.errors.join(" ")}</p>
        <div className="divider"></div>
        <div className="flex gap-2 items-center justify-center">
          <GiBrainLeak />
          <Link className="link-neutral" href="/reset-password">
            {" "}
            He olvidado mi contraseña
          </Link>
        </div>
      </Form>
    </div>
  );
}
