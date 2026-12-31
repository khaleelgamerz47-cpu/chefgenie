import { FormEvent, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AppLogo } from '../components/AppLogo.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../components/ToastContext.tsx';

type Mode = 'login' | 'register';

export function AuthPage() {
  const { login, register } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
        notify('Welcome back to ChefGenie.', 'success');
        navigate('/app');
      } else {
        await register(name, email, password);
        notify('Account created. You can now ask ChefGenie for recipes.', 'success');
        navigate('/app');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f4f5f7] dark:bg-[#0f1117] flex flex-col items-center justify-center px-4 py-12">
      <Link
        to="/app"
        className="mb-7 flex items-center gap-2.5 font-display text-xl font-bold text-slate-900 dark:text-white group"
      >
        <AppLogo className="h-11 w-11 group-hover:scale-105 transition-transform" />
        <span>ChefGenie</span>
      </Link>

      <div className="w-full max-w-md rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#171a23] p-6 sm:p-8 shadow-[0_8px_30px_rgba(15,23,42,0.06)]">
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          {mode === 'login' ? 'Sign in to your kitchen' : 'Create your account'}
        </h1>
        <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
          Save your chat history, favorite recipes, weekly meal plans, and pantry inventory securely.
        </p>

        {/* Mode selector */}
        <div className="mt-6 flex items-center gap-1 rounded-full bg-slate-100 dark:bg-white/8 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`flex-1 rounded-full py-2 text-xs font-semibold transition-all whitespace-nowrap ${
              mode === 'login'
                ? 'bg-[#111827] text-white shadow-xs dark:bg-white dark:text-[#111827]'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`flex-1 rounded-full py-2 text-xs font-semibold transition-all whitespace-nowrap ${
              mode === 'register'
                ? 'bg-[#111827] text-white shadow-xs dark:bg-white dark:text-[#111827]'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {mode === 'register' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Full name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav Mehta"
                className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#1e2230] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#635bff]/30 focus:border-[#635bff]"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Email address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#1e2230] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#635bff]/30 focus:border-[#635bff]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'login' ? 'Enter password' : 'At least 6 characters'}
              className="w-full rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#1e2230] px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#635bff]/30 focus:border-[#635bff]"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/60 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-full bg-[#635bff] hover:bg-[#4f46e5] py-2.5 px-4 text-sm font-semibold text-white shadow-sm hover:shadow-md disabled:opacity-60 transition-all"
          >
            {submitting ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <div className="mt-6 border-t border-slate-100 dark:border-white/10 pt-4 text-center">
          <Link
            to="/app"
            className="text-xs font-semibold text-[#635bff] hover:text-[#4f46e5] dark:text-[#a5a0ff]"
          >
            Continue to Chat Home without signing in →
          </Link>
        </div>
      </div>
    </div>
  );
}
