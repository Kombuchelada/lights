// @ts-check
// ESLint flat config: the ESLint and typescript-eslint recommended sets.
// Formatting is Prettier's job (repo-root .prettierrc).
import eslint from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['dist/'] },
  {
    files: ['**/*.ts'],
    extends: [eslint.configs.recommended, tseslint.configs.recommended],
  },
  {
    // The service worker is plain JS, served as-is from public/.
    files: ['public/sw.js'],
    extends: [eslint.configs.recommended],
    languageOptions: { globals: globals.serviceworker },
  },
);
