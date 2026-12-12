import { useState, type FormEvent } from 'react';
import { PasswordInput } from '@/components/auth/PasswordInput';
import {
  sendPasswordResetEmail,
  signInWithEmail,
  signUpWithEmail,
} from '@/services/authService';

interface AuthDialogProps {
  onClose: () => void;
}

type AuthMode = 'login' | 'signup' | 'forgot';

const headings: Record<AuthMode, { title: string; description: string }> = {
  login: {
    title: 'Welcome back',
    description: 'Sign in to continue to your workspace.',
  },
  signup: {
    title: 'Create your account',
    description: 'Sign up using your email address and password.',
  },
  forgot: {
    title: 'Reset your password',
    description: 'Enter your registered email address.',
  },
};

export function AuthDialog({ onClose }: AuthDialogProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode);
    setResetSent(false);
    setMessage('');
    setError('');
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || resetSent) return;

    setMessage('');
    setError('');

    if (mode === 'forgot' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }

    setLoading(true);

    try {
      if (mode === 'forgot') {
        await sendPasswordResetEmail(email);
        setResetSent(true);
        setMessage(
          'Password reset instructions have been sent to your email address. Please check your inbox.'
        );
      } else if (mode === 'signup') {
        await signUpWithEmail(email, password);
        setMessage(
          'Account created! Please check your email and click the confirmation link before logging in.'
        );
      } else {
        await signInWithEmail(email, password);
        onClose();
      }
    } catch (err) {
      const isRateLimit =
        typeof err === 'object' && err !== null && 'status' in err && err.status === 429;

      if (isRateLimit) {
        setError('Too many requests. Please wait a while before trying again.');
      } else {
        setError(
          err instanceof Error ? err.message : 'Authentication failed. Please try again.'
        );
      }
    } finally {
      setLoading(false);
    }
  }

  const submitLabel = {
    login: 'Sign In',
    signup: 'Create Account',
    forgot: resetSent ? 'Email Sent' : 'Send Reset Instructions',
  }[mode];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-title"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8"
      >
        <div className="mb-6">
          <p className="mb-2 text-sm font-semibold text-teal-600">
            BriefReady Account
          </p>
          <h2 id="auth-title" className="text-2xl font-bold text-[#101B35]">
            {headings[mode].title}
          </h2>
          <p className="mt-2 text-sm text-slate-500">
            {headings[mode].description}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="auth-email" className="mb-1.5 block text-sm font-medium text-slate-700">
              Email address
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (mode === 'forgot') {
                  setResetSent(false);
                  setMessage('');
                  setError('');
                }
              }}
              placeholder="you@example.com"
              className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
            />
          </div>

          {mode !== 'forgot' && (
            <div>
              <label htmlFor="auth-password" className="mb-1.5 block text-sm font-medium text-slate-700">
                Password
              </label>
              <PasswordInput
                key={mode}
                id="auth-password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={6}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
              />
              {mode === 'login' && (
                <div className="mt-2 text-right">
                  <button
                    type="button"
                    onClick={() => changeMode('forgot')}
                    disabled={loading}
                    className="text-sm font-semibold text-teal-700 hover:underline"
                  >
                    Forgot Password?
                  </button>
                </div>
              )}
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          )}

          {message && (
            <p role="status" className="rounded-lg bg-teal-50 p-3 text-sm text-teal-800">
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || resetSent}
            className="w-full rounded-lg bg-[#101B35] px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? 'Please wait...' : submitLabel}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          {mode === 'login' && "Don't have an account? "}
          {mode === 'signup' && 'Already have an account? '}
          <button
            type="button"
            disabled={loading}
            onClick={() => changeMode(mode === 'login' ? 'signup' : 'login')}
            className="font-semibold text-teal-700 hover:underline"
          >
            {mode === 'login' ? 'Sign Up' : mode === 'signup' ? 'Sign In' : 'Back to Sign In'}
          </button>
        </p>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full text-sm text-slate-500 hover:text-slate-800"
        >
          Cancel
        </button>
      </section>
    </div>
  );
}