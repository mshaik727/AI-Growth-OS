# SSRF and Crawler Resource Protection

## Scope

The public research crawler uses one DNS-pinned HTTP(S) transport. It does not use Chromium/Playwright for untrusted pages. This is intentional: a normal HTTPS CONNECT tunnel cannot inspect encrypted response bytes before a browser buffers them, so a post-navigation DOM-size check is not a reliable memory boundary.

**Rendering limitation:** the safe crawler extracts server-delivered HTML. It does not execute page JavaScript or render client-only content. Do not re-enable a browser path for untrusted pages until response-byte limits can be enforced before browser buffering at the network boundary.

## Destination validation

Before connecting, the crawler:
1. Parses the URL and accepts only `http:` and `https:`.
2. Resolves the host to IP addresses and rejects prohibited/private ranges unless the explicit local-test setting is enabled.
3. Pins the validated address for the crawl session and rejects a changed DNS result.
4. Supplies a custom connection-time DNS lookup so the HTTP(S) client connects to the validated pinned IP, not a second uncontrolled DNS resolution.
5. Preserves the original hostname for the HTTP Host header and HTTPS certificate/SNI validation.

The crawler does not automatically follow redirects. A redirect response is treated as a non-success response; it is not fetched. If redirect support is added later, every hop must be parsed, resolved, validated and pinned before connection.

## Streaming response byte limit

The byte cap is enforced inside the Node HTTP response stream, before the response is assembled into a string or passed to Cheerio.

- Default maximum response body: **2 MiB**.
- Configurable maximum: **10 MiB hard ceiling**.
- A per-request limit may lower the configured cap but cannot raise it.
- A declared `Content-Length` above the cap is rejected as soon as response headers arrive.
- Responses without `Content-Length`, including chunked responses, are counted by actual received bytes. The request is destroyed immediately when the next chunk would exceed the cap.
- Compressed response bodies are rejected (`Accept-Encoding: identity` is requested and non-identity `Content-Encoding` is refused). This avoids a compressed-body expansion bypass.
- Both total request duration and socket inactivity are bounded by the request timeout.
- Only after the complete response has stayed within the byte cap is it concatenated and passed to the HTML parser.

This limit is measured in response-body bytes, not JavaScript string characters.

## Failure behavior

Oversized, compressed, invalid-length, timed-out, aborted, non-2xx and invalid-destination responses fail closed. The crawler returns an unsuccessful result with empty content. It does not retry through a browser, another provider, or a paid service.

## Regression tests

`src/services/CrawlerService.test.ts` starts local HTTP test servers and verifies:
- oversized declared `Content-Length` is rejected;
- oversized chunked data is stopped while streaming;
- a normal HTML response within the limit is still parsed successfully.

The tests run through `npm run test:crawler` and are included in `npm test` and CI.

## Operational constraints

- Keep `allowLocalHost` disabled outside isolated tests.
- Do not raise the hard 10 MiB ceiling without a documented threat review and adversarial memory tests.
- Do not add redirect following without per-hop SSRF tests.
- Do not restore Playwright crawling until the network layer can cap HTTPS response bytes before Chromium buffers them.
- Live public-provider testing is separate from these local crawler resource-safety tests.

## References

- [OWASP SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
- [Node.js HTTP API](https://nodejs.org/api/http.html)
- [Node.js HTTPS API](https://nodejs.org/api/https.html)
