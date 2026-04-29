/**
 * Code Quality Checks
 * 
 * Prevents awkward, insecure, or problematic code from being committed.
 * These tests run on every commit to ensure code quality standards.
 */

import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';

describe('Code Quality Checks', () => {
  const sourceDirectories = [
    'app',
    'components',
    'lib',
  ];

  const getAllSourceFiles = (dir: string, fileList: string[] = []): string[] => {
    const files = readdirSync(dir);
    
    files.forEach(file => {
      const filePath = join(dir, file);
      const stat = statSync(filePath);
      
      if (stat.isDirectory()) {
        // Skip node_modules, .next, and other build directories
        if (!['node_modules', '.next', 'out', 'dist', '__tests__', '__pycache__'].includes(file)) {
          getAllSourceFiles(filePath, fileList);
        }
      } else if (file.match(/\.(ts|tsx|js|jsx)$/)) {
        fileList.push(filePath);
      }
    });
    
    return fileList;
  };

  describe('Security Anti-Patterns', () => {
    const securityPatterns = [
      {
        name: 'No hardcoded API keys',
        pattern: /(api[_-]?key|apikey|secret|password|token)\s*[:=]\s*['"][^'"]{10,}['"]/i,
        severity: 'critical',
      },
      {
        name: 'No console.log with sensitive data',
        pattern: /console\.(log|error|warn)\([^)]*(password|token|secret|api[_-]?key|authorization)[^)]*\)/i,
        severity: 'high',
      },
      {
        name: 'No eval() or Function() constructor',
        pattern: /\b(eval|Function)\s*\(/,
        severity: 'critical',
      },
      {
        name: 'No innerHTML with user input',
        pattern: /\.innerHTML\s*=\s*[^;]*(\$\{|\+)[^;]*/,
        severity: 'high',
      },
      {
        name: 'No dangerous regex ReDoS patterns',
        pattern: /\/\([^)]*\+\+[^)]*\)\+/,
        severity: 'medium',
      },
    ];

    sourceDirectories.forEach(dir => {
      if (!statSync(dir).isDirectory()) return;
      
      const files = getAllSourceFiles(dir);
      
      files.forEach(file => {
        it(`should not contain security anti-patterns in ${file}`, () => {
          const content = readFileSync(file, 'utf-8');
          
          securityPatterns.forEach(({ name, pattern, severity }) => {
            const matches = content.match(pattern);
            if (matches) {
              throw new Error(
                `Security violation in ${file}: ${name} (${severity})\n` +
                `Found: ${matches[0].substring(0, 100)}`
              );
            }
          });
        });
      });
    });
  });

  describe('Code Quality Standards', () => {
    const qualityPatterns = [
      {
        name: 'No commented-out code blocks',
        pattern: /\/\/\s*(TODO|FIXME|HACK|XXX|BUG)/i,
        allowed: true, // Allow TODO comments
        severity: 'low',
      },
      {
        name: 'No debugger statements',
        pattern: /\bdebugger\s*;/,
        severity: 'medium',
      },
      {
        name: 'No console.log in production code',
        pattern: /console\.log\(/,
        severity: 'low', // Allow for debugging, but should be removed
        warning: true,
      },
      {
        name: 'No unused imports',
        pattern: /^import\s+.*\s+from\s+['"].*['"];?\s*$/m,
        severity: 'low',
        warning: true, // This is better handled by linter
      },
    ];

    sourceDirectories.forEach(dir => {
      if (!statSync(dir).isDirectory()) return;
      
      const files = getAllSourceFiles(dir);
      
      files.forEach(file => {
        // Skip test files for some checks
        const isTestFile = file.includes('.test.') || file.includes('.spec.');
        
        if (!isTestFile) {
          it(`should meet quality standards in ${file}`, () => {
            const content = readFileSync(file, 'utf-8');
            
            qualityPatterns.forEach(({ name, pattern, severity, warning }) => {
              const matches = content.match(pattern);
              if (matches && !warning) {
                throw new Error(
                  `Quality violation in ${file}: ${name} (${severity})\n` +
                  `Found: ${matches[0].substring(0, 100)}`
                );
              }
            });
          });
        }
      });
    });
  });

  describe('TypeScript Best Practices', () => {
    it('should use proper TypeScript types', () => {
      const files = getAllSourceFiles('lib');
      
      files.forEach(file => {
        if (!file.endsWith('.ts') && !file.endsWith('.tsx')) return;
        
        const content = readFileSync(file, 'utf-8');
        
        // Check for any types
        const anyTypes = content.match(/\bany\b/g);
        if (anyTypes && anyTypes.length > 5) {
          // Allow some any types, but warn if too many
          console.warn(`File ${file} contains ${anyTypes.length} uses of 'any' type`);
        }
        
        // Check for proper error handling
        const catchBlocks = content.match(/catch\s*\([^)]*\)\s*\{[^}]*\}/g);
        catchBlocks?.forEach(block => {
          if (!block.includes('error') && !block.includes('Error')) {
            throw new Error(
              `Improper error handling in ${file}: catch block should handle errors\n` +
              `Found: ${block.substring(0, 100)}`
            );
          }
        });
      });
    });
  });

  describe('API Route Security', () => {
    it('should have authentication checks in API routes', () => {
      const apiFiles = getAllSourceFiles('app/api');
      
      apiFiles.forEach(file => {
        if (file.endsWith('route.ts')) {
          const content = readFileSync(file, 'utf-8');
          
          // Skip public routes (auth, webhooks)
          if (file.includes('/auth/') || file.includes('/webhooks/')) {
            return;
          }
          
          // Check for authentication
          const hasAuthCheck = 
            content.includes('getUser()') ||
            content.includes('auth.getUser()') ||
            content.includes('createClient()') ||
            content.includes('Unauthorized');
          
          if (!hasAuthCheck) {
            throw new Error(
              `API route ${file} missing authentication check. ` +
              `All protected routes must verify user authentication.`
            );
          }
          
          // Check for error handling
          if (!content.includes('try') || !content.includes('catch')) {
            throw new Error(
              `API route ${file} missing error handling. ` +
              `All routes should use try-catch blocks.`
            );
          }
        }
      });
    });
  });

  describe('Input Validation', () => {
    it('should validate user inputs in API routes', () => {
      const apiFiles = getAllSourceFiles('app/api');
      
      apiFiles.forEach(file => {
        if (file.endsWith('route.ts')) {
          const content = readFileSync(file, 'utf-8');
          
          // Check for request body parsing
          if (content.includes('request.json()') || content.includes('request.formData()')) {
            // Should have validation
            const hasValidation = 
              content.includes('zod') ||
              content.includes('validate') ||
              content.includes('schema') ||
              content.includes('safeParse');
            
            if (!hasValidation) {
              console.warn(
                `API route ${file} parses user input but may lack validation. ` +
                `Consider using Zod schemas for input validation.`
              );
            }
          }
        }
      });
    });
  });
});

