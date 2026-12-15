# Configuration

## Overview

AI Growth OS is configured through environment variables and configuration files. This document describes all configuration options.

## Environment Variables

### Core Configuration

```bash
# Application
NODE_ENV=development|production
LOG_LEVEL=debug|info|warn|error
PORT=3000

# Database
DATABASE_URL=./data/leads.db

# Security
DNS_TIMEOUT_MS=5000
MAX_RESPONSE_SIZE=10485760
MAX_REQUESTS_PER_MINUTE=100
```

### OpenRouter API Configuration

```bash
# API Access
OPENROUTER_API_KEY=your-api-key-here
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_TIMEOUT=30000

# Model Selection
Qwen_MODEL=qwen/qwen3.8-27b:free
Gemma_MODEL=google/gemma-4-31b-it:free

# Response Parameters
Qwen_TEMPERATURE=0.3
Gemma_TEMPERATURE=0.1
MAX_TOKENS=4000
```

### DNS Proxy Configuration

```bash
# DNS Resolution
DNS_TIMEOUT_MS=5000
DNS_CACHE_TTL=300

# IP Validation
BLOCK_PRIVATE_IPS=true
BLOCK_LOOPBACK=true
BLOCK_LINK_LOCAL=true

# Connection Settings
MAX_CONNECTIONS=100
CONNECTION_TIMEOUT_MS=10000
```

### Crawler Configuration

```bash
# Browser Automation
MAX_PAGES=10
HEADERS_TIMEOUT=10000
NAVIGATION_TIMEOUT=30000

# Resource Limits
MAX_CONTENT_LENGTH=5242880  # 5MB
MAX_IMAGE_COUNT=50
MAX_LINK_COUNT=100

# User Agent
USER_AGENT=AI Growth OS Crawler Bot 1.0

# Proxy Settings
USE_PROXY=true
PROXY_TIMEOUT=30000
```

### Rate Limiting

```bash
# Global Limits
RATE_LIMIT_ENABLED=true
RATE_LIMIT_WINDOW=60000  # 1 minute
RATE_LIMIT_MAX_REQUESTS=100

# Per-Domain Limits
DOMAIN_RATE_LIMIT_ENABLED=true
DOMAIN_RATE_LIMIT_MAX=10
```

## Configuration Files

### .env File

```bash
# AI Growth OS Configuration
# Copy this file to .env and fill in values

# Service Configuration
PORT=3000
LOG_LEVEL=info

# Database
DATABASE_URL=./data/leads.db

# OpenRouter API
OPENROUTER_API_KEY=
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_TIMEOUT=30000

# Models
Qwen_MODEL=qwen-max
Gemma_MODEL=gemma-2b-it

# Security
DNS_TIMEOUT_MS=5000
MAX_RESPONSE_SIZE=10485760

# Crawler
MAX_PAGES=10
USER_AGENT=AI Growth OS Crawler Bot 1.0

# Rate Limiting
RATE_LIMIT_ENABLED=true
RATE_LIMIT_MAX_REQUESTS=100
```

### config.json (Optional)

```json
{
  "logging": {
    "level": "info",
    "format": "json"
  },
  "security": {
    "dnsTimeoutMs": 5000,
    "maxResponseSize": 10485760,
    "blockPrivateIps": true
  },
  "crawler": {
    "maxPages": 10,
    "timeoutMs": 10000,
    "userAgent": "AI Growth OS Crawler Bot 1.0"
  },
  "models": {
    "qwen": {
      "model": "qwen-max",
      "temperature": 0.3,
      "maxTokens": 4000
    },
    "gemma": {
      "model": "gemma-2b-it",
      "temperature": 0.1,
      "maxTokens": 2000
    }
  }
}
```

## Configuration Loading

### Priority Order

1. Environment variables (highest priority)
2. config.json
3. Default values

### Default Configuration

```typescript
const DEFAULT_CONFIG = {
  port: 3000,
  logLevel: 'info',
  databaseUrl: './data/leads.db',
  openrouterTimeout: 30000,
  dnsTimeout: 5000,
  maxResponseSize: 10485760,
  maxPages: 10,
  rateLimitEnabled: true,
  rateLimitMaxRequests: 100,
  temperature: {
    qwen: 0.3,
    gemma: 0.1
  },
  maxTokens: 4000
};
```

### Configuration Schema

```typescript
interface Config {
  // Core
  port: number;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  
  // Database
  databaseUrl: string;
  
  // API
  openrouter: {
    apiKey: string;
    baseUrl: string;
    timeout: number;
  };
  
  // Models
  models: {
    qwen: ModelConfig;
    gemma: ModelConfig;
  };
  
  // Security
  security: {
    dnsTimeout: number;
    maxResponseSize: number;
    blockPrivateIps: boolean;
  };
  
  // Crawler
  crawler: {
    maxPages: number;
    timeout: number;
    userAgent: string;
  };
  
  // Rate Limiting
  rateLimit: {
    enabled: boolean;
    maxRequests: number;
    windowMs: number;
  };
}

interface ModelConfig {
  model: string;
  temperature: number;
  maxTokens: number;
}
```

## Environment-Specific Configuration

### Development

```bash
NODE_ENV=development
LOG_LEVEL=debug
DATABASE_URL=./data/dev-leads.db
```

### Production

```bash
NODE_ENV=production
LOG_LEVEL=warn
DATABASE_URL=/var/lib/ai-growth-os/leads.db
```

### Testing

```bash
NODE_ENV=test
DATABASE_URL=:memory:
OPENROUTER_API_KEY=test-key-for-testing
DNS_TIMEOUT=2000
```

## Secret Management

### Best Practices

1. **Never commit .env files** - They are in .gitignore
2. **Use environment-specific secrets** - Dev, staging, prod keys
3. **Rotate keys regularly** - Every 90 days
4. **Monitor key usage** - Alert on anomalous patterns

### Secret Loading

```typescript
function loadSecrets(): Secrets {
  return {
    openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
    databaseCredentials: {
      path: process.env.DATABASE_URL || './data/leads.db'
    }
  };
}

function validateConfig(config: Config): boolean {
  const errors: string[] = [];

  if (!config.openrouter.apiKey && process.env.NODE_ENV !== 'test') {
    errors.push('OPENROUTER_API_KEY is required in production');
  }

  if (config.port < 1 || config.port > 65535) {
    errors.push('Invalid port number');
  }

  return errors.length === 0;
}
```

## Configuration Validation

### Runtime Validation

```typescript
function validateConfiguration(): Config {
  const config = loadConfig();

  // Validate port
  const port = parseInt(process.env.PORT || '3000', 10);
  if (isNaN(port) || port < 1 || port > 65535) {
    throw new Error('Invalid PORT configuration');
  }
  config.port = port;

  // Validate timeouts
  const dnsTimeout = parseInt(process.env.DNS_TIMEOUT_MS || '5000', 10);
  if (dnsTimeout < 1000 || dnsTimeout > 30000) {
    console.warn('DNS_TIMEOUT_MS outside recommended range');
  }
  config.security.dnsTimeout = dnsTimeout;

  // Validate rate limits
  const maxRequests = parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100', 10);
  if (maxRequests > 10000) {
    console.warn('High rate limit may cause abuse');
  }
  config.rateLimit.maxRequests = maxRequests;

  return config;
}
```

### Health Check

```typescript
function configHealthCheck(): HealthStatus {
  return {
    status: 'healthy',
    checks: {
      database: checkDatabase(),
      dnsProxy: checkDnsProxy(),
      modelApi: checkModelApi(),
      rateLimit: checkRateLimit()
    }
  };
}
```

## Configuration Migration

### Version 1.0 to 1.1

```bash
# Old
OLD_TIMEOUT=10000

# New (renamed for clarity)
DNS_TIMEOUT_MS=5000
REQUEST_TIMEOUT_MS=10000
```

### Migration Script

```bash
#!/bin/bash
# migrate-config.sh

if [ -f .env ] && ! grep -q "DNS_TIMEOUT_MS" .env; then
  sed -i 's/OLD_TIMEOUT/DNS_TIMEOUT_MS/g' .env
  echo "Configuration migrated to v1.1"
fi
```

## Configuration Examples

### Basic Setup

```bash
# .env (minimal)
OPENROUTER_API_KEY=your-key
DATABASE_URL=./leads.db
PORT=3000
```

### Full Setup

```bash
# .env (full)
PORT=3000
LOG_LEVEL=info
DATABASE_URL=./data/leads.db

OPENROUTER_API_KEY=your-key-here
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_TIMEOUT=30000

Qwen_MODEL=qwen-max
Gemma_MODEL=gemma-2b-it

DNS_TIMEOUT_MS=5000
MAX_RESPONSE_SIZE=10485760

MAX_PAGES=10
HEADERS_TIMEOUT=10000
USER_AGENT=AI Growth OS Crawler Bot 1.0

RATE_LIMIT_ENABLED=true
RATE_LIMIT_MAX_REQUESTS=100
```

## Configuration Reference

| Variable | Type | Default | Required | Description |
|----------|------|---------|----------|-------------|
| PORT | number | 3000 | No | HTTP server port |
| NODE_ENV | string | development | No | Environment name |
| LOG_LEVEL | string | info | No | Logging verbosity |
| DATABASE_URL | string | ./data/leads.db | No | SQLite database path |
| OPENROUTER_API_KEY | string | - | Yes (prod) | API authentication |
| OPENROUTER_BASE_URL | string | https://openrouter.ai/api/v1 | No | API endpoint |
| OPENROUTER_TIMEOUT | number | 30000 | No | Request timeout (ms) |
| DNS_TIMEOUT_MS | number | 5000 | No | DNS resolution timeout |
| MAX_RESPONSE_SIZE | number | 10485760 | No | Max response bytes |
| MAX_PAGES | number | 10 | No | Max crawl pages |
| RATE_LIMIT_ENABLED | boolean | true | No | Enable rate limiting |
| RATE_LIMIT_MAX_REQUESTS | number | 100 | No | Max requests per window |