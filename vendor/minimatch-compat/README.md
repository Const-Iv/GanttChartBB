# minimatch compatibility adapter

The legacy ESLint consumers require a callable CommonJS export. TypeScript's
parser uses the modern named export. This adapter delegates matching and helpers
to the audited upstream minimatch 11.0.1 package (`minimatch-safe`), without
embedding or retaining an older matching implementation.

The graph guard limits facade consumers to six audited legacy packages: ESLint,
@eslint/config-array, @eslint/eslintrc, eslint-plugin-import,
eslint-plugin-jsx-a11y, and eslint-plugin-react. A new consumer or consumer-version
change fails QA and requires compatibility review before publication.
TypeScript's parser has a separate override to native upstream minimatch.
Parent-scoped file overrides are not used: npm resolves their vendor path
relative to the parent package and fails a clean graph resolution.

Upstream 11 removed `makeRe()`. The installed `eslint-plugin-import` consumer
only calls `.test()` on its result, so this adapter returns a matcher with that
method. It does not promise a RegExp instance, `.source`, or regex serialization.
New consumers of those methods require a compatibility review. Do not restore
an old regex engine to support them.

Guards in `scripts/minimatch-compat.test.ts` exercise both dependency branches,
glob options, and the actual import boundary rule. The root audit must inspect
the real aliased upstream package; the adapter is not an advisory suppression.
