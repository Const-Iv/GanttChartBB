# QA baseline debt register

Этот файл — единственный реестр временных QA-исключений и baseline-долга.
Любое новое исключение должно быть добавлено сюда в рамках того же PR.

## Active debt items

| ID | Failure Class | Fingerprint | Match Pattern | Area | Scope | Why temporary | Owner | Remove by | Recommended action |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| QAB-001 | `baseline_debt` | `lint-no-require-imports` | `@typescript-eslint/no-require-imports` | `lint baseline` | `backend/src/**/*.js`, `scripts/**/*.js` | Legacy CommonJS runtime; быстрый unblock deterministic gate без миграции backend на ESM | Platform | 2026-04-30 | Погасить ESM/CommonJS debt или изолировать её отдельной задачей; finish повторять только после зелёного lint. |
| QAB-002 | `baseline_debt` | `lint-no-explicit-any` | `@typescript-eslint/no-explicit-any` | `lint baseline` | `src/app/page.tsx` | Монолитный legacy-модуль >500KB, точечная декомпозиция запланирована отдельным этапом | Frontend | 2026-05-15 | Разбить legacy-экран и снять `any` по блокам; не маскировать новый task-QA поверх открытого baseline debt. |
| QAB-003 | `baseline_debt` | `lint-no-unescaped-entities` | `react/no-unescaped-entities` | `lint baseline` | `src/app/page.tsx` | Исторические текстовые блоки в legacy-экране, нужна пакетная нормализация контента | Frontend | 2026-05-15 | Нормализовать текстовые блоки пакетно и только затем повторять finish/publish поверх этого debt. |

## Update policy

1. Добавляйте новую запись до merge.
2. Для каждой записи обязательны `Failure Class`, `Fingerprint`, `Match Pattern`, `Owner`, `Remove by`, `Recommended action`.
3. `Fingerprint` должен быть стабильным для machine summary и finish-classifier.
4. Удаление исключения должно сопровождаться удалением строки из этого файла.
