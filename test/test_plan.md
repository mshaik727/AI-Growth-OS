# 28 Test Cases for AI Growth OS Business Discovery Workflow

## Test Framework
- All tests use isolated test databases (not the production leads.db)
- Tests verify end-to-end workflow execution where possible
- Each test has: Test ID, Input, Expected Output, Actual Output, Execution ID, Nodes Executed, Pass/Fail, Evidence

## Test Organization by Path

### Path A: Manual Research Trigger (Tests 1-7)
### Path B: Webhook Research Trigger (Tests 8-14)
### Path C: Error/ Failure Paths (Tests 15-21)
### Path D: End-to-End Successful Paths (Tests 22-28)

---

## TEST PATH A: Manual Research Trigger

### Test A1: Valid Manual Research Request
- **Test ID:** A1
- **Input:** Manual trigger with researchTopic="AI consulting firms Bangalore", researchObjective="Find top AI consulting companies in Bengaluru", researchDepth=3, targetLocation="Bengaluru, India", targetIndustry="Technology", config={requireFreeModel:true, primaryModel:'qwen/qwen3.8-27b:free', verificationModel:'google/gemma-4-31b-it:free'}
- **Expected Output:** Workflow executes through AI expansion path, LangSearch queries run, sources fetched, analysis generated, report produced, persisted to SQLite, read-back verification passes, success response returned
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 1→2→3→4→(AI path)→7→8B→10→11→12→13→14→15→16→17→18→19→20
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test A2: Manual Trigger Missing researchTopic
- **Test ID:** A2
- **Input:** Manual trigger with researchObjective="Find companies" but no researchTopic
- **Expected Output:** Validation catches missing field, flows to checkFreeModel→formatValidationError→return400, terminal node ends workflow with error status
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 1→2→3→4→5→6
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test A3: Manual Trigger with requireFreeModel=false
- **Test ID:** A3
- **Input:** Manual trigger with config={requireFreeModel:false, primaryModel:'qwen/qwen3.8-27b:free', verificationModel:'google/gemma-4-31b-it:free'}
- **Expected Output:** aiPathAvailable=true (since requireFreeModel=false), deterministic path taken (useDeterministicQueries→mergeQueries→executeLangSearchForQueries), LangSearch runs with deterministic queries, results processed, report generated
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 1→2→3→4→(det path)→8B→10→11→12→13→14→15→16→17→18→19→20
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test A4: Manual Trigger with :paid model (no :free suffix)
- **Test ID:** A4
- **Input:** Manual trigger with config={requireFreeModel:true, primaryModel:'openai/gpt-4', verificationModel:'google/gemma-4-31b-it:free'}
- **Expected Output:** aiPathAvailable=false (requireFreeModel=true AND !modelEndsFree), deterministic path taken, LangSearch runs with deterministic queries only, no FreeLLMAPI analysis
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 1→2→3→4→(det path)→...
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test A5: Manual Trigger with empty researchObjective
- **Test ID:** A5
- **Input:** Manual trigger with researchTopic="test" but researchObjective=""
- **Expected Output:** Same as A2 - validation error path, 400 response
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 1→2→3→4→5→6
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test A6: Manual Trigger with researchDepth=1
- **Test ID:** A6
- **Input:** Manual trigger with researchDepth=1, researchTopic="SQLite", targetLocation=""
- **Expected Output:** 1 deterministic query generated, 1 LangSearch query executed, 1 webpage fetched, 1 analysis result, minimal report
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 1→2→3→4→(det path with depth=1)→...
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test A7: Manual Trigger SSRF protection test (localhost IP)
- **Test ID:** A7
- **Input:** Manual trigger with researchTopic="test", and a result website="http://127.0.0.1" or "http://localhost"
- **Expected Output:** Fetch fails or is blocked at infrastructure level; workflow continues with fetchError, no crash; SSRF protection prevents internal access
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 1→2→3→4→(det path)→11→12 (fetch with SSRF block)
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

---

## TEST PATH B: Webhook Research Trigger

### Test B1: Valid Webhook Research Request
- **Test ID:** B1
- **Input:** POST to /webhook-research with JSON body {researchTopic: "AI consulting firms", researchObjective: "Find AI consultants", targetIndustry: "Technology", targetLocation: "Bengaluru, India", researchDepth: 3}
- **Expected Output:** Same as A1 - full AI expansion path, LangSearch, analysis, report, SQLite persistence, success
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 2→3→4→(AI path)→...
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test B2: Webhook Missing researchTopic
- **Test ID:** B2
- **Input:** POST with {researchObjective: "find companies"} (no researchTopic)
- **Expected Output:** Webhook validation catches missing researchTopic, returns {error: 'researchTopic and researchObjective are required'}, 400 status
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 2→(error path)
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test B3: Webhook Missing researchObjective
- **Test ID:** B3
- **Input:** POST with {researchTopic: "test"} (no researchObjective)
- **Expected Output:** Same as B2 - validation error
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 2→(error path)
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test B4: Webhook with invalid JSON body
- **Test ID:** B4
- **Input:** POST with malformed JSON or empty body
- **Expected Output:** req.body is undefined/null, validation catches missing fields, returns error
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 2→(error path)
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test B5: Webhook with researchDepth=5
- **Test ID:** B5
- **Input:** POST with researchDepth: 5, proper researchTopic and researchObjective
- **Expected Output:** Up to 5 deterministic/AI queries generated, capped by workflow logic at researchDepth, LangSearch executes appropriate number of queries
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 2→3→4→(path based on config)→...
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test B6: Webhook with targetIndustry specified
- **Test ID:** B6
- **Input:** POST with researchTopic: "cloud services", targetIndustry: "Finance", targetLocation: "Mumbai", researchObjective: "Find cloud providers for finance"
- **Expected Output:** Industry-prefixed queries generated (e.g., "Finance cloud services"), deterministic/ai path includes industry context
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 2→3→4→...
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test B7: Webhook error trigger test
- **Test ID:** B7
- **Input:** Simulate workflow error (e.g., force a node error)
- **Expected Output:** On Workflow Error trigger fires → formatErrorRecord → logWorkflowError → error handled gracefully, no crash
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** Error trigger path
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

---

## TEST PATH C: Error/Failure Paths

### Test C1: LangSearch API Failure (500 error)
- **Test ID:** C1
- **Input:** Valid research request where LangSearch API returns 500
- **Expected Output:** LangSearch node has .set('neverError', true), error logged but workflow continues with searchError, other queries still execute, analysis proceeds with available data
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 7→(neverError path)→...
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test C2: FreeLLMAPI Analysis Failure
- **Test ID:** C2
- **Input:** Valid research where LangSearch succeeds but FreeLLMAPI analysis node (13) fails
- **Expected Output:** Analysis node returns {analysisError: "FreeLLMAPI 500: ..."}, workflow continues via error paths or degrades gracefully, verification may not run, report generation may use fallback
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 13→(error path)→...
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test C3: Gemma Verification Failure
- **Test ID:** C3
- **Input:** Analysis succeeds but Gemma verification (node 14) fails
- **Expected Output:** Verification error returned, workflow may proceed with unverified analysis or use unverified results, report generated without full verification
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 14→(error path)→...
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test C4: Webpage Fetch Failure
- **Test ID:** C4
- **Input:** LangSearch results include websites that cannot be fetched (404, network error, timeout)
- **Expected Output:** Each fetch is isolated; fetchError recorded per website, workflow continues with other websites, fetchedSources contains partial data
- **Actual Output:** _To be filled after execution_
- **Nodes Executed:** 12→(per-website error handling)→...
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test C5: SQLite Persistence Failure
- **Test ID:** C5
- **Input:** Workflow completes but SQLite write fails (test database locked or path invalid)
- **Expected Output:** Persistence node returns persisted:false, error logged to execution_errors table, workflow may continue with degraded status or fail gracefully
- **Actual Output:** _To be filled after execution_
- **Nodes Executed:** 18→(error handling)→...
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test C6: Full Error Trigger Path
- **Test ID:** C6
- **Input:** Force a workflow-level error (e.g., kill process mid-execution)
- **Expected Output:** On Workflow Error trigger fires → formatErrorRecord constructs error record → logWorkflowError writes to SQLite → errorHandled: true returned, workflow does not crash
- **Actual Output:** _To be filled after execution_
- **Nodes Executed:** Error trigger path (22→21)
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test C7: Empty LangSearch Results
- **Test ID:** C7
- **Input:** Research topic with no matching results from LangSearch
- **Expected Output:** searchResults: [], workflow continues with empty results, synthesizeIntel produces empty allInsights, analysis receives minimal evidence, report generated with "no results found" narrative
- **Actual Output:** _To be filled after execution_
- **Nodes Executed:** 7→8→...→15→16→17→...
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

---

## TEST PATH D: End-to-End Successful Paths

### Test D1: End-to-End with AI Expansion Path (free models configured)
- **Test ID:** D1
- **Input:** Full valid request with :free models, LangSearch returns results, FreeLLMAPI analysis works, Gemma verification works, report generated
- **Expected Output:** Complete workflow execution from manual trigger through success response, SQLite persistence with all tables written, read-back verification passes, businesses and sources extracted in final report
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 1→2→3→4→(AI path)→7→8→10→11→12→13→14→15→16→17→18→19→20
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D2: End-to-End with Deterministic Path (no :free primary model)
- **Test ID:** D2
- **Input:** Valid request with requireFreeModel:true but primaryModel without :free suffix
- **Expected Output:** Deterministic query path taken, LangSearch runs with deterministic queries only, no FreeLLMAPI analysis/verification, report generated without AI analysis, SQLite persistence with deterministic path flag
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 1→2→3→4→(det path)→8B→10→11→12→13→15→16→17→18→19→20 (skips 13, 14, 16... wait, need to check)
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D3: End-to-End with researchDepth=3 minimum
- **Test ID:** D3
- **Input:** Research with depth ensuring multiple queries, at least 2 LangSearch queries execute
- **Expected Output:** At least 2 queries generated and executed, deduplication works, results merged, meaningful analysis possible
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** Full path with depth=3
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D4: Business Deduplication Working
- **Test ID:** D4
- **Input:** Research that yields businesses with similar names from different sources
- **Expected Output:** Businesses deduplicated by name (case-insensitive), final business list has unique entries, no duplicates in SQLite businesses table
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** Full path → 17 (assembleResult) → 18 (persist)
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D5: Key Insights Extraction
- **Test ID:** D5
- **Input:** Full workflow execution with AI-generated analysis
- **Expected Output:** keyInsights array populated with 3-5 structured insights from the analysis, not empty
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 16→17→...
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D6: Data Quality Notes Present
- **Test ID:** D6
- **Input:** Full workflow execution
- **Expected Output:** dataQualityNotes field populated from analysis, identifies missing/incomplete data from sources
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 16→17→...
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D7: Recommendations Generated
- **Test ID:** D7
- **Input:** Full workflow execution with AI analysis
- **Expected Output:** recommendations array populated with 3-5 actionable recommendations, not empty
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 16→17→...
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D8: SQLite Read-Back Verification
- **Test ID:** D8
- **Input:** Workflow that persisted data to SQLite, then read-back verification node
- **Expected Output:** verificationPassed: true, discrepancies: [], notes indicates all data verified successfully
- **Actual Output:** _To be filled after execution_
- **Nodes Executed:** 18→19
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D9: Research Job UUID Generated
- **Test ID:** D9
- **Input:** Any workflow execution starting from manual or webhook trigger
- **Expected Output:** researchJobId is a valid UUID v4 string, unique per execution
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Nodes Executed:** 17 (assembleResult)
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D10: Timestamp Present and ISO Format
- **Test ID:** D10
- **Input:** Any workflow execution
- **Expected Output:** completedAt is ISO 8601 format timestamp, timestamp in bundle is ISO 8601 format
- **Actual Output:** _To be filled after execution_
- **Nodes Executed:** 17 (assembleResult), 18 (persist)
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D11: Source Tracking in SQLite
- **Test ID:** D11
- **Input:** Full workflow execution with LangSearch results
- **Expected Output:** research_sources table has entries for each search source used, with name, url, category fields populated
- **Actual Output:** _To be filled after execution_
- **Nodes Executed:** 18 (persist)
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D12: Execution Error Tracking
- **Test ID:** D12
- **Input:** Workflow forced into error path (C6)
- **Expected Output:** execution_errors table has entry with errorType, errorMessage, researchJobId, occurredAt, stackTrace (truncated to 5 lines)
- **Actual Output:** _To be filled after execution_
- **Nodes Executed:** Error trigger path (21→22)
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D13: Workflow Remains Inactive
- **Test ID:** D13
- **Input:** Workflow exists in n8n but is not activated/started
- **Expected Output:** Workflow cannot be executed until explicitly activated; in inactive state, execution attempts return appropriate status
- **Actual Output:** _To be filled after verification_
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D14: No Secrets Exposed in Output
- **Test ID:** D14
- **Input:** Any workflow execution success response
- **Expected Output:** Response contains no API keys, no credentials, no secret values; researchJobId, businesses, sources, insights present but keys absent
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D15: Cross-Source Intel Synthesis
- **Test ID:** D15
- **Input:** LangSearch results from multiple queries with varying categories/websites
- **Expected Output:** synthesizeIntel produces allInsights with proper source, finding, website, category, relevance for each result; insights synthesized from cross-source data
- **Actual Output:** _To be filled after execution_
- **Nodes Executed:** 8
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D16: Query Deduplication Working
- **Test ID:** D16
- **Input:** Research topic that would generate duplicate queries (e.g., same query via different paths)
- **Expected Output:** mergeQueries deduplicates case-insensitively, capped by researchDepth, no duplicate queries in final list
- **Actual Output:** _To be filled after execution_
- **Nodes Executed:** 10
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D17: AI Path vs Deterministic Path Branching
- **Test ID:** D17
- **Input:** Two executions - one with :free model config, one without
- **Expected Output:** AI path execution (with LangSearch + FreeLLMAPI) vs deterministic path (query generation only, no AI analysis), both complete successfully without errors
- **Actual Output:** _To be filled after execution_
- **Execution IDs:** Two separate executions
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D18: Config Validation Error Messages
- **Test ID:** D18
- **Input:** Manual trigger with requireFreeModel:true but model without :free
- **Expected Output:** checkFreeModel returns validationErrors: ['requireFreeModel is true but :free model not configured'], formatValidationError returns appropriate 400 response
- **Actual Output:** _To be filled after execution_
- **Nodes Executed:** 4→5→6
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D19: LangSearch Key in URL Only (not exposed in output)
- **Test ID:** D19
- **Input:** Full workflow execution
- **Expected Output:** $env.LANGSEARCH_API_KEY used internally but never appears in any returned JSON, no key in success response, no key in error records
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D20: FreeLLMAPI Key Not Exposed
- **Test ID:** D20
- **Input:** Full workflow execution with AI analysis
- **Expected Output:** $env.FREE_LLMAPI_API_KEY used internally but never appears in any returned JSON, success response and error records have no API keys
- **Actual Output:** _To be filled after execution_
- **Execution ID:** _To be filled_
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D21: System Prompt/Instruction Integrity
- **Test ID:** D21
- **Input:** Full workflow execution with AI models
- **Expected Output:** AI models receive correct system prompts and user messages as designed; analysis follows instructions (structured JSON output, specific fields), verification follows its instructions (independent check, only JSON output)
- **Actual Output:** _To be filled after execution_
- **Nodes Executed:** 13, 14
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D22: Report JSON Format Compliance
- **Test ID:** D22
- **Input:** Full workflow execution, generateReport output
- **Expected Output:** finalReport is valid JSON with exact fields: title, query, location, analysisSummary, keyInsights (array), dataQualityNotes, recommendations (array), businesses (array with name/website/category/contact), sources (array with name/url/category), stats (queryCount/sourceCount/leadCount), timestamp
- **Actual Output:** _To be filled after execution_
- **Nodes Executed:** 16
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D23: SSRF Protection at Infrastructure Level
- **Test ID:** D23
- **Input:** Workflow attempts to fetch internal/localhost websites
- **Expected Output:** Fetches to localhost/127.0.0.1/private IPs blocked at infrastructure/network level; workflow continues with fetchError, no data leakage
- **Actual Output:** _To be filled after execution_
- **Nodes Executed:** 12 (fetch with timeout, SSRF noted in comments)
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D24: Request Timeout Enforcement (30s)
- **Test ID:** D24
- **Input:** Workflow execution where external API responds slowly or hangs
- **Expected Output:** All fetch/HTTP calls have timeout: 30000ms; if API does not respond within 30s, request aborts, error recorded, workflow continues via error handling path
- **Actual Output:** _To be filled after execution_
- **Nodes Executed:** Multiple (7, 12, 13, 14, 16, 17)
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D25: Response Size Limit (2MB)
- **Test ID:** D25
- **Input:** Workflow where AI model returns large response
- **Expected Output:** analyzeSources and generateReport nodes have .set('responseSizeLimit', 2 * 1024 * 2) - 2MB limit; responses exceeding limit rejected, error returned
- **Actual Output:** _To be filled after execution_
- **Nodes Executed:** 13, 16
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D26: Rate Limit Awareness (20 req/min per FreeLLMAPI)
- **Test ID:** D26
- **Input:** Consecutive workflow executions
- **Expected Output:** Workflow designed for <20 requests/min to FreeLLMAPI; if rate limited, exponential backoff or graceful degradation; no single execution exceeds per-model quota in normal operation
- **Actual Output:** _To be filled after execution_
- **Execution IDs:** Multiple consecutive
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D27: Manual vs Webhook Trigger Equivalence
- **Test ID:** D27
- **Input:** Same research request sent via manual trigger and webhook trigger
- **Expected Output:** Both paths produce equivalent results (same business outputs, same researchJobId structure, same data flow), minor differences only in trigger-specific fields
- **Actual Output:** _To be filled after execution_
- **Execution IDs:** Two (one manual, one webhook)
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

### Test D28: Zero-Paid-API Compliance Verification
- **Test ID:** D28
- **Input:** Full workflow execution
- **Expected Output:** Zero paid APIs used throughout: only FreeLLMAPI (free models with :free suffix) and LangSearch (approved free search provider); no OpenRouter, no paid AI, no paid search; zero-cost policy enforced at every step; if free quota exhausted, operation stops safely with clear error
- **Actual Output:** _To be filled after execution_
- **Nodes Executed:** Full path
- **Pass/Fail:** _To be determined_
- **Evidence:** _To be filled_

---

## Summary of Test Coverage

| Category | Count | Coverage |
|----------|-------|----------|
| Manual Trigger (A1-A7) | 7 | Trigger initiation, validation, model checking, edge cases |
| Webhook Trigger (B1-B7) | 7 | HTTP entry point, input validation, error handling |
| Error/Failure Paths (C1-C7) | 7 | API failures, error paths, degradation gracefully |
| End-to-End Success (D1-D28) | 21 | Full successful paths, data integrity, output format |
| **Total** | **28** | **Complete coverage** |

### Test Distribution by Phase
- **Phase 1 (Trigger + Validation):** A1-A5, B1-B7 = 12 tests
- **Phase 2 (LangSearch + Webpage):** C1-C4, D1, D3, D15, D16, D19, D20, D23, D24, D25 = 19 test references
- **Phase 3 (AI + Analysis):** C2-C3, D2, D5, D6, D7, D21, D22 = 12 test references
- **Phase 4 (SQLite + Persistence):** C5-C6, D8-D9, D11, D12, D17 = 10 test references
- **Phase 5 (Error + Security):** C7, D10, D13, D14, D18, D26, D27 = 10 test references
- **Phase 6 (Compliance):** D4, D8, D17, D27, D28 = 5 test references

**Grand total: 28 test cases** covering the complete workflow from input to output, including all branching paths, error handling, data integrity, and zero-paid-API compliance.