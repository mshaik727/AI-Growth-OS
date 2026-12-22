import { randomUUID } from 'crypto';

export const LEAD_SOURCES = [
  'google_places',
  'geoapify',
  'openstreetmap',
  'bright-data-serp',
  'langsearch',
  'bright-data-web-scraper',
  'locationiq',
  'tavily',
  'serpapi',
  'manual',
  'other',
] as const;

export type LeadSource = (typeof LEAD_SOURCES)[number];

const leadSourceSet = new Set<string>(LEAD_SOURCES);

export function isLeadSource(
  value: unknown
): value is LeadSource {
  return typeof value === 'string' && leadSourceSet.has(value);
}

export const PROVIDER_SOURCE_MAP = {
  'google-places': 'google_places',
  google_places: 'google_places',

  geoapify: 'geoapify',

  openstreetmap: 'openstreetmap',

  'bright-data-serp': 'bright-data-serp',
  bright_data_serp: 'bright-data-serp',

  langsearch: 'langsearch',

  'bright-data-web-scraper': 'bright-data-web-scraper',
  bright_data_scraper: 'bright-data-web-scraper',
  bright_data_web_scraper: 'bright-data-web-scraper',

  locationiq: 'locationiq',
  tavily: 'tavily',
  serpapi: 'serpapi',

  manual: 'manual',
  other: 'other',
} as const;

export function normalizeLeadSource(
  value: unknown
): {
  source: LeadSource;
  legacySource?: string;
} {
  if (typeof value !== 'string' || value.length === 0) {
    return {
      source: 'other',
      legacySource: String(value ?? 'missing'),
    };
  }

  const normalized =
    PROVIDER_SOURCE_MAP[
      value as keyof typeof PROVIDER_SOURCE_MAP
    ];

  if (normalized) {
    const input = value as string;
    const isLegacyUnderscore =
      input.includes('_') && input !== normalized;
    return {
      source: normalized,
      legacySource: isLegacyUnderscore ? input : undefined,
    };
  }

  return {
    source: 'other',
    legacySource: value,
  };
}

export interface Lead {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  website?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  category: string;
  description?: string;
  source: LeadSource;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date;
}

export interface LeadInput {
  name: string;
  email?: string;
  phone?: string;
  website?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  category: string;
  description?: string;
  source?: LeadSource | string;
  metadata?: Record<string, unknown>;
}

export interface LeadDbRow {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  website: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  category: string;
  description: string | null;
  source: string;
  metadata: string | Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export class MetadataValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MetadataValidationError';
  }
}

function isPlainRecord(
  value: unknown
): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);

  return (
    prototype === Object.prototype ||
    prototype === null
  );
}

export function parseMetadata(
  input: unknown
): Record<string, unknown> {
  if (
    input === null ||
    input === undefined ||
    input === ''
  ) {
    return {};
  }

  let parsed: unknown = input;

  if (typeof input === 'string') {
    try {
      parsed = JSON.parse(input);
    } catch {
      throw new MetadataValidationError(
        'Lead metadata contains invalid JSON'
      );
    }
  }

  if (!isPlainRecord(parsed)) {
    throw new MetadataValidationError(
      'Lead metadata must be a plain JSON object'
    );
  }

  return parsed;
}

function parseDbDate(
  value: unknown,
  field: string
): Date {
  if (
    typeof value !== 'string' &&
    !(value instanceof Date)
  ) {
    throw new Error(`Invalid database date: ${field}`);
  }

  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    throw new Error(`Invalid database date: ${field}`);
  }

  return date;
}

function parseDbCoordinate(
  value: unknown,
  field: string,
  minimum: number,
  maximum: number
): number | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }

  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < minimum ||
    value > maximum
  ) {
    throw new Error(`Invalid coordinate: ${field}`);
  }

  return value;
}

const LEAD_FIELD_LIMITS: Record<string, number> = {
  name: 200, email: 320, phone: 80, website: 2048, address: 500,
  category: 120, description: 4000,
};
const MAX_LEAD_METADATA_BYTES = 64 * 1024;

export class LeadModel {
  static generateId(): string {
    return randomUUID();
  }

  static fromDbRow(row: LeadDbRow): Lead {
    if (
      !row.id?.trim() ||
      !row.name?.trim() ||
      !row.category?.trim()
    ) {
      throw new Error(
        'Invalid database lead: required fields missing'
      );
    }

    const metadata = parseMetadata(row.metadata);

    const normalized = normalizeLeadSource(row.source);

    if (normalized.legacySource !== undefined) {
      metadata._legacySource = normalized.legacySource;
    }

    return {
      id: row.id,
      name: row.name,
      email: row.email ?? undefined,
      phone: row.phone ?? undefined,
      website: row.website ?? undefined,
      address: row.address ?? undefined,
      latitude: parseDbCoordinate(
        row.latitude,
        'latitude',
        -90,
        90
      ),
      longitude: parseDbCoordinate(
        row.longitude,
        'longitude',
        -180,
        180
      ),
      category: row.category,
      description: row.description ?? undefined,
      source: normalized.source,
      metadata,
      createdAt: parseDbDate(
        row.created_at,
        'created_at'
      ),
      updatedAt: parseDbDate(
        row.updated_at,
        'updated_at'
      ),
      deletedAt: row.deleted_at
        ? parseDbDate(row.deleted_at, 'deleted_at')
        : undefined,
    };
  }

  static toDbRow(input: LeadInput, id?: string): LeadDbRow {
    if (!input.name?.trim()) {
      throw new Error('Lead name is required');
    }

    if (!input.category?.trim()) {
      throw new Error('Lead category is required');
    }

    for (const [field, maxLength] of Object.entries(LEAD_FIELD_LIMITS)) {
      const fieldValue = (input as unknown as Record<string, unknown>)[field];
      if (fieldValue === undefined || fieldValue === null) continue;
      if (typeof fieldValue !== 'string') throw new Error(`Invalid lead field type: ${field}`);
      if (fieldValue.length > maxLength) throw new Error(`Lead field exceeds maximum length: ${field}`);
      if ((field === 'name' || field === 'category') && !fieldValue.trim()) throw new Error(`Lead field cannot be empty: ${field}`);
    }
    if (input.email && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(input.email)) {
      throw new Error('Invalid lead email candidate');
    }
    if (input.website) {
      let website: URL;
      try { website = new URL(input.website); }
      catch { throw new Error('Invalid lead website candidate'); }
      if (website.protocol !== 'http:' && website.protocol !== 'https:') {
        throw new Error('Lead website candidate must use HTTP or HTTPS');
      }
    }

    const metadata = parseMetadata(input.metadata);

    const normalized = normalizeLeadSource(
      input.source ?? 'manual'
    );

    if (normalized.legacySource !== undefined) {
      metadata._legacySource ??= normalized.legacySource;
    }

    const serializedMetadata = JSON.stringify(metadata);

    if (typeof serializedMetadata !== 'string') {
      throw new MetadataValidationError(
        'Lead metadata could not be serialized'
      );
    }
    if (Buffer.byteLength(serializedMetadata, 'utf8') > MAX_LEAD_METADATA_BYTES) {
      throw new MetadataValidationError('Lead metadata exceeds the 64 KB limit');
    }

    let latitude: number | null;
    let longitude: number | null;

    if (input.latitude !== undefined) {
      if (
        typeof input.latitude !== 'number' ||
        !Number.isFinite(input.latitude) ||
        input.latitude < -90 ||
        input.latitude > 90
      ) {
        throw new Error('Invalid latitude coordinate');
      }
      latitude = input.latitude;
    } else {
      latitude = null;
    }

    if (input.longitude !== undefined) {
      if (
        typeof input.longitude !== 'number' ||
        !Number.isFinite(input.longitude) ||
        input.longitude < -180 ||
        input.longitude > 180
      ) {
        throw new Error('Invalid longitude coordinate');
      }
      longitude = input.longitude;
    } else {
      longitude = null;
    }

    const now = new Date().toISOString();

    return {
      id: id ?? randomUUID(),
      name: input.name,
      email: input.email ?? null,
      phone: input.phone ?? null,
      website: input.website ?? null,
      address: input.address ?? null,
      latitude,
      longitude,
      category: input.category,
      description: input.description ?? null,
      source: normalized.source,
      metadata: serializedMetadata,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
  }
}