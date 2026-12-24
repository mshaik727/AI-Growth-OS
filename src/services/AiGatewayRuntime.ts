import { LeadDatabase } from '../db';
import { AiGateway, AiModelApproval, AiProviderId, AiQuotaReservation } from './AiGateway';
import { FreeLLMAPIAdapter, GoogleAIStudioAdapter, OpenRouterAiAdapter } from './AiProviderAdapters';
import { OpenRouterService } from './OpenRouterService';

export interface AiGatewayRuntimeConfig {
  OPENROUTER_API_KEY?: string;
  OPENROUTER_BASE_URL?: string;
  FREE_LLMAPI_API_KEY?: string;
  FREE_LLMAPI_BASE_URL?: string;
  GEMINI_API_KEY?: string;
}

/**
 * Build the production gateway from persistent approvals only.
 * Credentials configure adapters; they never create an approval.
 * Empty approvals, missing quota storage, or invalid evidence leave dispatch closed.
 */
export function createRuntimeAiGateway(db: LeadDatabase, config: AiGatewayRuntimeConfig): AiGateway {
  const stored = db.getAiModelApprovals();
  const approvals: AiModelApproval[] = stored.map(row => ({
    provider: row.provider as AiProviderId,
    model: row.model,
    enabled: row.enabled,
    zeroCostVerified: row.zeroCostVerified,
    accountQuotaVerified: row.accountQuotaVerified,
    billingHardStopVerified: row.billingHardStopVerified,
    commercialUseVerified: row.commercialUseVerified,
    dailyLimit: row.dailyLimit,
    requestsPerMinute: row.requestsPerMinute,
  }));

  const expectedRoutes: Record<string, string> = {};
  for (const row of stored) {
    if (row.provider !== 'freellmapi') continue;
    try {
      const evidence = JSON.parse(row.evidenceJson || '{}');
      if (typeof evidence.expectedRoutedVia === 'string' && evidence.expectedRoutedVia.trim()) {
        expectedRoutes[row.model] = evidence.expectedRoutedVia.trim();
      }
    } catch {
      // Malformed evidence is not an approval and cannot configure an upstream route.
    }
  }

  const openRouter = new OpenRouterService(config.OPENROUTER_API_KEY, config.OPENROUTER_BASE_URL);
  const adapters = [
    new FreeLLMAPIAdapter(
      config.FREE_LLMAPI_API_KEY,
      config.FREE_LLMAPI_BASE_URL || 'http://127.0.0.1:31415/v1',
      expectedRoutes,
    ),
    new OpenRouterAiAdapter(openRouter),
    new GoogleAIStudioAdapter(config.GEMINI_API_KEY),
  ];

  const quotaReservations: AiQuotaReservation = {
    reserve: async (provider, model, dailyLimit, requestsPerMinute) =>
      db.reserveAiQuotaSlotAtomic(provider, model, dailyLimit, requestsPerMinute),
  };

  return new AiGateway(adapters, approvals, quotaReservations);
}
