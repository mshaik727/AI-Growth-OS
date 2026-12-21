# Provider Inventory for AI Growth OS – Business Discovery & Intelligence Engine – V1

## FreeLLMAPI (AI Gateway)

| Field | Value |
|-------|-------|
| **Name** | FreeLLMAPI |
| **Endpoint** | `https://free-llm-api.com/v1` |
| **Credential Reference** | `FREE_LLMAPI_API_KEY` (env var) |
| **Authentication** | Bearer token via `Authorization: Bearer <FREE_LLMAPI_API_KEY>` header |
| **Free-Tier Conditions** | 50 requests per day (UTC-based), 20 requests per minute (rolling window), ₹0 expenditure, no billing/credit card required |
| **Actual Test Response** | Qwen `qwen/qwen3.8-27b:free` and Gemma `google/gemma-4-31b-it:free` both return valid JSON responses; research orchestration and verification work end-to-end |
| **Status** | ✅ Verified working |

### Models
| Model ID | Provider | Display Name | Role | Free |
|----------|----------|-------------|------|------|
| `qwen/qwen3.8-27b:free` | FreeLLMAPI | Qwen 3.8 27B | Primary reasoning, research, orchestration | ✅ |
| `google/gemma-4-31b-it:free` | FreeLLMAPI | Gemma 4 31B | Independent analysis, verification | ✅ |

### Request Headers
- `Authorization: Bearer <FREE_LLMAPI_API_KEY>`
- `HTTP-Referer: https://ai-growth-os.local`
- `X-Title: AI Growth OS`
- `Content-Type: application/json`

### Quota Configuration
- **Daily Limit**: 50 requests (UTC-based, shared across both models)
- **Rate Limit**: 20 requests per minute (rolling window)
- **Response Size Limit**: 2,097,152 bytes (2MB)
- **Timeout**: 30,000 ms (configurable via `OPENROUTER_TIMEOUT`)

### Security
- API keys loaded from environment variables only
- Keys never logged or exposed in error messages
- All requests include proper timeout handling
- URL validation through DNS proxy
- SSRF protection with connection-time DNS validation
- HTTPS only - no HTTP endpoints permitted
- Safe redirect handling

## LangSearch (Web Search Provider #1)

| Field | Value |
|-------|-------|
| **Name** | LangSearch |
| **Endpoint** | `https://api.langsearch.com/v1/search` |
| **Credential Reference** | `LANGSEARCH_API_KEY` (env var) |
| **Authentication** | Query parameter `key=<LANGSEARCH_API_KEY>` |
| **Free-Tier Conditions** | 1000 daily limit (configured); quota tracked via SQLite database |
| **Actual Test Response** | Returns structured discovery results with name, email, phone, website, address, coordinates, category, description, metadata |
| **Status** | ✅ Provider implemented and configured |

### Search Parameters
| Parameter | Default | Description |
|-----------|---------|-------------|
| `query` | — | Search query string (required) |
| `key` | — | API key (required) |
| `location` | `Bengaluru, India` | Bias results by location |
| `language` | `en` | Language filter |
| `limit` | `10` | Maximum number of results |
| `latitude` | `0` | Result latitude (from parse) |
| `longitude` | `0` | Result longitude (from parse) |

### Returned Fields per Result
- `id`: `langsearch-{id or index}`
- `name`: Business name or title
- `email`: Contact email
- `phone`: Contact phone
- `website`: Business website URL
- `address`: Physical address
- `latitude`: Coordinates latitude
- `longitude`: Coordinates longitude
- `category`: Business category (default: `language_service`)
- `description`: Snippet or content summary
- `metadata`: `{ lang, relevance, source_type }`

### Security
- API key in query parameter (not URL path)
- Rate limiting enforced via quota tracking
- Response size validated
- Input query validated

## Other Discovery Providers (Configured but Not Priority #1)

| Provider | Endpoint | Credential | Auth Method | Free-Tier | Status |
|----------|----------|-----------|-------------|-----------|--------|
| **Google Places** | `https://maps.googleapis.com/maps/api/place/search` | `GOOGLE_PLACES_API_KEY` | API key query param | Paid tier | ⚠️ Configured but not free-tier priority |
| **Geoapify** | `https://api.geoapify.com/v2/geocode` | `GEOAPIFY_API_KEY` | API key query param | Free tier available | ⚠️ Available but secondary |
| **BrightData SERP** | `https://realtime.brightdata.com/datapoint` | `BRIGHT_DATA_SERP_API_KEY` | API key header | Free tier available | ⚠️ Available but secondary |
| **LocationIQ** | `https://us.locationiq.com/v1/search` | `LOCATIONIQ_API_KEY` | API key query param | Free tier available | ⚠️ Available but secondary |

## Search Source Priority (for new workflow)

1. **LangSearch** first — verified provider with free-tier, structured business data output
2. **Other existing search providers** (Geoapify, BrightData SERP, LocationIQ) — free-tier available, used if LangSearch exhausted or fails
3. **Direct business websites** — when search providers return insufficient results
4. **Public business directories** — as fallback for comprehensive coverage

## Database Schema (SQLite)

### Tables
| Table | Purpose | Key Fields |
|-------|---------|-----------|
| `research_jobs` | Track research executions | `id`, `query`, `location`, `objective`, `depth`, `status`, `created_at`, `completed_at` |
| `businesses` | Store discovered businesses | `id`, `name`, `email`, `phone`, `website`, `address`, `latitude`, `longitude`, `category`, `source`, `confidence`, `created_at` |
| `research_sources` | Track search sources used | `id`, `research_job_id`, `provider`, `query`, `result_count`, `executed_at` |
| `research_findings` | Store analysis findings | `id`, `research_job_id`, `findings_json`, `verified_at` |
| `research_reports` | Store final reports | `id`, `research_job_id`, `report_json`, `model_used`, `generated_at` |
| `execution_errors` | Log errors per execution | `id`, `research_job_id`, `error_type`, `error_message`, `stack_trace`, `occurred_at` |

### Primary Keys & Relationships
- `research_jobs.id` → Foreign key in `research_sources`, `research_findings`, `research_reports`
- `businesses.id` is standalone (no FK dependency on research_jobs)

### Indexes & Uniqueness
- `research_jobs.id` UNIQUE
- `research_sources.research_job_id + provider + query` composite index
- `execution_errors.research_job_id` index for error grouping

### Example Insert Operations
```sql
-- Insert research job
INSERT INTO research_jobs (id, query, location, objective, depth, status, created_at)
VALUES (?, ?, ?, ?, ?, 'pending', CURRENT_TIMESTAMP);

-- Insert discovered business
INSERT INTO businesses (id, name, email, phone, website, address, latitude, longitude, category, source, confidence, created_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP);

-- Link source to research job
INSERT INTO research_sources (id, research_job_id, provider, query, result_count, executed_at)
VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP);
```

## Workflow Trigger Paths

### Manual Research Trigger
- **Node Type**: Manual Trigger
- **Purpose**: User-initiated research start
- **Configuration**: No parameters required; user clicks "Execute Workflow" in n8n
- **Data Input**: `researchTopic`, `researchObjective`, `targetIndustry`, `targetLocation`, `researchDepth`

### Webhook Research Trigger
- **Node Type**: Webhook Trigger
- **Purpose**: External system-initiated research start
- **Configuration**: POST endpoint at `/research/webhook`
- **Data Input**: JSON body with same fields as manual trigger
- **Security**: URL scheme validation, SSRF protection, input validation

## Zero-Cost Policy Enforcement

- **requireFreeModel**: Must be `true` for AI query expansion path
- **Model Free-Status**: Checked via `:free` suffix on model ID
- **Fallback Rules**: 
  - If no approved `:free` model configured → skip AI expansion, use deterministic queries
  - Fallback only to another verified zero-cost model
  - Never switch to paid provider
  - If no suitable free model remains → stop affected operation and return clear error

## Implementation Notes

- **Do not invent search APIs** — use only verified providers (LangSearch first, then others)
- **Do not treat AI model internal knowledge as live web discovery** — search results are separate from model knowledge
- **Do not expose secrets** — never print API keys in reports, screenshots, code, or execution output
- **Do not ask founder to enter keys again** if valid existing credentials are available
- **Use separate development database** for new workflow unless approved development database available
- **URL scheme validation** — block `file://`, `localhost`, private IPs in any user-supplied URLs
- **Request timeouts** — enforce 30s timeout on all external API calls (matching FreeLLMAPI config)
- **Response size limits** — cap at 2MB (matching FreeLLMAPI MAX_RESPONSE_SIZE)
- **Rate limits** — 20 req/min per FreeLLMAPI config; LangSearch quota tracked via SQLite