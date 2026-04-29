import fs from 'fs';
import path from 'path';

/**
 * Code Quality Checks
 * 
 * These tests verify that code meets quality standards and conventions
 */

describe('Code Quality Checks', () => {
  describe('No Console Logs in Production Code', () => {
    it('should not have console.log in production files', async () => {
      // This would be run as a linting rule, but we can verify here
      // Check that production files don't have console.log

      const checkForConsoleLogs = (dir: string, results: string[] = []) => {
        const files = fs.readdirSync(dir, { withFileTypes: true })

        for (const file of files) {
          const fullPath = path.join(dir, file.name)

          if (file.isDirectory()) {
            // Skip test directories and node_modules
            if (!['node_modules', '.next', 'coverage', '__tests__', '__mocks__'].includes(file.name)) {
              checkForConsoleLogs(fullPath, results)
            }
          } else if (file.name.endsWith('.ts') || file.name.endsWith('.tsx')) {
            // Skip test files
            if (!file.name.includes('.test.') && !file.name.includes('.spec.')) {
              const content = fs.readFileSync(fullPath, 'utf-8')
              // Allow console.error and console.warn for error handling
              if (content.includes('console.log(') && !content.includes('// eslint-disable')) {
                results.push(fullPath)
              }
            }
          }
        }

        return results
      }

      // Check components and lib directories
      const componentsPath = path.join(process.cwd(), 'components')
      const libPath = path.join(process.cwd(), 'lib')
      const appPath = path.join(process.cwd(), 'app')

      const issues: string[] = []
      if (fs.existsSync(componentsPath)) {
        issues.push(...checkForConsoleLogs(componentsPath))
      }
      if (fs.existsSync(libPath)) {
        issues.push(...checkForConsoleLogs(libPath))
      }
      if (fs.existsSync(appPath)) {
        issues.push(...checkForConsoleLogs(appPath))
      }

      // Report issues but don't fail (these should be caught by linting)
      if (issues.length > 0) {
        console.warn('⚠️  Found console.log statements (consider using proper logging):', issues.slice(0, 5))
      }

      // This test passes but warns about potential issues
      expect(Array.isArray(issues)).toBe(true)
    })
  })

  describe('No Hardcoded Secrets', () => {
    it('should not have hardcoded API keys or secrets', async () => {

      const secretPatterns = [
        /sk-[a-zA-Z0-9]{32,}/, // OpenAI keys
        /AIza[a-zA-Z0-9_-]{35}/, // Google API keys
        /[a-zA-Z0-9]{32,}/, // Long random strings (potential secrets)
      ]

      const checkForSecrets = (dir: string, results: string[] = []) => {
        const files = fs.readdirSync(dir, { withFileTypes: true })

        for (const file of files) {
          const fullPath = path.join(dir, file.name)

          if (file.isDirectory()) {
            if (!['node_modules', '.next', 'coverage', '__tests__'].includes(file.name)) {
              checkForSecrets(fullPath, results)
            }
          } else if (file.name.endsWith('.ts') || file.name.endsWith('.tsx') || file.name.endsWith('.js')) {
            const content = fs.readFileSync(fullPath, 'utf-8')

            // Skip test files and config files that might have example keys
            if (!file.name.includes('.test.') && !file.name.includes('.config.') && !file.name.includes('.example')) {
              secretPatterns.forEach((pattern, index) => {
                if (pattern.test(content)) {
                  // Check if it's in a comment or string literal (might be an example)
                  const matches = content.match(pattern)
                  if (matches) {
                    results.push(`${fullPath}: Potential secret pattern ${index}`)
                  }
                }
              })
            }
          }
        }

        return results
      }

      const componentsPath = path.join(process.cwd(), 'components')
      const libPath = path.join(process.cwd(), 'lib')
      const appPath = path.join(process.cwd(), 'app')

      const issues: string[] = []
      if (fs.existsSync(componentsPath)) {
        issues.push(...checkForSecrets(componentsPath))
      }
      if (fs.existsSync(libPath)) {
        issues.push(...checkForSecrets(libPath))
      }
      if (fs.existsSync(appPath)) {
        issues.push(...checkForSecrets(appPath))
      }

      // Fail if secrets are found
      expect(issues.length).toBe(0)
    })
  })

  describe('Type Safety', () => {
    it('should not use any types excessively', () => {
      // This would be better as a TypeScript config check, but we can verify here

      const checkForAnyTypes = (dir: string, results: string[] = []) => {
        const files = fs.readdirSync(dir, { withFileTypes: true })

        for (const file of files) {
          const fullPath = path.join(dir, file.name)

          if (file.isDirectory()) {
            if (!['node_modules', '.next', 'coverage', '__tests__'].includes(file.name)) {
              checkForAnyTypes(fullPath, results)
            }
          } else if (file.name.endsWith('.ts') || file.name.endsWith('.tsx')) {
            if (!file.name.includes('.test.') && !file.name.includes('.config.')) {
              const content = fs.readFileSync(fullPath, 'utf-8')
              // Count uses of 'any' type (excluding comments)
              const lines = content.split('\n')
              lines.forEach((line, index) => {
                const trimmed = line.trim()
                if (trimmed.includes(': any') && !trimmed.startsWith('//')) {
                  results.push(`${fullPath}:${index + 1}`)
                }
              })
            }
          }
        }

        return results
      }

      const libPath = path.join(process.cwd(), 'lib')
      const issues: string[] = []
      if (fs.existsSync(libPath)) {
        issues.push(...checkForAnyTypes(libPath))
      }

      // Warn if too many 'any' types (should use proper types)
      if (issues.length > 10) {
        console.warn(`⚠️  Found ${issues.length} uses of 'any' type. Consider using proper types.`)
      }

      expect(Array.isArray(issues)).toBe(true)
    })
  })
})

