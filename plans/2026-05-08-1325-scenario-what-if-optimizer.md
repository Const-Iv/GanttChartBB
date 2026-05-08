Название задачи: Сценарная what-if оптимизация без изменения каталога
Тип задачи: feature
Дата создания: 2026-05-08 13:25

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Summary:
- Добавить оптимизацию выбранного сценария как scenario-only what-if: система ищет альтернативы по сроку, бюджету или балансу, но не меняет каталог проекта.
- Найденную альтернативу можно сохранить в текущем проекте как обычный сценарий, вручную сравнить и только потом перенести в проект.

JTBD / проблема:
- Пользователь пытается: найти лучший вариант проекта по сроку, бюджету или балансу.
- Сейчас ему мешает: ограничения сценария работают как заданные рамки, а не как параметры для what-if пересмотра.
- Прогресс, который нужен пользователю: получить объясненные альтернативы или честный fallback, что подходящих альтернатив не найдено.
- Ожидаемый результат: альтернативы сохраняются как сценарии и сравниваются вручную без изменения исходного сценария и каталога.
- Критерий успеха: по выбранному режиму есть альтернативы с одним из лучших параметров, либо понятный fallback, что такие варианты не найдены.

Job Story:
- Когда я выбрал один сценарий и режим оптимизации, я хочу получить объясненные альтернативы или fallback, чтобы сохранить удачный вариант как сценарий и сравнить его вручную перед переносом в проект.

User Stories:
- Как планировщик, я хочу оптимизировать выбранный сценарий по сроку, бюджету или балансу, чтобы быстро увидеть практические альтернативы.
- Как планировщик, я хочу видеть, какие scenario-level ограничения были поставлены под сомнение, чтобы понимать цену улучшения.
- Как планировщик, я хочу скопировать выбранную альтернативу в сценарии, чтобы сравнить ее с исходным вариантом перед переносом в проект.

Критерии приемки:
- [x] Кнопка оптимизации активна только при одном выбранном сценарии.
- [x] Режимы `По сроку`, `По бюджету`, `Баланс` показывают альтернативы по выбранной цели или fallback без применимых вариантов.
- [x] Оптимизация не меняет каталог проекта: ресурсы, ставки, доступность, нормы, типы задач и сервисы.
- [x] Оптимизация не меняет объем работ: `units`, `customHoursPerUnit`, состав строк, эпики и зависимости.
- [x] Скопированная альтернатива появляется в списке сценариев и выбирается для сравнения вместе с исходным сценарием.

Метрика успеха:
- Пользователь за один запуск получает copyable alternatives или fallback, а сохранение альтернативы не меняет исходный сценарий и каталог.

Цель:
- Перевести текущий сценарный оптимизатор с catalog-mutating apply-patch на scenario-only what-if alternatives.

Definition of Done:
- [x] Цель пользователя достигнута в пользовательском сценарии.
- [x] Релевантные deterministic checks прошли.
- [x] UI browser oracle выполнен на живом интерфейсе и результат совпал с ожиданием.
- [x] Остаточные риски/долг явно записаны или отсутствуют.

Область:
- `core`: `src/lib/scenarios/optimizer.ts`, сценарные unit tests.
- `ui`: `src/app/page.tsx`, сценарный диалог оптимизации и список сценариев.
- `api`: использование существующих scenario create/get endpoints без изменения контрактов.

Вне scope:
- Внешний solver и тяжелые библиотеки.
- Изменение backend API или SQLite schema.
- Автоматическое изменение каталога проекта.
- Изменение `interchangeableRoleIds` оптимизатором.
- Изменение объема работ, состава строк, эпиков и зависимостей.

Класс дефекта / системный риск:
- Cross-module behavior change в сценариях: старый optimizer мог применять catalog-like patch, что конфликтует с новым продуктовым правилом scenario-only alternatives.

Инвариант:
- Каталог проекта остается source of truth и не мутируется оптимизатором.
- Исходный сценарий не меняется до явного сохранения альтернативы как нового сценария.
- Сценарный slot остается источником истины для дат, исполнителя и `hoursPerDay`.

Общий seam / точка системного исправления:
- Shared scenario optimizer в `src/lib/scenarios/optimizer.ts` и UI seam копирования альтернативы через `createScenario`.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Default Goal Loop:
- Цикл: цель -> минимальное полезное изменение -> проверка -> исправление следующего блокера -> повторная проверка.
- [x] Цикл применяется без отдельной команды пользователя.
- [x] После каждого логического change batch выполнена релевантная проверка.
- [x] Цикл остановлен только по Definition of Done или по стоп-условию.

Стоп-условия / когда спрашивать пользователя:
- [x] Высокорисковая продуктовая неоднозначность снята до реализации.
- [ ] Destructive/data/prod/secret/main-worktree действие.
- [ ] Нет разрешения, доступа или credential.
- [ ] Merge/conflict требует человеческого выбора.
- [ ] QA уперся в baseline/infra blocker вне scope.
- [ ] Есть несколько валидных продуктовых исходов.

UI browser oracle:
- UI impact: yes
- Пользовательский flow: выбрать один сценарий чекбоксом, нажать оптимизацию, сменить режим, скопировать альтернативу, увидеть новый сценарий в списке и сравнении.
- Ожидаемый видимый результат: варианты или fallback показаны; скопированный вариант выбран вместе с исходным; каталог не меняется.
- Данные/state для проверки: QA-managed проект/сценарий с ресурсами одной роли, разной стоимостью и ограничениями WIP/дедлайна/бюджета.
- Проверить слои/interaction: visibility, clickability, focus/close behavior, console/runtime errors, фактическое изменение UI/state.
- Browser evidence source: isolated Playwright через `qa:smoke:pr`
- URL/base URL: `http://127.0.0.1:58854/gant`; task preview: `http://localhost:3456/gant`
- Итог browser oracle: PASS; диалог открылся, режим бюджета переключился, альтернатива скопирована, новый сценарий выбран вместе с исходным, console/runtime errors отсутствуют.

Exception (если применимо):
- Причина: не применимо.
- Риск: не применимо.
- План снятия долга: не применимо.

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Зафиксировать baseline targeted tests.
- [x] Шаг 2: Переделать optimizer на scenario-only what-if alternatives.
- [x] Шаг 3: Обновить UI диалога, режимов и copy-to-scenario.
- [x] Шаг 4: Добавить unit coverage на запреты мутации каталога/объема и fallback.
- [x] Шаг 5: Добавить или обновить browser smoke по пользовательскому flow.
- [x] Шаг 6: Прогнать targeted checks, contracts и full task QA.
- [x] Шаг 7: Зафиксировать QA, browser evidence и changed files.

План для агента:
- Контекст реализации: текущий `optimizer.ts` строит `OptimizationApplyPatch` с `resourcesUpsert`, `resourceLoadsUpsert`, `resourceRatesUpsert`, `resourceCalendarsUpsert`; это нужно заменить на альтернативы, которые можно сохранить как новый `Scenario`.
- Порядок действий: core/types/tests -> UI integration -> targeted checks -> browser oracle -> full QA.
- Технические ограничения: не использовать `any`; route paths не менять; backend runtime не должен импортировать repo-root `src`; date keys сохранять `YYYY-MM-DD`.

План QA:
Автоматические проверки:
- [x] Baseline: `npm run task:test -- --run src/lib/scenarios/planningConstraints.test.ts src/lib/scenarios/optimizer.test.ts src/lib/scenarios/scenarioPageSeams.test.ts --pool=threads --poolOptions.threads.singleThread`
- [x] Targeted: scenario optimizer tests after core batch.
- [x] Typecheck.
- [x] Contracts: `npm run qa:contracts`.
- [x] Full: `npm run task:qa:agent`.

Ручные проверки:
- [x] UI browser oracle на preview.

Смежные варианты для регрессии:
- [x] Вариант 1: один выбранный сценарий с альтернативой по сроку.
- [x] Вариант 2: один выбранный сценарий без применимой альтернативы показывает fallback.
- [x] Вариант того же класса с другой формой входных данных: режим бюджета не мутирует каталог, а сохраняет scenario-only вариант.

Ожидаемые результаты:
- [x] Исходный сценарий и каталог не меняются после расчета.
- [x] Альтернатива создается как новый сценарий.
- [x] Сравнение показывает исходный и новый сценарий.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски:
  - `src/app/page.tsx` является hotspot для сценарного UI.
  - Изменение optimizer API затрагивает tests и comparison flow.
  - Browser smoke может потребовать QA-managed seed с подходящими сценариями.
- Шаги отката:
  - До коммита откатить измененные файлы через `git restore -- <paths>`.
  - API/DB rollback не требуется, потому что schema и route contracts не меняются.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь в чате (`PLEASE IMPLEMENT THIS PLAN`)
Подтверждено в: 2026-05-08 13:25

Лог выполнения:
- [x] Начато: 2026-05-08 13:25
- [x] Завершено: 2026-05-08 14:22

Результаты QA:
Автоматические проверки:
- Команда: `npm run task:test -- --run src/lib/scenarios/planningConstraints.test.ts src/lib/scenarios/optimizer.test.ts src/lib/scenarios/scenarioPageSeams.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: baseline перед изменениями проходит.
  - Факт: PASS, 3 файла / 27 тестов.
- Команда: `npm run task:test -- --run src/lib/scenarios/planningConstraints.test.ts src/lib/scenarios/optimizer.test.ts src/lib/scenarios/scenarioPageSeams.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: после core+UI batch проходят scenario-only optimizer assertions.
  - Факт: PASS, 3 файла / 27 тестов.
- Команда: `npm run typecheck`
  - Ожидалось: TypeScript проходит после изменения contracts optimizer/UI.
  - Факт: PASS.
- Команда: `npm run qa:contracts`
  - Ожидалось: scenario create/clone/update и parity `/api/*` + `/gant/api/*` не сломаны.
  - Факт: PASS, 37 тестов.
- Команда: `npm run qa:smoke:pr -- -g "scenario optimizer copies"`
  - Ожидалось: browser flow копирования what-if альтернативы проходит без console/runtime errors.
  - Факт: PASS, 1 тест.
- Команда: `npm run task:qa:agent`
  - Ожидалось: full deterministic gate проходит и готовит preview.
  - Факт: PASS; lint, typecheck, tests, build, `qa:smoke:pr` прошли; preview готов на `http://localhost:3456/gant`, backend health `http://localhost:4456/api/health`.
- Команда: `npm run typecheck`
  - Ожидалось: после удаления одноразовых preview include из `tsconfig.json` TypeScript остается зеленым.
  - Факт: PASS.

Ручные проверки:
- UI browser oracle:
  - Flow: QA-проект создан через isolated smoke; выбран один сценарий; нажата `Оптимизировать выбранный`; выбран режим `По бюджету`; открыт отчет по оптимизации; нажата `Скопировать вариант в сценарии`.
  - URL/base URL: `http://127.0.0.1:62313/gant`; task preview после full QA: `http://localhost:3456/gant`.
  - Ожидалось: вариант `Дешевле` показан, короткие метрики показывают количество итераций и экономию бюджета/срока, отчет показывает итерацию, задачи и замену исполнителя, `v1`-блок не виден, дешевый исполнитель назначен в копии, каталог ставок/ресурсов не меняется, новый сценарий выбран вместе с исходным.
  - Факт: PASS.
  - Console/runtime errors: отсутствуют.
  - Cleanup QA-сущностей: isolated runner cleanup PASS.

Дополнение по UX-отчету:
- [x] В выбранной альтернативе показаны короткие метрики: количество итераций, сокращение срока, сокращение бюджета и более ранний финиш при наличии.
- [x] По кнопке `Открыть отчет` открывается pop-up с деталями по итерациям: что сделано, какие строки затронуты, какие даты/исполнители изменились.
- [x] Блок `v1`-ограничения убран из пользовательского диалога.
- [x] QA после дополнения: `npm run task:test -- --run src/lib/scenarios/optimizer.test.ts --pool=threads --poolOptions.threads.singleThread` PASS; `npm run typecheck` PASS; `npm run qa:smoke:pr -- -g "scenario optimizer copies"` PASS; `npm run task:qa:agent` PASS.

Дополнение по запуску расчета:
- [x] Открытие окна оптимизации больше не запускает расчет: окно открывается сразу с выбранным по умолчанию режимом `Баланс`.
- [x] Переключение `По сроку` / `По бюджету` / `Баланс` больше не запускает расчет и сбрасывает старый результат.
- [x] Итерации оптимизации запускаются только по отдельной кнопке `Оптимизировать` внутри pop-up.
- [x] Browser smoke проверяет, что после выбора режима результат еще не показан, а появляется только после кнопки `Оптимизировать`.
- [x] QA после изменения flow: `npm run typecheck` PASS; `npm run qa:smoke:pr -- -g "scenario optimizer copies"` PASS; `npm run task:qa:agent` PASS.

Дополнение по loading-state:
- [x] Кнопка `Оптимизировать` внутри pop-up показывает spinner и текст `Оптимизирую…` во время запуска итераций.
- [x] Перед тяжелым расчетом добавлен yield до следующего browser paint, чтобы loading-state успел отрисоваться.
- [x] QA после изменения loading-state: `npm run typecheck` PASS; `npm run qa:smoke:pr -- -g "scenario optimizer copies"` PASS; `npm run task:qa:agent` PASS.

Дополнение по рабочим дням и итерациям:
- [x] Календарная метрика `финиш раньше на N дн.` убрана из короткой карточки и отчета, чтобы срок везде читался как рабочие дни.
- [x] `Итерации расчета` теперь показывает количество проверенных what-if вариантов, а `Шаги варианта` показывает количество применяемых групп изменений внутри выбранной альтернативы.
- [x] QA после изменения формулировок: `npm run typecheck` PASS; `npm run task:test -- --run src/lib/scenarios/optimizer.test.ts --pool=threads --poolOptions.threads.singleThread` PASS; `npm run qa:smoke:pr -- -g "scenario optimizer copies"` PASS; browser oracle на `http://localhost:3456/gant/p/project-1778240394425-2iezx/?new=1&name=MBA_RUS` PASS; `npm run task:qa:agent` PASS; `git diff --check` PASS.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила не требовались: задача меняла продуктовое поведение, а не governance.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: применимость проверена, governance-файлы не менялись.

TRIZ:
- Триггер: `cross_module_conflict` (`ui + core`) и `historical_recurrence` по scenario optimization.
- Статус: applied.
- Противоречие: нужно улучшать срок/бюджет, но не менять catalog source of truth и не подменять план сокращением объема работ.
- Решение: улучшение фиксируется как копируемая scenario-only альтернатива; catalog остается read-only источником правды, а перенос в проект остается ручным решением.

Изменённые файлы:
- Docs/triz-usage-log.md
- plans/2026-05-08-1325-scenario-what-if-optimizer.md
- src/lib/scenarios/optimizer.ts
- src/lib/scenarios/optimizer.test.ts
- src/app/page.tsx
- tests/e2e/helpers.ts
- tests/e2e/pr-smoke.spec.ts
