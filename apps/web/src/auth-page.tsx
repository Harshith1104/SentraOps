import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, EyeOff, Github } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  email,
  loginSchema,
  password,
  registerSchema,
  type AuthPayload,
} from "../../../packages/shared/contracts.js";
import {
  api,
  apiError,
  sessionActions,
  useAppDispatch,
  useAppSelector,
  useRead,
  useWrite,
} from "./state.js";
import { Brand, Field, Problem, Submit } from "./ui.js";

export function AuthPage({ mode }: { mode: "login" | "signup" | "forgot" | "reset" }) {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const user = useAppSelector((state) => state.session.user);
  const [write, result] = useWrite();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [params] = useSearchParams();
  const github = useRead<{ enabled: boolean }>("/auth/github/availability", {
    skip: mode !== "login" && mode !== "signup",
  });
  const oauthError = params.get("github");
  const schemas = {
    login: loginSchema,
    signup: registerSchema,
    forgot: z.object({ email }),
    reset: z.object({ password }),
  };
  const { register, handleSubmit, formState } = useForm<{
    name?: string;
    email?: string;
    password?: string;
  }>({
    resolver: zodResolver(
      schemas[mode] as z.ZodType<
        { name?: string; email?: string; password?: string },
        { name?: string; email?: string; password?: string }
      >,
    ),
  });
  const titles = {
    login: "Sign in to SentraOps",
    signup: "Create your account",
    forgot: "Reset your password",
    reset: "Choose a new password",
  };
  if (user && (mode === "login" || mode === "signup")) return <Navigate to="/overview" replace />;
  async function submit(values: { name?: string; email?: string; password?: string }) {
    setError("");
    try {
      const url = {
        login: "/auth/login",
        signup: "/auth/register",
        forgot: "/auth/password/request",
        reset: "/auth/password/reset",
      }[mode];
      const token = new URLSearchParams(location.hash.slice(1)).get("token");
      const value = await write({
        url,
        method: "POST",
        body: mode === "reset" ? { ...values, token } : values,
      }).unwrap();
      if (mode === "forgot") setNotice("If an account exists, a reset link will arrive by email.");
      else if (mode === "reset") {
        dispatch(sessionActions.logout());
        navigate("/login", { replace: true });
      } else {
        dispatch(api.util.resetApiState());
        dispatch(sessionActions.session(value as AuthPayload));
        navigate("/overview");
      }
    } catch (error) {
      setError(apiError(error));
    }
  }
  return (
    <main className="auth-screen auth-layout">
      <Link to="/" aria-label="SentraOps home">
        <Brand />
      </Link>
      <div className="auth-aside">
        <Brand compact />
        <p>
          Detect.
          <br />
          Diagnose.
          <br />
          <strong>Resolve.</strong>
        </p>
        <span>Workspace access</span>
      </div>
      <section className="panel auth-panel">
        <h1>{titles[mode]}</h1>
        <form className="form" noValidate onSubmit={handleSubmit(submit)}>
          {mode === "signup" && (
            <Field label="Full name" hint={formState.errors.name?.message}>
              <input
                autoComplete="name"
                aria-invalid={Boolean(formState.errors.name)}
                {...register("name")}
              />
            </Field>
          )}
          {mode !== "reset" && (
            <Field label="Email" hint={formState.errors.email?.message}>
              <input
                type="email"
                autoComplete="email"
                aria-invalid={Boolean(formState.errors.email)}
                {...register("email")}
              />
            </Field>
          )}
          {mode !== "forgot" && (
            <div className="field">
              <label htmlFor="auth-password">Password</label>
              <div className="password-field">
                <input
                  id="auth-password"
                  type={passwordVisible ? "text" : "password"}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  aria-invalid={Boolean(formState.errors.password)}
                  aria-describedby={
                    mode !== "login" || formState.errors.password ? "password-hint" : undefined
                  }
                  {...register("password")}
                />
                <button
                  type="button"
                  className="icon-button"
                  aria-label={passwordVisible ? "Hide password" : "Show password"}
                  onClick={() => setPasswordVisible(!passwordVisible)}
                >
                  {passwordVisible ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              {(mode !== "login" || formState.errors.password) && (
                <small id="password-hint">
                  {formState.errors.password?.message ?? "At least 12 characters."}
                </small>
              )}
            </div>
          )}
          {(error || oauthError) && (
            <Problem
              message={
                error ||
                (oauthError === "existing"
                  ? "This email already has a SentraOps account. Sign in with its password."
                  : "GitHub sign-in did not complete. Try again.")
              }
            />
          )}
          {notice && (
            <p role="status" className="muted">
              {notice}
            </p>
          )}
          <Submit busy={result.isLoading}>
            {mode === "forgot"
              ? "Send reset link"
              : mode === "reset"
                ? "Set password"
                : mode === "signup"
                  ? "Create account"
                  : "Sign in"}
          </Submit>
        </form>
        {github.data?.enabled && (
          <div className="form-gap">
            <a className="button secondary" href="/api/v1/auth/github/start">
              <Github size={16} /> Continue with GitHub
            </a>
          </div>
        )}
        <div className="auth-links">
          {mode === "login" ? (
            <>
              <Link to="/signup">Create account</Link>
              <Link to="/forgot-password">Forgot password?</Link>
            </>
          ) : (
            <Link to="/login">Back to sign in</Link>
          )}
        </div>
      </section>
    </main>
  );
}
