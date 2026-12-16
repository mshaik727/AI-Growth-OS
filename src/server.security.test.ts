import assert from 'node:assert/strict';
import { assertSafeBindHost, validateAllowedOrigins } from './server';

assert.doesNotThrow(() => assertSafeBindHost('localhost', ''));
assert.doesNotThrow(() => assertSafeBindHost('127.0.0.1', ''));
assert.doesNotThrow(() => assertSafeBindHost('::1', ''));
assert.throws(() => assertSafeBindHost('0.0.0.0', ''), /API_ACCESS_TOKEN/);
assert.throws(() => assertSafeBindHost('192.168.1.20', ''), /API_ACCESS_TOKEN/);
assert.throws(() => assertSafeBindHost('0.0.0.0', 'too-short'), /32 UTF-8 bytes/);
assert.doesNotThrow(() => assertSafeBindHost('0.0.0.0', '0123456789abcdef0123456789abcdef'));
assert.doesNotThrow(() => validateAllowedOrigins(['http://localhost:5173', 'https://example.test']));
assert.throws(() => validateAllowedOrigins(['*']), /Wildcard CORS/);
assert.throws(() => validateAllowedOrigins(['https://example.test/path']), /exact HTTP\(S\) origin/);
assert.throws(() => validateAllowedOrigins(['javascript:alert(1)']), /exact HTTP\(S\) origin/);

console.log('Server bind/CORS security tests: 11 passed');
