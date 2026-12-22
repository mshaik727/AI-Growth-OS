const test = require('node:test');
const assert = require('node:assert/strict');
const workflow = require('./AI_Growth_OS_Universal_Business_Discovery_V4.json');

const nodes = new Map(workflow.nodes.map(node => [node.name, node]));

test('V4 remains inactive and retains the expected node graph', () => {
  assert.equal(workflow.active, false, 'V4 must remain inactive until explicit approval');
  assert.equal(workflow.nodes.length, 26);
});

test('all n8n Code node scripts compile as JavaScript', () => {
  const codeNodes = workflow.nodes.filter(node => node.type === 'n8n-nodes-base.code');
  assert.equal(codeNodes.length, 15);
  for (const node of codeNodes) {
    assert.doesNotThrow(() => new Function('$', '$input', '$json', '$node', node.parameters.jsCode || ''), node.name);
  }
});

test('Node 02 preserves the backend discovery run ID for durable history correlation', () => {
  const node = nodes.get('02 — Validate Request + Create Run ID');
  assert.ok(node);
  assert.match(node.parameters.jsCode, /body\.workflowRunId/);
  assert.match(node.parameters.jsCode, /workflowRunId:\(typeof body\.workflowRunId/);
});

test('all workflow connections point to existing nodes', () => {
  for (const [source, groups] of Object.entries(workflow.connections)) {
    assert.ok(nodes.has(source), 'missing source node: ' + source);
    for (const outputs of Object.values(groups)) {
      for (const output of outputs) {
        for (const connection of output) {
          assert.ok(nodes.has(connection.node), 'missing target node: ' + connection.node);
        }
      }
    }
  }
});

test('normalization preserves provider outcomes and avoids unsafe name-only deduplication', () => {
  const node = nodes.get('09 — Normalize + Validate Named Businesses');
  assert.ok(node);
  const request = {
    workflowRunId: 'test-run',
    country: 'India',
    city: 'Bengaluru',
    location: 'Bengaluru, India',
    categories: ['dentists', 'lawyers'],
    opportunityTypes: ['website_development', 'seo_improvement'],
    limit: 20,
    query: 'business',
  };
  const incoming = [
    {
      results: [
        { id: 'g-1', name: 'Same Name Clinic', address: '12 MG Road, Bengaluru', source: 'google-places', category: 'dentist', website: 'https://one.example' },
        { id: 'g-2', name: 'Twin Name Clinic', website: 'https://branch-one.example', latitude: 12.9716, longitude: 77.5946, source: 'google-places', category: 'dentist' },
        { id: 'g-3', name: 'Twin Name Clinic', website: 'https://branch-two.example', latitude: 12.9816, longitude: 77.6046, source: 'google-places', category: 'dentist' },
      ],
      providers: [
        { name: 'google-places', status: 'succeeded', resultCount: 3 },
        { name: 'geoapify', status: 'no_results', resultCount: 0 },
      ],
    },
    {
      results: [
        { id: 'osm-1', name: 'Same Name Clinic', address: '12 MG Road, Bengaluru', source: 'openstreetmap', category: 'dentist', website: 'https://one.example' },
      ],
      providers: [
        { name: 'openstreetmap', status: 'failed', resultCount: 0, error: 'provider timeout' },
      ],
    },
  ];
  const selector = () => ({ first: () => ({ json: request }) });
  const input = { all: () => incoming.map(json => ({ json })) };
  const result = new Function('$', '$input', node.parameters.jsCode)(selector, input)[0].json;

  assert.equal(result.providerOutcomes.length, 3);
  assert.deepEqual(result.providerOutcomes.map(item => item.status), ['succeeded', 'no_results', 'failed']);
  assert.equal(result.leads.filter(lead => lead.name === 'Same Name Clinic').length, 1,
    'same exact business/address from two providers should be deduplicated');
  assert.equal(result.leads.filter(lead => lead.name === 'Twin Name Clinic').length, 2,
    'different locations with the same business name must remain separate');
  assert.equal(result.acceptedCount, result.leads.length);
});

test('zero-cost gate requires an allowlisted provider, verified account quotas and sufficient local quota', () => {
  const node = nodes.get('05 — Verify Zero-Cost Provider Gate');
  assert.ok(node);
  const modelIds = ['qwen/qwen3.8-27b:free', 'google/gemma-4-31b-it:free'];
  const request = { limit: 4 };
  const response = {
    zeroCostGate: {
      verified: true,
      eligibleProviders: ['google-places'],
      modelsVerified: true,
      quotaVerified: true,
      eligibleModels: modelIds,
    },
    modelQuotas: modelIds.map(modelId => ({ modelId, remaining: 100, remainingThisMinute: 20 })),
    providerAvailability: [
      { name: 'google-places', locallyAvailable: false, enabledByZeroCostAllowlist: true },
    ],
  };
  const selector = () => ({ first: () => ({ json: request }) });
  const input = { first: () => ({ json: response }) };
  const runGate = () => new Function('$', '$input', node.parameters.jsCode)(selector, input)[0].json;

  assert.equal(runGate().zeroCostGateVerified, false,
    'unavailable allowlisted provider must block search');

  response.providerAvailability[0].locallyAvailable = true;
  assert.equal(runGate().zeroCostGateVerified, true,
    'verified provider, model, account quota and sufficient local quota must pass preflight');

  response.zeroCostGate.quotaVerified = false;
  const accountQuotaBlocked = runGate();
  assert.equal(accountQuotaBlocked.zeroCostGateVerified, false,
    'local counters must not substitute for verified account-level quotas');
  assert.equal(accountQuotaBlocked.accountQuotaVerified, false,
    'execution report must expose the missing account-level quota approval');
});

test('final report includes per-provider outcomes', () => {
  const node = nodes.get('24 — Final Execution Report');
  assert.ok(node);
  assert.match(node.parameters.jsCode, /providerExecutionSummary/);
  assert.match(node.parameters.jsCode, /providerOutcomes/);
  assert.doesNotThrow(() => new Function('$', '$input', '$json', '$node', node.parameters.jsCode));
});


test('all protected backend HTTP nodes require the shared administrator header credential', () => {
  const httpNodes = workflow.nodes.filter(node => node.type === 'n8n-nodes-base.httpRequest');
  const health = httpNodes.find(node => node.name === '03 — Check Backend Health');
  assert.ok(health);
  assert.equal(health.parameters.url, 'http://127.0.0.1:3000/health');
  assert.equal(health.parameters.authentication, undefined, 'health check is intentionally public and read-only');

  const protectedNodes = httpNodes.filter(node => node !== health);
  assert.ok(protectedNodes.length > 0);
  for (const node of protectedNodes) {
    assert.equal(node.parameters.authentication, 'genericCredentialType', node.name);
    assert.equal(node.parameters.genericAuthType, 'httpHeaderAuth', node.name);
    assert.equal(JSON.stringify(node).includes('AI_GROWTH_OS_ADMIN_TOKEN='), false,
      'workflow JSON must not contain the administrator secret');
    assert.match(node.notes || '', /AI Growth OS Local Admin/,
      'each protected node must explain the shared credential requirement');
  }
});


test('model nodes do not claim that Qwen or Gemma are verified free models', () => {
  for (const name of ['14 — AI Research and Score with Qwen', '15 — Gemma Independent Assessment Check']) {
    const node = nodes.get(name);
    assert.ok(node);
    assert.match(node.notes || '', /NOT approved as zero-cost/);
    assert.doesNotMatch(node.notes || '', /verified (?:Qwen|Gemma) free model/i);
  }
});
