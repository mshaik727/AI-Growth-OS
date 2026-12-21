# Phase 2: Model Selection, Search-Source Inventory, and Node-by-Node Blueprint

## Model Selection

### Primary AI Model: `qwen/qwen3.8-27b:free`
- **Gateway**: FreeLLMAPI at `https://free-llm-api.com/v1`
- **Role**: Primary reasoning, research orchestration, query expansion, report generation
- **Free-Tier**: ✅ Verified - `:free` suffix enforced; shared 50/day quota with Gemma
- **Configuration**: 
  - `max_tokens`: 4000 (research analysis), 600 (report generation)
  - `temperature`: 0.3 (analysis), 0.2 (report generation)
  - Request headers: `Authorization: Bearer <FREE_LLMAPI_API_KEY>`, `HTTP-Referer: https://ai-growth-os.local`, `X-Title: AI Growth OS`, `Content-Type: application/json`

### Verification AI Model: `google/gemma-4-31b-it:free`
- **Gateway**: FreeLLMAPI at `https://free-llm-api.com/v1`
- **Role**: Independent analysis, verification, fact-checking of research findings
- **Free-Tier**: ✅ Verified - `:free` suffix enforced; shared 50/day quota with Qwen
- **Configuration**:
  - `max_tokens`: 2000
  - `temperature`: 0.1 (strict verification)
  - Same headers as primary model

### Zero-Cost Policy Enforcement
- `requireFreeModel` flag must be `true` for AI query expansion path
- Model validation: ID must end with `:free` AND `is_free === 1` in database
- If no `:free` model configured → skip AI expansion, use deterministic query path
- Fallback only to another verified zero-cost model
- Never switch to paid provider
- If no suitable free model remains → stop operation, return clear error

## Search-Source Inventory

| Priority | Provider | Endpoint | Credential | Auth Method | Free-Tier | Status |
|----------|----------|----------|-----------|-------------|-----------|--------|
| 1 | **LangSearch** | `https://api.langsearch.com/v1/search` | `LANGSEARCH_API_KEY` | Query param `key=` | 1000 daily (SQLite tracked) | ✅ Primary |
| 2 | **Geoapify** | `https://api.geoapify.com/v2/geocode` | `GEOAPIFY_API_KEY` | Query param `key=` | Free tier available | ✅ Secondary |
| 3 | **BrightData SERP** | `https://realtime.brightdata.com/datapoint` | `BRIGHT_DATA_SERP_API_KEY` | Header auth | Free tier available | ✅ Secondary |
| 4 | **LocationIQ** | `https://us.locationiq.com/v1/search` | `LOCATIONIQ_API_KEY` | Query param `key=` | Free tier available | ✅ Secondary |
| 5 | **Direct business websites** | N/A | N/A | N/A | N/A | ✅ Fallback |
| 6 | **Public business directories** | N/A | N/A | N/A | N/A | ✅ Last resort |

### LangSearch Search Flow
1. POST `https://api.langsearch.com/v1/search`
2. Query params: `query`, `key=<LANGSEARCH_API_KEY>`, `location` (optional), `language` (optional), `limit` (optional)
3. Response: JSON with `results` array containing business records
4. Parse results: extract name, email, phone, website, address, coordinates, category, description, metadata
5. Deduplicate by name+address
6. Return top results (capped by research depth)

### Provider Fallback Chain
```
LangSearch → Geoapify → BrightData SERP → LocationIQ → Direct website scrape → Public directories
```
- Each provider tried in order
- Failed query does not drop other queries (neverError+fullResponse pattern)
- Quota exhaustion gracefully skips to next provider
- If all providers exhausted → return empty results with notification

## Node-by-Node Blueprint

### Workflow Structure: AI Growth OS – Business Discovery & Intelligence Engine – V1

#### Trigger Nodes

**Node 1: Manual Research Trigger**
- **Type**: Manual Trigger
- **Purpose**: User-initiated research start
- **Configuration**: No parameters; user clicks "Execute Workflow" in n8n
- **Output Data**: `researchTopic`, `researchObjective`, `targetIndustry`, `targetLocation`, `researchDepth`
- **Connection**: Output → Node 2 (Validate Research Input)

**Node 2: Webhook Research Trigger** (parallel path)
- **Type**: Webhook Trigger
- **Purpose**: External system-initiated research start
- **Configuration**: POST endpoint at `/research/webhook`
- **Security**: 
  - URL scheme validation (block `file://`, `localhost`, private IPs)
  - Input validation (require researchTopic, researchObjective)
  - Rate limiting per IP
  - Request timeout 30s
- **Output Data**: Same fields as manual trigger from JSON body
- **Connection**: Output → Node 3 (Validate Research Input)

**Node 3: Validate Research Input** (IF node - shared path)
- **Type**: IF
- **Condition**: `{{$json.researchTopic}}` AND `{{$json.researchObjective}}` are set and non-empty
- **True Branch**: → Node 4 (Check Free Model Availability)
- **False Branch**: → Node 5 (Format Validation Error) → Node 6 (Return 400 Error)

**Node 4: Check Free Model Availability**
- **Type**: Code (JavaScript)
- **Purpose**: Verify free model availability before AI path
- **Input**: `config.requireFreeModel`, model info from database
- **Logic**:
  ```javascript
  const requireFreeModel = $json.config?.requireFreeModel ?? true;
  const modelId = $json.config?.modelId || '';
  
  if (requireFreeModel && !modelId.endsWith(':free')) {
    return $json.items[0].json = {
      ...$json.items[0].json,
      aiPathAvailable: false,
      validationErrors: [...($json.validationErrors || []), 'requireFreeModel true but model does not end with :free']
    };
  }
  
  const isFree = modelId.endsWith(':free'); // DB check would be separate
  return $json.items[0].json = {
    ...$json.items[0].json,
    aiPathAvailable: isFree,
    requireFreeModel
  };
  ```
- **Output**: `aiPathAvailable` flag, `requireFreeModel` config
- **Connection**: Output → Node 7 (Execute LangSearch) if AI available, or → Node 8 (Use Deterministic Queries) if not

**Node 5: Format Validation Error** (Code)
- **Type**: Code (JavaScript)
- **Purpose**: Create structured validation error response
- **Logic**: Returns 400 with missing field details
- **Connection**: → Node 6 (Return 400 Error)

**Node 6: Return 400 Error** (Execute Workflow/Set)
- **Type**: Set / Code
- **Purpose**: Return HTTP 400 with validation error details
- **Output**: `statusCode: 400`, `error: "Bad Request"`, `validationErrors: [...]`
- **Connection**: Terminal node (end)

#### AI Query Expansion Path (when `aiPathAvailable = true`)

**Node 7: Execute LangSearch Web Search**
- **Type**: HTTP Request
- **Method**: POST
- **URL**: `https://api.langsearch.com/v1/search`
- **Headers**: 
  - `Content-Type: application/json`
  - (No auth header - key in query param)
- **Body**:
  ```json
  {
    "query": {{$json.researchTopic}},
    "key": {{$env.LANGSEARCH_API_KEY}},
    "location": {{$json.targetLocation || 'Bengaluru, India'}},
    "language": "en",
    "limit": 20
  }
  ```
- **Configuration**: `neverError: true`, `fullResponse: true` (one failed query does not drop others)
- **Output**: Search results array
- **Connection**: → Node 8 (Synthesize Cross-Source Intel)

**Node 8: Synthesize Cross-Source Intel** (Code)
- **Type**: Code (JavaScript)
- **Purpose**: Map over analyzed/fetched sources extracting insights
- **Input**: Search results from Node 7
- **Logic**: 
  ```javascript
  const sources = $input.all().map(item => item.json);
  const allInsights = [];
  
  for (const source of sources) {
    if (source.searchResults && source.searchResults.length) {
      for (const result of source.searchResults) {
        allInsights.push({
          source: result.name || result.website || 'unknown',
          finding: result.description || result.snippet || '',
          website: result.website,
          category: result.category || 'unknown',
          relevance: result.metadata?.relevance
        });
      }
    }
  }
  
  return { allInsights };
  ```
- **Connection**: → Node 9 (Execute FreeLLMAPI Query Expansion)

**Node 9: Execute FreeLLMAPI Query Expansion**
- **Type**: HTTP Request
- **Method**: POST
- **URL**: `https://free-llm-api.com/v1/chat/completions`
- **Headers**:
  - `Authorization: Bearer {{$env.FREE_LLMAPI_API_KEY}}`
  - `HTTP-Referer: https://ai-growth-os.local`
  - `X-Title: AI Growth OS`
  - `Content-Type: application/json`
- **Body**:
  ```json
  {
    "model": "qwen/qwen3.8-27b:free",
    "messages": [
      {"role": "system", "content": "You are an AI research assistant. Given the search results and research query, expand the query with additional relevant terms, concepts, and locations to improve search coverage."},
      {"role": "user", "content": "Research topic: {{$json.researchTopic}}\nLocation: {{$json.targetLocation}}\nCurrent queries: {{expandedQueries || []}}\nPlease expand this research query with 3-5 additional search terms or concepts that would improve coverage of this research topic. Focus on adding industry-specific terms, related concepts, geographical variations, and complementary concepts. Return ONLY a JSON array of strings, e.g., ['term1', 'term2', 'term3']. Do not include any explanatory text."}
    ],
    "max_tokens": 500,
    "temperature": 0.3
  }
  ```
- **Configuration**: Timeout 30s, response size limit 2MB
- **Output**: Expanded queries array
- **Connection**: → Node 10 (Merge and Dedupe Queries)

#### Deterministic Query Path (when `aiPathAvailable = false`)

**Node 8B: Use Deterministic Queries** (Alternative IF)
- **Type**: IF
- **Condition**: `{{!$json.aiPathAvailable}}`
- **True Branch**: → Node 8D (Build Deterministic Queries)
- **False Branch**: → Node 10 (Merge and Dedupe Queries)

**Node 8D: Build Deterministic Queries** (Code)
- **Type**: Code (JavaScript)
- **Purpose**: Build baseline queries from research topic without AI expansion
- **Logic**:
  ```javascript
  const topic = $json.researchTopic;
  const industry = $json.targetIndustry || '';
  const location = $json.targetLocation || '';
  
  const baselineQueries = [
    topic,
    ...(industry ? [`${industry} ${topic}`] : []),
    ...(location ? [`${location} ${topic}`] : []),
    ...(industry && location ? [`${industry} in ${location} ${topic}`] : [])
  ];
  
  // Deduplicate case-insensitively
  const seen = new Set();
  const deduped = baselineQueries.filter(q => {
    const lower = q.toLowerCase();
    if (seen.has(lower)) return false;
    seen.add(lower);
    return true;
  });
  
  // Cap by researchDepth
  const depth = $json.researchDepth || 3;
  const capped = deduped.slice(0, depth);
  
  return { deterministicQueries: capped };
  ```
- **Connection**: → Node 10 (Merge and Dedupe Queries)

#### Shared Path: Merge and Dedupe Queries

**Node 10: Merge and Dedupe Queries** (Code)
- **Type**: Code (JavaScript)
- **Purpose**: Combine AI-expanded queries with deterministic baseline queries, deduplicate
- **Input**: May have `expandedQueries` (from AI path) and/or `deterministicQueries` (from deterministic path)
- **Logic**:
  ```javascript
  const expanded = $json.expandedQueries || [];
  const deterministic = $json.deterministicQueries || [];
  
  const allQueries = [...expanded, ...deterministic];
  
  // Deduplicate case-insensitively
  const seen = new Set();
  const deduped = allQueries.filter(q => {
    const lower = q.toLowerCase().trim();
    if (seen.has(lower)) return false;
    seen.add(lower);
    return true;
  });
  
  // Cap by researchDepth
  const depth = $json.researchDepth || 3;
  const capped = deduped.slice(0, depth);
  
  // Build query objects with metadata
  const queries = capped.map(query => ({
    query,
    source: $json.aiPathAvailable ? 'ai_expanded' : 'deterministic',
    priority: $json.aiPathAvailable ? 1 : 0
  }));
  
  return { queries };
  ```
- **Connection**: → Node 11 (Execute LangSearch for each query)

**Node 11: Execute LangSearch for Queries** (Execute Workflow)
- **Type**: Execute Workflow
- **Purpose**: Run LangSearch for each query in parallel or series
- **Configuration**: 
  - Execute for each query in `queries` array
  - Pass each query as `researchTopic` input
  - Parallel execution with error isolation (neverError pattern)
- **Output**: Combined search results from all queries
- **Connection**: → Node 12 (Fetch Webpages for Results)

**Node 12: Fetch Webpages for Results** (Execute Workflow / HTTP)
- **Type**: Execute Workflow or HTTP Request nodes
- **Purpose**: Fetch webpage content for each discovered business
- **Configuration**: 
  - For each search result, fetch the `website` URL
  - Use BrightData Web Scraper or cheerio readability extraction
  - Extract structured data (JSON-LD, microdata) + visible text
- **Output**: Fetched content, structured data, page metadata
- **Connection**: → Node 13 (Analyze Sources with FreeLLMAPI)

**Node 13: Analyze Sources with FreeLLMAPI** (HTTP Request + Code)
- **Type**: HTTP Request + Code
- **Method**: POST to `https://free-llm-api.com/v1/chat/completions`
- **Purpose**: AI analysis of fetched webpages and business data
- **Headers**: Same as Node 9 (Bearer token, Referer, Title, Content-Type)
- **Body**:
  ```json
  {
    "model": "qwen/qwen3.8-27b:free",
    "messages": [
      {"role": "system", "content": "You are an AI research analyst analyzing collected business leads and web evidence. Synthesize the findings into structured insights, identifying patterns, data quality issues, and key observations."},
      {"role": "user", "content": "Research Query: {{$json.researchTopic}}\nLocation: {{$json.targetLocation}}\n\nCOLLECTED EVIDENCE (summarized):\n{{#each fetchedSources}}\n- Name: {{this.name}}\n- Website: {{this.website}}\n- Category: {{this.category}}\n- Description: {{this.description}}\n- Contact: {{this.email || this.phone || 'N/A'}}\n{{/each}}\n\nINSTRUCTIONS:\n1. Provide a structured analysis synthesizing these leads\n2. Identify patterns, commonalities, and notable findings\n3. Highlight any data quality issues or missing information\n4. List key insights relevant to the research query\n5. Format response as JSON with fields: analysis, keyInsights, dataQualityNotes, recommendations\n\nEVIDENCE:\n{{expression}}"},
    ],
    "max_tokens": 4000,
    "temperature": 0.3
  }
  ```
- **Output**: AI analysis of all fetched sources
- **Connection**: → Node 14 (Verify Analysis with Gemma)

**Node 14: Verify Analysis with Gemma** (HTTP Request)
- **Type**: HTTP Request
- **Method**: POST to `https://free-llm-api.com/v1/chat/completions`
- **Purpose**: Independent verification of Qwen analysis
- **Headers**: Same as Node 9
- **Body**: Same model, verification prompt with analysis + evidence
- **Output**: Verification result from Gemma
- **Connection**: → Node 15 (Prepare Final Report Synthesis)

**Node 15: Prepare Final Report Synthesis** (Code)
- **Type**: Code (JavaScript)
- **Purpose**: Consolidate bundle data for report generation
- **Input**: Analysis from Node 13, verification from Node 14, search results, businesses
- **Logic**: Build research bundle with all components:
  - `reportStructure`: analysis, verification, insights
  - `stats`: query count, source count, lead count
  - `facts`: extracted verified facts
  - `organisations`: identified organizations
  - `jobStatus`: research status
- **Connection**: → Node 16 (Generate Report with FreeLLMAPI)

**Node 16: Generate Report with FreeLLMAPI** (HTTP Request)
- **Type**: HTTP Request
- **Method**: POST to `https://free-llm-api.com/v1/chat/completions`
- **Purpose**: Generate final research report JSON
- **Headers**: Same as Node 9
- **Body**:
  ```json
  {
    "model": "qwen/qwen3.8-27b:free",
    "messages": [
      {"role": "system", "content": "You are an AI research report generator. Given the research bundle with analysis, verification, findings, and statistics, generate a comprehensive final research report as a JSON object. The report must include these exact fields: title, query, location, analysisSummary, keyInsights (array), dataQualityNotes, recommendations (array), businesses (array with name, website, category, contact), sources (array with name, url, category), stats (queryCount, sourceCount, leadCount), timestamp. Return ONLY the JSON object. Do not include any explanatory text, wrapping, or markdown formatting."},
      {"role": "user", "content": "RESEARCH BUNDLE:\n{{JSON.stringify(bundle, null, 2)}}\n\nGenerate the final research report JSON object now."}
    ],
    "max_tokens": 600,
    "temperature": 0.2,
    "response_format": {"type": "json_object"}
  }
  ```
- **Configuration**: `response_format: {type: json_object}` ensures structured output
- **Output**: Final research report JSON object
- **Connection**: → Node 17 (Assemble Final Research Result)

**Node 17: Assemble Final Research Result** (Code)
- **Type**: Code (JavaScript)
- **Purpose**: Combine report, stats, facts, organisations, jobStatus into final output
- **Input**: Report JSON from Node 16, all prior data
- **Logic**: Construct final research result with all required fields
- **Output**: Complete research result ready for persistence or webhook response
- **Connection**: → Node 18 (Persist Research Bundle to SQLite) OR → Terminal (webhook response)

**Node 18: Persist Research Bundle to SQLite** (SQL Execute)
- **Type**: SQL Execute (better-sqlite3)
- **Purpose**: Write research job, businesses, sources, findings, report to SQLite
- **Tables Written**:
  - `research_jobs`: job metadata
  - `businesses`: discovered businesses
  - `research_sources`: search sources used
  - `research_findings`: analysis findings
  - `research_reports`: final report
- **Output**: Confirmation of writes, stored IDs
- **Connection**: → Node 19 (Read-Back Verification)

**Node 19: Read-Back Verification** (SQL Execute)
- **Type**: SQL Execute (better-sqlite3)
- **Purpose**: Verify written data read-back correctly
- **Logic**: Read back research job, businesses, report by ID; compare with original
- **Output**: Verification status (pass/fail) with diff if any
- **Connection**: → Node 20 (Success Response)

**Node 20: Success Response** (Set / Respond)
- **Type**: Set / Respond
- **Purpose**: Return successful research completion response
- **Output**: 
  ```json
  {
    "status": "completed",
    "researchJobId": "...",
    "message": "Research completed successfully",
    "stats": { ... }
  }
  ```
- **Connection**: Terminal node (end of successful path)

#### Error Handling Path

**On Workflow Error** (Error Trigger)
- **Type**: Error Trigger
- **Purpose**: Handle any workflow error
- **Connection**: → Node 21 (Format Error Record) → Node 22 (Log Workflow Error) → Terminal

**Node 21: Format Error Record** (Code)
- **Type**: Code (JavaScript)
- **Purpose**: Create structured error record
- **Output**: `error_type`, `error_message`, `research_job_id`, `stack_trace`, `occurred_at`

**Node 22: Log Workflow Error** (SQL Execute)
- **Type**: SQL Execute
- **Purpose**: Write error to `execution_errors` table
- **Connection**: Terminal

## Data Flow Summary

### Successful Research Flow (20 nodes active)
```
Manual/Webhook Trigger → Validate Input → Check Free Model → (AI Path: LangSearch → Synthesize → FreeLLMAPI Expand → Merge → LangSearch → Fetch → FreeLLMAPI Analyze → Gemma Verify → FreeLLMAPI Report → Assemble → SQLite Persist → Read-Back → Success)
              ↘
            Deterministic Path: LangSearch → Fetch → FreeLLMAPI Analyze → Gemma Verify → FreeLLMAPI Report → Assemble → SQLite Persist → Read-Back → Success
```

### Error Flow
```
Any Node → On Workflow Error → Format Error Record → Log Error → Terminal
```

### Data Fields Throughout Flow
- `researchJobId`: UUID v4, generated at trigger
- `researchTopic`: User-provided research query
- `researchObjective`: User-provided research goal
- `targetIndustry`: Optional industry filter
- `targetLocation`: Optional location filter
- `researchDepth`: Depth cap (default 3), controls query count
- `config`: Configuration object (`requireFreeModel`, model IDs, etc.)
- `validationErrors`: Array of validation error strings
- `queries`: Final array of search queries (deduplicated, capped)
- `searchResults`: Aggregated results from LangSearch
- `fetchedSources`: Webpage content for each result
- `analysedSources`: AI-analyzed insights
- `synthesizedInsights`: Cross-source synthesis
- `verificationResult`: Gemma verification output
- `researchBundle`: Consolidated bundle for report generation
- `finalReport`: Generated JSON report
- `stats`: Query/source/lead counts
- `facts`: Extracted verified facts
- `organisations`: Identified organizations
- `jobStatus`: Research status (`pending`, `processing`, `completed`, `failed`)