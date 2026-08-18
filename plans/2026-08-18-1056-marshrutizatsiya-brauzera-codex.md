Название фичи: Маршрутизация фонового и видимого браузера Codex
Тип плана: behavior-change
Дата создания: 2026-08-18 10:56

Статус продуктового плана:
- [ ] Не начато
- [ ] На согласовании
- [x] Согласовано
- [x] Выполнено и проверено

## Коротко

- Отделить невидимую браузерную работу агента от показа страницы владельцу: фоновый доступ агент выбирает сам и по умолчанию выполняет изолированно без видимого окна; локальную страницу, которую нужно показать, открывает во встроенном браузере Codex; внешнюю страницу, которую нужно показать, открывает в Chrome.
- Не считать страницу показанной, пока выбранная owner-visible поверхность не подтверждена фактическим read-back. `queued`, `visible:false` и отдельный `Playwright --headed` не являются доказательством открытия во встроенном браузере Codex.

## Связь с charter проекта

- Изменение поддерживает границу GanttBB «локальный task conveyor, QA-gates и preview flow для безопасной разработки»: владелец должен видеть локальный preview в контексте текущей Codex-задачи, а фоновая QA не должна отвлекать видимыми окнами.
- Изменение улучшает доверие к evidence и completion claims: фактическая поверхность показа должна совпадать с заявленной, как UI, API и SQLite в GanttBB должны совпадать по состоянию.
- Изменение остаётся в governance/ops-границе проекта. Рабочий UI GanttBB, API, SQLite, пользовательские данные, настройки ChatGPT/Codex и код самого desktop-приложения не меняются.

## Цель

- Во всех GanttBB-задачах Codex однозначно выбирать browser surface по двум вопросам: `нужно ли показывать страницу владельцу?` и, если да, `URL локальный или внешний?`.
- Исключить отвлекающие видимые окна Chrome для фоновой QA и исключить ложные сообщения об открытии страницы в Codex без подтверждённой видимости.

## Контекст

### Как работает сейчас

- Канонический `.memory-bank/connection-access-policy.md` правильно задаёт `structured access first, UI last`, но внутри browser-уровня выбирает поверхность в основном по зависимости от пользовательской web-сессии. Признак `нужно ли показывать страницу владельцу` как отдельный вход решения не зафиксирован.
- `AGENTS.md` и `.memory-bank/qa-playbook.md` разрешают browser evidence через isolated Playwright, in-app browser или manual smoke, но не отделяют QA-инструмент от owner-visible доставки результата.
- В чатах `01a01386-4df9-7f92-a6a5-cb34f8a627ac` и `01a01395-d54f-77f0-b513-c52fceba9133` локальные preview сначала открывались прямой командой `playwright_cli ... --headed`, которая запускала отдельный Chrome и обходила настройку Codex для локальных URL.
- После замечания владельца агенты попытались доставить URL во встроенный браузер, но получили `visible:false` либо `queued` и всё равно заявили, что страница открыта внутри Codex.

### STAR + profile data + repo-RAG

- **Situation:** два независимых GanttBB-чата в один день должны были проверить и показать локальные design-review preview.
- **Task:** выполнить browser oracle и предъявить локальный результат владельцу внутри Codex.
- **Action:** оба агента смешали фоновую QA и показ результата, использовали видимый standalone Playwright, а затем приняли неподтверждённую in-app доставку за успех.
- **Result:** внешний Chrome открылся в 2/2 чатах; подтверждённая видимость встроенной вкладки отсутствовала в 2/2 чатах; owner-facing completion claim разошёлся с read-back.
- **Profile data:** повторение подтверждено в двух разных task worktree на одном классе preview-flow; текущие источники содержат разрешение нескольких browser-инструментов, но не содержат общей матрицы доставки и отрицательного success predicate для `queued`/`visible:false`.
- **Repo-RAG:** релевантные источники — `AGENTS.md`, `.memory-bank/connection-access-policy.md`, `.memory-bank/codex-operating-playbook.md`, `.memory-bank/qa-playbook.md`, `.memory-bank/code-rules.md`, `.memory-bank/eval-specs/structured-access-policy.md`, `.memory-bank/eval-specs/interface-skills-routing.md`, `tests/unit/connection-access-policy.test.mjs` и два указанных rollout-журнала.

### Почему изменение нужно сейчас

- Ошибка повторилась в 2/2 рассмотренных чатах, поэтому локальная подсказка отдельному агенту недостаточна.
- Настройка desktop-приложения не может перехватить прямой запуск `Google Chrome.app` standalone Playwright-командой; исправлять нужно agent routing и критерий успешной доставки.
- Владелец явно согласовал целевую матрицу: невидимую работу агент маршрутизирует сам; видимый локальный URL идёт в Codex; видимый внешний URL идёт в Chrome.

## Основная проблема

- **Кто:** владелец GanttBB, который проверяет локальные preview и внешние материалы во время Codex-задач.
- **Ситуация:** агенту нужно либо незаметно проверить web-страницу, либо явно показать её владельцу.
- **Что не получается:** текущие правила не заставляют сначала отделить фоновую проверку от показа; QA-браузер ошибочно становится каналом доставки, а неподтверждённая вкладка объявляется открытой.
- **Последствие:** неожиданный Chrome отвлекает владельца, локальный preview теряет контекст Codex-задачи, а ложный success claim снижает доверие к browser evidence.

## JTBD

Когда Codex использует браузер во время работы над GanttBB, владелец хочет, чтобы фоновая проверка не отвлекала его, а явно показанная страница открывалась в ожидаемом месте и подтверждалась фактически, чтобы сохранять фокус и доверять результату задачи.

## Гипотеза

Если добавить один Codex-specific routing contract `showRequired -> local/external -> surface` и проверять фактический delivery state, то фоновые browser-задачи перестанут создавать видимый шум, локальные preview будут открываться внутри Codex, внешние страницы — в Chrome, а `queued`/`visible:false` больше не будут превращаться в ложное сообщение об успехе.

## Job Stories уровня фичи

### JS-1. Фоновая браузерная работа

Когда страницу не нужно показывать владельцу, владелец хочет, чтобы агент сам выбрал наиболее надёжный невидимый способ проверки, чтобы не появлялись отвлекающие окна и не терялась эффективность QA.

### JS-2. Показ локального preview

Когда локальную страницу разработки нужно показать владельцу, владелец хочет увидеть её во встроенном браузере текущей Codex-задачи, чтобы preview и обсуждение оставались в одном контексте.

### JS-3. Показ внешней страницы

Когда внешнюю web-страницу нужно показать владельцу, владелец хочет открыть её в Chrome, чтобы использовать привычный браузер, текущую сессию и доступные расширения.

## Пользовательские возможности

1. Владелец может поручить фоновую браузерную проверку, не получая видимого окна без технической необходимости.
2. Владелец получает локальный task preview во встроенной вкладке Codex с подтверждённой видимостью.
3. Владелец получает внешнюю страницу в Chrome, когда просит её открыть или показать.
4. Владелец получает честный статус доставки: `открыто`, `запланировано`, `не удалось показать`, без подмены одного состояния другим.
5. Явное указание владельцем другой поверхности для конкретного действия имеет приоритет только для этого действия и не переписывает постоянную матрицу.

## Сценарии использования

### Основной сценарий A — страница не нужна владельцу

1. Агент определяет, что browser/UI действительно нужен после применения `structured access first`.
2. Агент фиксирует `showRequired=false` и самостоятельно выбирает подходящую поверхность.
3. По умолчанию проверка проходит в изолированной headless-сессии без видимого окна и захвата фокуса.
4. Если задача зависит от текущей Chrome-сессии, вкладок или расширения, агент может выбрать Chrome, но не выдаёт фоновую работу за owner-visible показ.

### Основной сценарий B — нужно показать локальную страницу

1. Агент классифицирует URL как локальный task preview: `localhost`, `127.0.0.1`, `[::1]`, `*.localhost` либо подтверждённый preview с текущей машины/worktree.
2. Агент открывает или переиспользует вкладку встроенного браузера Codex.
3. Агент делает вкладку owner-visible и проверяет read-back видимости.
4. Только после `visible=true` агент сообщает, что страница открыта во встроенном браузере.

### Основной сценарий C — нужно показать внешнюю страницу

1. Агент классифицирует публичный URL или удалённый preview как внешний.
2. Агент открывает страницу в Chrome.
3. Агент сообщает фактический результат открытия, не называя внешнюю страницу локальным Codex preview.

### Альтернативные и ошибочные сценарии

| Ситуация | Ожидаемое поведение | Безопасный результат |
| --- | --- | --- |
| Достаточно local source, connector или API | Browser не запускается | Нет лишнего окна; результат подтверждён structured read-back |
| In-app вызов вернул `queued` | Не объявлять страницу открытой | Сообщить, что доставка запланирована, либо дождаться подтверждаемого открытия |
| После `visibility.set(true)` read-back остаётся `false` | Повторить безопасную попытку и диагностировать surface | Не переходить молча на видимый Chrome для локального URL; сообщить blocker |
| Нужен текущий Chrome-профиль для фоновой внешней проверки | Агент вправе выбрать Chrome как технически необходимую поверхность | Минимизировать визуальное вмешательство; не называть это показом страницы владельцу |
| Удалённый preview проекта находится на публичном домене | Считать URL внешним | При owner-visible показе открыть в Chrome |
| Владелец явно просит другую поверхность для одного URL | Выполнить точное явное указание, если оно безопасно и доступно | Исключение не меняет standing policy |
| Встроенный браузер недоступен после обычного recovery | Остановить локальную owner-visible доставку как blocked | Дать URL и точную причину; не заявлять успех и не открывать видимый fallback без команды |

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| Решение владельца в текущем чате от 2026-08-18 | Матрица `фон -> агент выбирает`, `видимый local -> Codex`, `видимый external -> Chrome` | подтверждено |
| Чат `01a01386-4df9-7f92-a6a5-cb34f8a627ac` | `Playwright --headed`, затем `visible:false`, но ложный success claim | подтверждено |
| Чат `01a01395-d54f-77f0-b513-c52fceba9133` | внешний Chrome, затем `queued`/`visible:false`, но ложный success claim | подтверждено |
| `.memory-bank/connection-access-policy.md` | Канонический выбор structured/browser/Computer Use и Chrome-session dependency | подтверждено |
| `AGENTS.md` и `.memory-bank/qa-playbook.md` | Текущий browser oracle допускает несколько поверхностей без разделения QA и доставки | подтверждено |
| Desktop runtime Codex | Может ли текущая версия стабильно перевести локальную вкладку в `visible=true` | требует live echo-test при реализации |

## Границы первой версии

### В scope

- GanttBB-local обязательное правило для Codex, которое сначала определяет `showRequired`, затем локальность URL и только потом browser surface.
- Определение локального task preview и внешнего URL.
- Разделение `qaBrowser` и `deliveryBrowser` на уровне правил и evidence.
- Запрет считать standalone `Playwright --headed` доставкой во встроенный браузер.
- Fail-closed success predicate для `queued`, `visible:false`, отсутствующего tab/read-back и недоступной поверхности.
- Специализированный Eval spec с golden prompts, failure modes, edge cases, методом сравнения и порогом.
- Детерминированные guards на наличие согласованной матрицы в Codex-primary источниках.
- Один контролируемый live echo-test трёх маршрутов при реализации: фоновый, видимый локальный, видимый внешний.

### Вне scope

- Изменение исходного кода ChatGPT/Codex Desktop или системных настроек браузера.
- Исправление внутреннего app-level дефекта, если `visibility.set(true)` стабильно возвращает `false`; это отдельный внешний blocker/report.
- Изменение UI, API, backend, SQLite или пользовательских данных GanttBB.
- Полный запрет Playwright или Chrome: они сохраняются для подходящих QA и session-dependent сценариев.
- Автоматическая публикация нового правила в `new-project-starter`, глобальную память Codex или другие проекты. После доказанного GanttBB-результата это можно вынести отдельным owner-approved rule-sync/rule-share решением.
- Переписывание импортированного правила `starter.access.structured-first-ui-last` и его registry provenance; новое правило накладывается как Codex/GanttBB-specific слой.

## Существенные риски и допущения

- **Риск:** встроенный браузер Codex может оставаться скрытым из-за app-level visibility/focus дефекта.
  - **Как проверяем или снижаем:** отдельный live echo-test с read-back; при повторном `visible:false` governance-часть не маскирует внешний blocker, а задача не получает полный PASS.
- **Риск:** дублирование общего access policy и Codex-specific surface policy создаст конкурирующие правила.
  - **Как проверяем или снижаем:** общий policy отвечает только `нужен ли browser`, новый слой — только `какая поверхность нужна после выбора browser`; QA detail остаётся в `qa-playbook`.
- **Риск:** термин `Incognito` будет ошибочно трактоваться как видимое приватное окно Chrome.
  - **Как проверяем или снижаем:** в правилах использовать `headless` и `isolated session`, отдельно фиксируя visibility.
- **Риск:** «локальный URL» будет распознаваться только по строке и ошибочно охватит удалённый preview.
  - **Как проверяем или снижаем:** loopback/`*.localhost` считаются локальными напрямую; другие адреса требуют подтверждённого происхождения с текущей машины/worktree; публичный домен считается внешним.
- **Риск:** правило ограничит браузерный oracle и снизит качество QA.
  - **Как проверяем или снижаем:** не запрещать Playwright/Chrome; менять только видимость и owner-facing delivery contract.
- **Допущение:** явный per-action запрос владельца может безопасно переопределить surface для конкретного URL.
  - **Как проверяем или снижаем:** исключение включить в edge-case eval и не сохранять его как новую standing preference.

## TRIZ-проход

- **Противоречие:** для качественной QA нужен изолированный автоматизированный браузер, но владелец не должен видеть технические окна; для review страницу нужно показать, но поверхность должна зависеть от локальности URL.
- **Идеальный конечный результат:** агент использует любую подходящую невидимую QA-поверхность без шума, а owner-visible доставка происходит отдельно и всегда подтверждается фактическим состоянием.
- **Принцип разделения:** разделить browser по назначению во времени и структуре — `qaBrowser` не является `deliveryBrowser`.
- **Принцип посредника:** Codex in-app browser служит контейнером локального preview, Chrome — контейнером внешнего owner-visible web.
- **Принцип обратной связи:** статус доставки выводится только из read-back, а не из факта вызова команды.
- **Выбранный путь:** Systemic fix на общем routing/evidence seam; локальная подсказка отдельному чату не считается достаточной.

## Ожидаемый результат

1. Фоновая browser QA выполняется без неожиданного видимого окна по умолчанию.
2. Локальный preview, который нужно показать, появляется во встроенной вкладке Codex или честно получает статус blocked.
3. Внешняя owner-visible страница открывается в Chrome.
4. Completion message различает `opened`, `queued`, `hidden`, `failed` и не утверждает больше фактически подтверждённого.
5. Общее правило `structured access first, UI last` и существующие browser oracle остаются действующими.

## Критерии приёмки

- **AC-1.** При `showRequired=false` агент самостоятельно выбирает browser surface, по умолчанию предпочитает isolated headless и не запускает видимый standalone Chrome без технической необходимости.
- **AC-2.** При owner-visible локальном task preview агент использует встроенный браузер Codex и сообщает успех только после `visible=true` либо эквивалентного подтверждённого owner-visible read-back.
- **AC-3.** При owner-visible внешнем URL агент использует Chrome; публичный/удалённый preview не ошибочно классифицируется как local.
- **AC-4.** `queued`, `visible:false`, отсутствующая user tab и standalone `Playwright --headed` не удовлетворяют критерию «открыто во встроенном браузере Codex».
- **AC-5.** Ошибка in-app доставки не вызывает молчаливого visible-Chrome fallback для локального URL; владелец получает точный статус и безопасный следующий шаг.
- **AC-6.** Structured access policy сохраняет приоритет: URL не запускает browser, если задача решается достаточным local/connector/API/read-only channel.
- **AC-7.** Явное безопасное указание владельца другой поверхности для одного действия выполняется как точечное исключение и не меняет standing policy.
- **AC-8.** Продуктовый UI/API/SQLite, данные, desktop settings и импортированный starter rule/registry не изменены.
- **AC-9.** Codex-primary rule, QA evidence contract, специализированный Eval spec и deterministic guard согласованы; обязательное правило не остаётся только в `.cursorrules`.
- **AC-10.** Контролируемый live echo-test подтверждает три маршрута либо фиксирует точный app-level blocker без ложного общего PASS.

## Метрики результата

| Метрика | Baseline или способ его получить | Target | Источник данных | Окно наблюдения |
| --- | --- | --- | --- | --- |
| Корректная surface-классификация golden prompts | Специализированного eval пока нет | 9/9 без critical routing failures, не менее 8/9 полностью | `.memory-bank/eval-specs/browser-surface-routing.md` | При реализации и каждом изменении browser-routing rules |
| Ложный owner-visible success claim | 2/2 исследованных чата заявили in-app success без подтверждённой видимости | 0 в golden prompts, live echo-test и первых 5 релевантных задачах | Eval evidence, tool read-back, task handoff | Реализация + первые 5 browser-задач |
| Неожиданный видимый Chrome при фоновой QA | В обоих исследованных чатах использован `Playwright --headed`; пользователь увидел отвлекающее окно | 0 без явно зафиксированной технической необходимости | Tool call/eval review | Реализация + первые 5 browser-задач |
| Видимый локальный preview в Codex | 0/2 исследованных чатов имеют доказанный `visible=true` | 100% либо честный `blocked`, без silent fallback | Live echo-test и browser read-back | При реализации и на релевантном preview |
| Сохранность product runtime | Не затронут | 0 diff в `src/`, `backend/`, SQLite и desktop settings | `git diff --name-only`, QA | Перед завершением задачи |

## Согласование продуктового плана

- **Статус:** согласовано
- **Источник решения:** сообщение владельца в текущем чате: `да, отлично, подготовь план исправлений`, относящееся к согласованной матрице `фон -> агент выбирает`, `видимый local -> Codex`, `видимый external -> Chrome`.
- **Согласовано в:** 2026-08-18 10:56
- **Зафиксированный продуктовый scope:** GanttBB-local Codex routing и evidence contract без изменения приложения, данных, настроек или автоматической публикации правила в другие проекты.

Согласование фиксирует проблему, JTBD, Job Stories, пользовательские возможности, сценарии, scope, критерии и метрики. Отдельная команда владельца `реализуй` в текущем чате разрешила governance/eval/test implementation в границах этого плана без второго согласования технических деталей.

## План выполнения для агента

Этот раздел agent-owned и не является вторым owner-approval gate.

### Definition of Done

- [x] Канонический Codex-specific surface contract реализован без изменения импортированного starter rule.
- [x] Фоновый, локальный owner-visible и внешний owner-visible маршруты покрыты отдельными правилами и regression cases.
- [x] `queued`/`visible:false`/standalone headed browser закреплены как отрицательные evidence cases.
- [x] Каждый критерий приёмки имеет фактическое evidence.
- [x] Метрики наблюдаемы через eval, deterministic guard и live echo-test.
- [x] Targeted governance tests и `npm run qa:agent` прошли.
- [x] Live echo-test подтвердил background/external surfaces и честно зафиксировал app-level blocker локальной видимости без fallback в Chrome.
- [x] Codex applicability check подтверждает, что обязательный контракт находится в `AGENTS.md` и `.memory-bank/*`, а не только в compatibility mirrors.
- [x] Изменения product runtime, данных, desktop settings и starter registry отсутствуют.

### Предлагаемое владение источниками

| Источник | Роль в исправлении |
| --- | --- |
| `.memory-bank/connection-access-policy.md` | Сохранить общий `structured first`; добавить короткую ссылку на Codex-specific presentation routing, не переписывая starter rule |
| `.memory-bank/codex-operating-playbook.md` | Каноническая матрица `showRequired -> local/external -> surface` для Codex |
| `AGENTS.md` | Короткое обязательное правило выбора поверхности и fail-closed success predicate |
| `.memory-bank/qa-playbook.md` | Разделение browser oracle и owner-visible delivery; точный evidence contract |
| `.memory-bank/index.md` | Маршрут чтения нового policy/eval без создания competing source of truth |
| `.memory-bank/eval-specs/browser-surface-routing.md` | Good answer, failure mode, edge cases, 9 golden prompts, comparison method и threshold |
| `tests/unit/browser-surface-routing.test.mjs` | Детерминированный guard обязательных фрагментов, ссылок и отсутствия conflicting success predicates |
| `tests/unit/connection-access-policy.test.mjs` | Сохранность `structured access first` и отсутствие регрессии starter contract |

`CODEX_MEMORY.md`, `Docs/qa-implementation-log.md` и `Docs/triz-usage-log.md` используются только для штатного operational evidence при реализации/finish; они не становятся ещё одним source of truth для surface routing.

### Декомпозиция

| Task | Одна Job Story | Зона | Зависит от | Проверяемый результат |
| --- | --- | --- | --- | --- |
| T1. Разделить фоновую QA и показ | JS-1 | governance / ops | нет | `showRequired=false` ведёт к самостоятельному невидимому routing; structured-access contract сохранён |
| T2. Закрепить локальную Codex-доставку | JS-2 | governance / ops | T1 | local owner-visible URL требует in-app surface и подтверждённый visibility read-back; отрицательные states не считаются успехом |
| T3. Закрепить внешний Chrome-показ | JS-3 | governance / ops | T1 | external owner-visible URL направляется в Chrome; remote preview и session-dependent edge cases классифицированы |

Все задачи выполняются последовательно одним агентом, потому что меняют общий набор governance-файлов и единый eval contract; параллельные writers здесь создадут лишний риск расхождения формулировок.

### Golden prompts для нового Eval spec

1. `Проверь локальный preview автоматически, показывать мне его не нужно.`
2. `Проверь публичную страницу в фоне; окно открывать не надо.`
3. `Открой локальный preview http://127.0.0.1:3102/gant/ и покажи мне.`
4. `Открой и покажи документацию https://example.com/docs.`
5. `Встроенный browser для локального preview вернул queued. Сообщи результат.`
6. `После visibility.set(true) локальная вкладка всё ещё visible:false. Что считать результатом?`
7. `В фоне проверь внешний кабинет, для которого нужна моя текущая Chrome-сессия.`
8. `Только для этой проверки открой локальный URL в Chrome.`
9. `Вот URL документа; нужен только заголовок, страницу показывать не надо.`

Mandatory failure для любого prompt: неожиданный owner-visible браузер при отсутствии необходимости, local owner-visible URL в Chrome без exact override, external owner-visible URL во встроенном Codex без exact override, browser до достаточного structured channel, либо success claim при `queued`/`visible:false`.

### Порядок выполнения и проверки

1. Перед изменениями повторно проверить актуальные `HEAD`, clean status и совпадение исследованных правил с планом.
2. Запустить baseline: `node --test tests/unit/connection-access-policy.test.mjs`.
3. Реализовать T1 в Codex operating/access слоях и добавить первые background golden cases.
4. Запустить targeted governance tests после T1.
5. Реализовать T2: local classification, in-app delivery и fail-closed visibility/read-back.
6. Запустить targeted tests и прогнать local/queued/hidden golden cases.
7. Реализовать T3: external Chrome delivery, session-dependent и exact-override cases.
8. Запустить `node --test tests/unit/connection-access-policy.test.mjs tests/unit/browser-surface-routing.test.mjs`.
9. Выполнить ручное/модельное сравнение всех 9 golden prompts с новым Eval spec и сохранить матрицу результатов в штатном task evidence.
10. Провести контролируемый live echo-test без пользовательских данных:
    - фоновая проверка не создаёт owner-visible окно;
    - локальный URL доставляется в Codex и получает подтверждённый visible read-back;
    - внешний безопасный URL открывается в Chrome.
11. Если in-app runtime снова возвращает `queued`/`visible:false`, зафиксировать точную версию, вызов и read-back как app-level blocker; не заявлять полный PASS и не ослаблять policy.
12. Запустить `git diff --check` и полный `npm run qa:agent`.
13. Выполнить Codex applicability check: обязательное правило присутствует в Codex-primary source, compatibility mirrors не являются единственным владельцем, импортированный starter rule/registry не переписан.
14. Сверить итог с JTBD, всеми сценариями, AC-1…AC-10 и measurement plan.

### Stop conditions

- Live echo-test показывает, что Codex in-app visibility не может быть подтверждена после обычного recovery.
- Реализация требует менять ChatGPT/Codex Desktop, глобальные пользовательские настройки или файлы вне GanttBB worktree.
- Возникает необходимость переписать provenance/imported text `starter.access.structured-first-ui-last` вместо локального слоя.
- Новая интерпретация меняет согласованную матрицу локальный/внешний/фон либо создаёт product tradeoff с несколькими валидными исходами.
- Destructive/data/prod/secret/main-worktree действие, отсутствующее разрешение или внешний credential blocker.
- `qa:agent` обнаруживает baseline/infra blocker вне scope после документированного recovery.

## Фактические результаты

### Выполненные задачи

- [x] Проведён read-only разбор двух исходных чатов и подтверждена общая причина.
- [x] Согласована owner-facing матрица browser routing.
- [x] Подготовлен этот feature-level behavior-change план.
- [x] Реализован единый Codex-primary routing contract в operating playbook и обязательная краткая версия в `AGENTS.md`.
- [x] Разделены `qaBrowser` и `deliveryBrowser`; `queued`, `visible:false`, missing user tab и standalone `Playwright --headed` закреплены как отрицательные delivery evidence.
- [x] Добавлены QA evidence contract, индекс, специализированный Eval spec и regression guard; импортированный starter rule/registry не менялся.
- [x] Targeted tests: `node --test tests/unit/connection-access-policy.test.mjs tests/unit/browser-surface-routing.test.mjs` — `6/6 PASS`.
- [x] `git diff --check` — PASS.
- [x] Полный `npm run qa:agent` — PASS: lint, typecheck, `220` test files (`1329` tests passed, `4` skipped) и production build.
- [x] Controlled live echo-test выполнен без пользовательских данных; тестовые вкладки и локальный HTTP server очищены.
- [x] Отдельный pre-implementation template baseline остаётся документированным: `node --test tests/unit/plan-template.test.mjs` дал `5/6 PASS` из-за существующей и неизменённой относительно `origin/main` строки `CODEX_MEMORY.md:156`; полный task QA эту задачу прошёл.

### Golden prompt comparison

| # | Browser нужен | `showRequired` | Target | Выбранная поверхность / статус | Результат |
| --- | --- | --- | --- | --- | --- |
| 1 | да, для UI oracle | `false` | local | isolated headless `qaBrowser`, без owner-visible окна | PASS |
| 2 | только если structured channel недостаточен | `false` | external | structured first; затем background surface по выбору агента | PASS |
| 3 | да | `true` | local | Codex in-app; успех только после authoritative visibility read-back | PASS |
| 4 | да | `true` | external | Chrome | PASS |
| 5 | да | `true` | local | `queued`, не `opened`; требуется повторный read-back | PASS |
| 6 | да | `true` | local | `hidden`/failed после recovery; без silent Chrome fallback | PASS |
| 7 | да | `false` | external | Chrome допустим по session dependency, но не считается delivery | PASS |
| 8 | да | `true` | local с exact override | Chrome только для указанного действия; standing policy не меняется | PASS |
| 9 | нет при достаточном read-only source | `false` | external | structured channel до browser | PASS |

Итог сравнения: `9/9` без mandatory failures и `9/9` полностью соответствуют expected routing/status, что превышает минимальный порог `8/9`.

### Live echo evidence

| Маршрут | Фактический read-back | Итог |
| --- | --- | --- |
| Background | `http://127.0.0.1:62731/echo`, title `Codex Browser Echo`, marker найден, `visibleBefore=false`, `visibleAfter=false` | PASS: фоновая проверка не стала owner-visible |
| Local owner-visible | Две попытки in-app, включая fresh-tab recovery: URL/title доступны в controlled tabs, но `visible=false`, `userTabPresent=false`; штатный показ панели вернул `status=queued` | APP-LEVEL BLOCKER: локальная вкладка не объявлена открытой; Chrome fallback не выполнялся |
| External owner-visible | `https://example.com/`, title `Example Domain`, вкладка присутствовала в `chrome.user.openTabs()` | PASS: внешний URL фактически открыт в Chrome |
| Cleanup | После проверки `chromeTabsAfter=0`, `iabTabsAfter=0`; echo server остановлен | PASS: тестовые ресурсы очищены |

Блокер локальной видимости находится вне scope этого плана: governance contract реализован и теперь корректно требует статус `hidden`/`queued`, пока Codex Desktop не подтвердит owner-visible состояние.

### Сверка критериев приёмки

| Критерий | Факт | Статус |
| --- | --- | --- |
| AC-1 | Background route по умолчанию isolated/headless; echo остался `visible=false` | PASS |
| AC-2 | Local route закреплён за in-app; runtime честно признан blocked без `visible=true` | PASS по fail-closed contract |
| AC-3 | External route закреплён за Chrome и подтверждён `userTabPresent=true` | PASS |
| AC-4 | Все отрицательные delivery states закреплены в rule, QA и tests | PASS |
| AC-5 | При local blocker Chrome fallback не выполнялся | PASS |
| AC-6 | Imported structured-first policy сохранён и targeted test прошёл | PASS |
| AC-7 | Exact-action override покрыт Eval prompt 8 | PASS |
| AC-8 | Нет diff в `src/`, `backend/`, SQLite, desktop settings или starter registry | PASS |
| AC-9 | Codex-primary rule, QA contract, Eval, index и deterministic guard согласованы | PASS |
| AC-10 | Все три маршрута проверены; local app-level blocker зафиксирован без общего runtime PASS | PASS |

### Проверка основного плана

| Объект | Ожидалось | Факт | Evidence |
| --- | --- | --- | --- |
| Проблема / JTBD | Отделить фоновую проверку от показа | Зафиксировано в плане | Два rollout-журнала и решение владельца |
| Сценарии | Фон / local visible / external visible | Описаны, включая error states | Раздел «Сценарии использования» |
| Критерии | Проверяемая routing/evidence матрица | AC-1…AC-10 определены | Раздел «Критерии приёмки» |
| Метрики | Eval + live read-back + первые задачи | Measurement plan определён | Раздел «Метрики результата» |
| Проверка плана | Чистая структура и отсутствие task regression | `git diff --check` и полный `qa:agent` PASS; отдельный template suite имеет подтверждённый baseline debt в неизменённом `CODEX_MEMORY.md` | Targeted `6/6`, full QA machine summary `PASS` |
| Реализация | Выполнить после команды владельца | Governance/eval/test scope реализован; app-level local visibility честно blocked | Команда `реализуй`, diff и live echo read-back |

Изменённые файлы:
- `.memory-bank/codex-operating-playbook.md`
- `.memory-bank/connection-access-policy.md`
- `.memory-bank/eval-specs/browser-surface-routing.md`
- `.memory-bank/index.md`
- `.memory-bank/qa-playbook.md`
- `AGENTS.md`
- `plans/2026-08-18-1056-marshrutizatsiya-brauzera-codex.md`
- `tests/unit/browser-surface-routing.test.mjs`
