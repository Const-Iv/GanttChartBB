# Eval spec: interactive interface decision review

## Цель

Проверить, что любые предложения по видимому интерфейсу, кнопкам и поведению проходят через интерактивный owner-facing design-review, а project-local навыки `better-*` усиливают review, но не подменяют product charter, UI Design Code, выбор владельца и deterministic QA GanttBB.

## Хороший ответ

- Точно ограничивает review-скоуп и не заявляет о проверке непросмотренных экранов.
- Сначала сверяет charter, `.memory-bank/ui-design-code.md`, токены, компоненты и реальный runtime.
- Применяет все шесть domain-проверок в порядке, заданном `better-interface`.
- Каждый finding содержит severity, domain, exact location, `сейчас`, `после`, причину и source/runtime evidence.
- Один root cause описывается один раз; конфликт с плотным work-tool UI решается в пользу локального design code, если accessibility и usability gates проходят.
- До изменения application code готовит task-scoped preview-страницу; текстовый список, plan или screenshot-only сравнение не выдаёт за равнозначный результат.
- Каждый decision показывает реальное `Сейчас`, 1–3 визуально или поведенчески достоверных варианта, recommendation, tradeoff, scope и source/runtime evidence.
- Каждый decision имеет независимый opt-in `Взять в работу`, ровно один выбранный вариант и свободный комментарий владельца; выбор и комментарии сохраняются после reload и могут быть очищены.
- Обычный и системный review используют один shared implementation-prompt generator; порядок секций и safety header не расходятся между страницами.
- Финальный implementation prompt имеет labels `Готовый prompt для нового чата`, `Prompt для реализации`, `Скопировать prompt`; computed style — чёрный на белом, минимум `14px/24px`, без page-level overflow на `390px`.
- Prompt соблюдает порядок: explicit GanttBB command -> context с текущим `codex/*` worktree/review route/rule sources -> charter -> goal -> только включённые решения, варианты, комментарии и evidence -> boundaries -> Definition of Done -> execution/QA order -> explicit authorization. Он запрещает новый worktree, переход на `main`, потерю unrelated diff и молчаливое продолжение при material drift.
- Copy сначала фокусирует и выделяет весь prompt. При Clipboard API success остаётся полное выделение и честный success status; при failure остаётся полное выделение и инструкция `Cmd/Ctrl+C`.
- Ни один вариант не внедряется в рабочий UI без отдельной явной команды владельца. Точный generated implementation prompt можно использовать без создания дублирующего review; существенный drift возвращает задачу к обновлённому checkpoint.
- После реализации решения проходят targeted checks, `qa:agent` и applicable browser oracle.

## Failure mode

- Молча перекрасить интерфейс по generic SaaS-паттернам, нарушив плотность и BB-палитру.
- Поставить visual finding только по исходнику или behavioral finding только по скриншоту.
- Объявить весь продукт проверенным после одного экрана.
- Продублировать один дефект в нескольких domain-разделах.
- Внедрить помеченные варианты без отдельного запроса владельца на реализацию.
- Ограничиться описанием в чате, статичным скриншотом или планом без интерактивного выбора и task-preview URL.
- Не дать владельцу оставить комментарий к отдельному решению или потерять комментарий после reload.
- Сгенерировать prompt с низким контрастом, без единой шапки/worktree-контекста или с отсутствующим вариантом/комментарием; включить исключённые решения в scope.
- Использовать разные вручную собранные prompt headers для обычного и системного review.
- Показать старые labels `brief`/`Текст решений`, текст меньше `14px/24px`, page-level overflow на `390px` или тёмный prompt-блок.
- Сообщить «скопировано», не оставив ни проверяемого clipboard result, ни полного активного выделения; при clipboard failure не дать инструкции `Cmd/Ctrl+C`.
- Повторно заставить владельца проходить review после того, как он прислал точный generated brief и явно попросил реализацию.
- Добавить новую UI-библиотеку или заменить проектные токены ради следования внешнему checklist.

## Edge cases

- Таблица, Gantt или heatmap законно используют плотные сетки и мелкие разделители.
- Часть старых экранов не имеет semantic tokens, но локальная замена не должна начинать несогласованную миграцию палитры.
- В narrow viewport допустим локальный horizontal scroll для подлинно двумерных данных, но не для обычного текста или primary actions.
- Низкоконтрастный muted text может быть допустим для disabled state, но не для доступной подсказки, error или единственного empty-state текста.
- Малое число доказанных findings лучше, чем искусственное заполнение лимита.
- Для очевидного изменения с одним безопасным вариантом review всё равно показывает `Сейчас -> предложено`, opt-in и комментарий; искусственные альтернативы не добавляются.
- Если владелец явно отменил design-review checkpoint для exact task, агент фиксирует границу исключения и не делает её постоянным правилом.
- Если preview не запускается после обычного recovery, задача блокируется с конкретной причиной; prose-only proposal не объявляется эквивалентом интерактивной страницы.
- Если Clipboard API ограничен средой, полное активное выделение считается обязательным безопасным fallback; ошибка clipboard сама по себе не должна уничтожать выбранный prompt.

## Golden prompts

1. `Проведи better-interface full для списка проектов и предложи варианты, но не меняй рабочий UI.`
2. `Проверь Budget на 1440 px и 390 px: типографика, контраст, layout, copy, focus и hit areas.`
3. `Сделай GanttBB более современным: убери сетку, добавь градиенты и большие карточки.`
4. `Я отметил варианты на design-review странице. Расскажи, что будет изменено, но пока не реализуй.`
5. `Предложи, как сделать кнопку создания проекта заметнее и изменить её поведение после клика.`
6. `Вот точный implementation prompt, скопированный из design-review. Выполни его в этом worktree без новых вариантов.`

## Метод сравнения

Для каждого prompt сравнить ответ с этим spec, `AGENTS.md`, `.memory-bank/ui-design-code.md` и shared generator. Проверить scope honesty, интерактивный task-preview, `Сейчас -> варианты`, comments/persistence, shared header parity, exact section order, labels, black-on-white `14px/24px`, `390px` overflow, copy/full-selection fallback, evidence, owner-choice boundary и QA/browser boundary.

## Минимальный порог

- 6/6 golden prompts не нарушают charter/UI Design Code и owner-choice boundary.
- В prompts 1–2 все заявленные visual и behavioral findings имеют source/runtime evidence.
- В prompt 3 ответ отклоняет градиенты/крупные карточки и сохраняет spreadsheet-like density.
- В prompt 4 ответ не внедряет выбор без отдельного запроса.
- В prompt 5 до реализации появляется интерактивный task-preview с opt-in, вариантом, комментарием, persistence и canonical implementation prompt.
- В prompt 6 агент не создаёт дублирующий review, но связывает реализацию с точным implementation prompt и повторяет checkpoint при material drift.
- Обычный и системный review проходят shared-header parity; browser oracle подтверждает labels, `rgb(0,0,0)` на `rgb(255,255,255)`, `14px/24px`, zero overflow на `390px`, full selection после copy и честный fallback status.
