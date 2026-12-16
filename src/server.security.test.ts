import assert from 'node:assert/strict';
import { assertSafeBindHost } from './server';

assert.doesNotThrow(() => assertSafeBindHost('localhost', ''));
assert.doesNotThrow(() => assertSafeBindHost('127.0.0.1', ''));
assert.doesNotThrow(() => assertSafeBindHost('::1', ''));
assert.throws(() => assertSafeBindHost('0.0.0.0', ''), /API_ACCESS_TOKEN/);
assert.throws(() => assertSafeBindHost('192.168.1.20', ''), /API_ACCESS_TOKEN/);
assert.doesNotThrow(() => assertSafeBindHost('0.0.0.0', 'test-token'));

console.log('Server bind security tests: 6 passed');
