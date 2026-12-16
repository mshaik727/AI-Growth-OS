import { OpenRouterService, OpenRouterMessage } from './OpenRouterService';
import { getDatabase } from '../db';
import { Lead } from '../models/ResearchTask';
import { DiscoveryResult } from '../providers';

export type ResearchLead = Pick<Lead | DiscoveryResult, 'name' | 'email' | 'phone' | 'website' | 'address' | 'latitude' | 'longitude' | 'category' | 'description' | 'source' | 'metadata'>;

export interface ResearchResult {
  taskId: string;
  query: string;
  location: string;
  analysis: string;
  verification: VerificationResult;
  leads: ResearchLead[];
  sources: string[];
  timestamp: Date;
  qwenUsed: number;
  gemmaUsed: number;
}

export interface VerificationResult {
  status: 'verified' | 'needs_revision' | 'failed';
  issues: string[];
  unsupportedClaims: string[];
  weakEvidence: string[];
  contradictions: string[];
  qualityProblems: string[];
  areasNeedingResearch: string[];
}

export interface ResearchOrchestrationInput {
  taskId: string;
  query: string;
  location: string;
  leads: ResearchLead[];
  category?: string;
  maxLeads: number;
}

export class ResearchOrchestrationService {
  private openRouter: OpenRouterService;
  private db: ReturnType<typeof getDatabase>;

  private static readonly QWEN_MODEL = 'qwen/qwen3.8-27b:free';
  private static readonly GEMMA_MODEL = 'google/gemma-4-31b-it:free';

  constructor(apiKeyOrOpenRouter?: string | OpenRouterService, db?: ReturnType<typeof getDatabase>) {
    if (apiKeyOrOpenRouter instanceof OpenRouterService) {
      this.openRouter = apiKeyOrOpenRouter;
    } else {
      this.openRouter = new OpenRouterService(apiKeyOrOpenRouter);
    }
    this.db = db || getDatabase();
  }

  async orchestrateResearch(input: ResearchOrchestrationInput, abortSignal?: AbortSignal): Promise<ResearchResult> {
    const { taskId, query, location, leads } = input;

    const systemPrompt = `You are an AI research assistant analyzing business leads.
Given a search task and collected leads, provide a structured analysis and synthesis.`;

    const userPrompt = this.buildResearchPrompt(query, location, leads, input.maxLeads);

    const messages: OpenRouterMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ];

    const qwenResponse = await this.openRouter.generate({
      model: ResearchOrchestrationService.QWEN_MODEL,
      messages,
      max_tokens: 4000,
      temperature: 0.3,
      abortSignal
    });

    if (!qwenResponse?.choices?.[0]?.message?.content) {
      throw new Error('Invalid response from Qwen model');
    }

    const analysis = qwenResponse.choices[0].message.content;

    const verificationResult = await this.verifyAnalysis(analysis, leads, query, location, abortSignal);

    const result: ResearchResult = {
      taskId,
      query,
      location,
      analysis,
      verification: verificationResult,
      leads,
      sources: this.extractSources(leads),
      timestamp: new Date(),
      qwenUsed: 1,
      gemmaUsed: 1
    };

    return result;
  }

  private summarizeLeadSet(leads: ResearchLead[]): string {
    // Data minimization: never send names, emails, phone numbers, URLs,
    // street addresses, coordinates or raw metadata to an external model.
    const categories = new Map<string, number>();
    const sources = new Map<string, number>();
    let missingEmail = 0;
    let missingPhone = 0;
    let missingWebsite = 0;
    let missingAddress = 0;

    for (const lead of leads) {
      const category = lead.category || 'unspecified';
      const source = lead.source || 'unspecified';
      categories.set(category, (categories.get(category) || 0) + 1);
      sources.set(source, (sources.get(source) || 0) + 1);
      if (!lead.email) missingEmail++;
      if (!lead.phone) missingPhone++;
      if (!lead.website) missingWebsite++;
      if (!lead.address) missingAddress++;
    }

    return JSON.stringify({
      totalRecords: leads.length,
      countsByCategory: Object.fromEntries(categories),
      countsBySource: Object.fromEntries(sources),
      missingFieldCounts: {
        email: missingEmail,
        phone: missingPhone,
        website: missingWebsite,
        address: missingAddress
      }
    });
  }

  private buildResearchPrompt(query: string, location: string, leads: ResearchLead[], maxLeads: number): string {
    const aggregateSummary = this.summarizeLeadSet(leads);

    return `RESEARCH TASK ANALYSIS

Query: ${query}
Location: ${location}
Maximum Leads Requested: ${maxLeads}

ANONYMIZED AGGREGATE DATA (no individual lead details):
${aggregateSummary}

INSTRUCTIONS:
1. Analyze only the aggregate counts and patterns provided
2. Do not infer or invent individual businesses or contact details
3. Clearly state that this is aggregate analysis, not factual verification of individual records
4. Highlight data completeness limitations
5. Format your response with an analysis summary, key insights, data quality notes and recommendations.`;
  }

  private async verifyAnalysis(analysis: string, leads: ResearchLead[], query: string, location: string, abortSignal?: AbortSignal): Promise<VerificationResult> {
    const verificationPrompt = this.buildVerificationPrompt(analysis, leads, query, location);

    const verificationMessages: OpenRouterMessage[] = [
      { role: 'system', content: 'You are an independent AI researcher verifying another AI\'s analysis. Carefully examine the provided analysis and evidence, identifying any issues.' },
      { role: 'user', content: verificationPrompt }
    ];

    const gemmaResponse = await this.openRouter.generate({
      model: ResearchOrchestrationService.GEMMA_MODEL,
      messages: verificationMessages,
      max_tokens: 2000,
      temperature: 0.1,
      abortSignal
    });

    if (!gemmaResponse?.choices?.[0]?.message?.content) {
      return {
        status: 'failed',
        issues: ['Failed to get verification response from Gemma'],
        unsupportedClaims: [],
        weakEvidence: [],
        contradictions: [],
        qualityProblems: [],
        areasNeedingResearch: []
      };
    }

    return this.parseVerificationResponse(gemmaResponse.choices[0].message.content);
  }

  private buildVerificationPrompt(analysis: string, leads: ResearchLead[], query: string, location: string): string {
    const aggregateSummary = this.summarizeLeadSet(leads);

    return `AI QUALITY REVIEW (NOT INDEPENDENT FACT VERIFICATION)

ORIGINAL ANALYSIS:
${analysis}

ANONYMIZED AGGREGATE DATA:
${aggregateSummary}

RESEARCH QUERY: ${query}
LOCATION: ${location}

IMPORTANT LIMITATION:
You have not been given individual source documents or field-level evidence.
You cannot establish whether any individual business fact is true.
Assess only whether the analysis is consistent with the aggregate counts.
When evidence is insufficient, mark the result needs_revision and explain the limitation.
Do not describe this model review as factual verification.

Respond with a structured JSON:
{
  "status": "needs_revision|failed",
  "issues": ["limitations and issues found"],
  "unsupportedClaims": ["claims not supported by aggregate data"],
  "weakEvidence": ["missing evidence"],
  "contradictions": ["inconsistencies found"],
  "qualityProblems": ["data quality issues"],
  "areasNeedingResearch": ["what requires source-level verification"]
}`;
  }

  private parseVerificationResponse(response: string): VerificationResult {
    try {
      const jsonMatch = response.match(/\{[\s\S]*?\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          status: parsed.status || 'failed',
          issues: Array.isArray(parsed.issues) ? parsed.issues : [],
          unsupportedClaims: Array.isArray(parsed.unsupportedClaims) ? parsed.unsupportedClaims : [],
          weakEvidence: Array.isArray(parsed.weakEvidence) ? parsed.weakEvidence : [],
          contradictions: Array.isArray(parsed.contradictions) ? parsed.contradictions : [],
          qualityProblems: Array.isArray(parsed.qualityProblems) ? parsed.qualityProblems : [],
          areasNeedingResearch: Array.isArray(parsed.areasNeedingResearch) ? parsed.areasNeedingResearch : []
        };
      }
    } catch (e) {
      // JSON parsing failed, return default
    }

    return {
      status: 'failed',
      issues: ['Failed to parse verification response'],
      unsupportedClaims: [],
      weakEvidence: [],
      contradictions: [],
      qualityProblems: [],
      areasNeedingResearch: []
    };
  }

  private extractSources(leads: ResearchLead[]): string[] {
    const sources = new Set<string>();
    for (const lead of leads) {
      if (lead.source) {
        sources.add(lead.source);
      }
    }
    return Array.from(sources);
  }
}