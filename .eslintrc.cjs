/* eslint-env node */
require('@rushstack/eslint-patch/modern-module-resolution')

module.exports = {
  root: true,
  extends: ['plugin:vue/vue3-essential', 'eslint:recommended', '@vue/eslint-config-typescript'],
  parserOptions: {
    ecmaVersion: 'latest',
  },
  // 新业务文件由Prettier确定格式，避免上游Stroustrup/缩进规则与自动格式相互改写。
  overrides: [
    {
      files: ['src/modules/**/*.ts', 'src/modules/**/*.vue', 'src/App.vue'],
      rules: { 'brace-style': 'off', indent: 'off', curly: 'off' },
    },
    {
      files: ['src/modules/**/*.vue'],
      excludedFiles: ['src/modules/ui/**'],
      // 在业务层阻止重新引入独立卡片/表格/分页实现，统一修复必须落到基础组件。
      rules: {
        'no-restricted-imports': [
          'error',
          {
            paths: [
              {
                name: 'element-plus',
                importNames: ['ElTable', 'ElPagination', 'ElCard'],
                message: '请使用 ui 目录的共享列表、卡片与游标分页组件。',
              },
            ],
          },
        ],
        'vue/no-restricted-html-elements': [
          'error',
          'table',
          'ElTable',
          'el-table',
          'ElCard',
          'el-card',
          'ElPagination',
          'el-pagination',
        ],
      },
    },
  ],
  rules: {
    curly: ['error', 'multi-line'],
    eqeqeq: ['error', 'always'],
    semi: ['error', 'never'],
    indent: [
      'error',
      2,
      {
        SwitchCase: 1,
      },
    ],
    quotes: [
      'error',
      'single',
      {
        avoidEscape: true,
        allowTemplateLiterals: true,
      },
    ],
    'key-spacing': [
      'error',
      {
        beforeColon: false,
        afterColon: true,
        mode: 'strict',
      },
    ],
    'no-empty': 'error',
    'no-else-return': 'error',
    'no-multi-spaces': 'error',
    'require-await': 'error',
    'brace-style': ['error', 'stroustrup'],
    'spaced-comment': ['error', 'always'],
    'arrow-spacing': 'error',
    'no-duplicate-imports': 'error',
    'comma-spacing': [
      'error',
      {
        before: false,
        after: true,
      },
    ],
    'default-case': 'error',
    'consistent-this': ['error', '_this'],
    'max-depth': ['error', 8],
    'max-lines': ['error', 1500],
    'no-multi-str': 'error',
    'space-infix-ops': 'error',
    'space-before-blocks': ['error', 'always'],
    'space-before-function-paren': [
      'error',
      {
        named: 'never',
        anonymous: 'never',
        asyncArrow: 'always',
      },
    ],
    'keyword-spacing': ['error'],
    'prefer-const': 'error',
    'no-useless-return': 'error',
    'array-bracket-spacing': 'error',
    'no-useless-escape': 'off',
    'no-eval': 'error',
    'no-var': 'error',
    'no-with': 'error',
    'no-alert': 'warn',
    'no-console': 'warn',
    'no-debugger': 'error',
    '@typescript-eslint/explicit-module-boundary-types': 'off',
    '@typescript-eslint/ban-types': [
      'error',
      {
        extendDefaults: true,
        types: {
          '{}': false,
        },
      },
    ],
    '@typescript-eslint/no-non-null-assertion': 'off',
    '@typescript-eslint/consistent-type-imports': 'error',
    'vue/multi-word-component-names': 'off',
    'vue/no-reserved-component-names': 'off',
  },
}
