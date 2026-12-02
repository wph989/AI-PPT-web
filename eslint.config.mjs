import { resolve } from 'node:path'
import eslint from '@eslint/js'
import prettier from 'eslint-config-prettier'
import vue from 'eslint-plugin-vue'
import globals from 'globals'
import {
  configureVueProject,
  defineConfigWithVueTs,
  vueTsConfigs,
} from '@vue/eslint-config-typescript'

// 仅从 src 目录分组检索 .vue 文件，避免根目录存在测试/损坏目录时触发无关目录扫描。
configureVueProject({ rootDir: resolve(import.meta.dirname, 'src') })

export default defineConfigWithVueTs(
  {
    ignores: [
      '**/node_modules',
      '**/dist',
      '**/coverage',
      '**/test-results',
      '**/test-results-*',
      '**/.broken-test-results-tmp',
    ],
  },
  eslint.configs.recommended,
  vue.configs['flat/essential'],
  vueTsConfigs.recommended,
  {
    files: ['src/**/*.{ts,vue}'],
    languageOptions: {
      globals: { ...globals.browser, ...globals.es2024 },
      // 单独的vue-tsc负责完整类型检查，语法Lint也覆盖未进入生产tsconfig的测试文件。
      parserOptions: { projectService: false, project: false },
    },
    rules: {
      eqeqeq: ['error', 'always'],
      'no-empty': 'error',
      'no-else-return': 'error',
      'require-await': 'error',
      'no-duplicate-imports': 'error',
      'default-case': 'error',
      'consistent-this': ['error', '_this'],
      'max-depth': ['error', 8],
      'max-lines': ['error', 1500],
      'no-multi-str': 'error',
      'prefer-const': 'error',
      'no-useless-return': 'error',
      'no-useless-escape': 'off',
      'no-eval': 'error',
      'no-var': 'error',
      'no-with': 'error',
      'no-alert': 'warn',
      'no-console': 'warn',
      'no-debugger': 'error',
      // 项目允许以空对象类型表达受控接口，保留现有类型边界。
      '@typescript-eslint/no-empty-object-type': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-expressions': [
        'error',
        { allowShortCircuit: true, allowTernary: true },
      ],
      'vue/multi-word-component-names': 'off',
      'vue/no-reserved-component-names': 'off',
    },
  },
  // 格式由Prettier统一验证，避免规则升级后与格式工具互相改写。
  prettier
)
