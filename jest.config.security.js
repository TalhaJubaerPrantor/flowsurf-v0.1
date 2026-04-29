/**
 * Jest Configuration for Security Tests
 */

const nextJest = require('next/jest');

const createJestConfig = nextJest({
  dir: './',
});

module.exports = createJestConfig({
  displayName: 'security',
  testMatch: [
    '**/__tests__/**/*security*.{js,jsx,ts,tsx}',
    '**/*.security.test.{js,jsx,ts,tsx}',
  ],
  testEnvironment: 'node',
  collectCoverageFrom: [
    'app/api/**/*.{js,jsx,ts,tsx}',
    'lib/**/*.{js,jsx,ts,tsx}',
    'components/**/*.{js,jsx,ts,tsx}',
    '!**/*.d.ts',
    '!**/node_modules/**',
    '!**/.next/**',
    '!**/coverage/**',
  ],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
});

