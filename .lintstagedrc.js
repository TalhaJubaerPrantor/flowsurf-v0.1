/**
 * Lint-staged configuration
 * Runs linters on staged files before commit
 */

module.exports = {
  // TypeScript and JavaScript files
  '*.{js,jsx,ts,tsx}': [
    'eslint --fix',
    'prettier --write',
  ],
  
  // JSON and other config files
  '*.{json,md,yml,yaml}': [
    'prettier --write',
  ],
  
  // CSS files
  '*.{css,scss}': [
    'prettier --write',
  ],
};
