#!/usr/bin/env node

/**
 * Pre-Commit Security Test Suite
 * 
 * This script runs automatically before commits to prevent:
 * - Secrets being committed (API keys, tokens, passwords)
 * - Credentials in code
 * - Insecure patterns
 * - Weak cryptography
 * - Hardcoded passwords
 * - Vulnerable dependencies
 * - Console.log statements in production code
 * 
 * Install as .husky/pre-commit hook:
 *   chmod +x scripts/pre-commit-security-tests.js
 * 
 * @critical This runs automatically on every commit
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// Colors for terminal output
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

let testsPassed = 0;
let testsFailed = 0;

// ==========================================
// HELPER FUNCTIONS
// ==========================================

function log(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function passed(testName) {
  testsPassed++;
  log(`✓ ${testName}`, 'green');
}

function failed(testName, reason) {
  testsFailed++;
  log(`✗ ${testName}`, 'red');
  log(`  Reason: ${reason}`, 'yellow');
}

function getStagedFiles() {
  try {
    const output = execSync('git diff --cached --name-only', { encoding: 'utf-8' });
    return output.split('\n').filter((file) => file.length > 0);
  } catch (error) {
    return [];
  }
}

function getStagedDiff() {
  try {
    const output = execSync('git diff --cached', { encoding: 'utf-8' });
    return output;
  } catch (error) {
    return '';
  }
}

function readFile(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf-8');
  } catch (error) {
    return '';
  }
}

// ==========================================
// SECURITY TESTS
// ==========================================

function testSecretsInCode() {
  log('\n📋 Running Secret Detection Tests...', 'cyan');

  const secretPatterns = [
    {
      pattern: /private[_-]?key|private[_-]?secret|secret[_-]?key/gi,
      name: 'Private/Secret Keys',
    },
    {
      pattern: /api[_-]?key\s*[:=]\s*['"][^'"]{8,}['"]/gi,
      name: 'API Keys',
    },
    {
      pattern: /supabase[_-]?key\s*[:=]\s*['"][^'"]{8,}['"]/gi,
      name: 'Supabase Keys',
    },
    {
      pattern: /stripe[_-]?key\s*[:=]\s*['"][^'"]{8,}['"]/gi,
      name: 'Stripe Keys',
    },
    {
      pattern: /openai[_-]?key\s*[:=]\s*['"][^'"]{8,}['"]/gi,
      name: 'OpenAI Keys',
    },
    {
      pattern: /auth[_-]?token\s*[:=]\s*['"][^'"]{20,}['"]/gi,
      name: 'Auth Tokens',
    },
    {
      pattern: /password\s*[:=]\s*['"](?!.*\$2[aby])[^'"]{4,}['"]/gi,
      name: 'Hardcoded Passwords',
    },
    {
      pattern: /bearer\s+[a-z0-9\-._~+/]+={0,2}/gi,
      name: 'Bearer Tokens',
    },
    {
      pattern: /s3[_-]?secret|aws[_-]?secret|access[_-]?key[_-]?id/gi,
      name: 'AWS Credentials',
    },
    {
      pattern: /mongodb[_-]?uri|db[_-]?password|database[_-]?password/gi,
      name: 'Database Credentials',
    },
  ];

  const stagedDiff = getStagedDiff();
  let secretsFound = false;

  secretPatterns.forEach((secret) => {
    if (secret.pattern.test(stagedDiff)) {
      failed(`Secrets in Code: ${secret.name}`, `Pattern detected: ${secret.pattern}`);
      secretsFound = true;
    }
  });

  if (!secretsFound) {
    passed('No hardcoded secrets detected');
  }
}

function testEnvironmentVariables() {
  log('\n📋 Running Environment Variable Tests...', 'cyan');

  const stagedFiles = getStagedFiles();
  let envViolations = false;

  stagedFiles.forEach((file) => {
    if (
      file.endsWith('.env') ||
      file.endsWith('.env.local') ||
      file.endsWith('.env.production')
    ) {
      failed(
        'Environment File Committed',
        `${file} should not be committed. Add to .gitignore`
      );
      envViolations = true;
    }
  });

  if (!envViolations) {
    passed('No environment files committed');
  }
}

function testConsoleStatements() {
  log('\n📋 Running Console Statement Tests...', 'cyan');

  const stagedFiles = getStagedFiles();
  const productionPaths = ['app/', 'components/', 'lib/'];
  let consoleFound = false;

  stagedFiles.forEach((file) => {
    // Skip test files
    if (file.includes('.test.') || file.includes('.spec.')) return;

    // Check if file is in production code
    if (!productionPaths.some((path) => file.startsWith(path))) return;

    // Skip certain file types
    if (file.endsWith('.css') || file.endsWith('.json')) return;

    const content = readFile(file);
    const dangerousPatterns = [
      /console\.log\s*\(/g,
      /console\.error\s*\(/g,
      /console\.warn\s*\(/g,
      /console\.table\s*\(/g,
      /debugger\s*;/g,
    ];

    dangerousPatterns.forEach((pattern) => {
      if (pattern.test(content)) {
        failed(
          'Debug Statements',
          `Remove console/debugger statements from ${file}`
        );
        consoleFound = true;
      }
    });
  });

  if (!consoleFound) {
    passed('No dangerous debug statements found');
  }
}

function testCryptographicPatterns() {
  log('\n📋 Running Cryptographic Pattern Tests...', 'cyan');

  const stagedDiff = getStagedDiff();
  let cryptoViolations = false;

  const weakPatterns = [
    {
      pattern: /md5|sha1|rc4/gi,
      name: 'Weak Hash Algorithms',
      message: 'Use bcrypt, scrypt, or Argon2 for passwords; SHA256+ for hashing',
    },
    {
      pattern: /Math\.random\s*\(\)\s*[*.\-\+]/,
      name: 'Weak Random Generation',
      message: 'Use crypto.randomBytes() for security-sensitive randomness',
    },
    {
      pattern: /crypto\.createCipher/gi,
      name: 'Deprecated Cipher Method',
      message: 'Use crypto.createCipheriv() instead',
    },
    {
      pattern: /atob|btoa/,
      name: 'Base64 for Sensitive Data',
      message: 'Base64 is not encryption. Use proper encryption algorithms',
    },
  ];

  weakPatterns.forEach((weak) => {
    if (weak.pattern.test(stagedDiff)) {
      failed(`Security: ${weak.name}`, weak.message);
      cryptoViolations = true;
    }
  });

  if (!cryptoViolations) {
    passed('No weak cryptographic patterns detected');
  }
}

function testSQLInjectionPatterns() {
  log('\n📋 Running SQL Injection Prevention Tests...', 'cyan');

  const stagedFiles = getStagedFiles();
  let sqlViolations = false;

  stagedFiles.forEach((file) => {
    if (!file.endsWith('.ts') && !file.endsWith('.tsx')) return;

    const content = readFile(file);
    const dangerousPatterns = [
      {
        pattern: /\$\{.*?\}.*sql/gi,
        name: 'Template Literal in SQL',
        message: 'Never use template literals for SQL. Use parameterized queries',
      },
      {
        pattern: /\+\s*['"`].*SELECT|INSERT|UPDATE|DELETE/gi,
        name: 'String Concatenation in SQL',
        message: 'Never concatenate strings for SQL. Use parameterized queries',
      },
      {
        pattern: /exec\s*\(\s*['"`]SELECT/gi,
        name: 'Direct SQL Execution',
        message: 'Use ORM or parameterized queries instead',
      },
    ];

    dangerousPatterns.forEach((pattern) => {
      if (pattern.pattern.test(content)) {
        failed(
          'SQL Injection Risk',
          `${file}: ${pattern.message}`
        );
        sqlViolations = true;
      }
    });
  });

  if (!sqlViolations) {
    passed('No SQL injection vulnerability patterns detected');
  }
}

function testXSSPatterns() {
  log('\n📋 Running XSS Prevention Tests...', 'cyan');

  const stagedFiles = getStagedFiles();
  let xssViolations = false;

  stagedFiles.forEach((file) => {
    if (!file.endsWith('.tsx') && !file.endsWith('.jsx')) return;

    const content = readFile(file);
    const dangerousPatterns = [
      {
        pattern: /dangerouslySetInnerHTML/,
        name: 'dangerouslySetInnerHTML Usage',
        message: 'Use only with sanitized content. Consider DOMPurify',
      },
      {
        pattern: /innerHTML\s*=/,
        name: 'innerHTML Assignment',
        message: 'Use React state instead, or sanitize with DOMPurify',
      },
      {
        pattern: /<.*\{.*\}/,
        name: 'Potential Unescaped Content',
        message: 'Ensure all user input is properly escaped',
      },
    ];

    dangerousPatterns.forEach((pattern) => {
      if (pattern.pattern.test(content)) {
        failed('XSS Risk', `${file}: ${pattern.message}`);
        xssViolations = true;
      }
    });
  });

  if (!xssViolations) {
    passed('No XSS vulnerability patterns detected');
  }
}

function testAuthenticationPatterns() {
  log('\n📋 Running Authentication Pattern Tests...', 'cyan');

  const stagedFiles = getStagedFiles();
  let authViolations = false;

  stagedFiles.forEach((file) => {
    if (!file.startsWith('app/api/') || !file.endsWith('.ts')) return;

    const content = readFile(file);
    const patterns = [
      {
        pattern: /if\s*\(\s*!.*token.*\)\s*return/i,
        name: 'Missing Auth Check',
        message: 'Ensure all protected endpoints have authentication checks',
      },
    ];

    // This is a simplified check - real implementation would parse code
    if (!content.includes('verify') && !content.includes('authenticate')) {
      // Only warn for known protected endpoints
      if (
        content.includes('canvas') ||
        content.includes('chat') ||
        content.includes('admin')
      ) {
        // Don't fail for now, just note
      }
    }

    patterns.forEach((pattern) => {
      if (pattern.pattern.test(content)) {
        failed('Auth Pattern Violation', `${file}: ${pattern.message}`);
        authViolations = true;
      }
    });
  });

  if (!authViolations) {
    passed('No authentication pattern violations detected');
  }
}

function testErrorHandling() {
  log('\n📋 Running Error Handling Tests...', 'cyan');

  const stagedFiles = getStagedFiles();
  let errorViolations = false;

  stagedFiles.forEach((file) => {
    if (!file.startsWith('app/api/') || !file.endsWith('.ts')) return;

    const content = readFile(file);
    const patterns = [
      {
        pattern: /String\s*\(\s*error\s*\)/,
        name: 'Exposing Error Details',
        message: 'Never expose full error object. Log internally, return generic message',
      },
      {
        pattern: /error\.stack/,
        name: 'Stack Trace Exposure',
        message: 'Never expose stack traces to users',
      },
    ];

    patterns.forEach((pattern) => {
      if (pattern.pattern.test(content)) {
        failed(
          'Error Handling Violation',
          `${file}: ${pattern.message}`
        );
        errorViolations = true;
      }
    });
  });

  if (!errorViolations) {
    passed('No error handling violations detected');
  }
}

function testDependencies() {
  log('\n📋 Running Dependency Audit...', 'cyan');

  try {
    // Run npm audit if available
    execSync('npm audit --audit-level=moderate --production', {
      stdio: 'pipe',
    });
    passed('No known vulnerabilities in dependencies');
  } catch (error) {
    // npm audit returns non-zero exit code if vulnerabilities found
    failed(
      'Vulnerable Dependencies',
      'Run: npm audit --fix or npm audit to see details'
    );
  }
}

function testTypeScript() {
  log('\n📋 Running TypeScript Type Checks...', 'cyan');

  try {
    execSync('tsc --noEmit', { stdio: 'pipe', cwd: process.cwd() });
    passed('No TypeScript compilation errors');
  } catch (error) {
    failed('TypeScript Errors', 'Fix type errors before committing');
  }
}

function testESLint() {
  log('\n📋 Running ESLint Security Checks...', 'cyan');

  try {
    const stagedFiles = getStagedFiles();
    if (stagedFiles.length > 0) {
      execSync(`eslint ${stagedFiles.join(' ')} --format json`, {
        stdio: 'pipe',
      });
      passed('No ESLint security violations');
    } else {
      passed('No files to lint');
    }
  } catch (error) {
    // ESLint returns non-zero if violations found
    failed('ESLint Violations', 'Fix linting errors before committing');
  }
}

// ==========================================
// MAIN EXECUTION
// ==========================================

function main() {
  log('🔒 Pre-Commit Security Test Suite', 'blue');
  log('================================\n', 'blue');

  // Run all tests
  testSecretsInCode();
  testEnvironmentVariables();
  testConsoleStatements();
  testCryptographicPatterns();
  testSQLInjectionPatterns();
  testXSSPatterns();
  testAuthenticationPatterns();
  testErrorHandling();
  testDependencies();

  // Only run type checking and linting if needed
  if (process.env.FULL_CHECK === 'true') {
    testTypeScript();
    testESLint();
  }

  // Print summary
  log('\n================================', 'blue');
  log(`✓ Passed: ${testsPassed}`, 'green');
  log(`✗ Failed: ${testsFailed}`, testsFailed > 0 ? 'red' : 'green');
  log('================================\n', 'blue');

  // Exit with appropriate code
  if (testsFailed > 0) {
    log('❌ Security checks failed. Commit blocked.', 'red');
    log('Fix the issues above and try again.', 'yellow');
    process.exit(1);
  } else {
    log('✅ All security checks passed!', 'green');
    process.exit(0);
  }
}

// Run main function
main();
