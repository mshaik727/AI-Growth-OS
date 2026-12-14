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
  source: 'google_places' | 'geoapify' | 'manual' | 'other';
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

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
}

export interface CrawlResult {
  url: string;
  title: string;
  content: string;
  textContent: string;
  metadata: Record<string, unknown>;
  success: boolean;
  error?: string;
}

export interface ProviderConfig {
  name: string;
  apiKey: string;
  baseUrl?: string;
  rateLimit?: number;
  enabled: boolean;
  maxDailyRequests?: number;
}

export interface ProviderQuota {
  provider: string;
  dailyLimit: number;
  usedToday: number;
  lastReset: Date;
}