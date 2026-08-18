# Приоритет способов подключения и доступа

Этот policy задаёт переносимый порядок выбора доступа к внешним сервисам и локальным приложениям для starter-based проектов.

## Зачем нужен policy

- Снижать задержку, расход токенов и визуальный шум за счёт структурированных данных вместо DOM, скриншотов и ручной навигации.
- Использовать минимально необходимые права и уже одобренную авторизацию.
- Сохранять точную адресацию объекта, freshness и authoritative read-back.
- Не превращать полученный URL в неявную команду открыть Chrome.

## Термины

- `OAuth` — способ авторизации, а не отдельный протокол чтения данных.
- `MCP` / app connector — purpose-built структурированный адаптер к сервису; он может использовать OAuth и официальный API.
- `API` / SDK / CLI — прямой структурированный интерфейс сервиса.
- `browser` — работа через web UI, DOM и визуальное состояние страницы.
- `Computer Use` — управление нативным приложением или интерфейсом операционной системы.

Универсальный принцип: **structured access first, UI last**.

## Обязательное правило

При доступе к внешнему сервису агент сначала определяет service, resource, operation, freshness и authoritative read-back. Порядок по умолчанию: достаточный канонический local source -> purpose-built OAuth connector/MCP/app -> официальный API/SDK/CLI -> прямое read-only получение публичного ресурса -> browser -> Computer Use. URL сам по себе не является командой открыть browser или Chrome. Browser допустим только при доказанном structured-access gap, visual/UI oracle, необходимости существующей web-сессии или явном запросе владельца; Computer Use — только для native/OS UI. Product runtime использует project-native adapter над официальным API/OAuth; browser/Computer Use не могут быть скрытым production fallback. Service-specific contracts могут быть строже, а внешняя запись всегда сохраняет draft -> owner confirmation -> execute -> read-back.

## Порядок для интерактивной работы

| Приоритет | Способ | Когда использовать |
| --- | --- | --- |
| 0 | Канонический local source | Данные достаточны и подходят по требуемой свежести. Live/freshness-sensitive запрос требует актуальной проверки. |
| 1 | Purpose-built OAuth connector / MCP / app | Поддерживает точную операцию, нужный объект и structured read-back. |
| 2 | Официальный API / SDK / CLI | Connector отсутствует или недостаточен, либо project-native seam обязателен. Используются одобренные credentials и минимальные scopes. |
| 3 | Прямое read-only получение публичного ресурса | Авторизация и интерактивный UI не нужны. |
| 4 | Browser | Нужен visual/UI oracle, существующая web-сессия, явно запрошен browser или structured channel не даёт требуемую операцию/поле. |
| 5 | Computer Use | Нужен native/OS UI, недоступный предыдущими способами. |

Внутри browser-уровня изолированный/in-app browser подходит для публичной навигации и UI-проверки без пользовательской сессии. Chrome нужен только при зависимости от текущих вкладок, залогиненной Chrome-сессии, расширения или явного запроса владельца.

Codex-specific browser presentation routing применяется только после того, как этот policy подтвердил необходимость browser. Матрица фоновой работы, локального owner-visible preview и внешней owner-visible страницы принадлежит `.memory-bank/codex-operating-playbook.md`; она не меняет порядок structured-access каналов и не переписывает импортированный starter rule.

## Порядок для product runtime и scheduled flows

1. Существующий project-native adapter над официальным API/OAuth.
2. Официальный API/SDK/CLI за project seam после явного архитектурного решения и deterministic tests.
3. Purpose-built connector как runtime dependency только после явного project decision с auth, availability, failure и read-back contracts.

Browser и Computer Use не используются как скрытый production/scheduled fallback. Такой путь требует отдельного owner-approved design, наблюдаемого failure contract и применимых privacy/QA gates.

## Как выбирать способ

Перед обращением к источнику определить:

1. **Service и resource:** какой объект указан URL, id или контекстом.
2. **Operation:** read, search, export, write, visual QA или native UI control.
3. **Freshness:** достаточно ли локального evidence или нужен live source.
4. **Access:** какой уже одобренный structured channel поддерживает операцию с минимальными scopes.
5. **Read-back:** какой authoritative source подтвердит результат.

Перед browser/Computer Use нужен конкретный gap, например: `connector unavailable`, `required field is not exposed`, `visual layout is the acceptance oracle`, `existing browser session is required` или `native OS UI is required`. Причину нужно сообщить владельцу, если она требует новой авторизации, повышает риск или заметно меняет стоимость/время.

## Эффективность и контекст

- Запрашивать минимальные fields, ranges, pages и time windows.
- Предпочитать typed records, JSON и plain text снимкам DOM и изображениям.
- Не повторять fetch, если данные достаточны и не устарели.
- Не выгружать целый workspace, inbox, drive или history ради одного объекта.
- Использовать screenshots как visual evidence, а не основной способ извлечения structured data.

## Безопасность и проверка

- Переиспользовать уже одобренную OAuth-авторизацию; не запрашивать повторный login без необходимости.
- Не расширять scopes молча; OAuth consent и новые credentials являются owner-visible шагом.
- Tokens, cookies и credentials не выводить и не переносить в tracked files.
- Внешняя запись проходит `draft -> owner confirmation -> execute -> read-back`; выбор канала этот gate не обходит.
- Если authoritative read-back невозможен, сообщить `sent_unverified` / `changed_unverified`, gap, риск и безопасный следующий шаг.
- Service-specific contract может быть строже этого policy, но не должен без причины заменять доступный structured path browser/Computer Use.
