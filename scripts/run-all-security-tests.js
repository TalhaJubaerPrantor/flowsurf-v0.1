#!/usr/bin/env node

/**
 * Comprehensive Security Test Suite Runner
 * 
 * This script orchestrates all security tests in the proper order:
 * 1. Pre-commit security checks (secrets, crypto, SQL injection)
 * 2. Unit tests with coverage
 * 3. Integration tests
 * 4. E2E security tests
 * 5. OWASP vulnerability tests
 * 6. Input validation tests
 * 7. API security tests
 * 8. Dependency audit
 * 
 * Usage:
 *   node scripts/run-all-security-tests.js [--coverage] [--verbose] [--ci]
 * 
 * @critical All tests must pass for CI/CD pipeline
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// Configuration
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  magenta: '\x1b[35m',
};

const args = process.argv.slice(2);
const options = {
  coverage: args.includes('--coverage'),
  verbose: args.includes('--verbose'),
  ci: args.includes('--ci'),
  failFast: args.includes('--fail-fast'),
};

let totalTests = 0;
let totalPassed = 0;
let totalFailed = 0;
const failedTests = [];
const testResults = [];

// ==========================================
// UTILITY FUNCTIONS
// ==========================================

function log(message, color = 'reset', prefix = '') {
  const timestamp = new Date().toLocaleTimeString();
  const fullMessage = prefix ? `[${prefix}] ${message}` : message;
  console.log(
    `${colors[color]}${timestamp} ${fullMessage}${colors.reset}`
  );
}

function section(title) {
  console.log(
    `\n${colors.magenta}${'='.repeat(60)}${colors.reset}`
  );
  log(title, 'magenta', '📋');
  console.log(
    `${colors.magenta}${'='.repeat(60)}${colors.reset}\n`
  );
}

function runTest(testName, command, options = {}) {
  const { critical = true, timeout = 120000 } = options;

  log(`Starting: ${testName}...`, 'cyan', 'TEST');
  totalTests++;

  try {
    const startTime = Date.now();
    execSync(command, {
      stdio: options.verbose ? 'inherit' : 'pipe',
      timeout,
      cwd: process.cwd(),
    });
    const duration = ((Date.now() - startTime) / 1000).toFixed(2);

    log(`✓ PASSED: ${testName} (${duration}s)`, 'green', 'TEST');
    totalPassed++;
    testResults.push({
      name: testName,
      status: 'PASSED',
      duration,
      critical,
    });

    return true;
  } catch (error) {
    log(
      `✗ FAILED: ${testName}`,
      critical ? 'red' : 'yellow',
      'TEST'
    );

    if (options.verbose && error.stderr) {
      console.log(error.stderr);
    }

    totalFailed++;
    failedTests.push(testName);
    testResults.push({
      name: testName,
      status: 'FAILED',
      critical,
    });

    if (options.failFast && critical) {
      printSummary();
      process.exit(1);
    }

    return false;
  }
}

function printSummary() {
  section('📊 Test Execution Summary');

  // Print results by category
  const categories = {
    'Pre-Commit Security': [],
    'Unit Tests': [],
    'Integration Tests': [],
    'Security Tests': [],
    'Linting & Type Check': [],
    'Dependency Audit': [],
  };

  testResults.forEach((result) => {
    if (result.name.includes('Pre-Commit')) {
      categories['Pre-Commit Security'].push(result);
    } else if (result.name.includes('Unit')) {
      categories['Unit Tests'].push(result);
    } else if (result.name.includes('Integration')) {
      categories['Integration Tests'].push(result);
    } else if (
      result.name.includes('Security') ||
      result.name.includes('OWASP') ||
      result.name.includes('Input') ||
      result.name.includes('API')
    ) {
      categories['Security Tests'].push(result);
    } else if (
      result.name.includes('ESLint') ||
      result.name.includes('TypeScript')
    ) {
      categories['Linting & Type Check'].push(result);
    } else if (result.name.includes('Audit')) {
      categories['Dependency Audit'].push(result);
    }
  });

  Object.entries(categories).forEach(([category, results]) => {
    if (results.length === 0) return;

    console.log(`\n${colors.blue}${category}:${colors.reset}`);
    results.forEach((result) => {
      const icon = result.status === 'PASSED' ? '✓' : '✗';
      const color = result.status === 'PASSED' ? 'green' : 'red';
      const durationStr = result.duration ? ` (${result.duration}s)` : '';
      log(`${icon} ${result.name}${durationStr}`, color, '  ');
    });
  });

  // Print overall statistics
  console.log(
    `\n${colors.blue}Overall Statistics:${colors.reset}`
  );
  log(`Total Tests: ${totalTests}`, 'cyan', '  ');
  log(`Passed: ${totalPassed}`, 'green', '  ');
  log(`Failed: ${totalFailed}`, totalFailed > 0 ? 'red' : 'green', '  ');

  if (totalFailed > 0) {
    console.log(`\n${colors.red}Failed Tests:${colors.reset}`);
    failedTests.forEach((test) => {
      log(`• ${test}`, 'red', '  ');
    });
  }

  // Print pass rate
  const passRate = ((totalPassed / totalTests) * 100).toFixed(2);
  const passRateColor = totalFailed === 0 ? 'green' : 'red';
  log(
    `Pass Rate: ${passRate}%`,
    passRateColor,
    '  '
  );

  console.log(
    `\n${colors.magenta}${'='.repeat(60)}${colors.reset}`
  );

  if (totalFailed === 0) {
    log('✅ All security tests PASSED!', 'green', 'SUCCESS');
  } else {
    log(`❌ ${totalFailed} test(s) FAILED!`, 'red', 'FAILURE');
  }

  console.log(
    `${colors.magenta}${'='.repeat(60)}${colors.reset}\n`
  );
}

// ==========================================
// MAIN TEST EXECUTION
// ==========================================

async function main() {
  section('🔒 FlowSurf Comprehensive Security Test Suite');

  log('Configuration:', 'cyan', 'CONFIG');
  log(`  Coverage: ${options.coverage}`, 'cyan', '  ');
  log(`  Verbose: ${options.verbose}`, 'cyan', '  ');
  log(`  CI Mode: ${options.ci}`, 'cyan', '  ');
  log(`  Fail Fast: ${options.failFast}`, 'cyan', '  ');

  // ==========================================
  // PHASE 1: PRE-COMMIT SECURITY CHECKS
  // ==========================================

  section('Phase 1️⃣  Pre-Commit Security Checks');

  runTest(
    'Pre-Commit: Secret Detection',
    'node scripts/pre-commit-security-tests.js',
    { critical: true }
  );

  // ==========================================
  // PHASE 2: UNIT TESTS
  // ==========================================

  section('Phase 2️⃣  Unit Tests');

  const unitTestCmd = options.coverage
    ? 'pnpm test --coverage --passWithNoTests'
    : 'pnpm test --passWithNoTests';

  runTest('Unit Tests: All Suites', unitTestCmd, {
    critical: true,
    timeout: 300000,
  });

  // ==========================================
  // PHASE 3: FRONTEND TESTS
  // ==========================================

  section('Phase 3️⃣  Frontend Tests');

  runTest('Frontend: Unit Tests', 'pnpm test:frontend', {
    critical: true,
    timeout: 300000,
  });

  // ==========================================
  // PHASE 4: BACKEND TESTS
  // ==========================================

  section('Phase 4️⃣  Backend Tests');

  runTest('Backend: Unit Tests', 'pnpm test:backend', {
    critical: true,
    timeout: 300000,
  });

  // ==========================================
  // PHASE 5: E2E SECURITY TESTS
  // ==========================================

  section('Phase 5️⃣  End-to-End Security Tests');

  runTest(
    'Security: E2E Test Suite',
    'pnpm test testsprite_tests/__tests__/e2e.test.ts --passWithNoTests',
    { critical: true, timeout: 300000 }
  );

  // ==========================================
  // PHASE 6: OWASP VULNERABILITY TESTS
  // ==========================================

  section('Phase 6️⃣  OWASP Vulnerability Tests');

  runTest(
    'Security: OWASP Top 10 Tests',
    'pnpm test testsprite_tests/__tests__/owasp-vulnerabilities.test.ts --passWithNoTests',
    { critical: true, timeout: 300000 }
  );

  // ==========================================
  // PHASE 7: INPUT VALIDATION TESTS
  // ==========================================

  section('Phase 7️⃣  Input Validation Tests');

  runTest(
    'Security: Input Validation Tests',
    'pnpm test testsprite_tests/__tests__/input-validation.test.ts --passWithNoTests',
    { critical: true, timeout: 300000 }
  );

  // ==========================================
  // PHASE 8: API SECURITY TESTS
  // ==========================================

  section('Phase 8️⃣  API Security Tests');

  runTest(
    'Security: API Security Tests',
    'pnpm test testsprite_tests/__tests__/api-security.test.ts --passWithNoTests',
    { critical: true, timeout: 300000 }
  );

  // ==========================================
  // PHASE 9: BACKEND SECURITY TESTS
  // ==========================================

  section('Phase 9️⃣  Backend Security Tests');

  runTest(
    'Security: Backend Security Tests',
    'pnpm test:security',
    { critical: true, timeout: 300000 }
  );

  // ==========================================
  // PHASE 10: FRONTEND SECURITY TESTS
  // ==========================================

  section('Phase 🔟  Frontend Security Tests');

  runTest(
    'Security: Frontend Security Tests',
    'pnpm test:security:frontend',
    { critical: true, timeout: 300000 }
  );

  // ==========================================
  // PHASE 11: LINTING AND TYPE CHECKING
  // ==========================================

  section('Phase 1️⃣1️⃣  Linting and Type Checking');

  runTest('Lint: ESLint', 'pnpm lint', {
    critical: false,
    timeout: 120000,
  });

  // ==========================================
  // PHASE 12: DEPENDENCY AUDIT
  // ==========================================

  section('Phase 1️⃣2️⃣  Dependency Audit');

  runTest(
    'Audit: NPM Dependencies',
    'npm audit --audit-level=moderate --production',
    { critical: false, timeout: 60000 }
  );

  // ==========================================
  // GENERATE REPORT
  // ==========================================

  printSummary();

  // Exit with appropriate code
  if (totalFailed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

// Run main function
if (require.main === module) {
  main().catch((error) => {
    log('Fatal error in test runner', 'red', 'ERROR');
    console.error(error);
    process.exit(1);
  });
}

module.exports = { runTest, log, section };
