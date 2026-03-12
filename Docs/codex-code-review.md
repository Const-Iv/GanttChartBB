# Codex Code Review: настройка для этого репозитория

## Где включить

1. Откройте [chatgpt.com/codex](https://chatgpt.com/codex).
2. Подключите GitHub-аккаунт.
3. Включите `Code review`.
4. Выберите режим:
   - все PR;
   - только ваши PR;
   - вручную через `@codex review this`.

Для этого репозитория рекомендованный стартовый режим: `только ваши PR` или `вручную`, чтобы сначала проверить уровень шума.

## Что считается high-priority issue

Source of truth: `AGENTS.md` и `.memory-bank/qa-playbook.md`.

Codex должен считать high-priority только такие находки:

- регрессии пользовательского поведения в `ui`, `api`, `core`;
- нарушение API-контрактов или паритета `/api/*` и `/gant/api/*`;
- риск потери/порчи данных SQLite, unsafe migrations или поломка persistence;
- отсутствие cleanup временных QA-сущностей или неизоляция QA/Playwright-проверок;
- security-ошибки в GitHub Actions, секретах, зависимостях, CORS и production-конфигах;
- flaky или environment-leaking QA/CI, из-за которых PR-gate становится недостоверным.

Не считать high-priority:

- stylistic/nit замечания;
- naming/formatting/comment-only предложения;
- необязательные refactor-идеи без прямого влияния на корректность, надежность или безопасность.

Если high-priority issues не найдены, Codex должен отвечать кратко и не разбрасывать низкоприоритетные комментарии по PR.

## Как это связано с текущим QA

Codex review дополняет, а не заменяет обязательные проверки:

- `npm run qa:agent`
- `npm run qa:smoke:pr`
- `npm run qa:contracts`
- `npm run qa:security`
- `npm run qa:coverage:critical`
- `npm run qa:perf:critical`

GitHub branch protection рекомендуется настраивать минимум на checks:

- `qa-pr`
- `workflow-lint`
- `dependency-review`
- `codeql`
- `actions-security`

## Полезные operator skills

Открытые skills, которые подходят этому репозиторию:

- [gh-fix-ci](https://github.com/openai/skills/tree/main/skills/.curated/gh-fix-ci)
- [gh-address-comments](https://github.com/openai/skills/tree/main/skills/.curated/gh-address-comments)
- [playwright](https://github.com/openai/skills/tree/main/skills/.curated/playwright)
- [security-best-practices](https://github.com/openai/skills/tree/main/skills/.curated/security-best-practices)
- [security-threat-model](https://github.com/openai/skills/tree/main/skills/.curated/security-threat-model)
- [security-ownership-map](https://github.com/openai/skills/tree/main/skills/.curated/security-ownership-map)

Их стоит использовать как операторские skills для triage и проверки, но не как замену CI-gates.
