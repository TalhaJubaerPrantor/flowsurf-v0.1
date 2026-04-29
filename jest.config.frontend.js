/**
 * Jest Configuration for Frontend Tests
 */

const nextJest = require('next/jest');

const createJestConfig = nextJest({
  dir: './',
});

module.exports = createJestConfig({
  displayName: 'frontend',
  testMatch: [
    '**/__tests__/**/*frontend*.{js,jsx,ts,tsx}',
    '**/components/__tests__/**/*.{js,jsx,ts,tsx}',
    '**/app/__tests__/**/*.{js,jsx,ts,tsx}',
  ],
  testEnvironment: 'jest-environment-jsdom',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },
  collectCoverageFrom: [
    'components/**/*.{js,jsx,ts,tsx}',
    'app/**/*.{js,jsx,ts,tsx}',
    '!**/*.d.ts',
    '!**/node_modules/**',
    '!**/.next/**',
    '!**/coverage/**',
  ],
});
