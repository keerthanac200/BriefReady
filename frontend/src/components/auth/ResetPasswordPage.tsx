import { useEffect, useState, type FormEvent } from 'react';
import { supabase } from '@/lib/supabase';
import { PasswordInput } from '@/components/auth/PasswordInput';
import { signOutUser, updatePassword } from '@/services/authService';

type Status = 'checking' | 'ready' | 'invalid' | 'success';

export function ResetPasswordPage() {
  const [status, setStatus] = useState<Status>('checking');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (event === 'PASSWORD_RECOVERY' && session) {
          setStatus('ready');
        }
      }
    );

    const timeout = window.setTimeout(() => {
      setStatus((current) =>
        current === 'checking' ? 'invalid' : current
      );
    }, 10000);

    return () => {
      window.clearTimeout(timeout);
      subscription.unsubscribe();
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loading) return;

    setError('');

    if (password.length < 6) {
      setError('Your password must be at least 6 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }

    setLoading(true);

    try {
      await updatePassword(password);
      await signOutUser().catch(console.error);
      setStatus('success');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to update your password.'
      );
    } finally {
      setLoading(false);
    }
  }

  const buttonClass =
    'w-full rounded-lg bg-[#101B35] px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60';

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f9fc] p-4">
      <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl sm:p-8">
        <p className="mb-2 text-sm font-semibold text-teal-600">
          BriefReady Account
        </p>

        <h1 className="mb-6 text-2xl font-bold text-[#101B35]">
          Set a new password
        </h1>

        {status === 'checking' && (
          <p role="status" className="text-sm text-slate-500">
            Checking your reset link...
          </p>
        )}

        {status === 'ready' && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="new-password"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                New Password
              </label>

              <PasswordInput
                id="new-password"
                autoComplete="new-password"
                required
                minLength={6}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>

            <div>
              <label
                htmlFor="confirm-password"
                className="mb-1.5 block text-sm font-medium text-slate-700"
              >
                Confirm Password
              </label>

              <PasswordInput
                id="confirm-password"
                autoComplete="new-password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
            </div>

            {error && (
              <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className={buttonClass}
            >
              {loading ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        )}

        {status === 'invalid' && (
          <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
            This reset link is invalid or has expired. Return to Sign In and select
            "Forgot Password?" to request a new one.
          </p>
        )}

        {status === 'success' && (
          <p role="status" className="mb-4 rounded-lg bg-teal-50 p-3 text-sm text-teal-800">
            Your password has been updated successfully. Please sign in with your new password.
          </p>
        )}

        {(status === 'invalid' || status === 'success') && (
          <button
            type="button"
            onClick={() => window.location.assign('/?signin=true')}
            className={buttonClass}
          >
            Return to Sign In
          </button>
        )}
      </section>
    </main>
  );
}