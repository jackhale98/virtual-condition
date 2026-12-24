import js from '@eslint/js'
import tseslint from 'typescript-eslint'

const outside = (...folders) => folders.map((f) => `**/${f}/**`)

export default tseslint.config(
  { ignores: ['dist', 'spike', 'node_modules', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  { files: ['tools/run.mjs'], languageOptions: { globals: { process: 'readonly', URL: 'readonly' } } },
  ...tseslint.configs.strict,
  {
    // Property tests return promises. One that is not awaited would pass without checking anything.
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.ts', 'tools/**/*.{ts,tsx}', 'e2e/**/*.ts'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
    },
  },
  {
    // The engine decides pass or fail, so it must run anywhere and depend on nothing that draws.
    files: ['src/engine/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react/*', 'react-dom', 'react-dom/*', 'three', 'three/*', 'manifold-3d', 'node:*', 'zod', 'yaml'],
              message: 'The engine takes no outside packages.',
            },
            {
              group: outside('app', 'drawing', 'stage', 'parts', 'puzzle'),
              message: 'The engine must not depend on other folders. They depend on it.',
            },
          ],
        },
      ],
    },
  },
  {
    // Numeric loops over typed arrays read elements that are known to exist.
    files: ['src/engine/judge/fit.ts'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
  {
    // Part shapes and puzzle loading are data for the engine. They must not reach into the interface.
    files: ['src/parts/**/*.ts', 'src/puzzle/**/*.ts', 'src/handbook/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react/*', 'react-dom', 'three', 'three/*', ...outside('app', 'drawing', 'stage')],
              message: 'Parts and puzzles are data. They must not depend on the interface.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/stage/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: ['react', 'react/*', 'react-dom', 'react-dom/*', ...outside('app', 'drawing', 'puzzle')], message: 'The stage shows what it is given. It must not depend on the interface.' }] }],
    },
  },
  {
    files: ['src/drawing/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: ['three', 'three/*', ...outside('app', 'stage', 'puzzle')], message: 'The drawing must not depend on the 3D or on the rest of the interface.' }] }],
    },
  },
  {
    files: ['src/app/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{ group: ['three', 'three/*'], message: 'Only the stage uses three.js.' }] }],
    },
  },
)
