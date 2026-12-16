import { useState, type FormEvent } from 'react';
import { ApiClientError, loginUser, registerUser } from '../api';
import type { PublicUser } from '../types';
import { validateLoginForm, validateRegisterForm } from '../validation';

interface AuthPageProps {
  onAuthenticated: (user: PublicUser) => void;
}

export function AuthPage({ onAuthenticated }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function switchMode(nextMode: 'login' | 'register') {
    setMode(nextMode);
    setFieldErrors({});
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const errors =
      mode === 'login'
        ? validateLoginForm({ email, password })
        : validateRegisterForm({ name, email, password });

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      const response =
        mode === 'login'
          ? await loginUser({ email: email.trim().toLowerCase(), password })
          : await registerUser({
              name: name.trim(),
              email: email.trim().toLowerCase(),
              password,
            });
      onAuthenticated(response.user);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
        if (err.fields) {
          setFieldErrors(err.fields);
        }
      } else {
        setError('Authentication failed');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="card auth-card">
        <div className="auth-header">
          <h1 className="page-title">Job Tracker</h1>
          <p className="page-subtitle">
            {mode === 'login'
              ? 'Sign in to view your applications and follow-ups.'
              : 'Create an account to start tracking every application.'}
          </p>
        </div>

        <div className="auth-tabs" role="tablist">
          <button
            type="button"
            className={`stage-tab ${mode === 'login' ? 'active' : ''}`}
            onClick={() => switchMode('login')}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`stage-tab ${mode === 'register' ? 'active' : ''}`}
            onClick={() => switchMode('register')}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="form-stack" noValidate>
          {error && <div className="error-banner">{error}</div>}

          {mode === 'register' && (
            <label className="field">
              <span className="field-label">Name *</span>
              <input
                type="text"
                className="input"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
              />
              {fieldErrors.name && (
                <span className="field-error">{fieldErrors.name}</span>
              )}
            </label>
          )}

          <label className="field">
            <span className="field-label">Email *</span>
            <input
              type="email"
              className="input"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
            {fieldErrors.email && (
              <span className="field-error">{fieldErrors.email}</span>
            )}
          </label>

          <label className="field">
            <span className="field-label">Password *</span>
            <input
              type="password"
              className="input"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'At least 8 characters' : 'Your password'}
            />
            {fieldErrors.password && (
              <span className="field-error">{fieldErrors.password}</span>
            )}
          </label>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting}
          >
            {submitting
              ? mode === 'login'
                ? 'Signing in...'
                : 'Creating account...'
              : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
