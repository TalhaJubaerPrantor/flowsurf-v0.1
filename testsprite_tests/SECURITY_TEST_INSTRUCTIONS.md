# Security Testing Instructions

This document provides instructions for running end-to-end security tests for FlowSurf.

## Test Categories

### Frontend Security Tests
1. **Authentication** - Login, signup, OAuth, session management
2. **Input Validation** - XSS, SQL injection prevention, file upload validation
3. **Authorization** - Canvas ownership, admin access
4. **Data Exposure** - Sensitive data in bundle, user data leakage

### Backend Security Tests
1. **Authentication** - API auth checks, rate limiting, password hashing
2. **Authorization** - RLS policies, canvas ownership, admin endpoints
3. **Input Validation** - Zod validation, SQL injection, file upload security
4. **API Security** - CORS, API key protection, error sanitization
5. **Session Security** - Token validation, expiration, CSRF protection
6. **Data Security** - Encryption, share tokens, password protection
7. **Webhook Security** - Signature validation, replay prevention
8. **Threat Detection** - Brute force detection, security alerts

## Prerequisites

1. **Start the application:**
   ```bash
   pnpm dev
   ```

2. **Ensure test database is available:**
   - Supabase connection configured
   - Test users can be created/cleaned up

3. **Environment variables set:**
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`

## Running Tests with TestSprite

### Option 1: Using TestSprite MCP (Recommended)

1. **Generate test plan:**
   ```
   TestSprite: Generate security test plan for this project
   ```

2. **Generate and execute tests:**
   ```
   TestSprite: Generate and execute security tests for frontend and backend
   ```

3. **View results:**
   ```
   TestSprite: Show security test results and recommendations
   ```

### Option 2: Manual Test Execution

1. **Frontend tests** - Use Playwright/Puppeteer to test UI
2. **Backend tests** - Use Jest/Supertest for API testing
3. **Integration tests** - Test complete flows end-to-end

## Critical Security Areas to Test

### 1. Authentication Bypass
- [ ] Attempt to access protected routes without authentication
- [ ] Test expired sessions
- [ ] Verify email confirmation requirement

### 2. Authorization Vulnerabilities
- [ ] Attempt to access another user's canvas
- [ ] Try to modify data belonging to another user
- [ ] Test admin endpoint access without proper role

### 3. Injection Attacks
- [ ] SQL injection in search queries
- [ ] XSS in chat inputs
- [ ] Command injection in file processing

### 4. Rate Limiting
- [ ] Test auth endpoint rate limits
- [ ] Verify brute force protection
- [ ] Check API endpoint rate limits

### 5. Data Exposure
- [ ] Check for sensitive data in client bundle
- [ ] Verify error messages don't leak information
- [ ] Test that user data is properly isolated

## Expected Results

After running security tests, you should have:

1. **Test Report** - Detailed results for each test case
2. **Security Score** - Overall security rating
3. **Recommendations** - Suggestions for improvements
4. **Vulnerability List** - Any found security issues

## Remediation

If security issues are found:

1. **Critical** - Fix immediately before deployment
2. **High** - Fix within 24 hours
3. **Medium** - Fix within 1 week
4. **Low** - Schedule for next sprint

## Continuous Security Testing

Security tests should be run:
- Before each deployment
- After security-related changes
- As part of CI/CD pipeline
- Quarterly security audits

