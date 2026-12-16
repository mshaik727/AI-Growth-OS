import assert from 'node:assert/strict';
import { ContentExtractor } from './ContentExtractor';

const extractor = new ContentExtractor();
const structured = (html: string) => extractor.extract(html).structuredData;

function testMicrodataNestedScopesStaySeparate(): void {
  const items = structured(`
    <div itemscope itemtype="https://schema.org/Organization">
      <span itemprop="name">ABC Dental</span>
      <div itemprop="employee" itemscope itemtype="https://schema.org/Person">
        <span itemprop="name">John</span>
        <span itemprop="jobTitle">Dentist</span>
      </div>
    </div>
  `);
  const organization = items.find(item => item.type.endsWith('Organization'));
  const person = items.find(item => item.type.endsWith('Person'));
  assert.ok(organization);
  assert.ok(person);
  assert.equal(organization.properties.name, 'ABC Dental');
  assert.deepEqual(organization.properties.employee, {
    '@type': ['https://schema.org/Person'], name: 'John', jobTitle: 'Dentist',
  });
  assert.equal(person.properties.name, 'John');
  assert.equal(person.properties.jobTitle, 'Dentist');
}

function testMicrodataRepeatedAndMultipleProperties(): void {
  const items = structured(`
    <div itemscope itemtype="https://schema.org/Organization">
      <span itemprop="name alternateName">ABC Dental</span>
      <span itemprop="employee">One</span><span itemprop="employee">Two</span>
      <meta itemprop="description" content="Clinic description">
      <time itemprop="foundingDate" datetime="2020-01-02">Date</time>
      <a itemprop="url" href="https://example.test">Website</a>
      <img itemprop="image" src="https://example.test/logo.png">
      <input itemprop="telephone" value="12345">
    </div>
  `);
  const organization = items.find(item => item.type.endsWith('Organization'));
  assert.ok(organization);
  assert.equal(organization.properties.name, 'ABC Dental');
  assert.equal(organization.properties.alternateName, 'ABC Dental');
  assert.deepEqual(organization.properties.employee, ['One', 'Two']);
  assert.equal(organization.properties.description, 'Clinic description');
  assert.equal(organization.properties.foundingDate, '2020-01-02');
  assert.equal(organization.properties.url, 'https://example.test');
  assert.equal(organization.properties.image, 'https://example.test/logo.png');
  assert.equal(organization.properties.telephone, '12345');
}

function testJsonLdArraysGraphMultipleTypesAndNestedValues(): void {
  const items = structured(`
    <script type="application/ld+json">
      {"@context":"https://schema.org","@graph":[{
        "@type":["Organization","LocalBusiness"],"@id":"https://example.test/#org",
        "name":"ABC Dental","employee":{"@type":"Person","name":"John"},
        "sameAs":["https://social.test/a","https://social.test/b"]
      }]}
    </script>
  `);
  assert.equal(items.filter(item => item.type === 'Organization').length, 1);
  assert.equal(items.filter(item => item.type === 'LocalBusiness').length, 1);
  assert.equal(items.filter(item => item.type === 'Person').length, 1);
  const organization = items.find(item => item.type === 'Organization');
  assert.ok(organization);
  assert.equal(organization.properties.name, 'ABC Dental');
  assert.deepEqual(organization.properties.sameAs, [
    'https://social.test/a', 'https://social.test/b',
  ]);
  assert.deepEqual(organization.properties.employee, { '@type': 'Person', name: 'John' });
}

function testJsonLdDeduplicatesIdsAcrossScripts(): void {
  const items = structured(`
    <script type="application/ld+json">{"@type":"Organization","@id":"https://example.test/#org","name":"ABC"}</script>
    <script type="application/ld+json">{"@type":"Organization","@id":"https://example.test/#org","name":"ABC duplicate"}</script>
  `);
  assert.equal(items.filter(item => item.type === 'Organization').length, 1);
  const organization = items.find(item => item.type === 'Organization');
  assert.ok(organization);
  assert.deepEqual(organization.properties.name, ['ABC', 'ABC duplicate']);
  assert.ok(organization.extractionErrors?.some(error => error.includes('Conflicting values')));
}

function testMalformedJsonLdDoesNotAbortExtraction(): void {
  const items = structured(`
    <script type="application/ld+json">{ invalid json }</script>
    <script type="application/ld+json">{"@type":"Organization","name":"Valid"}</script>
  `);
  assert.ok(items.some(item => item.type === 'InvalidJSONLD' && item.extractionErrors?.length));
  assert.ok(items.some(item => item.type === 'Organization' && item.properties.name === 'Valid'));
}

testMicrodataNestedScopesStaySeparate();
testMicrodataRepeatedAndMultipleProperties();
testJsonLdArraysGraphMultipleTypesAndNestedValues();
testJsonLdDeduplicatesIdsAcrossScripts();
testMalformedJsonLdDoesNotAbortExtraction();
console.log('ContentExtractor tests: 5/5 passed');
