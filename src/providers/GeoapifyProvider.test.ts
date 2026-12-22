import { GeoapifyProvider } from './GeoapifyProvider';
import * as fs from 'fs';
import * as path from 'path';
import { setTestDatabase, resetDatabase } from '../db';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

async function runTests(): Promise<void> {
  const testDbPath = path.join(process.cwd(), 'data', 'test_geoapify_adapter.db');
  fs.mkdirSync(path.dirname(testDbPath), { recursive: true });
  if (fs.existsSync(testDbPath)) fs.unlinkSync(testDbPath);
  setTestDatabase(testDbPath);
  const originalFetch = global.fetch;
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  global.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.includes('/v1/geocode/search')) {
      return new Response(JSON.stringify({ results: [{ lat: 12.9716, lon: 77.5946 }] }), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      });
    }
    return new Response(JSON.stringify({
      features: [{
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [77.5946, 12.9716] },
        properties: {
          place_id: 'fixture-place-1',
          name: 'Example Dental Clinic',
          formatted: 'Bengaluru, Karnataka, India',
          categories: ['healthcare.dentist'],
          website: 'https://example.test',
          datasource: { sourcename: 'openstreetmap', raw: { phone: '+911234567890', email: 'hello@example.test' } }
        }
      }]
    }), { status: 200, headers: { 'Content-Type': 'application/geo+json' } });
  }) as typeof fetch;

  try {
    const provider = new GeoapifyProvider('fixture-api-key');
    const results = await provider.search('dentists', {
      location: 'Bengaluru, India',
      category: 'dental clinics',
      limit: 20,
      radius: 15000,
    });

    assert(calls.length === 2, 'one geocoding request and one Places request should be made');
    assert(calls[0].url.includes('/v1/geocode/search'), 'city should be resolved with Geoapify geocoding');
    const geocodeHeaders = new Headers(calls[0].init?.headers);
    assert(geocodeHeaders.get('x-api-key') === 'fixture-api-key', 'geocoding API key should use the documented header');
    assert(!calls[0].url.includes('fixture-api-key'), 'geocoding API key must not appear in the URL');
    assert(calls[1].url.endsWith('/v2/places'), 'Places request should use the documented Places endpoint');
    assert(calls[1].init?.method === 'POST', 'Places request should use POST');
    const headers = new Headers(calls[1].init?.headers);
    assert(headers.get('x-api-key') === 'fixture-api-key', 'Places API key should be sent in the documented header');
    assert(!calls[1].url.includes('fixture-api-key'), 'Places API key must not appear in the Places URL');
    const body = JSON.parse(String(calls[1].init?.body));
    assert(body.categories[0] === 'healthcare.dentist', 'natural dental category should map to Geoapify category');
    assert(body.filter.type === 'circle' && body.filter.lon === 77.5946 && body.filter.lat === 12.9716 && body.filter.radius === 15000, 'Places search should be constrained to the requested radius');
    assert(results.length === 1, 'one named fixture business should be returned');
    assert(results[0].name === 'Example Dental Clinic', 'business name should be retained');
    assert(results[0].email === 'hello@example.test', 'email should be sourced from provider raw fields');
    assert(results[0].phone === '+911234567890', 'phone should be sourced from provider raw fields');
    assert(results[0].latitude === 12.9716 && results[0].longitude === 77.5946, 'coordinates should be preserved in latitude/longitude order');
    assert(results[0].metadata.websiteStatus === 'candidate_url_unverified', 'provider website must remain an unverified candidate');

    let missingLocationRejected = false;
    try {
      await provider.search('dentists', { category: 'dentists' });
    } catch (error) {
      missingLocationRejected = (error as Error).message.includes('requires a city or location');
    }
    assert(missingLocationRejected, 'missing city/location must be rejected before any API request');
    console.log('Geoapify adapter tests passed.');
  } finally {
    global.fetch = originalFetch;
    resetDatabase();
    for (const suffix of ['', '-wal', '-shm']) {
      const file = testDbPath + suffix;
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
  }
}

if (require.main === module) {
  runTests().catch(error => {
    console.error(error);
    process.exit(1);
  });
}

export { runTests };
