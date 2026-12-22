'use client';

import { Suspense, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, Loader2, Shield, Sparkles } from 'lucide-react';
import { AuthShell } from '@/components/AuthShell';
import { LoadingPage } from '@/components/LoadingPage';
import {
  AuthApiError,
  fetchCurrentHost,
  loginDemoAdmin,
  loginDemoHost,
  loginHost,
  sanitizeRedirectPath,
} from '@/lib/auth';

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get('next');
  const nextPath = sanitizeRedirectPath(rawNext, '/dashboard');

  const [checkingSession, setCheckingSession] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoAdminLoading, setDemoAdminLoading] = useState(false);
  const [demoAvailable, setDemoAvailable] = useState(true);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchCurrentHost().then((current) => {
      if (!active) return;
      if (current) {
        const destination =
          !rawNext && current.role === 'admin' ? '/admin' : nextPath;
        router.replace(destination);
        return;
      }
      setCheckingSession(false);
    });
    return () => {
      active = false;
    };
  }, [nextPath, rawNext, router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      await loginHost({ email, password });
      router.replace(nextPath);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to sign in. Please check your credentials.'
      );
      setSubmitting(false);
    }
  }

  async function handleDemoLogin() {
    setError(null);
    setDemoLoading(true);

    try {
      await loginDemoHost();
      router.replace(nextPath);
    } catch (err) {
      if (err instanceof AuthApiError && err.status === 404) {
        setDemoAvailable(false);
        setError('Demo couple login is only available in local development.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not sign in as demo couple.');
      }
      setDemoLoading(false);
    }
  }

  async function handleDemoAdminLogin() {
    setError(null);
    setDemoAdminLoading(true);

    try {
      await loginDemoAdmin();
      router.replace(nextPath);
    } catch (err) {
      if (err instanceof AuthApiError && err.status === 404) {
        setDemoAvailable(false);
        setError('Demo admin login is only available in local development.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not sign in as demo admin.');
      }
      setDemoAdminLoading(false);
    }
  }

  if (checkingSession) {
    return <LoadingPage label="Checking session…" />;
  }

  const busy = submitting || demoLoading || demoAdminLoading;

  return (
    <AuthShell>
      <div>
        <h2 className="font-serif-display text-3xl font-semibold text-[#1f1c1a]">
          Welcome back
        </h2>
        <p className="mt-1.5 text-sm text-[#665e57]">
          Sign in to manage your wedding galleries.
        </p>

        {demoAvailable && (
          <div className="mt-6 space-y-2.5">
            {nextPath.startsWith('/admin') && (
              <button
                type="button"
                onClick={handleDemoAdminLogin}
                disabled={busy}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[#dfd5c8] bg-[#1f1c1a] px-4 text-sm font-medium text-[#faf8f5] transition hover:bg-[#332e2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
              >
                {demoAdminLoading ? (
                  <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
                ) : (
                  <Shield className="h-4 w-4 text-[#e6a48e]" aria-hidden="true" />
                )}
                {demoAdminLoading ? 'Opening admin console…' : 'Sign in as Demo Platform Admin'}
              </button>
            )}

            <button
              type="button"
              onClick={handleDemoLogin}
              disabled={busy}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[#dfd5c8] bg-[#faf8f5] px-4 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#f3ede4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
            >
              {demoLoading ? (
                <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-4 w-4 text-[#b86b52]" aria-hidden="true" />
              )}
              {demoLoading ? 'Opening demo dashboard…' : 'Try Demo Couple (Maya & Liam)'}
            </button>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-[#e9e2d8]" />
              <span className="text-xs text-[#665e57]">or continue with email</span>
              <div className="h-px flex-1 bg-[#e9e2d8]" />
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className={demoAvailable ? 'space-y-4' : 'mt-6 space-y-4'}>
          <div>
            <label htmlFor="login-email" className="mb-1.5 block text-sm font-medium text-[#1f1c1a]">
              Email address
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="username"
              spellCheck={false}
              enterKeyHint="next"
              required
              placeholder="couple@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#e3dacd] bg-[#faf8f5] px-4 py-2.5 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus:bg-white focus:ring-2 focus:ring-[#b86b52]/20 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#b86b52]"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-[#1f1c1a]"
              >
                Password
              </label>
              <button
                type="button"
                onClick={() => setShowForgotHelp((prev) => !prev)}
                aria-expanded={showForgotHelp}
                aria-controls="forgot-password-note"
                className="text-xs font-medium text-[#9e533b] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                enterKeyHint="done"
                required
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-[#e3dacd] bg-[#faf8f5] py-2.5 pr-12 pl-4 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus:bg-white focus:ring-2 focus:ring-[#b86b52]/20 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#b86b52]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute top-0 right-0 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-r-xl text-[#665e57] transition hover:text-[#1f1c1a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {showForgotHelp && (
              <p
                id="forgot-password-note"
                className="mt-2 rounded-xl border border-[#e9e2d8] bg-[#faf8f5] px-3.5 py-2.5 text-xs leading-relaxed text-[#665e57]"
              >
                Need a reset? Contact your WedSnap gallery admin or support team, or use the
                Demo Couple sign-in above in local development.
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#b86b52] px-5 text-sm font-semibold text-white transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
          >
            {submitting && (
              <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
            )}
            {submitting ? 'Signing in…' : 'Sign In'}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-[#665e57]">
          New to WedSnap?{' '}
          <Link
            href="/register"
            className="font-medium text-[#9e533b] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
          >
            Create a couple account
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoadingPage label="Preparing sign in…" />}>
      <LoginFormContent />
    </Suspense>
  );
}
