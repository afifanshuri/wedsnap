'use client';

import { Suspense, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, Loader2, Sparkles } from 'lucide-react';
import { AuthShell } from '@/components/AuthShell';
import { LoadingPage } from '@/components/LoadingPage';
import {
  AuthApiError,
  fetchCurrentHost,
  loginDemoHost,
  registerHost,
  sanitizeRedirectPath,
} from '@/lib/auth';

function evaluatePasswordStrength(password: string): {
  level: 0 | 1 | 2 | 3;
  label: string;
  barColor: string;
  textColor: string;
} {
  if (!password) {
    return { level: 0, label: '', barColor: 'bg-[#e9e2d8]', textColor: 'text-[#665e57]' };
  }
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[a-zA-Z]/.test(password) && /\d/.test(password)) score += 1;
  if (password.length >= 12 || /[^a-zA-Z0-9]/.test(password)) score += 1;

  if (score <= 1) {
    return { level: 1, label: 'Weak', barColor: 'bg-[#b91c1c]', textColor: 'text-[#b91c1c]' };
  }
  if (score === 2) {
    return { level: 2, label: 'Good', barColor: 'bg-[#b86b52]', textColor: 'text-[#9e533b]' };
  }
  return { level: 3, label: 'Strong', barColor: 'bg-[#6c7c6b]', textColor: 'text-[#3f5240]' };
}

function RegisterFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get('next');
  const nextPath = sanitizeRedirectPath(rawNext, '/dashboard');

  const [checkingSession, setCheckingSession] = useState(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoAvailable, setDemoAvailable] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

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
      await registerHost({ name, email, password });
      router.replace(nextPath);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to create your account. Please try again.'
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

  if (checkingSession) {
    return <LoadingPage label="Checking session…" />;
  }

  const busy = submitting || demoLoading;

  return (
    <AuthShell>
      <div>
        <h2 className="font-serif-display text-3xl font-semibold text-[#1f1c1a]">
          Create your couple account
        </h2>
        <p className="mt-1.5 text-sm text-[#665e57]">
          Set up your live wedding gallery in under two minutes.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="reg-name" className="mb-1.5 block text-sm font-medium text-[#1f1c1a]">
              Couple name or full name
            </label>
            <input
              id="reg-name"
              name="name"
              type="text"
              autoComplete="name"
              enterKeyHint="next"
              required
              minLength={2}
              placeholder="e.g. Sofia & Daniel"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#e3dacd] bg-[#faf8f5] px-4 py-2.5 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus:bg-white focus:ring-2 focus:ring-[#b86b52]/20 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#b86b52]"
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="mb-1.5 block text-sm font-medium text-[#1f1c1a]">
              Email address
            </label>
            <input
              id="reg-email"
              name="email"
              type="email"
              autoComplete="email"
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
            <label
              htmlFor="reg-password"
              className="mb-1.5 block text-sm font-medium text-[#1f1c1a]"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="reg-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                enterKeyHint="done"
                required
                minLength={8}
                placeholder="••••••••"
                aria-describedby="reg-password-hint"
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

            <div id="reg-password-hint" className="mt-2 space-y-1.5">
              {strength.level > 0 && (
                <div className="flex items-center gap-2">
                  <div className="grid flex-1 grid-cols-3 gap-1.5" aria-hidden="true">
                    {[1, 2, 3].map((segment) => (
                      <span
                        key={segment}
                        className={`h-1.5 rounded-full transition-colors ${
                          strength.level >= segment ? strength.barColor : 'bg-[#e9e2d8]'
                        }`}
                      />
                    ))}
                  </div>
                  <span className={`text-xs font-medium ${strength.textColor}`}>
                    {strength.label}
                  </span>
                </div>
              )}
              <p className="text-xs text-[#665e57]">
                Use at least 8 characters with letters and numbers.
              </p>
            </div>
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
            {submitting ? 'Creating account…' : 'Create Couple Account'}
          </button>
        </form>

        {demoAvailable && (
          <div className="mt-6">
            <div className="mb-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-[#e9e2d8]" />
              <span className="text-xs text-[#665e57]">or try demo</span>
              <div className="h-px flex-1 bg-[#e9e2d8]" />
            </div>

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
          </div>
        )}

        <p className="mt-5 text-center text-sm text-[#665e57]">
          Already have an account?{' '}
          <Link
            href="/login"
            className="font-medium text-[#9e533b] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
          >
            Sign in
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<LoadingPage label="Preparing registration…" />}>
      <RegisterFormContent />
    </Suspense>
  );
}
