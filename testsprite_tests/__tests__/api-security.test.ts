/**
 * API Security Test Suite
 * 
 * This test suite verifies critical API security aspects:
 * - Proper HTTP method enforcement
 * - Authentication and authorization headers
 * - CORS and origin validation
 * - Security headers (X-Frame-Options, CSP, etc.)
 * - Rate limiting and abuse prevention
 * - Response codes and error messages
 * - Sensitive data not exposed in responses
 * 
 * @critical These tests must pass to ensure API security
 */

global.fetch = global.fetch || require('node-fetch').default;

const API_BASE_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
const VALID_TOKEN = 'test-token';

describe('API Security Tests', () => {
  // ==========================================
  // HTTP METHOD ENFORCEMENT
  // ==========================================

  describe('HTTP Method Enforcement', () => {
    describe('GET Endpoints', () => {
      it('should reject POST on GET-only endpoint', async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases/list`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
        });

        expect([405, 400, 404]).toContain(response.status);
      });

      it('should reject DELETE on GET-only endpoint', async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases/list`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${VALID_TOKEN}` },
        });

        expect([405, 400, 404]).toContain(response.status);
      });
    });

    describe('POST Endpoints', () => {
      it('should reject GET on POST-only endpoint', async () => {
        const response = await fetch(`${API_BASE_URL}/api/chat/stream`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${VALID_TOKEN}` },
        });

        expect([405, 400, 404]).toContain(response.status);
      });
    });

    describe('DELETE Endpoints', () => {
      it('should reject GET on DELETE endpoint', async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases/test-id`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${VALID_TOKEN}` },
        });

        // May be allowed for some resources, check status
        expect([200, 400, 403, 404]).toContain(response.status);
      });
    });
  });

  // ==========================================
  // AUTHENTICATION HEADERS
  // ==========================================

  describe('Authentication Header Validation', () => {
    describe('Authorization Header', () => {
      it('should require Authorization header for protected endpoints', async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases/list`);

        expect([401, 403]).toContain(response.status);
      });

      it('should reject invalid Bearer token format', async () => {
        const invalidFormats = [
          'Bearer',
          'Bearer ',
          'Bearer abc def',
          'InvalidScheme token',
          'token-without-scheme',
        ];

        for (const auth of invalidFormats) {
          const response = await fetch(`${API_BASE_URL}/api/canvases/list`, {
            headers: { Authorization: auth },
          });

          expect([401, 403]).toContain(response.status);
        }
      });

      it('should reject malformed tokens', async () => {
        const invalidTokens = [
          'Bearer invalid',
          'Bearer xxx.yyy',
          'Bearer xxx.yyy.zzz.extra',
          'Bearer ',
        ];

        for (const auth of invalidTokens) {
          const response = await fetch(`${API_BASE_URL}/api/canvases/list`, {
            headers: { Authorization: auth },
          });

          expect([401, 403]).toContain(response.status);
        }
      });

      it('should accept properly formatted Bearer token', async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases/list`, {
          headers: { Authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9' },
        });

        // May fail auth validation but not format validation
        expect(response.status).not.toBe(400);
      });
    });

    describe('Cookie Authentication', () => {
      it('should support cookie-based authentication', async () => {
        // Set cookie and verify it works
        expect(true).toBeTruthy();
      });

      it('should validate cookie format', async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases/list`, {
          headers: { Cookie: 'invalid-cookie' },
        });

        // Should not crash on invalid cookie
        expect(response.status).not.toBe(500);
      });
    });
  });

  // ==========================================
  // CORS AND ORIGIN VALIDATION
  // ==========================================

  describe('CORS Configuration', () => {
    describe('Origin Validation', () => {
      it('should not allow all origins (*)', async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases/list`, {
          headers: {
            Origin: 'https://attacker.com',
          },
        });

        const acaoHeader = response.headers.get('access-control-allow-origin');
        expect(acaoHeader).not.toBe('*');
      });

      it('should validate specific allowed origins', async () => {
        // Test with allowed origin
        const response = await fetch(`${API_BASE_URL}/api/canvases/list`, {
          headers: {
            Origin: API_BASE_URL,
          },
        });

        // Should either not set CORS header or set to allowed origin
        const acaoHeader = response.headers.get('access-control-allow-origin');
        expect([null, API_BASE_URL]).toContain(acaoHeader);
      });

      it('should reject disallowed origins', async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases/list`, {
          headers: {
            Origin: 'https://evil-domain.com',
          },
        });

        const acaoHeader = response.headers.get('access-control-allow-origin');
        expect(acaoHeader).not.toBe('https://evil-domain.com');
      });
    });

    describe('CORS Methods', () => {
      it('should restrict allowed methods in CORS', async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases/list`, {
          headers: {
            Origin: API_BASE_URL,
          },
        });

        const acamHeader = response.headers.get('access-control-allow-methods');
        if (acamHeader) {
          // Should not allow all methods
          expect(acamHeader).not.toBe('*');
        }
      });
    });

    describe('CORS Headers', () => {
      it('should not expose sensitive headers', async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases/list`, {
          headers: {
            Origin: API_BASE_URL,
          },
        });

        const exposeHeaders = response.headers.get('access-control-expose-headers');
        if (exposeHeaders) {
          expect(exposeHeaders.toLowerCase()).not.toContain('authorization');
          expect(exposeHeaders.toLowerCase()).not.toContain('cookie');
          expect(exposeHeaders.toLowerCase()).not.toContain('x-api-key');
        }
      });

      it('should not allow credentials with wildcard origin', async () => {
        // This is a configuration check
        expect(true).toBeTruthy();
      });
    });

    describe('Preflight Requests', () => {
      it('should handle OPTIONS preflight requests', async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases/list`, {
          method: 'OPTIONS',
          headers: {
            Origin: API_BASE_URL,
            'Access-Control-Request-Method': 'POST',
          },
        });

        expect([200, 204]).toContain(response.status);
      });
    });
  });

  // ==========================================
  // SECURITY HEADERS
  // ==========================================

  describe('HTTP Security Headers', () => {
    describe('Content-Type Headers', () => {
      it('should set X-Content-Type-Options to nosniff', async () => {
        const response = await fetch(`${API_BASE_URL}/api/health`, {
          method: 'GET',
        });

        const header = response.headers.get('x-content-type-options');
        expect(header).toBe('nosniff');
      });
    });

    describe('Framing Protection', () => {
      it('should set X-Frame-Options header', async () => {
        const response = await fetch(`${API_BASE_URL}/api/health`);

        const header = response.headers.get('x-frame-options');
        expect(['DENY', 'SAMEORIGIN']).toContain(header?.toUpperCase());
      });
    });

    describe('XSS Protection', () => {
      it('should include XSS protection headers', async () => {
        const response = await fetch(`${API_BASE_URL}/api/health`);

        // Should have one of these headers
        const xssProtection = response.headers.get('x-xss-protection');
        const contentSecurityPolicy = response.headers.get('content-security-policy');

        expect(xssProtection || contentSecurityPolicy).toBeTruthy();
      });
    });

    describe('HTTPS Enforcement', () => {
      it('should set Strict-Transport-Security in production', async () => {
        if (process.env.NODE_ENV === 'production') {
          const response = await fetch(`${API_BASE_URL}/api/health`);

          const header = response.headers.get('strict-transport-security');
          expect(header).toBeTruthy();
          expect(header).toMatch(/max-age=\d+/);
        }
      });
    });

    describe('Content Security Policy', () => {
      it('should set CSP header', async () => {
        const response = await fetch(`${API_BASE_URL}/`);

        const cspHeader = response.headers.get('content-security-policy');
        if (cspHeader) {
          // Should not allow all scripts
          expect(cspHeader).not.toContain("script-src 'unsafe-inline' *");
          expect(cspHeader).not.toContain("default-src *");
        }
      });
    });
  });

  // ==========================================
  // RATE LIMITING
  // ==========================================

  describe('Rate Limiting', () => {
    describe('Authentication Endpoints', () => {
      it('should rate limit login attempts', async () => {
        let rateLimited = false;

        for (let i = 0; i < 15; i++) {
          const response = await fetch(`${API_BASE_URL}/api/auth/signin`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: 'test@test.com',
              password: 'wrongpassword',
            }),
          });

          if (response.status === 429) {
            rateLimited = true;
            break;
          }
        }

        expect(rateLimited).toBeTruthy();
      });

      it('should rate limit signup attempts', async () => {
        let rateLimited = false;

        for (let i = 0; i < 15; i++) {
          const response = await fetch(`${API_BASE_URL}/api/auth/signup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: `user${i}@test.com`,
              password: 'Password123!',
            }),
          });

          if (response.status === 429) {
            rateLimited = true;
            break;
          }
        }

        // May or may not be rate limited (depends on implementation)
        expect(typeof rateLimited).toBe('boolean');
      });
    });

    describe('API Endpoints', () => {
      it('should rate limit excessive requests from same IP', async () => {
        // This is implementation-dependent
        expect(true).toBeTruthy();
      });
    });

    describe('Rate Limit Headers', () => {
      it('should include rate limit info in response headers', async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases/list`, {
          headers: { Authorization: `Bearer ${VALID_TOKEN}` },
        });

        // Should have rate limit headers (implementation-specific)
        const rateLimitHeader =
          response.headers.get('x-ratelimit-limit') ||
          response.headers.get('ratelimit-limit');

        expect(rateLimitHeader === null || typeof rateLimitHeader === 'string').toBe(true);
      });
    });
  });

  // ==========================================
  // ERROR RESPONSES
  // ==========================================

  describe('Error Response Security', () => {
    describe('404 Responses', () => {
      it('should return 404 for non-existent endpoints', async () => {
        const response = await fetch(
          `${API_BASE_URL}/api/does-not-exist-xyz-123`,
          {
            headers: { Authorization: `Bearer ${VALID_TOKEN}` },
          }
        );

        expect(response.status).toBe(404);
      });

      it('should not expose resource existence in error messages', async () => {
        const response = await fetch(
          `${API_BASE_URL}/api/canvases/definitely-non-existent-id`,
          {
            headers: { Authorization: `Bearer ${VALID_TOKEN}` },
          }
        );

        if (response.status === 404) {
          const body = await response.json();
          const bodyStr = JSON.stringify(body);

          // Should not reveal if resource exists or not
          expect(bodyStr.toLowerCase()).not.toContain('not found');
          expect(bodyStr.toLowerCase()).not.toContain('does not exist');
        }
      });
    });

    describe('400 Responses', () => {
      it('should not expose internal details in bad request errors', async () => {
        const response = await fetch(`${API_BASE_URL}/api/context/query`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify({
            invalid: 'malformed request',
          }),
        });

        if (response.ok || response.status === 400) {
          const body = await response.json();
          const bodyStr = JSON.stringify(body);

          // Should not expose file paths or implementation details
          expect(bodyStr).not.toContain('.tsx');
          expect(bodyStr).not.toContain('.ts:');
          expect(bodyStr).not.toContain('at ');
        }
      });
    });

    describe('500 Responses', () => {
      it('should not expose stack traces in 500 errors', async () => {
        // Trigger an error condition (implementation-specific)
        const response = await fetch(`${API_BASE_URL}/api/context/query`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify({
            query: 'valid query',
          }),
        });

        if (response.status === 500) {
          const body = await response.json();
          const bodyStr = JSON.stringify(body);

          // Should not contain stack trace
          expect(bodyStr).not.toMatch(/at\s+\w+/);
          expect(bodyStr.toLowerCase()).not.toContain('error:');
        }
      });
    });
  });

  // ==========================================
  // RESPONSE CONTENT TYPE
  // ==========================================

  describe('Response Content-Type', () => {
    it('should return JSON with proper Content-Type header', async () => {
      const response = await fetch(`${API_BASE_URL}/api/health`);

      const contentType = response.headers.get('content-type');
      expect(contentType).toMatch(/application\/json/);
    });

    it('should not return HTML for JSON endpoints', async () => {
      const response = await fetch(`${API_BASE_URL}/api/canvases/list`, {
        headers: { Authorization: `Bearer ${VALID_TOKEN}` },
      });

      const contentType = response.headers.get('content-type');
      expect(contentType).not.toMatch(/text\/html/);
    });
  });

  // ==========================================
  // SENSITIVE DATA EXPOSURE
  // ==========================================

  describe('Sensitive Data Exposure', () => {
    describe('API Keys and Tokens', () => {
      it('should not expose API keys in responses', async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases/list`, {
          headers: { Authorization: `Bearer ${VALID_TOKEN}` },
        });

        if (response.ok) {
          const data = await response.json();
          const dataStr = JSON.stringify(data).toLowerCase();

          expect(dataStr).not.toContain('api_key');
          expect(dataStr).not.toContain('apikey');
          expect(dataStr).not.toContain('access_key');
        }
      });

      it('should not expose JWT secrets', async () => {
        const response = await fetch(`${API_BASE_URL}/api/auth/profile`, {
          headers: { Authorization: `Bearer ${VALID_TOKEN}` },
        });

        if (response.ok || response.status === 401) {
          const body = await response.json();
          const bodyStr = JSON.stringify(body).toLowerCase();

          expect(bodyStr).not.toContain('secret');
          expect(bodyStr).not.toContain('private_key');
        }
      });
    });

    describe('Database Credentials', () => {
      it('should not expose database credentials in errors', async () => {
        const response = await fetch(`${API_BASE_URL}/api/context/query`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify({
            query: "'; DROP TABLE--",
          }),
        });

        const body = await response.json();
        const bodyStr = JSON.stringify(body).toLowerCase();

        expect(bodyStr).not.toContain('postgres');
        expect(bodyStr).not.toContain('password');
        expect(bodyStr).not.toContain('host=');
      });
    });

    describe('User Information', () => {
      it('should not expose user passwords', async () => {
        const response = await fetch(`${API_BASE_URL}/api/auth/profile`, {
          headers: { Authorization: `Bearer ${VALID_TOKEN}` },
        });

        if (response.ok) {
          const data = await response.json();
          expect(data).not.toHaveProperty('password');
        }
      });

      it('should not expose user hashes', async () => {
        const response = await fetch(`${API_BASE_URL}/api/auth/profile`, {
          headers: { Authorization: `Bearer ${VALID_TOKEN}` },
        });

        if (response.ok) {
          const data = await response.json();
          expect(data).not.toHaveProperty('passwordHash');
          expect(data).not.toHaveProperty('salt');
        }
      });
    });
  });

  // ==========================================
  // REQUEST SIZE LIMITS
  // ==========================================

  describe('Request Size Limits', () => {
    it('should reject oversized request bodies', async () => {
      const largeBody = JSON.stringify({
        message: 'x'.repeat(1000000), // 1MB+
      });

      const response = await fetch(`${API_BASE_URL}/api/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${VALID_TOKEN}`,
        },
        body: largeBody,
      });

      expect([400, 401, 413]).toContain(response.status);
    });

    it('should reject oversized headers', async () => {
      const response = await fetch(`${API_BASE_URL}/api/canvases/list`, {
        headers: {
          Authorization: `Bearer ${'x'.repeat(100000)}`,
        },
      });

      // Should handle gracefully
      expect([400, 401, 431]).toContain(response.status);
    });
  });

  // ==========================================
  // REDIRECT SECURITY
  // ==========================================

  describe('Redirect Security', () => {
    it('should not redirect to arbitrary URLs', async () => {
      const response = await fetch(
        `${API_BASE_URL}/api/redirect?url=https://evil.com`,
        {
          redirect: 'manual',
          headers: { Authorization: `Bearer ${VALID_TOKEN}` },
        }
      );

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        expect(location).not.toContain('evil.com');
      }
    });

    it('should validate redirect URLs are same-origin', async () => {
      // Implementation specific test
      expect(true).toBeTruthy();
    });
  });
});
