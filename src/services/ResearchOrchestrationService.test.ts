import { OpenRouterService, OpenRouterMessage, OpenRouterResponse } from './OpenRouterService';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function runTests(): Promise<void> {
  let passed = 0;
  let failed = 0;

  function test(name: string, fn: () => void | Promise<void>): Promise<void> {
    return (async () => {
      try {
        await fn();
        console.log(`  ✓ ${name}`);
        passed++;
      } catch (e) {
        console.log(`  ✗ ${name}: ${(e as Error).message}`);
        failed++;
      }
    })();
  }

  console.log('ResearchOrchestrationService Tests');
  console.log('====================================');

  class MockOpenRouterService extends OpenRouterService {
    private responses: OpenRouterResponse[] = [];
    private currentResponseIndex = 0;
    private callCount = 0;
    private requestedModels: string[] = [];

    constructor() {
      super('mock-api-key');
    }

    queueResponse(response: OpenRouterResponse): void {
      this.responses.push(response);
    }

    async generate(request: {
      model: string;
      messages: OpenRouterMessage[];
      max_tokens?: number;
      temperature?: number;
      abortSignal?: AbortSignal;
    }): Promise<OpenRouterResponse> {
      this.callCount++;
      this.requestedModels.push(request.model);
      if (request.abortSignal?.aborted) {
        throw new Error('Request cancelled by caller');
      }

      if (this.responses.length === 0) {
        return {
          id: 'mock-response',
          object: 'chat.completion',
          created: Date.now(),
          model: request.model,
          choices: [{
            index: 0,
            message: { role: 'assistant', content: 'Mock response' },
            finish_reason: 'stop'
          }]
        };
      }

      return this.responses[this.currentResponseIndex++] || this.responses[0];
    }

    reset(): void {
      this.currentResponseIndex = 0;
      this.callCount = 0;
      this.requestedModels = [];
      this.responses = [];
    }

    getCallCount(): number {
      return this.callCount;
    }

    getRequestedModels(): string[] {
      return [...this.requestedModels];
    }
  }

  // Import the actual ResearchOrchestrationService
  const { ResearchOrchestrationService } = require('./ResearchOrchestrationService');

  await Promise.all([
    // Sync tests
    test('ResearchOrchestrationService can be instantiated with API key', () => {
      const service = new ResearchOrchestrationService('test-key');
      assert(service !== undefined, 'service should be instantiated');
    }),

    test('ResearchOrchestrationService can be instantiated with mock service', () => {
      const mockOpenRouter = new MockOpenRouterService();
      const service = new ResearchOrchestrationService(mockOpenRouter as any);
      assert(service !== undefined, 'service should be instantiated with mock');
    }),

    test('buildResearchPrompt includes all required sections', async () => {
      const mockOpenRouter = new MockOpenRouterService();
      const service = new ResearchOrchestrationService(mockOpenRouter as any, null as any);

      const lead = {
        id: 'lead-1',
        name: 'Test Lead',
        category: 'business',
        source: 'test-source',
        metadata: { sourceUrl: 'https://example.test/source' },
        createdAt: new Date(),
        updatedAt: new Date()
      };

      const prompt = (service as any).buildResearchPrompt('research query', 'location', [lead], 50);

      assert(prompt.includes('RESEARCH TASK ANALYSIS'), 'should include task header');
      assert(prompt.includes('Query: research query'), 'should include query');
      assert(prompt.includes('Location: location'), 'should include location');
      assert(prompt.includes('Maximum Leads Requested: 50'), 'should include max leads');
      assert(prompt.includes('COLLECTED LEADS'), 'should include leads section');
      assert(prompt.includes('Test Lead'), 'should include lead name');
      assert(prompt.includes('provider: test-source'), 'should include provider provenance');
      assert(prompt.includes('source evidence: https://example.test/source'), 'should include source URL evidence');
      assert(prompt.includes('unverified candidates'), 'should warn that records are unverified candidates');
      assert(prompt.includes('INSTRUCTIONS:'), 'should include instructions');
    }),

    test('buildVerificationPrompt includes analysis and evidence', async () => {
      const mockOpenRouter = new MockOpenRouterService();
      const service = new ResearchOrchestrationService(mockOpenRouter as any, null as any);

      const lead = {
        id: 'lead-1',
        name: 'Evidence Lead',
        email: 'hello@example.test',
        phone: '+1 555 0100',
        website: 'https://example.test',
        category: 'business',
        source: 'evidence-source',
        metadata: { sourceUrl: 'https://example.test/evidence' },
        createdAt: new Date(),
        updatedAt: new Date()
      };

      const analysis = 'This is my analysis content';
      const prompt = (service as any).buildVerificationPrompt(analysis, [lead], 'query', 'location');

      assert(prompt.includes('INDEPENDENT VERIFICATION TASK'), 'should include header');
      assert(prompt.includes('ORIGINAL ANALYSIS'), 'should include original analysis section');
      assert(prompt.includes(analysis), 'should include analysis content');
      assert(prompt.includes('EVIDENCE'), 'should include evidence section');
      assert(prompt.includes('Evidence Lead'), 'should include lead evidence');
      assert(prompt.includes('email candidate'), 'should label contact values as candidates');
      assert(prompt.includes('source evidence: https://example.test/evidence'), 'should include source evidence URL');
      assert(prompt.includes('UNVERIFIED BUSINESS CANDIDATES'), 'should label the evidence as unverified');
    }),

    test('parseVerificationResponse correctly parses valid JSON', async () => {
      const mockOpenRouter = new MockOpenRouterService();
      const service = new ResearchOrchestrationService(mockOpenRouter as any, null as any);

      const jsonResponse = JSON.stringify({
        status: 'verified',
        issues: ['Issue 1'],
        unsupportedClaims: ['Claim A'],
        weakEvidence: ['Evidence 1'],
        contradictions: ['Contra 1'],
        qualityProblems: ['Problem 1'],
        areasNeedingResearch: ['Area 1']
      });

      const result = (service as any).parseVerificationResponse(jsonResponse);

      assert(result.status === 'needs_revision', 'verification with findings must not be labelled verified');
      assert(result.issues.length === 1, 'issues should be parsed');
      assert(result.unsupportedClaims.length === 1, 'unsupportedClaims should be parsed');
      assert(result.weakEvidence.length === 1, 'weakEvidence should be parsed');
      assert(result.contradictions.length === 1, 'contradictions should be parsed');
      assert(result.qualityProblems.length === 1, 'qualityProblems should be parsed');
      assert(result.areasNeedingResearch.length === 1, 'areasNeedingResearch should be parsed');
    }),

    test('parseVerificationResponse rejects unknown status and bounds issue arrays', async () => {
      const mockOpenRouter = new MockOpenRouterService();
      const service = new ResearchOrchestrationService(mockOpenRouter as any, null as any);
      const result = (service as any).parseVerificationResponse(JSON.stringify({
        status: 'approved',
        issues: Array.from({ length: 70 }, (_, i) => 'Issue ' + i),
        unsupportedClaims: [42, 'unsupported claim'],
      }));
      assert(result.status === 'failed', 'unknown status must become failed');
      assert(result.issues.length === 50, 'issue list must be capped at 50');
      assert(result.unsupportedClaims.length === 1, 'non-string findings must be discarded');
    }),

    test('parseVerificationResponse handles missing JSON gracefully', async () => {
      const mockOpenRouter = new MockOpenRouterService();
      const service = new ResearchOrchestrationService(mockOpenRouter as any, null as any);

      const result = (service as any).parseVerificationResponse('No JSON here');

      assert(result.status === 'failed', 'status should be failed for invalid JSON');
      assert(result.issues.includes('Failed to parse verification response'), 'should have parse error');
    }),

    test('parseVerificationResponse handles partial JSON', async () => {
      const mockOpenRouter = new MockOpenRouterService();
      const service = new ResearchOrchestrationService(mockOpenRouter as any, null as any);

      const result = (service as any).parseVerificationResponse('{"status": "needs_revision", "issues": []}');

      assert(result.status === 'needs_revision', 'status should be parsed');
      assert(Array.isArray(result.issues), 'issues should be an array');
    }),

    test('extractSources extracts unique sources from leads', async () => {
      const mockOpenRouter = new MockOpenRouterService();
      const service = new ResearchOrchestrationService(mockOpenRouter as any, null as any);

      const leads = [
        { id: '1', name: 'Lead 1', category: 'business', source: 'source-a', metadata: {}, createdAt: new Date(), updatedAt: new Date() },
        { id: '2', name: 'Lead 2', category: 'business', source: 'source-b', metadata: {}, createdAt: new Date(), updatedAt: new Date() },
        { id: '3', name: 'Lead 3', category: 'business', source: 'source-a', metadata: {}, createdAt: new Date(), updatedAt: new Date() }
      ];

      const sources = (service as any).extractSources(leads);

      assert(sources.length === 2, 'should extract unique sources');
      assert(sources.includes('source-a'), 'should include source-a');
      assert(sources.includes('source-b'), 'should include source-b');
    }),

    // Async orchestrateResearch tests
    test('orchestrateResearch calls Qwen and Gemma models in correct order', async () => {
      const mockOpenRouter = new MockOpenRouterService();

      const qwenResponse: OpenRouterResponse = {
        id: 'qwen-response',
        object: 'chat.completion',
        created: Date.now(),
        model: 'qwen/qwen3.8-27b:free',
        choices: [{
          index: 0,
          message: {
            role: 'assistant',
            content: '## ANALYSIS SUMMARY\nThis is a test analysis.\n\n## KEY INSIGHTS\n- Insight 1\n- Insight 2\n\n## DATA QUALITY NOTES\nAll data is complete.\n\n## RECOMMENDATIONS\n- Recommendation 1'
          },
          finish_reason: 'stop'
        }]
      };

      const gemmaResponse: OpenRouterResponse = {
        id: 'gemma-response',
        object: 'chat.completion',
        created: Date.now(),
        model: 'google/gemma-4-31b-it:free',
        choices: [{
          index: 0,
          message: {
            role: 'assistant',
            content: '{"status": "verified", "issues": [], "unsupportedClaims": [], "weakEvidence": [], "contradictions": [], "qualityProblems": [], "areasNeedingResearch": []}'
          },
          finish_reason: 'stop'
        }]
      };

      mockOpenRouter.queueResponse(qwenResponse);
      mockOpenRouter.queueResponse(gemmaResponse);

      const service = new ResearchOrchestrationService(mockOpenRouter as any, null as any);

      const input = {
        taskId: 'test-task-' + Date.now(),
        query: 'Test query',
        location: 'Test location',
        leads: [{
          id: 'lead-1',
          name: 'Test Lead',
          category: 'business',
          source: 'test',
          metadata: {},
          createdAt: new Date(),
          updatedAt: new Date()
        }],
        maxLeads: 50
      };

      const result = await service.orchestrateResearch(input);

      assert(result.taskId === input.taskId, 'taskId should match input');
      assert(result.analysis.includes('ANALYSIS SUMMARY') || result.analysis.includes('test analysis'), 'analysis should have content');
      assert(result.verification.status === 'verified', 'clean evidence-free fixture response should preserve the mock verification status');
      assert(result.leads.length === 1, 'leads should be preserved');
      assert(mockOpenRouter.getRequestedModels().join(',') ===
        'qwen/qwen3.8-27b:free,google/gemma-4-31b-it:free',
        'analysis and independent verification must request their exact approved model IDs');
    }),

    test('orchestrateResearch does not call verifier when no leads were collected', async () => {
      const mockOpenRouter = new MockOpenRouterService();
      const service = new ResearchOrchestrationService(mockOpenRouter as any, null as any);
      const result = await service.orchestrateResearch({
        taskId: 'empty-evidence-task',
        query: 'test',
        location: 'test',
        leads: [],
        maxLeads: 10
      });
      assert(result.verification.status === 'needs_revision', 'empty evidence must require revision');
      assert(result.qwenUsed === 0 && result.gemmaUsed === 0, 'no model usage should be reported without evidence');
      assert(mockOpenRouter.getCallCount() === 0, 'no model request should be made without evidence');
    }),

    test('orchestrateResearch handles Gemma verification failure', async () => {
      const mockOpenRouter = new MockOpenRouterService();

      const qwenResponse: OpenRouterResponse = {
        id: 'qwen-response',
        object: 'chat.completion',
        created: Date.now(),
        model: 'qwen/qwen3.8-27b:free',
        choices: [{
          index: 0,
          message: {
            role: 'assistant',
            content: '## ANALYSIS SUMMARY\nThis is a test analysis.\n\n## KEY INSIGHTS\n- Insight 1\n- Insight 2'
          },
          finish_reason: 'stop'
        }]
      };

      // Return invalid JSON for Gemma
      const gemmaInvalidResponse: OpenRouterResponse = {
        id: 'gemma-invalid-response',
        object: 'chat.completion',
        created: Date.now(),
        model: 'google/gemma-4-31b-it:free',
        choices: [{
          index: 0,
          message: {
            role: 'assistant',
            content: 'This is not valid JSON'
          },
          finish_reason: 'stop'
        }]
      };

      mockOpenRouter.queueResponse(qwenResponse);
      mockOpenRouter.queueResponse(gemmaInvalidResponse);

      const service = new ResearchOrchestrationService(mockOpenRouter as any, null as any);

      const input = {
        taskId: 'test-task-' + Date.now(),
        query: 'Test query',
        location: 'Test location',
        leads: [{
          id: 'lead-1',
          name: 'Test Lead',
          category: 'business',
          source: 'test',
          metadata: {},
          createdAt: new Date(),
          updatedAt: new Date()
        }],
        maxLeads: 50
      };

      const result = await service.orchestrateResearch(input);

      assert(result.verification.status === 'failed', 'verification status should be failed');
    }),

    test('orchestrateResearch handles abort signal cancellation', async () => {
      const mockOpenRouter = new MockOpenRouterService();

      const qwenResponse: OpenRouterResponse = {
        id: 'qwen-response',
        object: 'chat.completion',
        created: Date.now(),
        model: 'qwen/qwen3.8-27b:free',
        choices: [{
          index: 0,
          message: {
            role: 'assistant',
            content: '## ANALYSIS SUMMARY\nThis is a test analysis.'
          },
          finish_reason: 'stop'
        }]
      };

      mockOpenRouter.queueResponse(qwenResponse);

      const service = new ResearchOrchestrationService(mockOpenRouter as any, null as any);

      const input = {
        taskId: 'test-task-' + Date.now(),
        query: 'Test query',
        location: 'Test location',
        leads: [{
          id: 'lead-1',
          name: 'Test Lead',
          category: 'business',
          source: 'test',
          metadata: {},
          createdAt: new Date(),
          updatedAt: new Date()
        }],
        maxLeads: 50
      };

      // Create an aborted signal
      const controller = new AbortController();
      controller.abort();

      try {
        await service.orchestrateResearch(input, controller.signal);
        throw new Error('should have thrown for aborted signal');
      } catch (e) {
        const msg = (e as Error).message;
        if (!msg.includes('cancelled') && !msg.includes('aborted') && !msg.includes('Abort')) {
          throw e;
        }
      }
    }),

    test('orchestrateResearch rejects an empty gateway response', async () => {
      const mockOpenRouter = new MockOpenRouterService();

      const qwenEmptyResponse: OpenRouterResponse = {
        id: 'qwen-empty-response',
        object: 'chat.completion',
        created: Date.now(),
        model: 'qwen/qwen3.8-27b:free',
        choices: [{
          index: 0,
          message: {
            role: 'assistant',
            content: ''
          },
          finish_reason: 'stop'
        }]
      };

      mockOpenRouter.queueResponse(qwenEmptyResponse);

      const service = new ResearchOrchestrationService(mockOpenRouter as any, null as any);

      const input = {
        taskId: 'test-task-' + Date.now(),
        query: 'Test query',
        location: 'Test location',
        leads: [{
          id: 'lead-1',
          name: 'Test Lead',
          category: 'business',
          source: 'test',
          metadata: {},
          createdAt: new Date(),
          updatedAt: new Date()
        }],
        maxLeads: 50
      };

      try {
        await service.orchestrateResearch(input);
        throw new Error('should have thrown for empty response');
      } catch (e) {
        const msg = (e as Error).message;
        if (!msg.includes('empty or unsupported response')) {
          throw e;
        }
      }
    }),
  ]);

  console.log('====================================');
  console.log(`Results: ${passed} passed, ${failed} failed`);

  if (failed > 0) {
    process.exit(1);
  }
}

export { runTests };
if (require.main === module) {
  runTests().catch(err => {
    console.error('Research orchestration tests failed:', err);
    process.exit(1);
  });
}
