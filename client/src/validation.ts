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

export function validateCreateApplicationForm(values: {
  company: string;
  role: string;
  source: string;
  appliedDate: string;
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
