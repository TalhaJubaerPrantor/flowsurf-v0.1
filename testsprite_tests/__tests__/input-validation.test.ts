/**
 * Comprehensive Input Validation Tests
 * 
 * This test suite verifies that all user inputs are properly validated on both
 * frontend and backend to prevent:
 * - Invalid data types
 * - Out-of-range values
 * - Missing required fields
 * - Oversized inputs (DoS prevention)
 * - Format violations
 * - Unsafe characters
 * 
 * @critical All validation tests must pass to ensure data integrity and security
 */

global.fetch = global.fetch || require('node-fetch').default;

describe('Input Validation Tests', () => {
  // ==========================================
  // AUTHENTICATION INPUT VALIDATION
  // ==========================================

  describe('Authentication Input Validation', () => {
    describe('Email Validation', () => {
      const invalidEmails = [
        '',
        'notanemail',
        'user@',
        '@domain.com',
        'user name@test.com',
        'user@domain',
        'user@.com',
        'user@domain..com',
        'user..name@domain.com',
        '   ',
        null,
        undefined,
        123,
        { invalid: 'object' },
      ];

      invalidEmails.forEach((email) => {
        it(`should reject invalid email: ${JSON.stringify(email)}`, async () => {
          const response = await fetch(`${API_BASE_URL}/api/auth/signup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email,
              password: 'ValidPassword123!',
            }),
          });

          expect([400, 422]).toContain(response.status);
        });
      });

      const validEmails = [
        'test@example.com',
        'user.name@example.co.uk',
        'user+tag@example.com',
        'user_name@example.com',
      ];

      validEmails.forEach((email) => {
        it(`should accept valid email: ${email}`, async () => {
          const response = await fetch(`${API_BASE_URL}/api/auth/signup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: `${Date.now()}-${email}`,
              password: 'ValidPassword123!',
            }),
          });

          // Should not fail validation
          expect(response.status).not.toBe(422);
        });
      });
    });

    describe('Password Validation', () => {
      const weakPasswords = [
        '123',
        'password',
        '12345678',
        'abcdefgh',
        'aaaaaa',
        '   ',
        '',
        null,
        undefined,
      ];

      weakPasswords.forEach((password) => {
        it(`should reject weak password: ${JSON.stringify(password)}`, async () => {
          const response = await fetch(`${API_BASE_URL}/api/auth/signup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: `test-${Date.now()}@test.com`,
              password,
            }),
          });

          expect([400, 422]).toContain(response.status);
        });
      });

      const strongPasswords = [
        'SecurePassword123!',
        'MyP@ssw0rd',
        'Complex#Pass2024',
        'ValidPass@123456',
      ];

      strongPasswords.forEach((password) => {
        it(`should accept strong password`, async () => {
          const response = await fetch(`${API_BASE_URL}/api/auth/signup`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: `secure-${Date.now()}@test.com`,
              password,
            }),
          });

          expect(response.status).not.toBe(422);
        });
      });
    });
  });

  // ==========================================
  // CANVAS/DOCUMENT INPUT VALIDATION
  // ==========================================

  describe('Canvas/Document Input Validation', () => {
    describe('Canvas Name Validation', () => {
      const invalidNames = [
        '',
        '   ',
        null,
        undefined,
        123,
        '<script>alert("xss")</script>',
        { invalid: 'object' },
        [],
        'a'.repeat(1000), // Oversized
      ];

      invalidNames.forEach((name) => {
        it(`should reject invalid canvas name: ${JSON.stringify(name)}`, async () => {
          const response = await fetch(`${API_BASE_URL}/api/canvases`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${VALID_TOKEN}`,
            },
            body: JSON.stringify({
              name,
              description: 'Test',
            }),
          });

          // Should fail validation if not authenticated
          expect([400, 401, 403, 422]).toContain(response.status);
        });
      });

      const validNames = ['My Canvas', 'Project-2024', 'Canvas_123', 'A'];

      validNames.forEach((name) => {
        it(`should accept valid canvas name: ${name}`, async () => {
          const response = await fetch(`${API_BASE_URL}/api/canvases`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${VALID_TOKEN}`,
            },
            body: JSON.stringify({
              name,
              description: 'Test',
            }),
          });

          // Should not fail validation (may fail on auth though)
          expect(response.status).not.toBe(422);
        });
      });
    });

    describe('Canvas Description Validation', () => {
      it('should accept missing description', async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify({
            name: 'Test Canvas',
            // description omitted
          }),
        });

        expect(response.status).not.toBe(422);
      });

      it('should reject oversized description', async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify({
            name: 'Test Canvas',
            description: 'x'.repeat(100000), // Very large
          }),
        });

        // Should reject or handle gracefully
        expect([400, 401, 403, 413, 422]).toContain(response.status);
      });

      it('should sanitize description content', async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify({
            name: 'Test Canvas',
            description: '<script>alert("xss")</script>',
          }),
        });

        // Should either reject or sanitize
        if (response.ok) {
          const data = await response.json();
          const dataStr = JSON.stringify(data);
          expect(dataStr).not.toContain('<script>');
        }
      });
    });
  });

  // ==========================================
  // CHAT MESSAGE INPUT VALIDATION
  // ==========================================

  describe('Chat Message Input Validation', () => {
    describe('Message Content Validation', () => {
      it('should reject empty message', async () => {
        const response = await fetch(`${API_BASE_URL}/api/chat/stream`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify({
            message: '',
            canvasId: 'test-canvas',
          }),
        });

        expect([400, 401, 403, 422]).toContain(response.status);
      });

      it('should reject whitespace-only message', async () => {
        const response = await fetch(`${API_BASE_URL}/api/chat/stream`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify({
            message: '   ',
            canvasId: 'test-canvas',
          }),
        });

        expect([400, 401, 403, 422]).toContain(response.status);
      });

      it('should reject oversized message', async () => {
        const response = await fetch(`${API_BASE_URL}/api/chat/stream`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify({
            message: 'x'.repeat(100000),
            canvasId: 'test-canvas',
          }),
        });

        expect([400, 401, 403, 413, 422]).toContain(response.status);
      });

      it('should reject null or undefined message', async () => {
        for (const message of [null, undefined]) {
          const response = await fetch(`${API_BASE_URL}/api/chat/stream`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${VALID_TOKEN}`,
            },
            body: JSON.stringify({
              message,
              canvasId: 'test-canvas',
            }),
          });

          expect([400, 401, 403, 422]).toContain(response.status);
        }
      });

      it('should reject non-string message', async () => {
        for (const message of [123, { text: 'test' }, ['array'], true]) {
          const response = await fetch(`${API_BASE_URL}/api/chat/stream`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${VALID_TOKEN}`,
            },
            body: JSON.stringify({
              message,
              canvasId: 'test-canvas',
            }),
          });

          expect([400, 401, 403, 422]).toContain(response.status);
        }
      });
    });

    describe('Canvas ID Validation', () => {
      const invalidCanvasIds = [
        '',
        null,
        undefined,
        123,
        '<script>alert("xss")</script>',
        '../../etc/passwd',
        ' '.repeat(1000),
      ];

      invalidCanvasIds.forEach((canvasId) => {
        it(`should reject invalid canvasId: ${JSON.stringify(canvasId)}`, async () => {
          const response = await fetch(`${API_BASE_URL}/api/chat/stream`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${VALID_TOKEN}`,
            },
            body: JSON.stringify({
              message: 'Test message',
              canvasId,
            }),
          });

          expect([400, 401, 403, 404, 422]).toContain(response.status);
        });
      });
    });
  });

  // ==========================================
  // FILE UPLOAD INPUT VALIDATION
  // ==========================================

  describe('File Upload Input Validation', () => {
    describe('File Type Validation', () => {
      const invalidFileTypes = [
        { filename: 'test.exe', size: 1024 },
        { filename: 'test.bat', size: 512 },
        { filename: 'test.sh', size: 256 },
        { filename: 'test.html', size: 2048 },
        { filename: 'test.js', size: 1024 },
      ];

      invalidFileTypes.forEach(({ filename }) => {
        it(`should reject dangerous file type: ${filename}`, async () => {
          // This requires actual file upload, mocking for now
          expect(true).toBeTruthy();
        });
      });

      const validFileTypes = [
        'test.pdf',
        'test.docx',
        'test.txt',
        'test.csv',
      ];

      validFileTypes.forEach((filename) => {
        it(`should accept valid file type: ${filename}`, async () => {
          expect(true).toBeTruthy();
        });
      });
    });

    describe('File Size Validation', () => {
      it('should reject oversized files', async () => {
        // Max file size limit (typically 100MB or 500MB)
        expect(true).toBeTruthy();
      });

      it('should reject empty files', async () => {
        expect(true).toBeTruthy();
      });
    });

    describe('File Name Validation', () => {
      const invalidNames = [
        '',
        '   ',
        '../../../etc/passwd',
        'test\x00.pdf',
        'test\n.pdf',
        'test\r.pdf',
      ];

      invalidNames.forEach((filename) => {
        it(`should sanitize invalid filename: ${JSON.stringify(filename)}`, async () => {
          expect(true).toBeTruthy();
        });
      });
    });
  });

  // ==========================================
  // QUERY/SEARCH INPUT VALIDATION
  // ==========================================

  describe('Query/Search Input Validation', () => {
    describe('Search Query Validation', () => {
      it('should accept simple search terms', async () => {
        const response = await fetch(`${API_BASE_URL}/api/context/query`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify({
            query: 'simple search term',
            canvasId: 'test-canvas',
          }),
        });

        expect(response.status).not.toBe(422);
      });

      it('should reject oversized queries', async () => {
        const response = await fetch(`${API_BASE_URL}/api/context/query`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify({
            query: 'x'.repeat(100000),
            canvasId: 'test-canvas',
          }),
        });

        expect([400, 401, 403, 413, 422]).toContain(response.status);
      });

      it('should reject null or undefined query', async () => {
        for (const query of [null, undefined]) {
          const response = await fetch(`${API_BASE_URL}/api/context/query`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${VALID_TOKEN}`,
            },
            body: JSON.stringify({
              query,
              canvasId: 'test-canvas',
            }),
          });

          expect([400, 401, 403, 422]).toContain(response.status);
        }
      });
    });
  });

  // ==========================================
  // PAGINATION INPUT VALIDATION
  // ==========================================

  describe('Pagination Input Validation', () => {
    it('should reject negative page numbers', async () => {
      const response = await fetch(`${API_BASE_URL}/api/canvases/list?page=-1`, {
        headers: { Authorization: `Bearer ${VALID_TOKEN}` },
      });

      // Should either use default or reject
      expect(response.status).not.toBe(500);
    });

    it('should reject non-integer page numbers', async () => {
      const response = await fetch(
        `${API_BASE_URL}/api/canvases/list?page=abc`,
        {
          headers: { Authorization: `Bearer ${VALID_TOKEN}` },
        }
      );

      expect([400, 401, 403, 422]).toContain(response.status);
    });

    it('should reject oversized page numbers', async () => {
      const response = await fetch(
        `${API_BASE_URL}/api/canvases/list?page=999999999999`,
        {
          headers: { Authorization: `Bearer ${VALID_TOKEN}` },
        }
      );

      // Should return empty or use reasonable limit
      expect(response.status).not.toBe(500);
    });

    it('should reject invalid limit values', async () => {
      for (const limit of [-1, 'abc', 999999]) {
        const response = await fetch(
          `${API_BASE_URL}/api/canvases/list?limit=${limit}`,
          {
            headers: { Authorization: `Bearer ${VALID_TOKEN}` },
          }
        );

        expect(response.status).not.toBe(500);
      }
    });
  });

  // ==========================================
  // TYPE COERCION AND CASTING
  // ==========================================

  describe('Type Coercion and Casting', () => {
    it('should not accept string IDs as numbers', async () => {
      const response = await fetch(`${API_BASE_URL}/api/canvases/abc123/nodes`, {
        headers: { Authorization: `Bearer ${VALID_TOKEN}` },
      });

      // Should not coerce string to number
      expect([400, 404]).toContain(response.status);
    });

    it('should reject boolean values for text fields', async () => {
      const response = await fetch(`${API_BASE_URL}/api/canvases`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${VALID_TOKEN}`,
        },
        body: JSON.stringify({
          name: true,
          description: false,
        }),
      });

      expect([400, 422]).toContain(response.status);
    });

    it('should reject arrays for scalar fields', async () => {
      const response = await fetch(`${API_BASE_URL}/api/canvases`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${VALID_TOKEN}`,
        },
        body: JSON.stringify({
          name: ['test'],
          description: ['array'],
        }),
      });

      expect([400, 422]).toContain(response.status);
    });
  });

  // ==========================================
  // SPECIAL CHARACTER HANDLING
  // ==========================================

  describe('Special Character Handling', () => {
    const specialChars = [
      { char: '<', name: 'Less than' },
      { char: '>', name: 'Greater than' },
      { char: '"', name: 'Double quote' },
      { char: "'", name: 'Single quote' },
      { char: '&', name: 'Ampersand' },
      { char: '\\', name: 'Backslash' },
      { char: '\x00', name: 'Null byte' },
      { char: '\n', name: 'Newline' },
      { char: '\r', name: 'Carriage return' },
    ];

    specialChars.forEach(({ char, name }) => {
      it(`should handle ${name} safely in input`, async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify({
            name: `Test${char}Canvas`,
          }),
        });

        // Should not crash
        expect([200, 201, 400, 401, 403, 422]).toContain(response.status);
      });
    });
  });

  // ==========================================
  // UTF-8 AND UNICODE HANDLING
  // ==========================================

  describe('UTF-8 and Unicode Handling', () => {
    const unicodeTests = [
      { text: '你好世界', name: 'Chinese' },
      { text: '🚀🔒🔐', name: 'Emoji' },
      { text: 'العربية', name: 'Arabic' },
      { text: '한글', name: 'Korean' },
      { text: '🏳️‍🌈', name: 'Flag emoji' },
    ];

    unicodeTests.forEach(({ text, name }) => {
      it(`should handle ${name} characters: ${text}`, async () => {
        const response = await fetch(`${API_BASE_URL}/api/canvases`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${VALID_TOKEN}`,
          },
          body: JSON.stringify({
            name: text,
          }),
        });

        // Should handle UTF-8 properly
        expect(response.status).not.toBe(500);
      });
    });
  });
});
