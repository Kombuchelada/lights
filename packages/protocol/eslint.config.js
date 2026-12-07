// @ts-check
// ESLint flat config: the ESLint and typescript-eslint recommended sets.
// Formatting is Prettier's job (repo-root .prettierrc).
import eslint from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['dist/'] },
  {
    files: ['**/*.ts'],
    extends: [eslint.configs.recommended, tseslint.configs.recommended],
  },
);
