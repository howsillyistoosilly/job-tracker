import { useState, type FormEvent } from 'react';
import { ApiClientError, unlockWithPasscode } from '../api';
import type { PublicUser } from '../types';
import { validatePasscodeForm } from '../validation';

interface AuthPageProps {
  onAuthenticated: (user: PublicUser) => void;
}

export function AuthPage({ onAuthenticated }: AuthPageProps) {
  const [passcode, setPasscode] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const errors = validatePasscodeForm(passcode);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      const response = await unlockWithPasscode(passcode.trim());
      onAuthenticated(response.user);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
        if (err.fields) {
          setFieldErrors(err.fields);
        }
      } else {
        setError('Could not unlock tracker');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="card auth-card">
        <div className="auth-header">
          <div className="auth-brand-row">
            <img src="/rcm-cat.png" alt="RCM Dossier" className="auth-avatar" />
            <div>
              <h1 className="page-title">RCM Dossier</h1>
              <p className="page-subtitle">
                Enter your personal passcode to unlock your case files.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="form-stack" noValidate>
          {error && <div className="error-banner">{error}</div>}

          <label className="field">
            <span className="field-label">Passcode</span>
            <input
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              className="input passcode-input"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              placeholder="Enter passcode"
              autoFocus
            />
            {fieldErrors.passcode && (
              <span className="field-error">{fieldErrors.passcode}</span>
            )}
          </label>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting}
          >
            {submitting ? 'Unlocking...' : 'Unlock'}
          </button>
        </form>
      </div>
    </div>
  );
}
