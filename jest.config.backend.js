/**
 * Jest Configuration for Backend Tests
 */

const nextJest = require('next/jest');

const createJestConfig = nextJest({
  dir: './',
});

module.exports = createJestConfig({
  displayName: 'backend',
  testMatch: [
    '**/__tests__/**/*backend*.{js,jsx,ts,tsx}',
    '**/lib/**/__tests__/**/*.{js,jsx,ts,tsx}',
    '**/app/api/**/__tests__/**/*.{js,jsx,ts,tsx}',
  ],
  testEnvironment: 'node',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },
  collectCoverageFrom: [
    'app/api/**/*.{js,jsx,ts,tsx}',
    'lib/**/*.{js,jsx,ts,tsx}',
    '!**/*.d.ts',
    '!**/node_modules/**',
    '!**/.next/**',
    '!**/coverage/**',
  ],
});
