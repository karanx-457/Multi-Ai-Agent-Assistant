import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, Mail, ShieldCheck, Tag, User, UserCheck } from 'lucide-react';
import {
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../lib/firebase';
import {
  getPendingRole,
  ROLE_DESCRIPTIONS,
  saveUserRole,
  setPendingRole,
} from '../lib/roleAccess';
import { AGENT_ROLES, type AgentRole } from '../types/contracts';
import { ThemeToggle } from './ThemeToggle';

interface SignInScreenProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters long.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled in Firebase Console yet. Use Continue with Google or enable Email/Password auth.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup was closed before finishing.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return err instanceof Error ? err.message : 'Sign-in could not be completed.';
  }
}

function GoogleMark() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29a7.18 7.18 0 0 1 0-4.58V6.62H1.29a12 12 0 0 0 0 10.76l3.99-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.09c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function SignInScreen({ theme, onToggleTheme }: SignInScreenProps) {
  const isDark = theme === 'dark';
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [nickname, setNickname] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<AgentRole>(() => getPendingRole());
  const [showPassword, setShowPassword] = useState(false);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const busy = loadingEmail || loadingGoogle;

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Please enter both your email and password.');
      return;
    }
    if (mode === 'signup' && (!firstName.trim() || !lastName.trim())) {
      setError('Please enter your name and surname.');
      return;
    }
    setLoadingEmail(true);
    setPendingRole(role);
    try {
      if (mode === 'signin') {
        const cred = await signInWithEmail(trimmedEmail, password);
        saveUserRole(cred.user.uid, role);
      } else {
        const cred = await signUpWithEmail(trimmedEmail, password, {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          nickname: nickname.trim() || undefined,
        });
        saveUserRole(cred.user.uid, role);
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setLoadingEmail(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoadingGoogle(true);
    setPendingRole(role);
    try {
      const cred = await signInWithGoogle();
      saveUserRole(cred.user.uid, role);
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setLoadingGoogle(false);
    }
  };

  const inputStyle = {
    backgroundColor: isDark ? 'rgba(15, 23, 42, 0.7)' : '#ffffff',
    borderColor: 'var(--pr-border)',
    color: 'var(--pr-text)',
  };

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: 'var(--pr-bg)', color: 'var(--pr-text)' }}
    >
      <header className="max-w-5xl w-full mx-auto px-6 py-5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center border"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--pr-primary) 14%, transparent)',
              borderColor: 'color-mix(in srgb, var(--pr-primary) 30%, transparent)',
              color: 'var(--pr-primary)',
            }}
          >
            <ShieldCheck className="w-4 h-4" />
          </div>
          <span className="text-sm font-bold tracking-tight font-display">VeriGate</span>
        </div>
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
      </header>

      <main className="flex-1 flex items-center justify-center px-6 pb-12">
        <div className="w-full max-w-md pr-card border rounded-2xl p-6 sm:p-7 space-y-5">
          <div>
            <h1 className="text-xl font-bold tracking-tight font-display">
              {mode === 'signin' ? 'Sign in to VeriGate' : 'Create your account'}
            </h1>
            <p className="mt-1 text-xs" style={{ color: 'var(--pr-muted)' }}>
              Multi-Agent AI Safety &amp; Action Verification Console
            </p>
          </div>

          <div
            className="grid grid-cols-2 gap-1 p-1 rounded-lg border"
            style={{
              backgroundColor: 'var(--pr-surface-2)',
              borderColor: 'var(--pr-border)',
            }}
          >
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
              }}
              className="py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer"
              style={{
                backgroundColor: mode === 'signin' ? 'var(--pr-surface)' : 'transparent',
                color: mode === 'signin' ? 'var(--pr-text)' : 'var(--pr-muted)',
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
              }}
              className="py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer"
              style={{
                backgroundColor: mode === 'signup' ? 'var(--pr-surface)' : 'transparent',
                color: mode === 'signup' ? 'var(--pr-text)' : 'var(--pr-muted)',
              }}
            >
              Sign Up
            </button>
          </div>

          {error && (
            <div
              className="rounded-lg border px-3 py-2 text-xs"
              style={{
                borderColor: 'var(--pr-rejected)',
                backgroundColor: 'color-mix(in srgb, var(--pr-rejected) 12%, transparent)',
                color: 'var(--pr-rejected)',
              }}
            >
              {error}
            </div>
          )}

          <form onSubmit={handleEmailSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--pr-muted)' }}>
                      First Name
                    </label>
                    <div className="relative">
                      <User className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--pr-muted)' }} />
                      <input
                        type="text"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="Jane"
                        className="w-full pl-8 pr-3 py-2 rounded-lg border text-xs outline-none"
                        style={inputStyle}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--pr-muted)' }}>
                      Last Name
                    </label>
                    <input
                      type="text"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Doe"
                      className="w-full px-3 py-2 rounded-lg border text-xs outline-none"
                      style={inputStyle}
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--pr-muted)' }}>
                    Nickname (optional)
                  </label>
                  <div className="relative">
                    <Tag className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--pr-muted)' }} />
                    <input
                      type="text"
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      placeholder="Display name"
                      className="w-full pl-8 pr-3 py-2 rounded-lg border text-xs outline-none"
                      style={inputStyle}
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--pr-muted)' }}>
                Email
              </label>
              <div className="relative">
                <Mail className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--pr-muted)' }} />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  className="w-full pl-8 pr-3 py-2 rounded-lg border text-xs outline-none"
                  style={inputStyle}
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--pr-muted)' }}>
                Password
              </label>
              <div className="relative">
                <Lock className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--pr-muted)' }} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  className="w-full pl-8 pr-9 py-2 rounded-lg border text-xs outline-none"
                  style={inputStyle}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer"
                  style={{ color: 'var(--pr-muted)' }}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium mb-1" style={{ color: 'var(--pr-muted)' }}>
                Access Role
              </label>
              <div className="relative">
                <UserCheck className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--pr-muted)' }} />
                <select
                  value={role}
                  onChange={(e) => {
                    const next = e.target.value as AgentRole;
                    setRole(next);
                    setPendingRole(next);
                  }}
                  disabled={busy}
                  className="w-full pl-8 pr-3 py-2 rounded-lg border text-xs outline-none cursor-pointer"
                  style={inputStyle}
                >
                  {AGENT_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_DESCRIPTIONS[r].label} — {ROLE_DESCRIPTIONS[r].summary}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="pr-btn-primary w-full py-2.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {loadingEmail
                ? mode === 'signin'
                  ? 'Signing in...'
                  : 'Creating account...'
                : mode === 'signin'
                  ? 'Sign In'
                  : 'Create Account'}
            </button>
          </form>

          <div className="relative flex items-center justify-center">
            <div className="w-full border-t pr-divider" />
            <span
              className="px-2.5 text-[11px] uppercase tracking-wider"
              style={{ backgroundColor: 'var(--pr-surface)', color: 'var(--pr-muted)' }}
            >
              or
            </span>
            <div className="w-full border-t pr-divider" />
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleGoogleSignIn}
            className="w-full py-2.5 px-4 rounded-lg border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            style={{
              backgroundColor: 'var(--pr-surface-2)',
              borderColor: 'var(--pr-border)',
              color: 'var(--pr-text)',
            }}
          >
            <GoogleMark />
            {loadingGoogle ? 'Connecting...' : 'Continue with Google'}
          </button>
        </div>
      </main>
    </div>
  );
}
