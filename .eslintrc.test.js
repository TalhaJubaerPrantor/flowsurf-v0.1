/**
 * ESLint Configuration for Test Files
 * 
 * Allows more relaxed rules for test files while maintaining quality
 */

module.exports = {
  extends: ['./.eslintrc.json'],
  rules: {
    '@typescript-eslint/no-explicit-any': 'off', // Allow 'any' in tests for mocking
    '@typescript-eslint/no-non-null-assertion': 'off', // Allow non-null assertions in tests
    'no-console': 'off', // Allow console in tests
  },
  overrides: [
    {
      files: ['**/__tests__/**', '**/*.test.ts', '**/*.test.tsx', '**/*.spec.ts', '**/*.spec.tsx'],
      rules: {
        '@typescript-eslint/no-explicit-any': 'off',
        '@typescript-eslint/no-non-null-assertion': 'off',
        'no-console': 'off',
      },
    },
  ],
}

