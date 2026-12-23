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
    if (url.includes('/v2/place-details')) {
      return new Response(JSON.stringify({
        features: [{
          type: 'Feature',
          properties: {
            feature_type: 'details',
            contact: {
              phone: '+911234567890',
              email: 'hello@example.test',
              instagram: 'https://instagram.com/exampleclinic'
            },
            owner_details: { website: 'https://example.test' }
          }
        }]
      }), { status: 200, headers: { 'Content-Type': 'application/geo+json' } });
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
          datasource: { sourcename: 'openstreetmap', raw: { osm_type: 'node', osm_id: 1234 } }
        }
      }]
    }), { status: 200, headers: { 'Content-Type': 'application/geo+json' } });
  }) as typeof fetch;

  try {
    const blockedProvider = new GeoapifyProvider('fixture-api-key');
    assert(!blockedProvider.isAvailable(), 'Geoapify must remain unavailable even with a key until a verified quota is explicitly configured');

    // Test-only fixture: configure a local adapter throttle to exercise request
    // construction. This does not alter production policy or approve the provider.
    const provider = new GeoapifyProvider('fixture-api-key');
    (provider as any).quota.dailyLimit = 100;
    (provider as any).quota.remaining = 100;
    const results = await provider.search('dentists', {
      location: 'Bengaluru, India',
      category: 'dental clinics',
      limit: 20,
      radius: 15000,
    });

    assert(calls.length === 3, 'geocoding, Places search and one Place Details enrichment request should be made');
    assert(calls[0].url.includes('/v1/geocode/search'), 'city should be resolved with Geoapify geocoding');
    assert(new URL(calls[0].url).searchParams.get('apiKey') === 'fixture-api-key', 'geocoding API key should use the documented query parameter');
    assert(calls[1].url.endsWith('/v2/places'), 'Places request should use the documented Places endpoint');
    assert(calls[1].init?.method === 'POST', 'Places request should use POST');
    const headers = new Headers(calls[1].init?.headers);
    assert(headers.get('x-api-key') === 'fixture-api-key', 'Places API key should be sent in the documented header');
    assert(!calls[1].url.includes('fixture-api-key'), 'Places API key must not appear in the Places URL');
    const body = JSON.parse(String(calls[1].init?.body));
    assert(body.categories[0] === 'healthcare.dentist', 'natural dental category should map to Geoapify category');
    assert(body.filter.type === 'circle' && body.filter.lon === 77.5946 && body.filter.lat === 12.9716 && body.filter.radius === 15000, 'Places search should be constrained to the requested radius');
    assert(results.length === 1, 'one named fixture business should be returned');
    assert(calls[2].url.includes('/v2/place-details'), 'Place Details API should enrich the returned candidate');
    assert(new URL(calls[2].url).searchParams.get('id') === 'fixture-place-1', 'Place Details should use the Geoapify place ID');
    assert(new URL(calls[2].url).searchParams.get('apiKey') === 'fixture-api-key', 'Place Details should use the documented API key query parameter');
    assert(results[0].name === 'Example Dental Clinic', 'business name should be retained');
    assert(results[0].email === 'hello@example.test', 'email should be sourced from provider raw fields');
    assert(results[0].phone === '+911234567890', 'phone should be sourced from provider raw fields');
    assert(results[0].latitude === 12.9716 && results[0].longitude === 77.5946, 'coordinates should be preserved in latitude/longitude order');
    assert(results[0].metadata.websiteStatus === 'candidate_url_unverified', 'provider website must remain an unverified candidate');
    assert(results[0].metadata.detailsApiStatus === 'retrieved', 'Place Details enrichment status should be recorded');
    assert(Array.isArray(results[0].metadata.socialProfiles) && results[0].metadata.socialProfiles.length === 1, 'public social profile candidates should be extracted from Place Details');
    assert(results[0].metadata.sourceUrl === 'https://www.openstreetmap.org/node/1234', 'OSM source evidence URL should be retained');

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
