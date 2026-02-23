# QA baseline debt register

Этот файл — единственный реестр временных QA-исключений и baseline-долга.
Любое новое исключение должно быть добавлено сюда в рамках того же PR.

## Active debt items

| ID | Rule/Area | Scope | Why temporary | Owner | Remove by |
| --- | --- | --- | --- | --- | --- |
| QAB-001 | `@typescript-eslint/no-require-imports` | `backend/src/**/*.js`, `scripts/**/*.js` | Legacy CommonJS runtime; быстрый unblock deterministic gate без миграции backend на ESM | Platform | 2026-04-30 |
| QAB-002 | `@typescript-eslint/no-explicit-any` -> `warn` | `src/app/page.tsx` | Монолитный legacy-модуль >500KB, точечная декомпозиция запланирована отдельным этапом | Frontend | 2026-05-15 |
| QAB-003 | `react/no-unescaped-entities` -> `warn` | `src/app/page.tsx` | Исторические текстовые блоки в legacy-экране, нужна пакетная нормализация контента | Frontend | 2026-05-15 |

## Update policy

1. Добавляйте новую запись до merge.
2. Для каждой записи обязательны `Owner` и дата удаления.
3. Удаление исключения должно сопровождаться удалением строки из этого файла.
