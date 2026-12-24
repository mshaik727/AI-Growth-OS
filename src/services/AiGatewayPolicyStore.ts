import { LeadDatabase } from '../db';
import { AiModelApproval, AiProviderId, AiQuotaReservation } from './AiGateway';

/**
 * SQLite-backed policy source for the Internal AI Gateway.
 * Empty approval storage is the production default; credentials do not create approvals.
 */
export class AiGatewayPolicyStore implements AiQuotaReservation {
  constructor(private readonly db: LeadDatabase) {}

  getApprovals(): AiModelApproval[] {
    return this.db.getEnabledAiModelApprovals().map(row => ({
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
  }

  async reserve(provider: AiProviderId, model: string, dailyLimit: number, requestsPerMinute: number): Promise<boolean> {
    return this.db.reserveAiQuotaSlot(provider, model, dailyLimit, requestsPerMinute);
  }
}
