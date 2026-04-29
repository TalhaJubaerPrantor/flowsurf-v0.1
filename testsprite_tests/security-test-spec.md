# FlowSurf Security Test Specification

## Overview
This document specifies comprehensive security tests for both frontend and backend of the FlowSurf application.

## Frontend Security Tests

### Authentication Tests
1. **Unauthenticated Access Prevention**
   - Test: Access `/canvas` without authentication
   - Expected: Redirect to `/auth`
   - Priority: CRITICAL

2. **Sign Up Validation**
   - Test: Submit invalid email formats
   - Test: Submit weak passwords (< 6 characters)
   - Expected: Validation errors shown
   - Priority: HIGH

3. **Session Management**
   - Test: Verify session persists across page refreshes
   - Test: Verify logout clears session
   - Expected: Proper session handling
   - Priority: HIGH

### Input Validation Tests
1. **XSS Prevention**
   - Test: Inject `<script>alert('xss')</script>` in chat input
   - Expected: Script sanitized, not executed
   - Priority: CRITICAL

2. **SQL Injection Prevention**
   - Test: Inject `'; DROP TABLE users; --` in search
   - Expected: Treated as literal string
   - Priority: CRITICAL

3. **File Upload Security**
   - Test: Upload malicious .exe file
   - Test: Upload oversized file
   - Expected: Only valid files accepted
   - Priority: HIGH

### Authorization Tests
1. **Canvas Access Control**
   - Test: Access another user's canvas ID
   - Expected: Access denied or redirected
   - Priority: CRITICAL

2. **Admin Panel Protection**
   - Test: Access `/admin/security` as regular user
   - Expected: Access denied
   - Priority: HIGH

## Backend Security Tests

### Authentication Tests
1. **API Authentication**
   - Endpoints: `/api/canvases/list`, `/api/chat/stream`, `/api/context/query`
   - Test: Access without authentication token
   - Expected: 401 Unauthorized
   - Priority: CRITICAL

2. **Rate Limiting**
   - Endpoint: `/api/auth/signin`
   - Test: Send 6 requests within 1 minute
   - Expected: 6th request rate limited
   - Priority: HIGH

3. **Password Security**
   - Test: Verify passwords hashed with bcrypt
   - Test: Verify passwords not stored in plaintext
   - Expected: Proper hashing
   - Priority: CRITICAL

### Authorization Tests
1. **Row Level Security (RLS)**
   - Test: User A attempts to access User B's canvas via API
   - Expected: RLS blocks unauthorized access
   - Priority: CRITICAL

2. **Canvas Ownership**
   - Endpoint: `/api/canvas-events/[canvasId]`
   - Test: Access canvas belonging to another user
   - Expected: Access denied
   - Priority: CRITICAL

3. **Admin Endpoints**
   - Endpoints: `/api/admin/access-logs`, `/api/admin/threats`
   - Test: Access as non-admin user
   - Expected: 403 Forbidden
   - Priority: HIGH

### Input Validation Tests
1. **Server-Side Validation**
   - Test: Submit invalid data to `/api/auth/signup`
   - Expected: Zod validation rejects invalid input
   - Priority: HIGH

2. **SQL Injection Prevention**
   - Test: Inject SQL in search queries
   - Expected: Parameterized queries prevent injection
   - Priority: CRITICAL

3. **File Upload Security**
   - Endpoint: `/api/process-document`
   - Test: Upload malicious file types
   - Test: Path traversal attempts (`../../../etc/passwd`)
   - Expected: Only valid files processed
   - Priority: CRITICAL

### API Security Tests
1. **CORS Configuration**
   - Test: Request from unauthorized origin
   - Expected: CORS blocks request
   - Priority: HIGH

2. **Error Message Sanitization**
   - Test: Trigger errors and check responses
   - Expected: No stack traces or sensitive info exposed
   - Priority: MEDIUM

3. **Request Size Limits**
   - Test: Send oversized request
   - Expected: Request rejected
   - Priority: MEDIUM

### Session Security Tests
1. **Token Validation**
   - Test: Access API with invalid token
   - Expected: 401 Unauthorized
   - Priority: HIGH

2. **CSRF Protection**
   - Test: POST request without CSRF token
   - Expected: Request rejected
   - Priority: HIGH

### Data Security Tests
1. **Share Token Security**
   - Test: Verify share tokens are cryptographically random
   - Expected: Tokens are 16+ characters and unguessable
   - Priority: HIGH

2. **Password Protection**
   - Test: Verify shared canvas passwords hashed with bcrypt
   - Expected: Passwords not stored in plaintext
   - Priority: HIGH

### Webhook Security Tests
1. **Signature Validation**
   - Endpoint: `/api/webhooks/notion`
   - Test: Send request without valid signature
   - Expected: Request rejected
   - Priority: HIGH

2. **Replay Prevention**
   - Test: Replay same webhook request
   - Expected: Duplicate request ignored
   - Priority: MEDIUM

## Test Execution Priority

### Critical (Fix Immediately)
- Authentication bypass
- Authorization bypass
- SQL injection vulnerabilities
- XSS vulnerabilities
- Password security issues

### High (Fix Within 24 Hours)
- Rate limiting bypasses
- Input validation issues
- File upload security
- CORS misconfiguration
- Token validation issues

### Medium (Fix Within 1 Week)
- Error message leakage
- CSRF protection
- Request size limits
- Webhook replay

## Test Data Requirements

### Test Users
- User 1: test-user-1@example.com
- User 2: test-user-2@example.com

### Test Canvases
- Canvas 1: Owned by User 1
- Canvas 2: Owned by User 2

### Test Files
- Valid PDF: test-document.pdf
- Malicious file: malicious.exe
- Oversized file: large-file.pdf (>10MB)

