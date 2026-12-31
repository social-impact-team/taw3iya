import babel from '@babel/eslint-parser';
import hooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

// TypeScript itself reports undefined names and unused code (npm run typecheck); ESLint looks for bug patterns.
export default [
  { ignores: ['**/dist/**', '**/node_modules/**', 'python/**', 'test-results/**', 'playwright-report/**'] },
  {
    files: ['**/*.{ts,tsx,js,mjs}'],
    languageOptions: { parser: babel, parserOptions: { requireConfigFile: false, babelOptions: { babelrc: false, configFile: false, parserOpts: { plugins: ['typescript'] } } }, globals: { ...globals.browser, ...globals.node } },
    rules: {
      eqeqeq: ['error', 'always', { null: 'ignore' }], 'no-eval': 'error', 'no-implied-eval': 'error', 'no-new-func': 'error', 'no-debugger': 'error', 'no-var': 'error', 'prefer-const': 'error',
      'no-constant-condition': 'error', 'no-dupe-keys': 'error', 'no-dupe-else-if': 'error', 'no-duplicate-case': 'error', 'no-self-compare': 'error', 'no-unreachable': 'error', 'no-unsafe-finally': 'error', 'no-unsafe-optional-chaining': 'error', 'no-async-promise-executor': 'error', 'no-compare-neg-zero': 'error', 'no-fallthrough': 'error', 'no-template-curly-in-string': 'warn', 'use-isnan': 'error', 'valid-typeof': 'error',
    },
  },
  { files: ['**/*.tsx'], languageOptions: { parserOptions: { requireConfigFile: false, babelOptions: { babelrc: false, configFile: false, parserOpts: { plugins: ['typescript', 'jsx'] } } } } },
  { files: ['frontend/**/*.{ts,tsx}'], plugins: { 'react-hooks': hooks }, rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn' } },
];
