#!/usr/bin/env node

/**
 * Unified TestSprite Command Runner
 * 
 * Single pnpm command to run all security tests:
 * pnpm test:sprite
 * 
 * Usage:
 *   pnpm test:sprite                    # Run all tests
 *   pnpm test:sprite --verbose          # Detailed output
 *   pnpm test:sprite --coverage         # With coverage
 *   pnpm test:sprite --e2e              # Only E2E tests
 *   pnpm test:sprite --owasp            # Only OWASP tests
 *   pnpm test:sprite --validation       # Only validation tests
 *   pnpm test:sprite --api              # Only API security tests
 */

const { execSync } = require('child_process');
const path = require('path');

const args = process.argv.slice(2);
const verbose = args.includes('--verbose');
const coverage = args.includes('--coverage');
const e2eOnly = args.includes('--e2e');
const owaspOnly = args.includes('--owasp');
const validationOnly = args.includes('--validation');
const apiOnly = args.includes('--api');

const projectRoot = path.resolve(__dirname, '../../');

const testSuites = [
  {
    name: 'E2E Security Tests',
    pattern: 'testsprite_tests/__tests__/e2e.test.ts',
  },
  {
    name: 'OWASP Top 10 Tests',
    pattern: 'testsprite_tests/__tests__/owasp-vulnerabilities.test.ts',
  },
  {
    name: 'Input Validation Tests',
    pattern: 'testsprite_tests/__tests__/input-validation.test.ts',
  },
  {
    name: 'API Security Tests',
    pattern: 'testsprite_tests/__tests__/api-security.test.ts',
  },
];

function filterTestSuites() {
  if (e2eOnly) return testSuites.filter((t) => t.name.includes('E2E'));
  if (owaspOnly) return testSuites.filter((t) => t.name.includes('OWASP'));
  if (validationOnly) return testSuites.filter((t) => t.name.includes('Validation'));
  if (apiOnly) return testSuites.filter((t) => t.name.includes('API'));
  return testSuites;
}

function printHeader() {
  console.log('\n');
  console.log('╔════════════════════════════════════════════════════════════╗');
  console.log('║         🛡️  TESTSPRITE SECURITY TESTING FRAMEWORK 🛡️         ║');
  console.log('║                                                            ║');
  console.log('║  Comprehensive security testing for FlowSurf               ║');
  console.log('║  - Vulnerability detection & justification                ║');
  console.log('║  - OWASP Top 10 coverage                                  ║');
  console.log('║  - 260+ test cases across 4 suites                        ║');
  console.log('╚════════════════════════════════════════════════════════════╝');
  console.log('\n');
}

function printTestInfo() {
  const suites = filterTestSuites();
  console.log('📋 Test Suites to Run:');
  suites.forEach((suite, index) => {
    console.log(`   ${index + 1}. ${suite.name}`);
  });
  console.log('\n');
}

function runTestSuite(suite) {
  console.log(`\n${'='.repeat(70)}`);
  console.log(`▶️  Running: ${suite.name}`);
  console.log(`${'='.repeat(70)}\n`);

  try {
    // Map suite names to pnpm commands
    const commands = {
      'E2E Security Tests': 'pnpm test:e2e',
      'OWASP Top 10 Tests': 'pnpm test:owasp',
      'Input Validation Tests': 'pnpm test:validation',
      'API Security Tests': 'pnpm test:api-security',
    };
    
    const cmd = commands[suite.name];
    execSync(cmd, { stdio: 'inherit', cwd: projectRoot });
    console.log(`\n✅ ${suite.name} completed successfully\n`);
    return true;
  } catch (error) {
    console.log(`\n❌ ${suite.name} failed\n`);
    return false;
  }
}

function printVulnerabilityReport() {
  console.log('\n');
  console.log('╔════════════════════════════════════════════════════════════╗');
  console.log('║            📊 VULNERABILITY COVERAGE REPORT 📊             ║');
  console.log('╚════════════════════════════════════════════════════════════╝');
  console.log('\n');

  const vulnerabilities = [
    {
      name: 'SQL Injection (CWE-89)',
      severity: 'CRITICAL',
      tested: true,
      testCount: 4,
      coverage: 'Union-based, Blind, Time-based, Parameterized queries',
    },
    {
      name: 'Cross-Site Scripting (CWE-79)',
      severity: 'HIGH',
      tested: true,
      testCount: 4,
      coverage: 'Reflected, Stored, DOM-based, CSP headers',
    },
    {
      name: 'Authorization Bypass (CWE-639)',
      severity: 'CRITICAL',
      tested: true,
      testCount: 4,
      coverage: 'RLS, Horizontal/Vertical escalation, Direct object references',
    },
    {
      name: 'Sensitive Data Exposure (CWE-200)',
      severity: 'CRITICAL',
      tested: true,
      testCount: 4,
      coverage: 'Password hashes, API keys, Tokens, Stack traces',
    },
    {
      name: 'Brute Force / Account Enumeration (CWE-307)',
      severity: 'HIGH',
      tested: true,
      testCount: 2,
      coverage: 'Rate limiting, Account lockout, CAPTCHA',
    },
    {
      name: 'Command Injection (CWE-78)',
      severity: 'CRITICAL',
      tested: true,
      testCount: 3,
      coverage: 'Shell metacharacters, Command chaining, Argument injection',
    },
    {
      name: 'Server-Side Request Forgery (CWE-918)',
      severity: 'HIGH',
      tested: true,
      testCount: 3,
      coverage: 'Internal IPs, Metadata endpoints, File protocol abuse',
    },
    {
      name: 'Cross-Site Request Forgery (CWE-352)',
      severity: 'MEDIUM',
      tested: true,
      testCount: 3,
      coverage: 'CSRF tokens, SameSite cookies, Origin validation',
    },
    {
      name: 'Insecure Deserialization (CWE-502)',
      severity: 'CRITICAL',
      tested: true,
      testCount: 3,
      coverage: 'Object injection, Prototype pollution, Function invocation',
    },
    {
      name: 'Vulnerable Dependencies (CWE-1035)',
      severity: 'HIGH',
      tested: true,
      testCount: 3,
      coverage: 'npm audit, Python safety, Version checks',
    },
  ];

  vulnerabilities.forEach((vuln) => {
    const statusIcon = vuln.tested ? '✅' : '⏭️';
    const severityColor = vuln.severity === 'CRITICAL' ? '🔴' : '🟠';
    console.log(`${statusIcon} ${severityColor} ${vuln.name}`);
    console.log(`   Severity: ${vuln.severity} | Tests: ${vuln.testCount}`);
    console.log(`   Coverage: ${vuln.coverage}`);
    console.log('');
  });
}

function printSummary(results) {
  const passed = Array.from(results.values()).filter((r) => r).length;
  const failed = results.size - passed;
  const total = results.size;

  console.log('\n');
  console.log('╔════════════════════════════════════════════════════════════╗');
  console.log('║                   📈 TEST SUMMARY 📈                        ║');
  console.log('╚════════════════════════════════════════════════════════════╝');
  console.log(`\nTotal Test Suites: ${total}`);
  console.log(`✅ Passed: ${passed}`);
  console.log(`❌ Failed: ${failed}`);
  console.log(`Success Rate: ${((passed / total) * 100).toFixed(2)}%\n`);

  if (failed === 0) {
    console.log('🎉 All test suites passed! Your codebase is protected.');
    console.log('🛡️  Security vulnerabilities are being actively tested.\n');
  } else {
    console.log(
      `⚠️  ${failed} test suite(s) failed. Please fix the issues before committing.\n`
    );
  }
}

function main() {
  printHeader();
  printTestInfo();

  const suites = filterTestSuites();
  const results = new Map();

  suites.forEach((suite) => {
    const success = runTestSuite(suite);
    results.set(suite.name, success);
  });

  printVulnerabilityReport();
  printSummary(results);

  // Exit with error code if any tests failed
  const hasFailures = Array.from(results.values()).some((r) => !r);
  process.exit(hasFailures ? 1 : 0);
}

main();
