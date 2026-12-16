import { APPLICATION_STATUSES, type ApplicationStatus } from './types';

const STATUS_SET = new Set<string>(APPLICATION_STATUSES);

export function isValidIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) {
    return false;
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function todayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function validateJobContextFields(
  values: {
    appliedAs: string;
    jobUrl: string;
    jobDescription: string;
    claimedSkills: string;
  },
  errors: Record<string, string>,
): void {
  if (values.appliedAs.trim().length > 160) {
    errors.appliedAs = 'Applied as must be 160 characters or fewer';
  }

  const trimmedUrl = values.jobUrl.trim();
  if (trimmedUrl) {
    if (trimmedUrl.length > 500) {
      errors.jobUrl = 'Job URL must be 500 characters or fewer';
    } else {
      try {
        const parsed = new URL(trimmedUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          errors.jobUrl = 'Job URL must start with http:// or https://';
        }
      } catch {
        errors.jobUrl = 'Job URL must be a valid http:// or https:// URL';
      }
    }
  }

  if (values.jobDescription.trim().length > 20000) {
    errors.jobDescription = 'Job description must be 20,000 characters or fewer';
  }

  if (values.claimedSkills.trim().length > 8000) {
    errors.claimedSkills = 'Claimed skills must be 8,000 characters or fewer';
  }
}

export function validateCreateApplicationForm(values: {
  company: string;
  role: string;
  source: string;
  appliedDate: string;
  appliedAs: string;
  jobUrl: string;
  jobDescription: string;
  claimedSkills: string;
  status: ApplicationStatus;
  nextFollowUp: string;
  notes: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!values.company.trim()) {
    errors.company = 'Company is required';
  } else if (values.company.trim().length > 120) {
    errors.company = 'Company must be 120 characters or fewer';
  }

  if (!values.role.trim()) {
    errors.role = 'Role is required';
  } else if (values.role.trim().length > 120) {
    errors.role = 'Role must be 120 characters or fewer';
  }

  if (!values.source.trim()) {
    errors.source = 'Source is required';
  } else if (values.source.trim().length > 80) {
    errors.source = 'Source must be 80 characters or fewer';
  }

  if (!isValidIsoDate(values.appliedDate)) {
    errors.appliedDate = 'Applied date must be a valid YYYY-MM-DD date';
  }

  validateJobContextFields(values, errors);

  if (!STATUS_SET.has(values.status)) {
    errors.status = 'Invalid status';
  }

  if (values.nextFollowUp.trim() && !isValidIsoDate(values.nextFollowUp)) {
    errors.nextFollowUp = 'Next follow-up must be a valid YYYY-MM-DD date';
  }

  if (values.notes.trim().length > 4000) {
    errors.notes = 'Notes must be 4000 characters or fewer';
  }

  return errors;
}

export function validateEditApplicationForm(values: {
  company: string;
  role: string;
  source: string;
  appliedDate: string;
  appliedAs: string;
  jobUrl: string;
  jobDescription: string;
  claimedSkills: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!values.company.trim()) {
    errors.company = 'Company is required';
  } else if (values.company.trim().length > 120) {
    errors.company = 'Company must be 120 characters or fewer';
  }

  if (!values.role.trim()) {
    errors.role = 'Role is required';
  } else if (values.role.trim().length > 120) {
    errors.role = 'Role must be 120 characters or fewer';
  }

  if (!values.source.trim()) {
    errors.source = 'Source is required';
  } else if (values.source.trim().length > 80) {
    errors.source = 'Source must be 80 characters or fewer';
  }

  if (!isValidIsoDate(values.appliedDate)) {
    errors.appliedDate = 'Applied date must be a valid YYYY-MM-DD date';
  }

  validateJobContextFields(values, errors);

  return errors;
}

export function validateStatusEventForm(values: {
  status: ApplicationStatus;
  nextFollowUp: string;
  notes: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!STATUS_SET.has(values.status)) {
    errors.status = 'Invalid status';
  }

  if (values.nextFollowUp.trim() && !isValidIsoDate(values.nextFollowUp)) {
    errors.nextFollowUp = 'Next follow-up must be a valid YYYY-MM-DD date';
  }

  if (values.notes.trim().length > 4000) {
    errors.notes = 'Notes must be 4000 characters or fewer';
  }

  return errors;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateRegisterForm(values: {
  name: string;
  email: string;
  password: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!values.name.trim()) {
    errors.name = 'Name is required';
  } else if (values.name.trim().length > 80) {
    errors.name = 'Name must be 80 characters or fewer';
  }

  const email = values.email.trim().toLowerCase();
  if (!email) {
    errors.email = 'Email is required';
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = 'Please enter a valid email address';
  }

  if (!values.password) {
    errors.password = 'Password is required';
  } else if (values.password.length < 8) {
    errors.password = 'Password must be at least 8 characters';
  } else if (values.password.length > 128) {
    errors.password = 'Password must be 128 characters or fewer';
  }

  return errors;
}

export function validateLoginForm(values: {
  email: string;
  password: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};

  const email = values.email.trim().toLowerCase();
  if (!email) {
    errors.email = 'Email is required';
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = 'Please enter a valid email address';
  }

  if (!values.password) {
    errors.password = 'Password is required';
  }

  return errors;
}
