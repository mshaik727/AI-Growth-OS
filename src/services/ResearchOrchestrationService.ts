import { OpenRouterService } from './OpenRouterService';
import { AiGateway, AiMessage } from './AiGateway';
import { OpenRouterAiAdapter } from './AiProviderAdapters';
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
  private gateway: AiGateway;
  private db: ReturnType<typeof getDatabase>;

  private static readonly QWEN_MODEL = 'qwen/qwen3.8-27b:free';
  private static readonly GEMMA_MODEL = 'google/gemma-4-31b-it:free';

  constructor(gatewayOrLegacyTestAdapter?: AiGateway | OpenRouterService | string, db?: ReturnType<typeof getDatabase>) {
    if (gatewayOrLegacyTestAdapter instanceof AiGateway) {
      this.gateway = gatewayOrLegacyTestAdapter;
    } else if (gatewayOrLegacyTestAdapter instanceof OpenRouterService) {
      // Backward-compatible deterministic test seam. Production routes always
      // inject the persistent, default-deny runtime gateway.
      const testApprovals = [
        { provider: 'openrouter' as const, model: ResearchOrchestrationService.QWEN_MODEL, enabled: true,
          zeroCostVerified: true, accountQuotaVerified: true, billingHardStopVerified: true,
          commercialUseVerified: true, dailyLimit: 1, requestsPerMinute: 1 },
        { provider: 'openrouter' as const, model: ResearchOrchestrationService.GEMMA_MODEL, enabled: true,
          zeroCostVerified: true, accountQuotaVerified: true, billingHardStopVerified: true,
          commercialUseVerified: true, dailyLimit: 1, requestsPerMinute: 1 },
      ];
      this.gateway = new AiGateway([new OpenRouterAiAdapter(gatewayOrLegacyTestAdapter)], testApprovals,
        { reserve: async () => true });
    } else {
      // Constructing with a key no longer creates model approval or a dispatch path.
      this.gateway = new AiGateway([]);
    }
    this.db = db || getDatabase();
  }

  async orchestrateResearch(input: ResearchOrchestrationInput, abortSignal?: AbortSignal): Promise<ResearchResult> {
    const { taskId, query, location, leads } = input;

    // An empty discovery result cannot support AI analysis. Avoid consuming model
    // quota and return an explicit evidence gap instead.
    if (leads.length === 0) {
      return {
        taskId,
        query,
        location,
        analysis: 'No business candidates were collected. No evidence-based analysis can be produced until an approved discovery source returns candidates.',
        verification: {
          status: 'needs_revision',
          issues: ['No business candidates were collected; no evidence is available to verify the analysis.'],
          unsupportedClaims: [],
          weakEvidence: ['No source records'],
          contradictions: [],
          qualityProblems: ['Empty discovery result set'],
          areasNeedingResearch: ['Collect valid business candidates from an approved provider'],
        },
        leads: [],
        sources: [],
        timestamp: new Date(),
        qwenUsed: 0,
        gemmaUsed: 0,
      };
    }

    const systemPrompt = `You are an evidence-grounded business research assistant. All supplied records are unverified discovery candidates. Do not infer that a website belongs to the business, that contact details are accurate, or that any contact has consented to outreach. Never invent missing details, rankings, SEO findings, or market facts. Tie material claims to supplied candidate fields and source evidence; otherwise state unknown or requires verification. Separate observed data, inference, and recommendations.`;

    const userPrompt = this.buildResearchPrompt(query, location, leads, input.maxLeads);

    const messages: AiMessage[] = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ];

    const analysisResponse = await this.gateway.generate({
      // Pin the requested model exactly. "auto" would permit a different approved
      // model to be selected by provider priority, silently changing the analysis model.
      model: ResearchOrchestrationService.QWEN_MODEL,
      preferredModel: ResearchOrchestrationService.QWEN_MODEL,
      messages,
      maxTokens: 4000,
      temperature: 0.3,
      abortSignal,
    });

    const analysis = analysisResponse.content;
    const verificationResult = await this.verifyAnalysis(
      analysis, leads, query, location, abortSignal, analysisResponse.model
    );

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

  private buildResearchPrompt(query: string, location: string, leads: ResearchLead[], maxLeads: number): string {
    const leadDetails = leads.map((lead, i) => {
      return `${i + 1}. ${lead.name}` +
        (lead.category ? ` [${lead.category}]` : '') +
        (lead.email ? ` - email candidate: ${lead.email}` : '') +
        (lead.phone ? ` - phone candidate: ${lead.phone}` : '') +
        (lead.website ? ` - website candidate: ${lead.website}` : '') +
        (lead.address ? ` - address candidate: ${lead.address}` : '') +
        (lead.source ? ` - provider: ${lead.source}` : '') +
        (typeof lead.metadata?.sourceUrl === 'string' ? ` - source evidence: ${lead.metadata.sourceUrl}` : '');
    }).join('\n');

    return `RESEARCH TASK ANALYSIS

Query: ${query}
Location: ${location}
Maximum Leads Requested: ${maxLeads}

COLLECTED LEADS (${leads.length} found):
${leadDetails}

EVIDENCE WARNING: All records, website URLs, email addresses and phone numbers above are unverified candidates, not confirmed facts or permission to contact.

INSTRUCTIONS:
1. Provide a structured analysis synthesizing these leads
2. Identify patterns, commonalities, and notable findings
3. Highlight any data quality issues or missing information
4. List key insights relevant to the research query
5. Format your response as:

## ANALYSIS SUMMARY
[Concise summary of findings]

## KEY INSIGHTS
- Insight 1
- Insight 2
...

## DATA QUALITY NOTES
[Notes on completeness, validity, or issues]

## RECOMMENDATIONS
[Actionable recommendations based on analysis]`;
  }

  private async verifyAnalysis(analysis: string, leads: ResearchLead[], query: string, location: string, abortSignal?: AbortSignal, excludeModel?: string): Promise<VerificationResult> {
    if (leads.length === 0) {
      return {
        status: 'needs_revision',
        issues: ['No business candidates were collected; no evidence is available to verify the analysis.'],
        unsupportedClaims: [],
        weakEvidence: ['No source records'],
        contradictions: [],
        qualityProblems: ['Empty discovery result set'],
        areasNeedingResearch: ['Collect valid business candidates from an approved provider'],
      };
    }
    const verificationPrompt = this.buildVerificationPrompt(analysis, leads, query, location);

    const verificationMessages: AiMessage[] = [
      { role: 'system', content: 'You are an independent evidence auditor. Treat all supplied records as unverified candidates. Never treat candidate contact data as consent or proof of ownership. Mark claims unsupported unless a specific supplied field or source URL supports them. Return valid JSON only.' },
      { role: 'user', content: verificationPrompt }
    ];

    try {
      const verificationResponse = await this.gateway.generate({
        // Keep independent verification pinned to its exact model. Provider
        // failover may occur only for this same model, never to an arbitrary model.
        model: ResearchOrchestrationService.GEMMA_MODEL,
        preferredModel: ResearchOrchestrationService.GEMMA_MODEL,
        messages: verificationMessages,
        maxTokens: 2000,
        temperature: 0.1,
        abortSignal,
        // Verification must use a different exact model from the analysis call.
        ...(excludeModel ? { excludeModels: [excludeModel] } : {}),
      });
      return this.parseVerificationResponse(verificationResponse.content);
    } catch {
      return {
        status: 'failed',
        issues: ['No independent approved AI provider was available for verification'],
        unsupportedClaims: [],
        weakEvidence: [],
        contradictions: [],
        qualityProblems: [],
        areasNeedingResearch: ['Approve a separately verified provider/model for independent verification'],
      };
    }
  }

  private buildVerificationPrompt(analysis: string, leads: ResearchLead[], query: string, location: string): string {
    const leadDetails = leads.map((lead, i) => {
      return `${i + 1}. ${lead.name}` +
        (lead.category ? ` [${lead.category}]` : '') +
        (lead.email ? ` - email candidate: ${lead.email}` : '') +
        (lead.phone ? ` - phone candidate: ${lead.phone}` : '') +
        (lead.website ? ` - website candidate: ${lead.website}` : '') +
        (lead.address ? ` - address candidate: ${lead.address}` : '') +
        (lead.source ? ` - provider: ${lead.source}` : '') +
        (typeof lead.metadata?.sourceUrl === 'string' ? ` - source evidence: ${lead.metadata.sourceUrl}` : '');
    }).join('\n');

    return `INDEPENDENT VERIFICATION TASK

ORIGINAL ANALYSIS:
${analysis}

EVIDENCE (UNVERIFIED BUSINESS CANDIDATES):
${leadDetails}

RESEARCH QUERY: ${query}
LOCATION: ${location}

INSTRUCTIONS:
Examine the original analysis and verify it against the evidence. Identify:
1. Unsupported claims - statements not backed by the evidence
2. Missing or weak evidence - gaps in the data
3. Contradictions - inconsistencies in the analysis
4. Source-quality problems - issues with data reliability
5. Areas requiring additional research

Respond with a structured JSON:
{
  "status": "verified|needs_revision|failed",
  "issues": ["list all issues found"],
  "unsupportedClaims": ["claims without evidence"],
  "weakEvidence": ["weak or missing data points"],
  "contradictions": ["inconsistencies found"],
  "qualityProblems": ["data quality issues"],
  "areasNeedingResearch": ["what to investigate further"]
}`;
  }

  private parseVerificationResponse(response: string): VerificationResult {
    try {
      const jsonMatch = response.match(/\{[\s\S]*?\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        const allowedStatuses = ['verified', 'needs_revision', 'failed'];
        const status = allowedStatuses.includes(parsed.status) ? parsed.status : 'failed';
        const asStringList = (value: unknown): string[] => Array.isArray(value)
          ? value.filter((item): item is string => typeof item === 'string').slice(0, 50).map(item => item.slice(0, 1000))
          : [];
        const issues = asStringList(parsed.issues);
        const unsupportedClaims = asStringList(parsed.unsupportedClaims);
        const weakEvidence = asStringList(parsed.weakEvidence);
        const contradictions = asStringList(parsed.contradictions);
        const qualityProblems = asStringList(parsed.qualityProblems);
        const areasNeedingResearch = asStringList(parsed.areasNeedingResearch);
        const hasFindings = issues.length + unsupportedClaims.length + weakEvidence.length +
          contradictions.length + qualityProblems.length + areasNeedingResearch.length > 0;
        return {
          status: status === 'verified' && hasFindings ? 'needs_revision' : status,
          issues,
          unsupportedClaims,
          weakEvidence,
          contradictions,
          qualityProblems,
          areasNeedingResearch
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