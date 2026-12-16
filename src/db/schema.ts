import Database from 'better-sqlite3';
import { openDB, DB } from 'idb';

export interface DatabaseSchema {
  leads: TableDef & {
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
    fts_tokens: string | null;
    vector_embedding: number[] | null;
    created_at: string;
    updated_at: string;
    deleted_at: string | null;
    verification_status: 'pending' | 'verified' | 'rejected';
    confidence: number | null;
  };
  research_tasks: TableDef & {
    id: string;
    query: string;
    location: string;
    category: string | null;
    max_leads: number;
    status: 'pending' | 'processing' | 'completed' | 'failed';
    results_json: string | null;
    created_at: string;
    completed_at: string | null;
  };
  provider_quotas: TableDef & {
    provider: string;
    daily_limit: number;
    used_today: number;
    last_reset: string;
  };
  crawl_cache: TableDef & {
    url: string;
    title: string | null;
    content_hash: string;
    cached_at: string;
    expires_at: string;
  };
  provider_usage: TableDef & {
    provider: string;
    endpoint: string;
    count: number;
    date: string;
  };
}

interface TableDef {
  _keyof_: never;
}