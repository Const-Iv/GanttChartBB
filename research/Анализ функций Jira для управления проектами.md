# **Экосистемный анализ платформы Jira: Архитектура, функциональная логика и пользовательский опыт (2025–2026)**

## **Аннотация**

В данном аналитическом отчете представлено исчерпывающее исследование платформы Jira (Atlassian) как инструмента управления проектами и бизнес-процессами. Документ синтезирует данные из официальной технической документации и реальный пользовательский опыт, собранный на основе тысяч отзывов с профильных платформ (G2, Capterra, Reddit). Цель исследования — деконструировать механику работы сервиса, выявить скрытые архитектурные особенности, проанализировать сценарии автоматизации и сравнить Jira с ключевыми конкурентами (Linear, ServiceNow, ClickUp) для формирования стратегии выбора инструментария.

## ---

**1\. Введение: Эволюция философии Atlassian**

Jira, запущенная в 2002 году как утилитарный инструмент для отслеживания программных ошибок (bug tracker), к 2026 году трансформировалась в глобальную экосистему управления работой (Work Management Platform). Философия продукта претерпела фундаментальный сдвиг: от обслуживания исключительно технических команд к концепции «подключенного предприятия» (Connected Enterprise), где в едином цифровом пространстве сосуществуют разработчики, маркетологи, HR-специалисты и службы поддержки.1

Однако этот рост функциональности породил уникальный парадокс. С одной стороны, Jira является отраслевым стандартом, обеспечивающим беспрецедентную гибкость конфигурации, недоступную конкурентам. С другой стороны, сложность администрирования и проблемы с производительностью интерфейса сделали её объектом критики в профессиональных сообществах, породив феномен «ненависти к Jira» при невозможности отказаться от неё.2 Понимание этого дуализма является ключом к эффективному внедрению системы: Jira — это не коробочный продукт, который «просто работает», а мощный конструктор, требующий инженерного подхода к настройке.

## ---

**2\. Глубинная архитектура данных и логика работы**

Многие проблемы эксплуатации Jira проистекают из непонимания её объектной модели. В отличие от более простых инструментов (Trello, Asana), Jira построена на реляционной базе данных с жесткой схемой наследования настроек.

### **2.1. Иерархия задач (Issue Hierarchy) и Типология**

Базовым атомом системы является «Задача» (Issue). Однако её поведение и место в системе строго регламентированы иерархией. В стандартной конфигурации существуют три уровня, но в редакциях Premium они расширяются.4

| Уровень иерархии | Тип сущности | Назначение и логика работы |
| :---- | :---- | :---- |
| **Уровень 0 (Sub-task)** | Подзадача | Техническая декомпозиция работы. Жестко привязана к родительской задаче. **Ограничение:** Не может существовать автономно, наследует схему безопасности родителя. Не может иметь собственных эпиков. |
| **Уровень 1 (Standard)** | Story, Bug, Task | Основная единица ценности. Проходит через статусы рабочего процесса (Workflow). Является носителем оценки трудозатрат (Story Points) в Scrum. |
| **Уровень 2 (Epic)** | Epic | Контейнер для группировки задач. Эпик имеет начало и конец, представляя собой крупный функциональный блок. **Нюанс:** Эпики могут пересекать границы спринтов, но в классических проектах ограничены рамками одного проекта. |
| **Уровень 3+ (Advanced)** | Initiative, Legend | Доступны через Advanced Roadmaps (Plans). Позволяют объединять Эпики из *разных* проектов для стратегического планирования портфеля. |

**Аналитический инсайт:** Распространенной ошибкой является попытка использовать Эпики как долгоживущие сущности (например, создавая эпик «Технический долг»). Это нарушает логику отчетности, так как эпик предполагается завершаемым. Для постоянных категорий работ архитектурно верно использовать Компоненты (Components) или Пользовательские поля (Custom Fields), так как они не имеют жизненного цикла.6

### **2.2. Система Схем (Schemes Architecture)**

«Схемы» — это архитектурный слой, который отличает Jira от конкурентов типа Linear или ClickUp. Это механизм переиспользования настроек.

1. **Workflow Scheme:** Позволяет назначить разные рабочие процессы для разных типов задач внутри одного проекта (например, Баги проходят через процесс с QA-тестированием, а Задачи — через упрощенный процесс).  
2. **Permission Scheme:** Определяет матрицу доступа. Права могут выдаваться не только конкретным пользователям, но и ролям проекта (Project Roles), группам или даже динамически — например, «Current Assignee» (текущий исполнитель).  
3. **Field Configuration Scheme:** Управляет поведением полей (обязательность, видимость) для разных типов задач.

**Сложность эксплуатации:** Изменение одной схемы (например, добавление статуса в Workflow) автоматически транслируется на все проекты, использующие эту схему. Это обеспечивает стандартизацию в крупных корпорациях, но создает риски: неосторожное изменение администратора может сломать процессы в десятках команд одновременно.7

### **2.3. Проекты: Team-managed против Company-managed**

В 2025 году дихотомия типов проектов остается одним из самых запутанных аспектов для пользователей. Atlassian ввела Team-managed проекты (ранее Next-gen), чтобы снизить порог входа и конкурировать с Trello, но это создало архитектурный раскол.8

**Team-managed проекты:**

* **Логика:** Полная изоляция конфигурации. Настройки (поля, статусы) живут внутри проекта.  
* **Преимущества:** Команда может менять процесс на лету без привлечения глобального администратора Jira.  
* **Риски (Data Silos):** Если команда А создаст поле «Срок сдачи», а команда Б — поле «Дедлайн», то построить единый отчет по срокам на уровне компании станет невозможно. Данные фрагментируются.

**Company-managed проекты:**

* **Логика:** Централизация через Схемы.  
* **Преимущества:** Единая структура данных, переиспользуемые конфигурации, возможность сложной отчетности.  
* **Риски:** Бюрократия. Любое изменение требует заявки в IT-отдел администраторам Jira.

**Рекомендация по выбору:** Для стартапов и изолированных команд (например, маркетинга) подходят Team-managed проекты. Для масштабируемой разработки, где требуется кросс-командное взаимодействие и единая отчетность, безальтернативны Company-managed проекты.10

## ---

**3\. Двигатель процессов: Workflow Engine**

Рабочий процесс (Workflow) в Jira — это конечный автомат, управляющий жизненным циклом задачи. Его возможности выходят далеко за рамки простого перетаскивания карточек по колонкам. Глубокий анализ функциональности переходов (Transitions) раскрывает истинную мощь системы.

Каждый переход в Workflow состоит из трех программируемых слоев, исполняемых последовательно:

### **3.1. Условия (Conditions)**

Условия определяют видимость перехода. Если условие не выполнено, пользователь даже не увидит кнопку перехода в интерфейсе.11

* *Сценарий:* Кнопка «Утвердить бюджет» видна только пользователям из группы «Finance Managers».  
* *Сценарий:* Нельзя перевести задачу в «In Progress», если она не назначена на пользователя (Assignee is not empty).

### **3.2. Валидаторы (Validators)**

Валидаторы проверяют корректность данных *в момент* нажатия кнопки перехода. Если проверка не проходит, транзакция отменяется, и пользователь видит сообщение об ошибке.

* *Сценарий обязательных полей:* При переводе задачи в статус «Resolved» система требует заполнения поля «Fix Version».  
* *Сценарий разделения обязанностей:* Валидатор может запретить пользователю переводить задачу в «Done», если этот же пользователь был автором кода (защита от само-утверждения).12  
* *Сценарий ScriptRunner:* С помощью Groovy-скриптов можно реализовать сложную логику, например: «Запретить закрытие Эпика, если сумма Story Points во всех дочерних задачах не равна нулю».13

### **3.3. Пост-функции (Post-functions)**

Автоматические действия, выполняемые системой после успешного перехода. Это основной механизм поддержания целостности данных.

* *Очистка данных:* При возврате задачи из «Done» в «To Do» (Reopen) пост-функция должна автоматически очищать поле «Resolution», иначе отчеты будут считать задачу решенной.14  
* *Интеграции:* Отправка вебхука во внешнюю систему (например, деплой на сервер) при переходе в статус «Deploy».  
* *Наследование:* Копирование значений полей из родительской задачи в подзадачу при создании.15

## ---

**4\. Автоматизация: No-Code и Advanced Scripting**

В современной Jira (Cloud) автоматизация реализована через встроенный движок **Automation for Jira**, который заменил старые плагины. Он работает по принципу конструктора «Триггер — Условие — Действие» и поддерживает ветвление логики.

### **4.1. Логика Smart Values и JSON**

Для реализации сложных сценариев используется синтаксис Smart Values (шаблонизация на основе Mustache). Это позволяет обращаться к данным динамически.

**Пример сложного сценария синхронизации (Parent-Child):**

Задача: При изменении поля «Приоритет инициативы» в родительской задаче, обновить это поле во всех дочерних задачах.

* *Триггер:* Field Value Changed (Initiative Priority).  
* *Ветвление (Branch):* For JQL parent \= {{triggerIssue.key}}.  
* *Действие:* Edit Issue. Поле Priority устанавливается в {{triggerIssue.fields.Initiative Priority}}.

Для интеграций с внешними системами (например, Slack или CRM) используется редактирование через JSON. Это позволяет передавать сложные структуры данных, которые недоступны в стандартном UI.16

JSON

{  
  "fields": {  
    "description": "Copied from parent: {{issue.parent.fields.description}}",  
    "customfield\_10012": "{{issue.properties.externalId}}"  
  }  
}

### **4.2. Ограничения и лимиты (Execution Limits)**

Это критический аспект при выборе тарифного плана. Анализ документации 18 показывает существенную разницу:

* **Free Plan:** 100 выполнений в месяц. Подходит только для личного использования.  
* **Standard Plan:** 1700 выполнений в месяц на *весь инстанс*. Для компании из 50 человек это катастрофически мало. Одно правило, срабатывающее на каждый комментарий, может исчерпать лимит за неделю.  
* **Premium Plan:** 1000 выполнений *на пользователя* в месяц. Фактически безлимит для большинства сценариев.

**Инсайт:** Именно лимиты автоматизации часто вынуждают компании переходить на план Premium, даже если другие функции им не нужны. Это скрытая стоимость владения (Hidden Cost).20

## ---

**5\. Jira Service Management (JSM): Специфика ITSM**

JSM — это надстройка над платформой Jira, оптимизированная для работы с внешними или внутренними клиентами. Ключевое архитектурное отличие JSM от Jira Software — разделение представления задачи.21

### **5.1. Request Type vs. Issue Type**

В JSM существует концепция «двуликого» тикета:

* **Request Type (Тип запроса):** То, что видит клиент на портале. Например, «Мне нужен новый ноутбук». Это формулировка на языке пользователя.  
* **Issue Type (Тип задачи):** То, во что превращается запрос внутри системы для агента. Например, «Закупка оборудования». **Логика:** Один Issue Type может обслуживать множество Request Types. Это позволяет агентам работать с унифицированным процессом, предоставляя клиентам разнообразное меню услуг.23

### **5.2. Управление уровнем сервиса (SLA)**

Движок SLA в JSM позволяет запускать таймеры обратного отсчета.

* *Механика:* Таймер запускается по условию (например, «Создан тикет с приоритетом Blocker») и останавливается по другому условию («Статус переведен в Waiting for Customer»).  
* *Автоматизация:* При приближении нарушения SLA (breach) система может автоматически эскалировать задачу, отправляя уведомление в Slack руководителю поддержки.24

### **5.3. Сравнение с ServiceNow**

На рынке ITSM решений для среднего и крупного бизнеса JSM конкурирует с ServiceNow.

* **JSM:** Выигрывает за счет скорости внедрения (недели) и интеграции с разработкой. Идеально для компаний, исповедующих DevOps («You build it, you run it»).  
* **ServiceNow:** Доминирует в сверхкрупных энтерпрайзах благодаря мощнейшей базе конфигурационных единиц (CMDB) и покрытию процессов за пределами IT. Однако стоимость и сроки внедрения (месяцы/годы) делают его избыточным для компаний до 5000 сотрудников.25

## ---

**6\. Отчетность и Аналитика**

Отчетность — традиционно слабая сторона нативной Jira при работе с кросс-проектными данными.

### **6.1. Нативные ограничения**

Встроенные отчеты (Velocity, Burndown, Control Chart) отлично работают *внутри* одного проекта и одной доски. Однако попытка построить сводный отчет по производительности пяти разных команд, работающих в разных проектах, сталкивается с архитектурными барьерами. Нативные дашборды не умеют агрегировать историю изменений статусов из разных источников корректно.27

### **6.2. Решения Marketplace**

Для профессиональной аналитики использование плагинов практически неизбежно:

* **EazyBI:** Стандарт де\-факто для сложной аналитики. Это полноценный BI-инструмент, встроенный в Jira. Он выгружает данные в свой OLAP-куб, позволяя строить многомерные отчеты. *Пример:* «Среднее время нахождения бага в статусе In Progress в разрезе каждого разработчика за последние 6 месяцев». Нативная Jira этого не покажет.28  
* **Custom Charts for Jira:** Фокусируется на визуализации и простоте (No-Code). Позволяет создавать красивые отчеты для руководства, объединяя данные из разных проектов простым drag-and-drop.30

## ---

**7\. Пользовательский опыт и Сравнительный анализ**

Анализ отзывов 2024–2025 годов выявляет четкую поляризацию мнений.

### **7.1. «Болевые точки» пользователей (Pain Points)**

1. **Производительность:** Это жалоба №1 на Reddit и G2. Пользователи называют Jira Cloud «раздутой» (bloated). Загрузка тяжелых страниц с множеством полей и скриптов может занимать секунды, что нарушает поток работы (flow) разработчиков.2  
2. **UX Сложность:** «Налог на инструмент» (Tool Tax). Пользователи жалуются, что тратят больше времени на обслуживание тикетов (заполнение обязательных полей, переключение статусов), чем на саму работу. Это часто следствие плохой настройки администраторами, создающими избыточно сложные workflow.31  
3. **Поиск:** JQL (Jira Query Language) мощен, но сложен для обычных пользователей. Базовый поиск часто работает неинтуитивно.

### **7.2. Конкурентный ландшафт**

| Характеристика | Jira Software | Linear | ClickUp |
| :---- | :---- | :---- | :---- |
| **Целевая аудитория** | От стартапов до Global 2000\. Универсальна. | Продуктовые команды, стартапы, скейлапы. | Маркетинговые агентства, малый бизнес. |
| **Скорость UI** | Низкая/Средняя | **Очень высокая** (ключевое преимущество) | Средняя, проблемы с рендерингом при больших объемах. |
| **Философия** | Максимальная гибкость конфигурации. | "Opinionated" (навязанный, но оптимизированный процесс). | "Все в одном приложении" (Docs, Whiteboards, Tasks). |
| **Отчетность** | Базовая слабая, мощная через плагины. | Встроенная, быстрая, но базовая. | Визуально привлекательная, но поверхностная. |
| **Вердикт пользователей** | "Необходимое зло" для масштабирования и сложных процессов. | "Глоток свежего воздуха" для разработчиков, уставших от Jira. | "Lipstick on a pig" — красиво, но не хватает глубины для сложной инженерии.32 |

**Инсайт:** Миграция с Jira на Linear — тренд среди технологических стартапов, ценящих скорость. Однако при росте компании (более 100 инженеров) многие сталкиваются с нехваткой гибкости Linear в правах доступа и кастомных полях, что иногда приводит к возврату на Jira.33

## ---

**8\. Лицензирование и Стоимость владения (TCO)**

Выбор тарифа — стратегическое решение.

| План | Особенности и ограничения | Скрытые расходы |
| :---- | :---- | :---- |
| **Standard** | До 50,000 пользователей, но **1700** запусков автоматизации/мес. | При активном использовании автоматизации придется докупать сторонние плагины или переходить на Premium. |
| **Premium** | **Advanced Roadmaps (Plans)**, Sandbox (песочница), Project Archiving, **1000** запусков автоматизации на пользователя. | Цена почти в 2 раза выше Standard. |
| **Enterprise** | Неограниченные инстансы, Atlassian Analytics, Data Residency. | Высокий порог входа (от 801 пользователя), годовая оплата. |

**Важно:** Реальная стоимость владения Jira часто включает 20-40% надбавки за плагины из Marketplace (Tempo для учета времени, ScriptRunner для скриптов, EazyBI для отчетов).34

## ---

**9\. Заключение и Стратегические рекомендации**

Jira в 2026 году остается безальтернативным «швейцарским ножом» для компаний, которым требуется управлять сложными, взаимосвязанными процессами. Её главная сила — не в красоте интерфейса, а в способности моделировать любую бизнес-логику и масштабироваться.

**Лучшие сценарии использования:**

1. **Для разработки ПО:** Jira Software \+ Bitbucket/GitHub \+ CI/CD интеграция. Используйте Company-managed проекты для стандартизации.  
2. **Для поддержки:** Jira Service Management. Разделите типы запросов клиента и типы задач агента. Активно используйте SLA и автоматизацию триажа.  
3. **Для бизнеса (Маркетинг/HR):** Jira Work Management. Используйте календарные виды и формы (Forms) для сбора заявок, чтобы избежать хаоса в почте.35

**Рекомендация по выбору:** Если ваша приоритетная цель — скорость интерфейса и удовольствие разработчиков в небольшой команде (\<50 чел), рассмотрите **Linear**. Если вам нужна единая платформа для управления всей организацией, соблюдения комплаенса и сложной кросс-командной отчетности — **Jira** (в редакции Premium) является оптимальным выбором, при условии инвестиций в квалифицированного администратора.

#### **Источники**

1. Welcome to the next era of Jira \- Work Life by Atlassian, дата последнего обращения: января 23, 2026, [https://www.atlassian.com/blog/announcements/the-next-era-of-jira](https://www.atlassian.com/blog/announcements/the-next-era-of-jira)  
2. What's everyone using for internal ticketing nowadays? Jira feels too heavy. : r/ITManagers \- Reddit, дата последнего обращения: января 23, 2026, [https://www.reddit.com/r/ITManagers/comments/1p3w8eb/whats\_everyone\_using\_for\_internal\_ticketing/](https://www.reddit.com/r/ITManagers/comments/1p3w8eb/whats_everyone_using_for_internal_ticketing/)  
3. Jira: Is it still helping teams... or just slowing them down? : r/dataengineering \- Reddit, дата последнего обращения: января 23, 2026, [https://www.reddit.com/r/dataengineering/comments/1ju81cr/jira\_is\_it\_still\_helping\_teams\_or\_just\_slowing/](https://www.reddit.com/r/dataengineering/comments/1ju81cr/jira_is_it_still_helping_teams_or_just_slowing/)  
4. Biggest difference between Free version and Standard or Premium for Jira Cloud, дата последнего обращения: января 23, 2026, [https://community.atlassian.com/forums/Jira-questions/Biggest-difference-between-Free-version-and-Standard-or-Premium/qaq-p/3124672](https://community.atlassian.com/forums/Jira-questions/Biggest-difference-between-Free-version-and-Standard-or-Premium/qaq-p/3124672)  
5. Master Planning with Jira Advanced Roadmaps \- Atlassian, дата последнего обращения: января 23, 2026, [https://www.atlassian.com/software/jira/guides/advanced-roadmaps/overview](https://www.atlassian.com/software/jira/guides/advanced-roadmaps/overview)  
6. Tips for marketing teams using Jira \- Reddit, дата последнего обращения: января 23, 2026, [https://www.reddit.com/r/jira/comments/1i7h57o/tips\_for\_marketing\_teams\_using\_jira/](https://www.reddit.com/r/jira/comments/1i7h57o/tips_for_marketing_teams_using_jira/)  
7. Configure workflow schemes | Atlassian Support, дата последнего обращения: января 23, 2026, [https://support.atlassian.com/jira-cloud-administration/docs/configure-workflow-schemes/](https://support.atlassian.com/jira-cloud-administration/docs/configure-workflow-schemes/)  
8. Team-Managed vs Company-Managed Jira Projects — Which One Should YOU Pick?, дата последнего обращения: января 23, 2026, [https://www.youtube.com/watch?v=fXqHKLey218](https://www.youtube.com/watch?v=fXqHKLey218)  
9. What are team-managed and company-managed spaces? | Jira Cloud \- Atlassian Support, дата последнего обращения: января 23, 2026, [https://support.atlassian.com/jira-software-cloud/docs/what-are-team-managed-and-company-managed-projects/](https://support.atlassian.com/jira-software-cloud/docs/what-are-team-managed-and-company-managed-projects/)  
10. Team Managed vs Company Managed Jira: Key Differences and Benefits | Graph AI, дата последнего обращения: января 23, 2026, [https://www.graphapp.ai/blog/team-managed-vs-company-managed-jira-key-differences-and-benefits](https://www.graphapp.ai/blog/team-managed-vs-company-managed-jira-key-differences-and-benefits)  
11. Advanced workflow configuration | Administering Jira applications Data Center 11.3, дата последнего обращения: января 23, 2026, [https://confluence.atlassian.com/adminjiraserver/advanced-workflow-configuration-938847443.html](https://confluence.atlassian.com/adminjiraserver/advanced-workflow-configuration-938847443.html)  
12. Configure advanced work item workflows \- Atlassian Support, дата последнего обращения: января 23, 2026, [https://support.atlassian.com/jira-cloud-administration/docs/configure-advanced-issue-workflows/](https://support.atlassian.com/jira-cloud-administration/docs/configure-advanced-issue-workflows/)  
13. Example scripts \- ScriptRunner, дата последнего обращения: января 23, 2026, [https://www.scriptrunnerhq.com/help/example-scripts](https://www.scriptrunnerhq.com/help/example-scripts)  
14. Introduction to Jira Workflows \- Atlassian, дата последнего обращения: января 23, 2026, [https://www.atlassian.com/software/jira/guides/workflows/overview](https://www.atlassian.com/software/jira/guides/workflows/overview)  
15. Workflow Functions Tutorial \- The Adaptavist Group Documentation, дата последнего обращения: января 23, 2026, [https://docs.adaptavist.com/sr4js/8.9.0/features/workflows/workflow-functions-tutorial](https://docs.adaptavist.com/sr4js/8.9.0/features/workflows/workflow-functions-tutorial)  
16. Use automation with Microsoft Teams | Automation for Jira Cloud and Data Center, дата последнего обращения: января 23, 2026, [https://confluence.atlassian.com/spaces/AUTOMATION/pages/993924683/Use+automation+with+Microsoft+Teams](https://confluence.atlassian.com/spaces/AUTOMATION/pages/993924683/Use+automation+with+Microsoft+Teams)  
17. Copy values between two custom fields with Jira Data Center automation rules, дата последнего обращения: января 23, 2026, [https://support.atlassian.com/automation/kb/automation-for-jira-different-ways-to-copy-the-value-of-a-field-into-another/](https://support.atlassian.com/automation/kb/automation-for-jira-different-ways-to-copy-the-value-of-a-field-into-another/)  
18. Understand the difference between Automation limits and usage in Jira Cloud, дата последнего обращения: января 23, 2026, [https://support.atlassian.com/automation/kb/difference-between-automation-service-limits-and-automation-usage-limits/](https://support.atlassian.com/automation/kb/difference-between-automation-service-limits-and-automation-usage-limits/)  
19. Jira Cloud Premium \- Atlassian, дата последнего обращения: января 23, 2026, [https://www.atlassian.com/software/jira/premium](https://www.atlassian.com/software/jira/premium)  
20. Jira Pricing Guide (2025): Plans, Costs & Hidden Fees \- Hiver, дата последнего обращения: января 23, 2026, [https://hiverhq.com/blog/jira-pricing](https://hiverhq.com/blog/jira-pricing)  
21. Waht is the difference between Jira and Jira Service Management \- Atlassian Community, дата последнего обращения: января 23, 2026, [https://community.atlassian.com/forums/Jira-questions/Waht-is-the-difference-between-Jira-and-Jira-Service-Management/qaq-p/3016112](https://community.atlassian.com/forums/Jira-questions/Waht-is-the-difference-between-Jira-and-Jira-Service-Management/qaq-p/3016112)  
22. Request Types vs. Issue Types: How We Simplified Our JSM Portal \- Atlassian Community, дата последнего обращения: января 23, 2026, [https://community.atlassian.com/forums/Jira-Service-Management-articles/Request-Types-vs-Issue-Types-How-We-Simplified-Our-JSM-Portal/ba-p/3094908](https://community.atlassian.com/forums/Jira-Service-Management-articles/Request-Types-vs-Issue-Types-How-We-Simplified-Our-JSM-Portal/ba-p/3094908)  
23. What is the difference between issue type and request type? \- Atlassian Community, дата последнего обращения: января 23, 2026, [https://community.atlassian.com/forums/Jira-Service-Management/What-is-the-difference-between-issue-type-and-request-type/qaq-p/1213451](https://community.atlassian.com/forums/Jira-Service-Management/What-is-the-difference-between-issue-type-and-request-type/qaq-p/1213451)  
24. Jira automation triggers \- Atlassian Documentation, дата последнего обращения: января 23, 2026, [https://confluence.atlassian.com/spaces/automation111/pages/1652460636/Jira+automation+triggers](https://confluence.atlassian.com/spaces/automation111/pages/1652460636/Jira+automation+triggers)  
25. Jira vs ServiceNow | Which ITSM Tool Performs Better? \- Empyra, дата последнего обращения: января 23, 2026, [https://www.empyra.com/blog/jira-vs-servicenow-which-itsm-tool-performs-better](https://www.empyra.com/blog/jira-vs-servicenow-which-itsm-tool-performs-better)  
26. Jira Service Management vs. ServiceNow Comparison | Atlassian, дата последнего обращения: января 23, 2026, [https://www.atlassian.com/software/jira/service-management/comparison/jira-service-management-vs-servicenow](https://www.atlassian.com/software/jira/service-management/comparison/jira-service-management-vs-servicenow)  
27. Struggling to Build Cross-Project Jira Reports with Calculations \- Atlassian Community, дата последнего обращения: января 23, 2026, [https://community.atlassian.com/forums/App-Central-articles/Struggling-to-Build-Cross-Project-Jira-Reports-with-Calculations/ba-p/3177437](https://community.atlassian.com/forums/App-Central-articles/Struggling-to-Build-Cross-Project-Jira-Reports-with-Calculations/ba-p/3177437)  
28. Choosing the Right Jira Reporting Tool: eazyBI vs. Power BI, дата последнего обращения: января 23, 2026, [https://eazybi.com/blog/choosing-the-right-jira-reporting-tool-eayzbi-vs-power-bi](https://eazybi.com/blog/choosing-the-right-jira-reporting-tool-eayzbi-vs-power-bi)  
29. App comparison: EazyBI versus Custom Charts for Jira & Confluence \- Tempo Software, дата последнего обращения: января 23, 2026, [https://www.tempo.io/blog/app-comparison-eazybi-custom-charts-for-jira](https://www.tempo.io/blog/app-comparison-eazybi-custom-charts-for-jira)  
30. The Ultimate Guide to Jira Reports: Native Metrics, Agile Data, and Custom Dashboards, дата последнего обращения: января 23, 2026, [https://community.atlassian.com/forums/App-Central-articles/The-Ultimate-Guide-to-Jira-Reports-Native-Metrics-Agile-Data-and/ba-p/3178023](https://community.atlassian.com/forums/App-Central-articles/The-Ultimate-Guide-to-Jira-Reports-Native-Metrics-Agile-Data-and/ba-p/3178023)  
31. Making JIRA Suck Less \- Earl C. Ruby III, дата последнего обращения: января 23, 2026, [https://earlruby.org/2025/01/making-jira-suck-less/](https://earlruby.org/2025/01/making-jira-suck-less/)  
32. Migrated from Jira to ClickUp: The Grass Wasn't Greener on the Other Side ➡️ \- Reddit, дата последнего обращения: января 23, 2026, [https://www.reddit.com/r/agile/comments/1fa12gc/migrated\_from\_jira\_to\_clickup\_the\_grass\_wasnt/](https://www.reddit.com/r/agile/comments/1fa12gc/migrated_from_jira_to_clickup_the_grass_wasnt/)  
33. Been using Linear for 6 months vs Jira \- here's my brutally honest take \- Reddit, дата последнего обращения: января 23, 2026, [https://www.reddit.com/r/ProductManagement/comments/1neyq6j/been\_using\_linear\_for\_6\_months\_vs\_jira\_heres\_my/](https://www.reddit.com/r/ProductManagement/comments/1neyq6j/been_using_linear_for_6_months_vs_jira_heres_my/)  
34. Top 5 Jira Plugins for Agile Teams in 2025 \- Liquitim Blog, дата последнего обращения: января 23, 2026, [https://liquitim.com/blog/top-5-jira-plugins-for-agile-teams](https://liquitim.com/blog/top-5-jira-plugins-for-agile-teams)  
35. A marketing workflow example: Jira for multi-team collaboration \- Atlassian, дата последнего обращения: января 23, 2026, [https://www.atlassian.com/blog/marketing-teams/marketing-workflow-example](https://www.atlassian.com/blog/marketing-teams/marketing-workflow-example)