// Conventional Commits, mais o tipo `merge`, que o histórico do projeto usa para integrar frentes
// (ex.: "merge: WEB-18 ...").
module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [
      2,
      'always',
      ['build', 'chore', 'ci', 'docs', 'feat', 'fix', 'merge', 'perf', 'refactor', 'revert', 'style', 'test'],
    ],
  },
}
