import { AppError } from './errors.js';
import { deriveExternalId, type ExternalApplicationRecord } from './queries/ingest.js';
import { APPLICATION_STATUSES, type ApplicationStatus } from './types.js';

export interface ListApplicationsFilters {
  status?: ApplicationStatus;
  search?: string;
  page: number;
  limit: number;
}

export interface CreateApplicationInput {
  company: string;
  role: string;
  source: string;
  appliedDate: string;
  appliedAs: string;
  jobUrl: string;
  jobDescription: string;
  claimedSkills: string;
  status: ApplicationStatus;
  nextFollowUp: string | null;
  notes: string;
}

export interface AppendStatusEventInput {
  status: ApplicationStatus;
  nextFollowUp: string | null;
  notes: string;
  occurredAt?: string;
}

export interface UpdateApplicationInput {
  company?: string;
  role?: string;
  source?: string;
  appliedDate?: string;
  appliedAs?: string;
  jobUrl?: string;
  jobDescription?: string;
  claimedSkills?: string;
  status?: ApplicationStatus;
  nextFollowUp?: string | null;
  notes?: string;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface PasscodeInput {
  passcode: string;
}

const STATUS_SET = new Set<string>(APPLICATION_STATUSES);

export function isValidStatus(value: unknown): value is ApplicationStatus {
  return typeof value === 'string' && STATUS_SET.has(value);
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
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

function validateRequiredText(
  value: unknown,
  field: string,
  label: string,
  maxLength: number,
  fields: Record<string, string>,
): string {
  if (typeof value !== 'string') {
    fields[field] = `${label} is required`;
    return '';
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    fields[field] = `${label} is required`;
    return '';
  }
  if (trimmed.length > maxLength) {
    fields[field] = `${label} must be ${maxLength} characters or fewer`;
    return '';
  }
  return trimmed;
}

function validateOptionalDate(
  value: unknown,
  field: string,
  label: string,
  fields: Record<string, string>,
): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (!isValidIsoDate(value)) {
    fields[field] = `${label} must be a valid YYYY-MM-DD date`;
    return null;
  }
  return value.trim();
}

function validateOptionalText(
  value: unknown,
  field: string,
  label: string,
  maxLength: number,
  fields: Record<string, string>,
): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value !== 'string') {
    fields[field] = `${label} must be text`;
    return '';
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    fields[field] = `${label} must be ${maxLength} characters or fewer`;
    return '';
  }
  return trimmed;
}

function validateOptionalUrl(
  value: unknown,
  fields: Record<string, string>,
): string {
  const trimmed = validateOptionalText(value, 'jobUrl', 'Job URL', 500, fields);
  if (!trimmed) {
    return '';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      fields.jobUrl = 'Job URL must start with http:// or https://';
      return '';
    }
    return trimmed;
  } catch {
    fields.jobUrl = 'Job URL must be a valid http:// or https:// URL';
    return '';
  }
}

function validateNotes(
  value: unknown,
  fields: Record<string, string>,
): string {
  return validateOptionalText(value, 'notes', 'Notes', 4000, fields);
}

export function parsePositiveInt(value: unknown, fieldName: string): number {
  const raw = typeof value === 'string' ? value.trim() : String(value ?? '');
  if (!/^\d+$/.test(raw)) {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid ${fieldName}`, {
      [fieldName]: `${fieldName} must be a positive integer`,
    });
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid ${fieldName}`, {
      [fieldName]: `${fieldName} must be a positive integer`,
    });
  }
  return parsed;
}

export function parseListApplicationsQuery(
  query: Record<string, unknown>,
): ListApplicationsFilters {
  const fields: Record<string, string> = {};

  let status: ApplicationStatus | undefined;
  if (query.status !== undefined && query.status !== '' && query.status !== 'all') {
    if (!isValidStatus(query.status)) {
      fields.status = `Status must be one of: ${APPLICATION_STATUSES.join(', ')}`;
    } else {
      status = query.status;
    }
  }

  let page = 1;
  if (query.page !== undefined && query.page !== '') {
    const rawPage = String(query.page).trim();
    const parsedPage = Number.parseInt(rawPage, 10);
    if (!/^\d+$/.test(rawPage) || parsedPage < 1) {
      fields.page = 'Page must be a positive integer';
    } else {
      page = parsedPage;
    }
  }

  let limit = 10;
  if (query.limit !== undefined && query.limit !== '') {
    const rawLimit = String(query.limit).trim();
    const parsedLimit = Number.parseInt(rawLimit, 10);
    if (!/^\d+$/.test(rawLimit) || parsedLimit < 1 || parsedLimit > 50) {
      fields.limit = 'Limit must be an integer between 1 and 50';
    } else {
      limit = parsedLimit;
    }
  }

  let search: string | undefined;
  if (query.search !== undefined && query.search !== '') {
    if (typeof query.search !== 'string') {
      fields.search = 'Search must be a string';
    } else {
      const trimmed = query.search.trim();
      if (trimmed.length > 100) {
        fields.search = 'Search must be 100 characters or fewer';
      } else if (trimmed.length > 0) {
        search = trimmed;
      }
    }
  }

  if (Object.keys(fields).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters', fields);
  }

  return { status, search, page, limit };
}

export function validateCreateApplicationInput(
  body: unknown,
): CreateApplicationInput {
  if (typeof body !== 'object' || body === null) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }

  const record = body as Record<string, unknown>;
  const fields: Record<string, string> = {};

  const company = validateRequiredText(record.company, 'company', 'Company', 120, fields);
  const role = validateRequiredText(record.role, 'role', 'Role', 120, fields);
  const source = validateRequiredText(record.source, 'source', 'Source', 80, fields);

  let appliedDate = '';
  if (!isValidIsoDate(record.appliedDate)) {
    fields.appliedDate = 'Applied date must be a valid YYYY-MM-DD date';
  } else {
    appliedDate = record.appliedDate.trim();
  }

  let status: ApplicationStatus = 'applied';
  if (record.status !== undefined && record.status !== '') {
    if (!isValidStatus(record.status)) {
      fields.status = `Status must be one of: ${APPLICATION_STATUSES.join(', ')}`;
    } else {
      status = record.status;
    }
  }

  const nextFollowUp = validateOptionalDate(
    record.nextFollowUp,
    'nextFollowUp',
    'Next follow-up',
    fields,
  );
  const appliedAs = validateOptionalText(
    record.appliedAs,
    'appliedAs',
    'Applied as',
    160,
    fields,
  );
  const jobUrl = validateOptionalUrl(record.jobUrl, fields);
  const jobDescription = validateOptionalText(
    record.jobDescription,
    'jobDescription',
    'Job description',
    20000,
    fields,
  );
  const claimedSkills = validateOptionalText(
    record.claimedSkills,
    'claimedSkills',
    'Claimed skills',
    8000,
    fields,
  );
  const notes = validateNotes(record.notes, fields);

  if (Object.keys(fields).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', fields);
  }

  return {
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
  };
}

export function validateAppendStatusEventInput(
  body: unknown,
): AppendStatusEventInput {
  if (typeof body !== 'object' || body === null) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }

  const record = body as Record<string, unknown>;
  const fields: Record<string, string> = {};

  if (!isValidStatus(record.status)) {
    fields.status = `Status must be one of: ${APPLICATION_STATUSES.join(', ')}`;
  }

  const nextFollowUp = validateOptionalDate(
    record.nextFollowUp,
    'nextFollowUp',
    'Next follow-up',
    fields,
  );
  const notes = validateNotes(record.notes, fields);

  let occurredAt: string | undefined;
  if (record.occurredAt !== undefined && record.occurredAt !== null && record.occurredAt !== '') {
    if (typeof record.occurredAt !== 'string' || Number.isNaN(Date.parse(record.occurredAt))) {
      fields.occurredAt = 'Occurred at must be a valid ISO timestamp';
    } else {
      occurredAt = new Date(record.occurredAt).toISOString();
    }
  }

  if (Object.keys(fields).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', fields);
  }

  return {
    status: record.status as ApplicationStatus,
    nextFollowUp,
    notes,
    occurredAt,
  };
}

export function validateUpdateApplicationInput(
  body: unknown,
): UpdateApplicationInput {
  if (typeof body !== 'object' || body === null) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }

  const record = body as Record<string, unknown>;
  const fields: Record<string, string> = {};
  const result: UpdateApplicationInput = {};

  if ('company' in record) {
    result.company = validateRequiredText(record.company, 'company', 'Company', 120, fields);
  }
  if ('role' in record) {
    result.role = validateRequiredText(record.role, 'role', 'Role', 120, fields);
  }
  if ('source' in record) {
    result.source = validateRequiredText(record.source, 'source', 'Source', 80, fields);
  }
  if ('appliedDate' in record) {
    if (!isValidIsoDate(record.appliedDate)) {
      fields.appliedDate = 'Applied date must be a valid YYYY-MM-DD date';
    } else {
      result.appliedDate = record.appliedDate.trim();
    }
  }
  if ('appliedAs' in record) {
    result.appliedAs = validateOptionalText(
      record.appliedAs,
      'appliedAs',
      'Applied as',
      160,
      fields,
    );
  }
  if ('jobUrl' in record) {
    result.jobUrl = validateOptionalUrl(record.jobUrl, fields);
  }
  if ('jobDescription' in record) {
    result.jobDescription = validateOptionalText(
      record.jobDescription,
      'jobDescription',
      'Job description',
      20000,
      fields,
    );
  }
  if ('claimedSkills' in record) {
    result.claimedSkills = validateOptionalText(
      record.claimedSkills,
      'claimedSkills',
      'Claimed skills',
      8000,
      fields,
    );
  }
  if ('status' in record) {
    if (!isValidStatus(record.status)) {
      fields.status = `Status must be one of: ${APPLICATION_STATUSES.join(', ')}`;
    } else {
      result.status = record.status;
    }
  }
  if ('nextFollowUp' in record) {
    result.nextFollowUp = validateOptionalDate(
      record.nextFollowUp,
      'nextFollowUp',
      'Next follow-up',
      fields,
    );
  }
  if ('notes' in record) {
    result.notes = validateNotes(record.notes, fields);
  }

  if (
    Object.keys(fields).length === 0 &&
    result.company === undefined &&
    result.role === undefined &&
    result.source === undefined &&
    result.appliedDate === undefined &&
    result.appliedAs === undefined &&
    result.jobUrl === undefined &&
    result.jobDescription === undefined &&
    result.claimedSkills === undefined &&
    result.status === undefined &&
    result.nextFollowUp === undefined &&
    result.notes === undefined
  ) {
    throw new AppError(400, 'VALIDATION_ERROR', 'At least one field must be provided');
  }

  if (Object.keys(fields).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', fields);
  }

  return result;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateRegisterInput(body: unknown): RegisterInput {
  if (typeof body !== 'object' || body === null) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }

  const record = body as Record<string, unknown>;
  const fields: Record<string, string> = {};

  const name = validateRequiredText(record.name, 'name', 'Name', 80, fields);

  let email = '';
  if (typeof record.email !== 'string' || record.email.trim().length === 0) {
    fields.email = 'Email is required';
  } else {
    const normalized = record.email.trim().toLowerCase();
    if (normalized.length > 254 || !EMAIL_PATTERN.test(normalized)) {
      fields.email = 'Please enter a valid email address';
    } else {
      email = normalized;
    }
  }

  let password = '';
  if (typeof record.password !== 'string' || record.password.length === 0) {
    fields.password = 'Password is required';
  } else if (record.password.length < 8) {
    fields.password = 'Password must be at least 8 characters';
  } else if (record.password.length > 128) {
    fields.password = 'Password must be 128 characters or fewer';
  } else {
    password = record.password;
  }

  if (Object.keys(fields).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', fields);
  }

  return { name, email, password };
}

export function validateLoginInput(body: unknown): LoginInput {
  if (typeof body !== 'object' || body === null) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }

  const record = body as Record<string, unknown>;
  const fields: Record<string, string> = {};

  let email = '';
  if (typeof record.email !== 'string' || record.email.trim().length === 0) {
    fields.email = 'Email is required';
  } else {
    const normalized = record.email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalized)) {
      fields.email = 'Please enter a valid email address';
    } else {
      email = normalized;
    }
  }

  let password = '';
  if (typeof record.password !== 'string' || record.password.length === 0) {
    fields.password = 'Password is required';
  } else {
    password = record.password;
  }

  if (Object.keys(fields).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', fields);
  }

  return { email, password };
}

export function validatePasscodeInput(body: unknown): PasscodeInput {
  if (typeof body !== 'object' || body === null) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }

  const record = body as Record<string, unknown>;
  if (typeof record.passcode !== 'string' || record.passcode.trim().length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Passcode is required', {
      passcode: 'Passcode is required',
    });
  }

  const trimmed = record.passcode.trim();
  if (trimmed.length > 128) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Passcode is too long', {
      passcode: 'Passcode must be 128 characters or fewer',
    });
  }

  return { passcode: trimmed };
}

export interface ValidatedIngestPayload {
  externalSource: string;
  record: ExternalApplicationRecord;
}

export function validateIngestApplicationInput(body: unknown): ValidatedIngestPayload {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object');
  }

  const raw = body as Record<string, unknown>;
  const fields: Record<string, string> = {};

  const company = validateRequiredText(raw.company, 'company', 'Company', 120, fields);
  const role = validateRequiredText(raw.role, 'role', 'Role', 120, fields);

  const sourceInput = validateOptionalText(raw.source, 'source', 'Source', 80, fields);
  const source = sourceInput || 'Email';

  const todayIso = new Date().toISOString().slice(0, 10);
  const appliedDate =
    validateOptionalDate(raw.appliedDate, 'appliedDate', 'Applied date', fields) ?? todayIso;

  let status: ApplicationStatus = 'applied';
  if (raw.status !== undefined && raw.status !== null && raw.status !== '') {
    if (!isValidStatus(raw.status)) {
      fields.status = `Status must be one of: ${APPLICATION_STATUSES.join(', ')}`;
    } else {
      status = raw.status;
    }
  }

  const nextFollowUp = validateOptionalDate(
    raw.nextFollowUp,
    'nextFollowUp',
    'Next follow-up',
    fields,
  );
  const appliedAs = validateOptionalText(
    raw.appliedAs,
    'appliedAs',
    'Applied as',
    160,
    fields,
  );
  const jobUrl = validateOptionalUrl(raw.jobUrl, fields);
  const jobDescription = validateOptionalText(
    raw.jobDescription,
    'jobDescription',
    'Job description',
    20000,
    fields,
  );
  const claimedSkills = validateOptionalText(
    raw.claimedSkills,
    'claimedSkills',
    'Claimed skills',
    8000,
    fields,
  );
  const notes = validateNotes(raw.notes, fields);

  const externalSourceInput = validateOptionalText(
    raw.externalSource,
    'externalSource',
    'External source',
    64,
    fields,
  );
  const externalSource = (externalSourceInput || 'instinct').toLowerCase();

  const externalIdInput = validateOptionalText(
    raw.externalId,
    'externalId',
    'External ID',
    200,
    fields,
  );

  let occurredAt: string | undefined;
  if (raw.occurredAt !== undefined && raw.occurredAt !== null && raw.occurredAt !== '') {
    if (typeof raw.occurredAt !== 'string' || Number.isNaN(Date.parse(raw.occurredAt))) {
      fields.occurredAt = 'Occurred at must be a valid ISO timestamp';
    } else {
      occurredAt = new Date(raw.occurredAt).toISOString();
    }
  }

  if (Object.keys(fields).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', fields);
  }

  const externalId = externalIdInput || deriveExternalId(company, role, appliedDate);

  return {
    externalSource,
    record: {
      externalId,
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
      occurredAt,
    },
  };
}
