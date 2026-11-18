"use client";

import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Loader2, LogOut } from "lucide-react";

import {
  AUTH_REQUIRED_EVENT,
  AuthRequestError,
  getAuthSession,
  loginWithPassword,
  logoutFromSession,
} from "@/lib/api";
import { shouldShowAuthLogout } from "@/lib/authLogoutVisibility";
import { ProjectAccessContext, ProjectAccessRouteGate } from "./ProjectAccess";
import { accessSessionKey, NO_PROJECT_ACCESS, PROJECT_ACCESS_EVENT, type AccountAccess } from "@/lib/projectAccess";
import { StorageWarning } from "./StorageWarning";
import { setDiagnosticIdentity, startDiagnosticListeners } from "@/lib/diagnostics";

type AuthState =
  | { status: "loading" }
  | { status: "anonymous" }
  | { status: "authenticated"; authEnabled: boolean; username: string | null; access: AccountAccess };

const AUTH_SYNC_CHANNEL = "gantt-auth-session";

type AuthLogoutControlProps = {
  loggingOut: boolean;
  username: string | null;
  onLogout: () => Promise<void>;
};

function AuthLogoutControl({
  loggingOut,
  username,
  onLogout,
}: AuthLogoutControlProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

  if (!shouldShowAuthLogout({ pathname, searchParams, basePath })) return null;

  return (
    <button
      type="button"
      onClick={onLogout}
      disabled={loggingOut}
      className="fixed bottom-4 right-4 z-[1500] inline-flex h-9 items-center gap-2 rounded-md border border-brand-gray bg-white px-3 text-xs font-semibold text-brand-black/70 shadow-md transition-colors hover:bg-surface-muted hover:text-brand-black disabled:cursor-wait disabled:opacity-60"
      aria-label="Выйти из аккаунта"
      title={username ? `Выйти: ${username}` : "Выйти"}
      data-testid="auth-logout"
    >
      {loggingOut
        ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        : <LogOut className="h-4 w-4" aria-hidden="true" />}
      Выйти
    </button>
  );
}

export default function AuthGate({ children }: Readonly<{ children: React.ReactNode }>) {
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const [authState, setAuthState] = useState<AuthState>({ status: "loading" });
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const authCheckEpoch = useRef(0);
  const authChannel = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    setDiagnosticIdentity(authState.status === "authenticated" && authState.username
      ? accessSessionKey(authState.username, authState.access) : null);
  }, [authState]);
  useEffect(() => startDiagnosticListeners(), []);

  const showAnonymous = useCallback(() => {
    authCheckEpoch.current += 1;
    setPassword("");
    setError(null);
    setAuthState({ status: "anonymous" });
  }, []);

  const requireLogin = useCallback(() => {
    const checkEpoch = ++authCheckEpoch.current;
    void getAuthSession()
      .then((session) => {
        if (checkEpoch !== authCheckEpoch.current) return;
        if (!session) {
          showAnonymous();
          return;
        }
        setError(null);
        const next = {
          status: "authenticated" as const,
          authEnabled: session.authEnabled,
          username: session.username,
          access: session.access ?? NO_PROJECT_ACCESS,
        };
        setAuthState(previous => previous.status === "authenticated" && accessSessionKey(previous.username, previous.access) === accessSessionKey(next.username, next.access) ? previous : next);
      })
      .catch(() => {
        if (checkEpoch !== authCheckEpoch.current) return;
        setPassword("");
        setError("Не удалось перепроверить вход. Попробуйте войти снова.");
        setAuthState({ status: "anonymous" });
      });
  }, [showAnonymous]);

  useEffect(() => {
    let cancelled = false;
    const checkEpoch = ++authCheckEpoch.current;
    void getAuthSession()
      .then((session) => {
        if (cancelled || checkEpoch !== authCheckEpoch.current) return;
        setAuthState(
          session
            ? {
                status: "authenticated",
                authEnabled: session.authEnabled,
                username: session.username,
                access: session.access ?? NO_PROJECT_ACCESS,
              }
            : { status: "anonymous" },
        );
      })
      .catch(() => {
        if (cancelled || checkEpoch !== authCheckEpoch.current) return;
        setError("Не удалось связаться с сервером. Попробуйте обновить страницу.");
        setAuthState({ status: "anonymous" });
      });
    window.addEventListener(AUTH_REQUIRED_EVENT, requireLogin);
    window.addEventListener(PROJECT_ACCESS_EVENT, requireLogin);
    return () => {
      cancelled = true;
      window.removeEventListener(AUTH_REQUIRED_EVENT, requireLogin);
      window.removeEventListener(PROJECT_ACCESS_EVENT, requireLogin);
    };
  }, [requireLogin]);

  useEffect(() => {
    if (authState.status !== "authenticated") return;
    const recheck = () => { if (document.visibilityState === "visible") requireLogin(); };
    const timer = window.setInterval(recheck, 15_000);
    window.addEventListener("focus", recheck);
    document.addEventListener("visibilitychange", recheck);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", recheck);
      document.removeEventListener("visibilitychange", recheck);
    };
  }, [authState.status, requireLogin]);

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return undefined;
    const channel = new BroadcastChannel(AUTH_SYNC_CHANNEL);
    authChannel.current = channel;
    channel.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (event.data === "logout") showAnonymous();
    });
    return () => {
      if (authChannel.current === channel) authChannel.current = null;
      channel.close();
    };
  }, [showAnonymous]);

  const submitLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting || !username.trim() || !password) return;
    setSubmitting(true);
    setError(null);
    try {
      const session = await loginWithPassword(username.trim(), password);
      authCheckEpoch.current += 1;
      setPassword("");
      setAuthState({
        status: "authenticated",
        authEnabled: session.authEnabled,
        username: session.username,
        access: session.access ?? NO_PROJECT_ACCESS,
      });
    } catch (loginError: unknown) {
      const message = loginError instanceof AuthRequestError
        ? loginError.message
        : "Не удалось выполнить вход.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const logout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setError(null);
    try {
      await logoutFromSession();
      showAnonymous();
      authChannel.current?.postMessage("logout");
    } catch (logoutError: unknown) {
      const message = logoutError instanceof AuthRequestError
        ? logoutError.message
        : "Не удалось завершить сессию.";
      setError(message);
    } finally {
      setLoggingOut(false);
    }
  };

  if (authState.status === "loading") {
    return (
      <main
        className="flex min-h-screen items-center justify-center bg-surface-muted"
        data-testid="auth-loading"
      >
        <div className="flex flex-col items-center gap-3 text-sm text-brand-black/60">
          <Image
            src={`${basePath}/logo-bb.png`}
            alt="Business Booster Logo"
            width={180}
            height={82}
            priority
            className="object-contain"
          />
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          Проверяю вход…
        </div>
      </main>
    );
  }

  if (authState.status === "anonymous") {
    return (
      <main
        className="bb-design-scope flex min-h-screen items-center justify-center bg-surface-muted px-4 py-10"
        data-testid="auth-login-screen"
      >
        <section className="w-full max-w-sm overflow-hidden rounded-lg border border-brand-gray bg-white shadow-lg shadow-black/5">
          <div className="border-b border-brand-gray bg-white px-7 py-6 text-center">
            <Image
              src={`${basePath}/logo-bb.png`}
              alt="Business Booster Logo"
              width={170}
              height={77}
              priority
              className="mx-auto object-contain"
            />
            <h1 className="mt-4 text-xl font-semibold text-brand-black">Вход в GanttBB</h1>
            <p className="mt-1 text-xs leading-5 text-brand-black/55">
              Введите данные рабочего аккаунта.
            </p>
          </div>
          <form className="space-y-4 px-7 py-6" onSubmit={submitLogin}>
            <label className="block text-xs font-semibold text-brand-black/70">
              Логин
              <input
                name="username"
                type="text"
                autoComplete="username"
                autoFocus
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                disabled={submitting}
                className="mt-1.5 h-10 w-full border px-3 text-sm text-brand-black disabled:opacity-60"
              />
            </label>
            <label className="block text-xs font-semibold text-brand-black/70">
              Пароль
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={submitting}
                className="mt-1.5 h-10 w-full border px-3 text-sm text-brand-black disabled:opacity-60"
              />
            </label>
            {error && (
              <div
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700"
                role="alert"
                data-testid="auth-error"
              >
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={submitting || !username.trim() || !password}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-brand-yellow px-4 text-sm font-semibold text-brand-black transition-colors hover:bg-brand-yellow/85 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Войти
            </button>
          </form>
        </section>
      </main>
    );
  }

  return (
    <>
      <ProjectAccessContext.Provider key={accessSessionKey(authState.username, authState.access)} value={authState}>
        {authState.access.kind === "full" ? children : <Suspense fallback={null}><ProjectAccessRouteGate>{children}</ProjectAccessRouteGate></Suspense>}
      </ProjectAccessContext.Provider>
      {authState.authEnabled && authState.username && <StorageWarning key={authState.username.toLowerCase()} principal={authState.username} />}
      {authState.authEnabled && error && (
        <div
          className="fixed bottom-16 right-4 z-[1500] max-w-xs rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 shadow-md"
          role="alert"
          data-testid="auth-error"
        >
          {error}
        </div>
      )}
      {authState.authEnabled && (
        <Suspense fallback={null}>
          <AuthLogoutControl
            loggingOut={loggingOut}
            username={authState.username}
            onLogout={logout}
          />
        </Suspense>
      )}
    </>
  );
}
