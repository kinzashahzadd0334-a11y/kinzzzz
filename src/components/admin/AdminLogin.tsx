import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, KeyRound, ShieldCheck, UserPlus } from 'lucide-react';
import type { AdminRole } from '../../types/store';
import { adminFetch } from './adminApi';
import { evaluatePasswordRules } from './AdminSecuritySettingsSection';

export interface AdminSessionUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  updatedAt?: string;
  lastLoginAt?: string;
}

interface AdminLoginProps {
  onAuthenticated: (admin: AdminSessionUser) => void;
  onBackToStorefront: () => void;
}

export function AdminLogin({ onAuthenticated, onBackToStorefront }: AdminLoginProps) {
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [needsInitialSetup, setNeedsInitialSetup] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    adminFetch<{ needsInitialSetup: boolean }>('/api/admin/auth/status')
      .then((data) => {
        if (!active) return;
        setNeedsInitialSetup(Boolean(data.needsInitialSetup));
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to reach Admin authentication service.');
        }
      })
      .finally(() => {
        if (active) setCheckingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const pwRules = useMemo(() => evaluatePasswordRules(password), [password]);
  const pwStrong =
    pwRules.minLength &&
    pwRules.hasUpper &&
    pwRules.hasLower &&
    pwRules.hasNumber &&
    pwRules.hasSpecial;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (needsInitialSetup && !pwStrong) {
      setError(
        'Password must be at least 8 characters and include uppercase, lowercase, number, and special character.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = needsInitialSetup
        ? await adminFetch<{ admin: AdminSessionUser }>('/api/admin/auth/setup', null, {
            method: 'POST',
            body: JSON.stringify({
              name: name.trim(),
              email: email.trim(),
              password,
            }),
          })
        : await adminFetch<{ admin: AdminSessionUser }>('/api/admin/login', null, {
            method: 'POST',
            body: JSON.stringify({
              email: email.trim(),
              password,
            }),
          });
      onAuthenticated(result.admin);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to authenticate.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF6EE] flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <button
          type="button"
          onClick={onBackToStorefront}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4A5D3F] hover:text-[#1C3B2B] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Return to Storefront</span>
        </button>

        <div className="p-8 rounded-2xl bg-[#FDFBF7] border border-[#232620]/12 shadow-sm space-y-6">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-[#1C3B2B] text-[#FAF6EE] flex items-center justify-center">
              {needsInitialSetup ? <UserPlus className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
            </div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#C5A059]">
              Aurelia Botanica Operations
            </p>
            <h1 className="font-display text-3xl font-semibold text-[#232620]">
              {needsInitialSetup ? 'Initial Super Admin Setup' : 'Administrator Sign In'}
            </h1>
            <p className="text-xs text-[#5C6156] leading-relaxed">
              {needsInitialSetup
                ? 'Provision your single authorized Super Admin account on the server. Setup permanently locks after completion.'
                : 'Sign in with your verified administrator email and password using a secure HttpOnly server session.'}
            </p>
          </div>

          {checkingStatus ? (
            <div className="py-8 text-center text-xs text-[#5C6156]">Checking server configuration…</div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {needsInitialSetup && (
                <div>
                  <label className="block text-xs font-medium text-[#232620] mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Store Owner"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#232620]/15 bg-[#FAF6EE] text-sm focus:outline-2 focus:outline-[#1C3B2B]"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#232620] mb-1">Admin Email</label>
                <input
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@aureliabotanica.pk"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#232620]/15 bg-[#FAF6EE] text-sm focus:outline-2 focus:outline-[#1C3B2B]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#232620] mb-1">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={needsInitialSetup ? 8 : 4}
                    autoComplete={needsInitialSetup ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={needsInitialSetup ? 'Minimum 8 characters (A-Z, a-z, 0-9, symbol)' : 'Enter administrator password'}
                    className="w-full px-3.5 pr-10 py-2.5 rounded-lg border border-[#232620]/15 bg-[#FAF6EE] text-sm focus:outline-2 focus:outline-[#1C3B2B]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5C6156] hover:text-[#232620] p-1"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {needsInitialSetup && password.length > 0 && (
                <div className="p-3 rounded-xl bg-[#FAF6EE] border border-[#232620]/10 space-y-1 text-[11px]">
                  {[
                    { ok: pwRules.minLength, label: 'At least 8 characters' },
                    { ok: pwRules.hasUpper, label: 'Uppercase letter (A-Z)' },
                    { ok: pwRules.hasLower, label: 'Lowercase letter (a-z)' },
                    { ok: pwRules.hasNumber, label: 'Number (0-9)' },
                    { ok: pwRules.hasSpecial, label: 'Special character (!@#$)' },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className={`flex items-center gap-1.5 ${item.ok ? 'text-[#1C3B2B] font-medium' : 'text-[#5C6156]'}`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${item.ok ? 'bg-[#1C3B2B]' : 'bg-[#232620]/25'}`}
                      />
                      <span>{item.label}</span>
                    </div>
                  ))}
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">{error}</div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 rounded-lg bg-[#1C3B2B] hover:bg-[#142C20] disabled:opacity-60 text-[#FAF6EE] text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
              >
                <KeyRound className="w-4 h-4" />
                <span>
                  {submitting
                    ? 'Verifying…'
                    : needsInitialSetup
                    ? 'Create Super Admin & Enter'
                    : 'Sign In to Admin Panel'}
                </span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
