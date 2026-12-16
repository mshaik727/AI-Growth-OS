import { randomUUID } from 'crypto';

export interface ResearchTask {
  id: string;
  query: string;
  location: string;
  category?: string;
  maxLeads: number;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  results?: Lead[];
  createdAt: Date;
  completedAt?: Date;
  startedAt?: Date;
  leaseExpiresAt?: Date;
  attemptCount?: number;
  lastError?: string;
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
  source: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface ResearchTaskInput {
  query: string;
  location: string;
  category?: string;
  maxLeads?: number;
}

export class ResearchTaskModel {
  static generateId(): string {
    return randomUUID();
  }

  static fromDbRow(row: any): ResearchTask {
    return {
      id: row.id,
      query: row.query,
      location: row.location,
      category: row.category,
      maxLeads: row.max_leads,
      status: row.status,
      results: row.results_json ? JSON.parse(row.results_json) : undefined,
      createdAt: new Date(row.created_at),
      completedAt: row.completed_at ? new Date(row.completed_at) : undefined,
      startedAt: row.started_at ? new Date(row.started_at) : undefined,
      leaseExpiresAt: row.lease_expires_at ? new Date(row.lease_expires_at) : undefined,
      attemptCount: Number(row.attempt_count || 0),
      lastError: row.last_error || undefined,
    };
  }

  static toDbRow(input: ResearchTaskInput, id?: string): Record<string, any> {
    const now = new Date().toISOString();
    return {
      id: id || randomUUID(),
      query: input.query,
      location: input.location,
      category: input.category || null,
      max_leads: input.maxLeads || 50,
      status: 'pending',
      results_json: null,
      created_at: now,
      completed_at: null,
      updated_at: now,
      started_at: null,
      lease_expires_at: null,
      attempt_count: 0,
      last_error: null,
    };
  }
}