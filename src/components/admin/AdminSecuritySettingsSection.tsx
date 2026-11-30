import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { AdminRole } from '../../types/store';
import { adminFetch, formatShortDateTime, ROLE_LABELS } from './adminApi';
import type { AdminSessionUser } from './AdminLogin';

interface AdminSecuritySummary {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
  sessionCreatedAt?: string;
  sessionExpiresAt?: string;
}

interface AdminSecuritySettingsSectionProps {
  token: string;
  currentAdmin: AdminSessionUser;
  onProfileUpdated: (admin: AdminSessionUser) => void;
  onToast: (msg: string) => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function evaluatePasswordRules(pw: string) {
  return {
    minLength: pw.length >= 8,
    hasUpper: /[A-Z]/.test(pw),
    hasLower: /[a-z]/.test(pw),
    hasNumber: /[0-9]/.test(pw),
    hasSpecial: /[^A-Za-z0-9]/.test(pw),
  };
}

export function AdminSecuritySettingsSection({
  token,
  currentAdmin,
  onProfileUpdated,
  onToast,
}: AdminSecuritySettingsSectionProps) {
  const [securityInfo, setSecurityInfo] = useState<AdminSecuritySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newEmail, setNewEmail] = useState(currentAdmin.email);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);

  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  const loadSecurityProfile = async () => {
    setLoading(true);
    setErrorBanner(null);
    try {
      const data = await adminFetch<{ security: AdminSecuritySummary }>('/api/admin/security', token);
      setSecurityInfo(data.security);
      setNewEmail(data.security.email);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load Admin security details.';
      setErrorBanner(msg);
      onToast(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSecurityProfile();
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeEmail = securityInfo?.email || currentAdmin.email;
  const trimmedEmail = newEmail.trim().toLowerCase();
  const emailChanged = trimmedEmail !== activeEmail.toLowerCase();
  const emailValid = EMAIL_PATTERN.test(trimmedEmail);
  const passwordTyped = newPassword.length > 0;

  const pwRules = useMemo(() => evaluatePasswordRules(newPassword), [newPassword]);
  const pwStrong =
    pwRules.minLength &&
    pwRules.hasUpper &&
    pwRules.hasLower &&
    pwRules.hasNumber &&
    pwRules.hasSpecial;

  const passwordsMatch = !passwordTyped || newPassword === confirmPassword;
  const hasAnyChange = emailChanged || passwordTyped;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    setSuccessBanner(null);

    if (!currentPassword) {
      setErrorBanner('Enter your current password to authorize Admin credential changes.');
      return;
    }
    if (!trimmedEmail || !emailValid) {
      setErrorBanner('Please enter a valid Admin email address.');
      return;
    }
    if (!hasAnyChange) {
      setErrorBanner('Update your Admin email and/or enter a new password to save changes.');
      return;
    }
    if (passwordTyped) {
      if (!pwStrong) {
        setErrorBanner(
          'New password must be at least 8 characters and include uppercase, lowercase, number, and special character.',
        );
        return;
      }
      if (newPassword !== confirmPassword) {
        setErrorBanner('New password and confirmation password do not match.');
        return;
      }
      if (newPassword === currentPassword) {
        setErrorBanner('New password must be different from your current password.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const data = await adminFetch<{
        admin: AdminSessionUser;
        security: AdminSecuritySummary;
        sessionRotated: boolean;
      }>('/api/admin/security/credentials', token, {
        method: 'PATCH',
        body: JSON.stringify({
          currentPassword,
          newEmail: emailChanged ? trimmedEmail : undefined,
          newPassword: passwordTyped ? newPassword : undefined,
          confirmPassword: passwordTyped ? confirmPassword : undefined,
        }),
      });

      setSecurityInfo(data.security);
      setNewEmail(data.security.email);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onProfileUpdated(data.admin);

      const summaryMessage =
        emailChanged && passwordTyped
          ? `Admin email updated to ${data.security.email} and password rotated. Prior sessions have been invalidated.`
          : emailChanged
          ? `Admin email updated to ${data.security.email}. Prior sessions have been invalidated.`
          : 'Admin password updated and all prior sessions invalidated.';

      setSuccessBanner(summaryMessage);
      onToast('Admin security credentials updated.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update Admin credentials.';
      setErrorBanner(msg);
      onToast(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (currentAdmin.role !== 'super_admin') {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-6 text-xs text-rose-900 space-y-2">
        <p className="font-semibold">Restricted Access</p>
        <p>Only the authorized Super Admin can view or modify Administrator security credentials.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-2xl border border-[#232620]/10 p-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#1C3B2B] text-[#FAF6EE] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#C5A059]">
              Super Admin Access Control
            </p>
            <h2 className="font-display text-2xl font-semibold text-[#232620]">
              Admin Security Settings
            </h2>
            <p className="text-xs text-[#5C6156] mt-0.5">
              Manage the sole Super Admin sign-in email and password. Every change verifies your current password and rotates server sessions.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={loadSecurityProfile}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#232620]/15 bg-[#FAF6EE] hover:bg-[#F1EAE0] text-xs font-medium text-[#232620] self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Status</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Verified Admin Account Overview */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-2xl border border-[#232620]/10 p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold text-[#232620]">
                Current Admin Account
              </h3>
              <span className="px-2.5 py-1 rounded-md bg-[#1C3B2B]/10 text-[#1C3B2B] border border-[#1C3B2B]/20 font-medium text-[11px]">
                {securityInfo?.isActive !== false ? 'Active' : 'Disabled'}
              </span>
            </div>

            {loading && !securityInfo ? (
              <p className="text-[#5C6156] py-4">Verifying administrator session…</p>
            ) : (
              <dl className="space-y-3 divide-y divide-[#232620]/8">
                <div className="pt-1 flex justify-between gap-2">
                  <dt className="text-[#5C6156]">Admin Email</dt>
                  <dd className="font-semibold text-[#232620] text-right break-all">{activeEmail}</dd>
                </div>
                <div className="pt-3 flex justify-between gap-2">
                  <dt className="text-[#5C6156]">Authorization Role</dt>
                  <dd className="font-medium text-[#1C3B2B]">{ROLE_LABELS[currentAdmin.role]}</dd>
                </div>
                <div className="pt-3 flex justify-between gap-2">
                  <dt className="text-[#5C6156]">Credentials Updated</dt>
                  <dd className="font-mono text-[11px] text-[#232620] tabular-nums">
                    {formatShortDateTime(securityInfo?.updatedAt || currentAdmin.updatedAt)}
                  </dd>
                </div>
                <div className="pt-3 flex justify-between gap-2">
                  <dt className="text-[#5C6156]">Last Sign In</dt>
                  <dd className="font-mono text-[11px] text-[#232620] tabular-nums">
                    {formatShortDateTime(securityInfo?.lastLoginAt || currentAdmin.lastLoginAt)}
                  </dd>
                </div>
                {securityInfo?.sessionExpiresAt && (
                  <div className="pt-3 flex justify-between gap-2">
                    <dt className="text-[#5C6156]">Session Expires</dt>
                    <dd className="font-mono text-[11px] text-[#5C6156] tabular-nums">
                      {formatShortDateTime(securityInfo.sessionExpiresAt)}
                    </dd>
                  </div>
                )}
              </dl>
            )}
          </div>

          <div className="bg-[#FDFBF7] rounded-2xl border border-[#232620]/10 p-5 space-y-2.5 text-xs text-[#5C6156]">
            <p className="font-semibold text-[#1C3B2B] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#C5A059]" />
              Enforced Credential Protections
            </p>
            <ul className="space-y-1.5 leading-relaxed">
              <li>• Only the authenticated Super Admin can change the Admin email or password.</li>
              <li>• Current password confirmation is verified server-side before saving changes.</li>
              <li>• Updating credentials immediately invalidates all older sessions and old credentials.</li>
              <li>• Customer accounts and unauthenticated callers are strictly blocked.</li>
            </ul>
          </div>
        </div>

        {/* Credential Management Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white rounded-2xl border border-[#232620]/10 p-6 space-y-5 text-xs"
        >
          <div className="space-y-1 border-b border-[#232620]/10 pb-4">
            <h3 className="font-display text-2xl font-semibold text-[#232620]">
              Update Admin Email &amp; Password
            </h3>
            <p className="text-[#5C6156]">
              Confirm your current password, then update the Admin email, set a new strong password, or both.
            </p>
          </div>

          {errorBanner && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{errorBanner}</p>
            </div>
          )}

          {successBanner && (
            <div className="p-3.5 rounded-xl bg-[#1C3B2B]/8 border border-[#1C3B2B]/25 text-[#1C3B2B] flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#1C3B2B] shrink-0 mt-0.5" />
              <p className="leading-relaxed font-medium">{successBanner}</p>
            </div>
          )}

          {/* Current Password */}
          <div>
            <label htmlFor="admin-sec-current-pw" className="block font-semibold text-[#232620] mb-1.5">
              Current Password *
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-[#5C6156] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="admin-sec-current-pw"
                type={showCurrentPw ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter your current Admin password"
                className="w-full pl-9 pr-10 py-2.5 rounded-lg border border-[#232620]/15 bg-[#FAF6EE] text-sm focus:outline-2 focus:outline-[#1C3B2B]"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPw((v) => !v)}
                aria-label={showCurrentPw ? 'Hide current password' : 'Show current password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5C6156] hover:text-[#232620] p-1"
              >
                {showCurrentPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Admin Email */}
          <div>
            <label htmlFor="admin-sec-email" className="block font-semibold text-[#232620] mb-1.5">
              Admin Email Address
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#5C6156] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="admin-sec-email"
                type="email"
                required
                autoComplete="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="owner@aureliabotanica.pk"
                className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-[#232620]/15 bg-[#FAF6EE] text-sm focus:outline-2 focus:outline-[#1C3B2B]"
              />
            </div>
            {!emailValid && newEmail.trim().length > 0 && (
              <p className="text-rose-700 mt-1">Please enter a valid email format.</p>
            )}
            {emailChanged && emailValid && (
              <p className="text-[#4A5D3F] mt-1">
                Sign-in email will change from <strong>{activeEmail}</strong> to{' '}
                <strong>{trimmedEmail}</strong>.
              </p>
            )}
          </div>

          {/* New Password & Confirm */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="admin-sec-new-pw" className="block font-semibold text-[#232620] mb-1.5">
                New Password (optional)
              </label>
              <div className="relative">
                <input
                  id="admin-sec-new-pw"
                  type={showNewPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Leave blank to keep current"
                  className="w-full px-3 pr-10 py-2.5 rounded-lg border border-[#232620]/15 bg-[#FAF6EE] text-sm focus:outline-2 focus:outline-[#1C3B2B]"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPw((v) => !v)}
                  aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5C6156] hover:text-[#232620] p-1"
                >
                  {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="admin-sec-confirm-pw" className="block font-semibold text-[#232620] mb-1.5">
                Confirm New Password
              </label>
              <div className="relative">
                <input
                  id="admin-sec-confirm-pw"
                  type={showConfirmPw ? 'text' : 'password'}
                  autoComplete="new-password"
                  disabled={!passwordTyped}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full px-3 pr-10 py-2.5 rounded-lg border border-[#232620]/15 bg-[#FAF6EE] disabled:opacity-50 text-sm focus:outline-2 focus:outline-[#1C3B2B]"
                />
                <button
                  type="button"
                  disabled={!passwordTyped}
                  onClick={() => setShowConfirmPw((v) => !v)}
                  aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5C6156] hover:text-[#232620] disabled:opacity-40 p-1"
                >
                  {showConfirmPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {passwordTyped && confirmPassword.length > 0 && !passwordsMatch && (
                <p className="text-rose-700 mt-1">Passwords do not match.</p>
              )}
            </div>
          </div>

          {/* Password Strength Checklist */}
          {passwordTyped && (
            <div className="p-3.5 rounded-xl bg-[#FAF6EE] border border-[#232620]/10 space-y-2">
              <p className="font-semibold text-[#232620] text-[11px]">Password Strength Requirements</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                {[
                  { ok: pwRules.minLength, label: 'At least 8 characters' },
                  { ok: pwRules.hasUpper, label: 'At least 1 uppercase letter (A-Z)' },
                  { ok: pwRules.hasLower, label: 'At least 1 lowercase letter (a-z)' },
                  { ok: pwRules.hasNumber, label: 'At least 1 number (0-9)' },
                  { ok: pwRules.hasSpecial, label: 'At least 1 special character (!@#$)' },
                ].map((item) => (
                  <div
                    key={item.label}
                    className={`flex items-center gap-1.5 ${item.ok ? 'text-[#1C3B2B] font-medium' : 'text-[#5C6156]'}`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${item.ok ? 'bg-[#1C3B2B]' : 'bg-[#232620]/20'}`}
                    />
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] text-[#5C6156]">
              Saving rotates your active HttpOnly session cookie automatically.
            </span>
            <button
              type="submit"
              disabled={submitting || !currentPassword || !hasAnyChange}
              className="px-5 py-2.5 rounded-lg bg-[#1C3B2B] hover:bg-[#142B1F] disabled:opacity-50 text-[#FAF6EE] text-xs font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{submitting ? 'Updating Credentials…' : 'Save Security Credentials'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
