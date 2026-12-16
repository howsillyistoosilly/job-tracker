import { useState, type FormEvent } from 'react';
import { ApiClientError, createApplication } from '../api';
import {
  APPLICATION_STATUSES,
  STATUS_LABELS,
  type ApplicationDetail,
  type ApplicationStatus,
} from '../types';
import { todayIsoDate, validateCreateApplicationForm } from '../validation';

interface NewApplicationModalProps {
  onClose: () => void;
  onCreated: (created: ApplicationDetail) => void;
}

export function NewApplicationModal({
  onClose,
  onCreated,
}: NewApplicationModalProps) {
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [source, setSource] = useState('');
  const [appliedDate, setAppliedDate] = useState(todayIsoDate);
  const [appliedAs, setAppliedAs] = useState('');
  const [jobUrl, setJobUrl] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [claimedSkills, setClaimedSkills] = useState('');
  const [status, setStatus] = useState<ApplicationStatus>('applied');
  const [nextFollowUp, setNextFollowUp] = useState('');
  const [notes, setNotes] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    const errors = validateCreateApplicationForm({
      company,
      role,
      source,
      appliedDate,
      appliedAs,
      jobUrl,
      jobDescription,
      claimedSkills,
      status,
      nextFollowUp,
      notes,
    });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      const created = await createApplication({
        company: company.trim(),
        role: role.trim(),
        source: source.trim(),
        appliedDate: appliedDate.trim(),
        appliedAs: appliedAs.trim(),
        jobUrl: jobUrl.trim(),
        jobDescription: jobDescription.trim(),
        claimedSkills: claimedSkills.trim(),
        status,
        nextFollowUp: nextFollowUp.trim() ? nextFollowUp.trim() : null,
        notes: notes.trim(),
      });
      onCreated(created);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSubmitError(err.message);
        if (err.fields) {
          setFieldErrors(err.fields);
        }
      } else {
        setSubmitError('Failed to create application');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="new-app-title">
      <div className="card modal-card">
        <div className="modal-header">
          <h2 id="new-app-title" className="panel-title" style={{ margin: 0 }}>
            New Application
          </h2>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
        </div>

        <form onSubmit={handleSubmit} className="form-stack" noValidate>
          {submitError && <div className="error-banner">{submitError}</div>}

          <div className="form-row-2">
            <label className="field">
              <span className="field-label">Company *</span>
              <input
                type="text"
                className="input"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g. Stripe"
              />
              {fieldErrors.company && (
                <span className="field-error">{fieldErrors.company}</span>
              )}
            </label>

            <label className="field">
              <span className="field-label">Role *</span>
              <input
                type="text"
                className="input"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="e.g. Backend Engineer"
              />
              {fieldErrors.role && (
                <span className="field-error">{fieldErrors.role}</span>
              )}
            </label>
          </div>

          <div className="form-row-2">
            <label className="field">
              <span className="field-label">Where you found it *</span>
              <input
                type="text"
                className="input"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="e.g. LinkedIn, Referral, YC Jobs"
              />
              {fieldErrors.source && (
                <span className="field-error">{fieldErrors.source}</span>
              )}
            </label>

            <label className="field">
              <span className="field-label">Applied Date *</span>
              <input
                type="date"
                className="input"
                value={appliedDate}
                onChange={(e) => setAppliedDate(e.target.value)}
              />
              {fieldErrors.appliedDate && (
                <span className="field-error">{fieldErrors.appliedDate}</span>
              )}
            </label>
          </div>

          <div className="form-row-2">
            <label className="field">
              <span className="field-label">Applied As / Positioning</span>
              <input
                type="text"
                className="input"
                value={appliedAs}
                onChange={(e) => setAppliedAs(e.target.value)}
                placeholder="e.g. Full-Stack Node/React, Resume v3"
              />
              {fieldErrors.appliedAs && (
                <span className="field-error">{fieldErrors.appliedAs}</span>
              )}
            </label>

            <label className="field">
              <span className="field-label">Job Posting URL</span>
              <input
                type="url"
                className="input"
                value={jobUrl}
                onChange={(e) => setJobUrl(e.target.value)}
                placeholder="https://..."
              />
              {fieldErrors.jobUrl && (
                <span className="field-error">{fieldErrors.jobUrl}</span>
              )}
            </label>
          </div>

          <div className="form-row-2">
            <label className="field">
              <span className="field-label">Initial Stage</span>
              <select
                className="input"
                value={status}
                onChange={(e) => setStatus(e.target.value as ApplicationStatus)}
              >
                {APPLICATION_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
              {fieldErrors.status && (
                <span className="field-error">{fieldErrors.status}</span>
              )}
            </label>

            <label className="field">
              <span className="field-label">Next Follow-up</span>
              <input
                type="date"
                className="input"
                value={nextFollowUp}
                onChange={(e) => setNextFollowUp(e.target.value)}
              />
              {fieldErrors.nextFollowUp && (
                <span className="field-error">{fieldErrors.nextFollowUp}</span>
              )}
            </label>
          </div>

          <label className="field">
            <span className="field-label">What I Said I Know / Talking Points</span>
            <textarea
              className="input textarea"
              rows={3}
              value={claimedSkills}
              onChange={(e) => setClaimedSkills(e.target.value)}
              placeholder="Skills, projects, or metrics you highlighted on this resume/call..."
            />
            {fieldErrors.claimedSkills && (
              <span className="field-error">{fieldErrors.claimedSkills}</span>
            )}
          </label>

          <label className="field">
            <span className="field-label">Job Description</span>
            <textarea
              className="input textarea"
              rows={4}
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value)}
              placeholder="Paste the job description so you can review it on your phone before calls..."
            />
            {fieldErrors.jobDescription && (
              <span className="field-error">{fieldErrors.jobDescription}</span>
            )}
          </label>

          <label className="field">
            <span className="field-label">Initial Round Notes</span>
            <textarea
              className="input textarea"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Recruiter contact, referral details, or round notes..."
            />
            {fieldErrors.notes && (
              <span className="field-error">{fieldErrors.notes}</span>
            )}
          </label>

          <div className="form-actions">
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting}
            >
              {submitting ? 'Saving...' : 'Save Application'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
