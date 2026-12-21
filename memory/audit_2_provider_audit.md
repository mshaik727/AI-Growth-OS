---
name: audit_2_provider_audit
description: Phase 2 - All seven provider services audit
metadata:
  type: project
---

## Phase 2: All Seven Provider Services Audit

### Overview
Auditing all seven discovery provider implementations in AI Growth OS to assess integration completeness, API key requirements, and readiness for production use.

### Provider-by-Provider Analysis

#### 1. OpenStreetMapProvider (`src/providers/OpenStreetMapProvider.ts`)
- **Status**: ✅ **FULLY OPERATIONAL**
- **API Key**: NOT required (Nominatim is free)
- **Quota**: 1000 searches/day (hardcoded)
- **Integration**: Automatically registered in ProviderRegistry
- **Tested**: Live search confirmed - 10 dentist results for "Dentist in Bengaluru"
- **Limitations**: Network-dependent (Nominatim availability), rate limiting by OSM

#### 2. GooglePlacesProvider (`src/providers/GooglePlacesProvider.ts`)
- **Status**: ⚠️ **KEY-DEPENDENT**
- **API Key**: REQUIRED (Google Places API)
- **Quota**: 15000 daily (from db schema default)
- **Integration**: Registered in registry only when key configured
- **Test**: routes.e2e.test.ts confirms throws "API key not configured" when key empty
- **Limits**: Google charges for Places API usage beyond free tier

#### 3. GeoapifyProvider (`src/providers/GeoapifyProvider.ts`)
- **Status**: ⚠️ **KEY-DEPENDENT**
- **API Key**: REQUIRED (Geoapify Places API)
- **Quota**: 5000 daily (from db schema default)
- **Integration**: Registered in registry only when key configured
- **Test**: routes.e2e.test.ts confirms throws "API key not configured" when key empty
- **Limits**: Geoapify has free tier but requires API key registration

#### 4. BrightDataSerpProvider (`src/providers/BrightDataSerpProvider.ts`)
- **Status**: ⚠️ **KEY-DEPENDENT**
- **API Key**: REQUIRED (Bright Data SERP API)
- **Quota**: 1000 daily (from db schema default)
- **Integration**: Registered in registry only when key configured
- **Test**: routes.e2e.test.ts confirms throws "API key not configured" when key empty
- **Limits**: Bright Data charges for SERP API access

#### 5. LangSearchProvider (`src/providers/LangSearchProvider.ts`)
- **Status**: ⚠️ **KEY-DEPENDENT**
- **API Key**: REQUIRED (LangSearch API)
- **Quota**: 10000 daily (from db schema default)
- **Integration**: Registered in registry only when key configured
- **Test**: routes.e2e.test.ts confirms throws "API key not configured" when key empty
- **Limits**: LangSearch requires API key setup

#### 6. BrightDataWebScraperProvider (`src/providers/BrightDataWebScraperProvider.ts`)
- **Status**: ⚠️ **KEY-DEPENDENT**
- **API Key**: REQUIRED (Bright Data Web Scraper)
- **Quota**: 2000 daily (from db schema default)
- **Integration**: Registered in registry only when key configured
- **Test**: routes.e2e.test.ts confirms throws "API key not configured" when key empty
- **Limits**: Bright Data web scraper requires paid plan

#### 7. LocationIqProvider (`src/providers/LocationIqProvider.ts`)
- **Status**: ⚠️ **KEY-DEPENDENT**
- **API Key**: REQUIRED (LocationIQ Geocoding API)
- **Quota**: 5000 daily (from db schema default)
- **Integration**: Registered in registry only when key configured
- **Test**: routes.e2e.test.ts confirms throws "API key not configured" when key empty
- **Limits**: LocationIQ free tier requires API key

### Summary Table

| Provider | API Key Required | Default Daily Quota | Auto-Registered | E2E Test Result |
|----------|-----------------|---------------------|-----------------|-----------------|
| OpenStreetMap | ❌ No | 1000 | ✅ Yes | ✅ Works without key |
| Google Places | ✅ Yes | 15000 | ❌ No | ✅ Throws when no key |
| Geoapify | ✅ Yes | 5000 | ❌ No | ✅ Throws when no key |
| BrightData SERP | ✅ Yes | 1000 | ❌ No | ✅ Throws when no key |
| LangSearch | ✅ Yes | 10000 | ❌ No | ✅ Throws when no key |
| BrightData Scraper | ✅ Yes | 2000 | ❌ No | ✅ Throws when no key |
| LocationIQ | ✅ Yes | 5000 | ❌ No | ✅ Throws when no key |

### Integration Architecture

**Provider Registry Flow:**
1. `registerRoutes(app, config, { registry, openRouterService, crawler })` in routes.ts
2. Registry receives config object with all API keys
3. Each provider constructor checks its key:
   - OSM: Always available (key optional, defaults to '')
   - Others: Throws if key is empty string
4. `registry.getProviders()` filters via `p.isAvailable()`
5. `registry.searchAll(query)` iterates available providers

**Routes Endpoints:**
- `GET /providers/search?query=<term>` - searches all available providers
- `GET /providers/quotas` - returns quota info for all providers

### Zero-Cost Policy Compliance
- ✅ **OpenStreetMap is the only free provider** - aligns with zero-paid-API requirement
- ✅ **All other providers require API keys** - user must configure keys for use
- ✅ **No provider silently works without configuration** - proper error handling
- ✅ **Quota management prevents overuse** - daily limits enforced in DB

### Test Coverage Status
- ✅ routes.e2e.test.ts: 46/46 tests pass (includes provider init tests)
- ✅ All provider constructors throw correctly when key empty
- ✅ OSM search works live without any key configuration
- ⚠️ No end-to-end integration tests with real API calls (all mocked in E2E)

### Files Inspected
- `src/providers/GooglePlacesProvider.ts`
- `src/providers/GeoapifyProvider.ts`
- `src/providers/BrightDataSerpProvider.ts`
- `src/providers/LangSearchProvider.ts`
- `src/providers/BrightDataWebScraperProvider.ts`
- `src/providers/LocationIqProvider.ts`
- `src/providers/index.ts` - ProviderRegistry logic
- `src/db/index.ts` - Quota defaults and model info
- `src/api/routes.ts` - Route registration (partial)

### Next Steps
1. **Phase 3**: Business data collection and normalization across providers
2. **Phase 4**: Duplicate detection audit and improvement (using OSM + other provider results)
3. **Phase 5**: Database and persistence inspection (review LeadDatabase migration)
4. **User configuration**: Provide .env.example guidance for adding API keys

### Known Issues / Open Questions
- Should OSM quota be configurable via .env instead of hardcoded 1000?
- How should provider results be normalized to common schema?
- What's the fallback strategy when OSM is rate-limited or unavailable?
- Should provider search results be cached to reduce API calls?