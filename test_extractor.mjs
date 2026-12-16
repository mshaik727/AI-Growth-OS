import assert from "node:assert/strict";
import { ContentExtractor } from "./src/services/ContentExtractor";

const extractor = new ContentExtractor();

// Test 1: microdata nested scopes stay separate
function testMicrodataNestedScopesStaySeparate() {
  const result = extractor.extract(
    '<div itemscope itemtype="https://schema.org/Organization">' +
    '<span itemprop="name">ABC Dental</span>' +
    '<div itemprop="employee" itemscope itemtype="https://schema.org/Person">' +
    '<span itemprop="name">John</span>' +
    '<span itemprop="jobTitle">Dentist</span>' +
    '</div>' +
    '</div>'
  );
  console.log("Test 1 - microdata nested scopes stay separate:");
  console.log(JSON.stringify(result.structuredData, null, 2));
  const sd = result.structuredData;
  assert.strictEqual(sd.length, 2, "Should find 2 entities");
  // name is at top level of properties
  assert.strictEqual(sd[0].properties.name, "ABC Dental", "Org name should be ABC Dental");
  // @type is nested - check the structure
  const orgType = sd[0].properties["@type"];
  console.log("  Org @type:", JSON.stringify(orgType));
  assert.ok(orgType && orgType.length > 0, "Org should have @type");
  assert.strictEqual(orgType[0], "Organization", "Org type should be Organization");
  assert.strictEqual(sd[1].properties.name, "John", "Person name should be John");
  const personType = sd[1].properties["@type"];
  console.log("  Person @type:", JSON.stringify(personType));
  assert.ok(personType && personType.length > 0, "Person should have @type");
  assert.strictEqual(personType[0], "Person", "Person type should be Person");
  assert.strictEqual(sd[1].properties.jobTitle, "Dentist", "Person jobTitle should be Dentist");
  console.log("PASSED\n");
}

// Test 2: repeated/multiple properties
function testRepeatedProperties() {
  const result = extractor.extract(
    '<div itemscope itemtype="https://schema.org/Organization">' +
    '<span itemprop="telephone">12345</span>' +
    '<span itemprop="telephone">67890</span>' +
    '</div>'
  );
  console.log("Test 2 - repeated/multiple properties:");
  console.log(JSON.stringify(result.structuredData, null, 2));
  const sd = result.structuredData;
  assert.strictEqual(sd.length, 1, "Should find 1 entity");
  assert.deepStrictEqual(sd[0].properties.telephone, ["12345", "67890"], "telephone should be array of 2 values");
  console.log("PASSED\n");
}

// Test 3: JSON-LD single object
function testJsonLdSingleObject() {
  const result = extractor.extract(
    '<script type="application/ld+json">{"@context": "https://schema.org", "@type": "Organization", "name": "Test Corp"}</script>'
  );
  console.log("Test 3 - JSON-LD single object:");
  console.log(JSON.stringify(result.structuredData, null, 2));
  const sd = result.structuredData;
  assert.strictEqual(sd.length, 1, "Should find 1 entity");
  assert.strictEqual(sd[0].name, "Test Corp", "Name should be Test Corp");
  assert.strictEqual(sd[0]["@type"], "Organization", "Type should be Organization");
  console.log("PASSED\n");
}

// Test 4: JSON-LD @graph
function testJsonLdGraph() {
  const result = extractor.extract(
    '<script type="application/ld+json">{"@context": "https://schema.org", "@graph": [{"@type": "Organization", "name": "Org1"}, {"@type": "Person", "name": "Person1"}]}' +
    '<script type="application/ld+json">{"@context": "https://schema.org", "@type": "Organization", "name": "Test Corp"}</script>'
  );
  console.log("Test 4 - JSON-LD @graph:");
  console.log(JSON.stringify(result.structuredData, null, 2));
  const sd = result.structuredData;
  assert.strictEqual(sd.length >= 3, true, "Should find at least 3 entities");
  console.log("PASSED\n");
}

// Test 5: malformed JSON-LD
function testMalformedJsonLd() {
  const result = extractor.extract(
    '<script type="application/ld+json">invalid json</script>' +
    '<script type="application/ld+json">{"@context": "https://schema.org", "@type": "Organization", "name": "Valid Corp"}</script>'
  );
  console.log("Test 5 - malformed JSON-LD:");
  console.log(JSON.stringify(result.structuredData, null, 2));
  const sd = result.structuredData;
  assert.strictEqual(sd.length >= 1, true, "Should find at least the valid entity");
  console.log("PASSED\n");
}

testMicrodataNestedScopesStaySeparate();
testRepeatedProperties();
testJsonLdSingleObject();
testJsonLdGraph();
testMalformedJsonLd();
console.log("All tests completed!");