---
name: user_role
description: Senior software engineer working on AI Growth OS - AI Search & Research Engine
metadata:
  type: user
---
User is a senior software engineer working on AI Growth OS, an AI Search & Research Engine. They focus on documentation accuracy, model configuration verification, test documentation, and security documentation. They enforce zero-paid-API requirements and maintain separation between configuration variable names and actual API model IDs. They use two-model orchestration: Qwen (primary reasoning/research/orchestration) and Gemma (independent analysis/verification). They verify all changes against source code and test suites before considering tasks complete.

ContentExtractor Implementation (2026-12-16): ContentExtractor.ts fully rewritten with JSON-LD and microdata structured data extraction. All TypeScript compilation errors resolved (11 errors fixed via type casts and generic type adjustments). All 46 tests pass across 3 test suites (OpenRouter: 7/7, Research orchestration: 12/12, Routes E2E: 27/27). Maintains zero-paid-API constraint (Qwen qwen/qwen3.8-27b:free + Gemma google/gemma-4-31b-it:free only).