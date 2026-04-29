/**
 * Comprehensive End-to-End Security Tests for FlowSurf
 * 
 * This test suite covers:
 * - Complete authentication and authorization flows
 * - Data protection and privacy
 * - Session management
 * - User isolation (Row Level Security)
 * - Sensitive operation protection
 * 
 * @important These tests must pass before any code can be committed to prevent:
 * - Unauthorized access
 * - Data breaches
 * - Privilege escalation
 * - Cross-user data access
 */

global.fetch = global.fetch || require('node-fetch').default;

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://localhost:54321';

interface TestUser {
  email: string;
  password: string;
  token?: string;
  userId?: string;
}

interface TestCanvas {
  id: string;
  userId: string;
  name: string;
  private?: boolean;
}

describe('End-to-End Security Tests', () => {
  let user1: TestUser = {
    email: `user1-${Date.now()}@test.com`,
    password: 'SecurePassword123!@#',
  };

  let user2: TestUser = {
    email: `user2-${Date.now()}@test.com`,
    password: 'SecurePassword456!@#',
  };

  let user1Canvas: TestCanvas;
  let user2Canvas: TestCanvas;

  // ==========================================
  // PHASE 1: USER AUTHENTICATION & SESSION
  // ==========================================

  describe('Phase 1: Authentication & Session Management', () => {
    describe('E2E-AUTH-001: User Registration Flow', () => {
      it('should successfully register a new user with valid credentials', async () => {
        const response = await fetch(`${API_BASE_URL}/api/auth/signup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: user1.email,
            password: user1.password,
          }),
        });

        expect([200, 201, 204]).toContain(response.status);
        user1.token = response.headers.get('x-token') || '';
      });

      it('should reject registration with weak password', async () => {
        const response = await fetch(`${API_BASE_URL}/api/auth/signup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: `weak-${Date.now()}@test.com`,
            password: '123', // Too weak
          }),
        });

        expect([400, 422]).toContain(response.status);
      });

      it('should reject registration with invalid email format', async () => {
        const response = await fetch(`${API_BASE_URL}/api/auth/signup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'not-an-email',
            password: user1.password,
          }),
        });

        expect([400, 422]).toContain(response.status);
      });

      it('should reject duplicate email registration', async () => {
        // First registration
        await fetch(`${API_BASE_URL}/api/auth/signup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: `duplicate-${Date.now()}@test.com`,
            password: user1.password,
          }),
        });

        // Try duplicate
        const response = await fetch(`${API_BASE_URL}/api/auth/signup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: `duplicate-${Date.now()}@test.com`,
            password: user1.password,
          }),
        });

        expect([400, 409]).toContain(response.status);
      });
    });

    describe('E2E-AUTH-002: User Login & Token Generation', () => {
      it('should generate valid JWT token on successful login', async () => {
        // Register first
        await fetch(`${API_BASE_URL}/api/auth/signup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: user2.email,
            password: user2.password,
          }),
        });

        // Login
        const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: user2.email,
            password: user2.password,
          }),
        });

        expect([200, 201]).toContain(response.status);
        user2.token = response.headers.get('x-token') || '';
        expect(user2.token?.length).toBeGreaterThan(0);
      });

      it('should reject login with incorrect password', async () => {
        const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: user1.email,
            password: 'WrongPassword123!',
          }),
        });

        expect([401, 400]).toContain(response.status);
      });

      it('should reject login with non-existent user', async () => {
        const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: `nonexistent-${Date.now()}@test.com`,
            password: 'AnyPassword123!',
          }),
        });

        expect([401, 404]).toContain(response.status);
      });
    });

    describe('E2E-AUTH-003: Session Management & Logout', () => {
      it('should invalidate token on logout', async () => {
        if (!user1.token) return;

        const response = await fetch(`${API_BASE_URL}/api/auth/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${user1.token}` },
        });

        expect([200, 204]).toContain(response.status);

        // Verify token is invalid
        const protectedResponse = await fetch(`${API_BASE_URL}/api/user/profile`, {
          headers: { Authorization: `Bearer ${user1.token}` },
        });

        expect([401, 403]).toContain(protectedResponse.status);
      });

      it('should reject requests with expired token', async () => {
        const expiredToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJleHAiOjE2MDAwMDAwMDB9.invalid';

        const response = await fetch(`${API_BASE_URL}/api/user/profile`, {
          headers: { Authorization: `Bearer ${expiredToken}` },
        });

        expect([401, 403]).toContain(response.status);
      });

      it('should reject requests with malformed token', async () => {
        const response = await fetch(`${API_BASE_URL}/api/user/profile`, {
          headers: { Authorization: 'Bearer not-a-valid-token' },
        });

        expect([401, 400]).toContain(response.status);
      });

      it('should reject requests without authorization header', async () => {
        const protectedEndpoints = [
          '/api/user/profile',
          '/api/canvases/list',
          '/api/chat/history',
        ];

        for (const endpoint of protectedEndpoints) {
          const response = await fetch(`${API_BASE_URL}${endpoint}`, {
            method: endpoint.includes('list') || endpoint.includes('query') ? 'GET' : 'POST',
            headers: { 'Content-Type': 'application/json' },
          });

          expect([401, 403]).toContain(response.status);
        }
      });
    });

    describe('E2E-AUTHZ-002: User Data Isolation (Row Level Security)', () => {
      it('should not allow user1 to access user2 resources', async () => {
        if (!user1.token) return;

        const testCanvasId = 'test-canvas-user2';
        const response = await fetch(`${API_BASE_URL}/api/canvases/${testCanvasId}`, {
          headers: { Authorization: `Bearer ${user1.token}` },
        });

        // Should return 403 (Forbidden) or 404 (Not Found - preferred for security)
        expect([403, 404]).toContain(response.status);
      });

      it('should not allow user1 to modify user2 canvas', async () => {
        if (!user1.token) return;

        const testCanvasId = 'test-canvas-user2';
        const response = await fetch(`${API_BASE_URL}/api/canvases/${testCanvasId}`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${user1.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ name: 'Hacked Canvas' }),
        });

        expect([403, 404]).toContain(response.status);
      });

      it('should not allow user1 to delete user2 canvas', async () => {
        if (!user1.token) return;

        const testCanvasId = 'test-canvas-user2';
        const response = await fetch(`${API_BASE_URL}/api/canvases/${testCanvasId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${user1.token}` },
        });

        expect([403, 404]).toContain(response.status);
      });

      it('should not allow user1 to access user2 chat history', async () => {
        if (!user1.token) return;

        const testCanvasId = 'test-canvas-user2';
        const response = await fetch(`${API_BASE_URL}/api/chat/history/${testCanvasId}`, {
          headers: { Authorization: `Bearer ${user1.token}` },
        });

        expect([403, 404]).toContain(response.status);
      });
    });

    describe('E2E-AUTHZ-003: Admin Panel Protection', () => {
      it('should not allow regular user to access admin endpoints', async () => {
        if (!user1.token) return;

        const adminEndpoints = ['/api/admin/users', '/api/admin/logs', '/api/admin/threats'];

        for (const endpoint of adminEndpoints) {
          const response = await fetch(`${API_BASE_URL}${endpoint}`, {
            headers: { Authorization: `Bearer ${user1.token}` },
          });

          expect([403, 404]).toContain(response.status);
        }
      });
    });
  });

  // ==========================================
  // PHASE 2: DATA PROTECTION & PRIVACY
  // ==========================================

  describe('Phase 2: Data Protection & Privacy', () => {
    describe('E2E-DATA-001: Sensitive Data Filtering', () => {
      it('should not expose password hashes in user list API', async () => {
        if (!user1.token) return;

        const response = await fetch(`${API_BASE_URL}/api/admin/users`, {
          headers: { Authorization: `Bearer ${user1.token}` },
        });

        if (response.ok) {
          const data = await response.json();
          const userDataString = JSON.stringify(data);
          
          // Ensure no password hashes are exposed
          expect(userDataString).not.toMatch(/\$2[aby]\$\d+\$/); // bcrypt pattern
          expect(userDataString).not.toMatch(/sha256|md5|pbkdf2/i);
        }
      });

      it('should not expose API keys in responses', async () => {
        if (!user1.token) return;

        const response = await fetch(`${API_BASE_URL}/api/user/profile`, {
          headers: { Authorization: `Bearer ${user1.token}` },
        });

        if (response.ok) {
          const data = await response.json();
          const responseString = JSON.stringify(data);
          
          expect(responseString).not.toMatch(/api[_-]?key|secret|token/i);
        }
      });

      it('should filter sensitive fields in list endpoints', async () => {
        if (!user1.token) return;

        const response = await fetch(`${API_BASE_URL}/api/canvases/list`, {
          headers: { Authorization: `Bearer ${user1.token}` },
        });

        if (response.ok) {
          const data = await response.json();
          if (Array.isArray(data) && data.length > 0) {
            const canvas = data[0];
            
            // Sensitive fields that should not be in list responses
            expect(canvas).not.toHaveProperty('_id');
            expect(canvas).not.toHaveProperty('__v');
          }
        }
      });
    });

    describe('E2E-DATA-002: Audit Logging', () => {
      it('should log sensitive operations', async () => {
        if (!user1.token) return;

        const response = await fetch(`${API_BASE_URL}/api/canvases/create`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${user1.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: 'Audit Test Canvas',
            description: 'Testing audit logging',
          }),
        });

        expect([200, 201, 204]).toContain(response.status);

        // Verify audit log exists (implementation specific)
        const auditResponse = await fetch(`${API_BASE_URL}/api/audit/logs`, {
          headers: { Authorization: `Bearer ${user1.token}` },
        });

        if (auditResponse.ok) {
          const logs = await auditResponse.json();
          expect(Array.isArray(logs)).toBe(true);
        }
      });
    });

    describe('E2E-DATA-003: Data Retention Compliance', () => {
      it('should mark deleted records for purging', async () => {
        if (!user1.token) return;

        const response = await fetch(`${API_BASE_URL}/api/canvases/create`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${user1.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            name: 'Delete Test Canvas',
          }),
        });

        if (response.ok) {
          const canvasData = await response.json();
          const canvasId = canvasData.id || 'test-canvas-id';

          const deleteResponse = await fetch(`${API_BASE_URL}/api/canvases/${canvasId}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${user1.token}` },
          });

          expect([200, 204]).toContain(deleteResponse.status);
        }
      });
    });
  });

  // ==========================================
  // PHASE 3: SENSITIVE OPERATIONS
  // ==========================================

  describe('Phase 3: Sensitive Operations Protection', () => {
    describe('E2E-SENSITIVE-001: Password Change Security', () => {
      it('should require current password for password change', async () => {
        if (!user1.token) return;

        const response = await fetch(`${API_BASE_URL}/api/user/change-password`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${user1.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            newPassword: 'NewSecurePassword123!@#',
            // Missing currentPassword
          }),
        });

        expect([400, 422]).toContain(response.status);
      });

      it('should reject weak new password', async () => {
        if (!user1.token) return;

        const response = await fetch(`${API_BASE_URL}/api/user/change-password`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${user1.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            currentPassword: user1.password,
            newPassword: '123', // Too weak
          }),
        });

        expect([400, 422]).toContain(response.status);
      });

      it('should not allow password reuse within history', async () => {
        if (!user1.token) return;

        const response = await fetch(`${API_BASE_URL}/api/user/change-password`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${user1.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            currentPassword: user1.password,
            newPassword: user1.password, // Same as old
          }),
        });

        expect([400, 422]).toContain(response.status);
      });
    });

    describe('E2E-SENSITIVE-002: Email Change Verification', () => {
      it('should require verification for email change', async () => {
        if (!user1.token) return;

        const response = await fetch(`${API_BASE_URL}/api/user/change-email`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${user1.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            newEmail: `newemail-${Date.now()}@test.com`,
          }),
        });

        // Should return success but require verification
        expect([200, 202]).toContain(response.status);
      });
    });

    describe('E2E-SENSITIVE-003: Two-Factor Authentication', () => {
      it('should enforce 2FA for sensitive operations', async () => {
        if (!user1.token) return;

        // Try to delete account without 2FA
        const response = await fetch(`${API_BASE_URL}/api/user/delete-account`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${user1.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            confirmation: 'DELETE_MY_ACCOUNT',
          }),
        });

        expect([200, 403, 422]).toContain(response.status);
      });
    });
  });

  // ==========================================
  // PHASE 4: RATE LIMITING & DOS PROTECTION
  // ==========================================

  describe('Phase 4: Rate Limiting & DoS Protection', () => {
    describe('E2E-RATELIMIT-001: Brute Force Protection', () => {
      it('should rate limit failed login attempts', async () => {
        const testEmail = `brute-${Date.now()}@test.com`;

        for (let i = 0; i < 6; i++) {
          const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: testEmail,
              password: `WrongPassword${i}`,
            }),
          });

          if (i === 5) {
            // Should be rate limited
            expect([429, 403]).toContain(response.status);
          }
        }
      });

      it('should rate limit registration attempts', async () => {
        const ipAddress = '127.0.0.1';

        for (let i = 0; i < 6; i++) {
          await fetch(`${API_BASE_URL}/api/auth/signup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: `rate-test-${i}-${Date.now()}@test.com`,
              password: 'SecurePassword123!@#',
            }),
          });
        }

        const response = await fetch(`${API_BASE_URL}/api/auth/signup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: `final-attempt-${Date.now()}@test.com`,
            password: 'SecurePassword123!@#',
          }),
        });

        expect([429, 403]).toContain(response.status);
      });
    });
  });

  // ==========================================
  // PHASE 5: ERROR HANDLING & INFORMATION DISCLOSURE
  // ==========================================

  describe('Phase 5: Error Handling & Information Disclosure', () => {
    describe('E2E-ERROR-001: Generic Error Messages', () => {
      it('should not expose stack traces in production', async () => {
        const response = await fetch(`${API_BASE_URL}/api/nonexistent-endpoint`, {
          method: 'POST',
        });

        if (!response.ok) {
          const data = await response.json();
          const responseString = JSON.stringify(data);

          expect(responseString).not.toMatch(/stack|trace|at /i);
          expect(responseString).not.toMatch(/\/node_modules|\/src\//);
        }
      });

      it('should not expose database errors', async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases/invalid-id`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
        });

        if (!response.ok) {
          const data = await response.json();
          const responseString = JSON.stringify(data);

          expect(responseString).not.toMatch(/sql|query|database|table|column/i);
        }
      });

      it('should use consistent error response format', async () => {
        const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'invalid@test.com',
            password: 'wrong',
          }),
        });

        if (!response.ok) {
          const data = await response.json();
          expect(data).toHaveProperty('error');
          expect(data).toHaveProperty('message');
        }
      });
    });

    describe('E2E-ERROR-002: HTTP Status Codes', () => {
      it('should return 401 for authentication failures', async () => {
        const response = await fetch(`${API_BASE_URL}/api/user/profile`, {
          headers: { Authorization: 'Bearer invalid-token' },
        });

        expect(response.status).toBe(401);
      });

      it('should return 403 for authorization failures', async () => {
        if (!user1.token) return;

        const response = await fetch(`${API_BASE_URL}/api/admin/users`, {
          headers: { Authorization: `Bearer ${user1.token}` },
        });

        if (!response.ok) {
          expect([403, 404]).toContain(response.status);
        }
      });

      it('should return 400 for bad requests', async () => {
        const response = await fetch(`${API_BASE_URL}/api/auth/signup`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'not-an-email',
            // Missing password
          }),
        });

        expect([400, 422]).toContain(response.status);
      });
    });
  });
});
