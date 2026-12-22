import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

const noRendererImports = {
  'no-restricted-imports': ['error', { patterns: [{ group: ['@/*', '**/renderer/**'], message: 'O processo principal não importa a interface.' }] }],
};

export default tseslint.config(
  { ignores: ['out/**', 'release/**', 'coverage/**', 'playwright-report/**', 'test-results/**'] },
  ...tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      '@typescript-eslint/no-explicit-any': 'off',
      // Consultiva: reiniciar estado quando a propriedade muda é intencional nestas telas
      'react-hooks/set-state-in-effect': 'off',
      'react-hooks/incompatible-library': 'off',
    },
  },
  { files: ['src/main/**', 'src/preload/**'], rules: noRendererImports },
  {
    files: ['src/renderer/**'],
    rules: {
      'no-restricted-imports': ['error', { paths: [{ name: 'electron', message: 'A interface só fala com o sistema por window.sonary.' }], patterns: [{ group: ['node:*', '**/main/**'], message: 'A interface não acessa o Node.' }] }],
    },
  },
  { files: ['tests/**'], rules: { '@typescript-eslint/ban-ts-comment': 'off', '@typescript-eslint/no-unused-vars': 'off' } }
);
