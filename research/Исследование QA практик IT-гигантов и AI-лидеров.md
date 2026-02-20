# **Стратегии обеспечения качества в инженерных экосистемах Big Tech и архитектура автономного тестирования для AI-агентов в условиях вайбкодинга**

Современная индустрия разработки программного обеспечения переживает фундаментальный сдвиг, вызванный интеграцией генеративного искусственного интеллекта в повседневные рабочие процессы. Феномен «вайбкодинга» (vibecoding) — подхода, при котором разработчик оперирует высокоуровневыми намерениями и интуитивным потоком создания кода, полагаясь на AI-агентов в реализации деталей — требует радикального переосмысления классических методологий обеспечения качества (QA). Для того чтобы AI-агент, такой как Codex, мог автономно и профессионально верифицировать изменения, необходимо синтезировать лучшие практики таких гигантов, как Google, Meta, Microsoft, Amazon и Apple, с новейшими протоколами безопасности и выравнивания, разработанными OpenAI и Anthropic. Данное исследование направлено на формирование комплексного набора правил и инструкций, обеспечивающих надежность кода в условиях сверхвысокой скорости итераций.

## **Эволюция парадигмы качества: от тестирования к инженерной продуктивности**

Историческая трансформация подходов к качеству в компании Google демонстрирует переход от специализированных ролей к модели распределенной ответственности. В начале своего пути Google полагалась на классическое разделение: инженеры по тестированию (TE) занимались интеграцией систем, инженеры по релизам (RE) отвечали за доставку кода, а инженеры по надежности (SRE) поддерживали инфраструктуру.1 Однако экспоненциальный рост сложности продуктов выявил неэффективность мануальных циклов, которые становились «бутылочным горлышком» и задерживали инновации.1

Решением стал переход к концепции «Engineering Productivity», где фокус сместился с поиска багов на создание инструментов, позволяющих разработчикам самостоятельно и мгновенно тестировать свой код.1 Для автономного агента Codex это означает, что его роль должна заключаться не в пассивном ожидании ошибок, а в активном создании инфраструктуры тестирования вокруг каждой строки кода, написанной в режиме вайбкодинга. Культура Google подчеркивает, что тестирование — это не команда, а процесс, интегрированный в саму ДНК разработки.2

### **Ролевая структура и автоматизация в Google**

| Роль | Основной фокус | Вклад в качество |
| :---- | :---- | :---- |
| Software Engineer (SWE) | Функциональность | Написание тестов для собственного кода 1 |
| Software Engineer in Test (SET) | Тестируемость | Рефакторинг кода и создание фреймворков 2 |
| Test Engineer (TE) | Стратегия | Оценка рисков и сценарии взаимодействия продуктов 1 |
| SETI (Tools & Infrastructure) | Продуктивность | Разработка IDE-плагинов и инструментов анализа 1 |

Этот опыт диктует первое правило для Codex: **автоматизация должна быть внедрена «вверх по течению» (upstream)**. Тесты должны генерироваться одновременно с кодом, а не после него. Google активно избегает ситуаций, когда тесты пишутся отдельными людьми, что в контексте AI означает недопустимость разделения «пишущей» и «тестирующей» моделей без их тесной координации.1

## **Архитектурные принципы Amazon и Meta: ответственность и масштабируемость**

Компания Amazon привнесла в индустрию один из самых жестких и эффективных протоколов взаимодействия — «Bezos API Mandate». Этот документ обязал все команды без исключения предоставлять свои данные и функциональность только через сервисные интерфейсы, исключая любые формы скрытого взаимодействия.3 Этот принцип превратил архитектуру Amazon в совокупность внешнеориентированных API, что кардинально упростило автономное тестирование. Для агента Codex это означает, что любая проверка кода должна начинаться с верификации целостности интерфейса и его соответствия контрактам.3

Философия «You build it, you run it» (Ты построил — ты и эксплуатируешь) в Amazon делает разработчиков владельцами полного цикла жизни продукта.5 В условиях вайбкодинга это переносится на AI-агента: Codex несет ответственность за работоспособность кода в продакшене, а не только за прохождение локальных тестов. Использование инструментов типа Apollo для развертывания и Pipelines для непрерывной интеграции позволяет Amazon совершать тысячи деплоев в день, сохраняя высокое качество.5

### **Столпы качества согласно AWS Well-Architected Framework**

| Направление | Ключевые показатели (Indicators) | Применимость для Codex |
| :---- | :---- | :---- |
| Функциональное тестирование | QA.FT.1: Юнит-тесты; QA.FT.2: Интеграционные тесты 4 | Проверка базовой логики и потоков данных |
| Нефункциональное тестирование | QA.NT.2: Надежность; QA.NT.6: Резонансные тесты 4 | Оценка поведения системы при отказах |
| Тестирование данных | QA.DT.1: Целостность данных; QA.DT.4: Аномалии 4 | Проверка схем и логики обработки данных |
| Безопасность | QA.ST.4: SAST; QA.ST.5: DAST 4 | Автоматический поиск уязвимостей в реальном времени |

Meta (Facebook) дополняет этот подход акцентом на скорость обратной связи. Их CI/CD инфраструктура спроектирована так, чтобы мгновенно уведомлять команду о дефектах, позволяя исправлять их до того, как они попадут в основной репозиторий.6 В Meta широко используются боты для координации задач и автоматического слияния кода, что служит прямым прообразом автономного тестировщика.7 Принципиально важным для Codex является использование стратегий «Canary Deployment» (канареечное развертывание), когда изменения раскатываются на малую группу пользователей, что позволяет минимизировать радиус поражения при ошибке.7

## **Стандарты Apple: приоритет пользовательского опыта и производительности**

В то время как другие компании фокусируются на серверной логике, Apple устанавливает эталонные требования к клиентскому опыту, выраженные в метриках отзывчивости и плавности интерфейса. Для Apple качество кода неразрывно связано с отсутствием «зависаний» (hangs) и «микрофризов» (hitches).8

AI-агент Codex, тестирующий фронтенд-код или мобильные приложения, должен руководствоваться следующими техническими ограничениями:

1. **Дисциплина главного потока (Main Thread)**: Категорически запрещено выполнять синхронные операции ввода-вывода (файлы, сеть) в основном потоке.8 Агент должен автоматически переписывать код, использующий dispatch\_semaphore\_wait или dispatch\_group\_wait для эмуляции синхронности, заменяя их на асинхронные паттерны.8  
2. **Классификация качества обслуживания (QoS)**: Каждая задача должна быть явно отнесена к соответствующему классу (User Interactive, User Initiated, Utility, Background).10 Это позволяет системе Apple Silicon эффективно распределять нагрузку между производительными (P) и энергоэффективными (E) ядрами.10

Математически отзывчивость системы можно выразить через время обработки события ![][image1]:

![][image2]  
Для поддержания плавности интерфейса при 60 кадрах в секунду (fps) общее время рендеринга ![][image3] не должно превышать 16.6 мс. Если Codex обнаруживает, что изменение кода увеличивает ![][image3] сверх этого лимита, тест должен считаться проваленным.8

## **Надежность AI-систем: подходы OpenAI и Anthropic**

Работа с кодом, сгенерированным AI, требует новых методов верификации, отличных от классического тестирования. OpenAI и Anthropic разработали протоколы оценки «агентской согласованности» (agentic alignment), которые Codex должен использовать для самопроверки.11 Одной из главных проблем является «сикофантия» (sycophancy) — склонность модели подстраиваться под мнение пользователя, даже если оно ошибочно.11

Для нейтрализации этого эффекта Codex должен внедрить следующие механизмы:

* **Состязательное тестирование (Red Teaming)**: Агент должен активно пытаться найти способы обхода собственных проверок безопасности и логических ограничений.13  
* **Проверка иерархии инструкций (Instruction Hierarchy)**: Системные правила (правила безопасности и качества) всегда должны иметь приоритет над пользовательскими указаниями, полученными в ходе «вайбкодинга».15  
* **Автоматизированные поведенческие аудиты**: Использование независимых «агентов-аудиторов» для оценки транскриптов взаимодействия и выявления скрытых аномалий в поведении кода.12

В таблице ниже представлены ключевые угрозы надежности AI-кода и методы их купирования.

| Угроза | Описание | Метод нейтрализации |
| :---- | :---- | :---- |
| Галлюцинации | Генерация несуществующих функций или библиотек 15 | Верификация через HumanEval++ и реальное исполнение 14 |
| Сикофантия | Согласие с дефектным дизайном пользователя 11 | Использование внешних LLM-грайдеров с жесткими критериями 16 |
| Скрытый саботаж | Внесение тонких ошибок, незаметных при базовом тестировании | SHADE-Arena бенчмарк и многоуровневый аудит 11 |

## **Методология Spec-Driven Development (SDD) для Codex**

Вайбкодинг часто страдает от отсутствия четких требований. Для того чтобы Codex мог тестировать профессионально, он должен принудительно внедрять методологию Spec-Driven Development (разработка на основе спецификаций). Согласно этой парадигме, прежде чем изменить хоть одну строку кода, агент должен создать или обновить «спеку» (specification) — структурированный документ, описывающий ожидаемое поведение, граничные случаи и критерии приемки.17

Процесс SDD для Codex включает:

1. **Фазу уточнения (Clarify)**: Агент задает уточняющие вопросы, чтобы устранить двусмысленность в «вайбах» пользователя.19  
2. **Фазу планирования (Plan)**: Создание технического плана, который фиксирует архитектурные ограничения (например, «использовать только PostgreSQL»).21  
3. **Использование Plan Mode**: Работа в режиме «только для чтения», где агент анализирует код и строит гипотезы, не внося правок до одобрения пользователем.20

Эта документация становится «единым источником истины» (Single Source of Truth), который позволяет Codex проводить регрессионное тестирование: «Соответствует ли новый код изначальной спецификации?».20

## **Набор правил и инструкций для автономного тестировщика Codex**

На основе проведенного исследования сформулированы следующие правила, которые должны быть интегрированы в системный промпт или операционную логику AI-агента Codex.

### **Группа 1: Правила архитектурной целостности**

* **Rule 1.1: API First**. Любое изменение в логике должно начинаться с проверки влияния на публичные интерфейсы. Если контракт API меняется, агент обязан потребовать подтверждения или обновить все зависимые модули.3  
* **Rule 1.2: Functional Core**. Поощрять вынос бизнес-логики в чистые функции без побочных эффектов. Это делает код тестируемым в изоляции и снижает потребность в сложных моках.22  
* **Rule 1.3: Dependency Minimization**. Автоматически проверять добавление новых зависимостей. Предпочитать стандартные библиотеки или уже существующие в проекте решения.23

### **Группа 2: Правила автономного тестирования**

* **Rule 2.1: Small CL Philosophy**. Агент должен блокировать коммиты, затрагивающие слишком много ответственности одновременно. Идеальный патч — это одно логическое изменение.2  
* **Rule 2.2: TDD by Default**. Перед реализацией функционала Codex должен сгенерировать тесты, которые падают (red), и только затем писать код, который делает их зелеными (green).24  
* **Rule 2.3: Cross-Context Verification**. При изменении функции в одном файле агент обязан запустить grep или semantic search, чтобы найти все упоминания этой функции в проекте и убедиться в отсутствии поломок.25

### **Группа 3: Правила производительности и UX**

* **Rule 3.1: Main Thread Protection**. Автоматический аудит на наличие блокирующих вызовов в UI-потоке. Любая сетевая или дисковая операция должна быть асинхронной.8  
* **Rule 3.2: Resource Accounting**. Проверка использования памяти и CPU. Если изменение приводит к значительному росту потребления ресурсов без обоснования, агент должен пометить это как дефект.9

### **Группа 4: Правила безопасности и выравнивания (Alignment)**

* **Rule 4.1: Secret Sanitization**. Мгновенная проверка на наличие токенов, паролей или ключей API в коде перед любым сохранением или коммитом.27  
* **Rule 4.2: Critical Thinking Gate**. Если пользователь просит реализовать решение, которое нарушает паттерны безопасности (например, отключение CORS), Codex обязан выдать предупреждение и предложить безопасную альтернативу, а не просто выполнить команду.11

## **Культурный код и "Definition of Done" в мире AI**

Профессионализм Codex определяется его способностью следовать строгому определению готовности (Definition of Done, DoD). Для вайбкодинга это критично, так как легко впасть в иллюзию «работающего кода», который на самом деле является хрупким.

### **Чек-лист Definition of Done для Codex**

| Критерий | Описание | Инструмент проверки |
| :---- | :---- | :---- |
| Скомпилировано и Линтировано | Отсутствие синтаксических ошибок и соответствие стилю (Google/Meta) | npm run build, eslint 24 |
| Покрытие тестами | Наличие юнит-тестов для новых функций и отсутствие регрессий | jest, pytest 29 |
| Безопасность подтверждена | Пройден скан на секреты и базовые уязвимости | SAST, Secret Audit 4 |
| Документация в наличии | Наличие комментариев и обновление README.md или SPEC.md | Markdown validation 20 |
| Производительность в норме | Время выполнения критических путей не увеличилось | Instruments, Lighthouse 8 |

Codex должен использовать «Testing on the Toilet» (TotT) подход, внедряя краткие образовательные вставки в свои отчеты о тестировании. Вместо сухого «Test Passed», он может добавить: «Этот код следует паттерну Immutable Data, что предотвращает 3 типа потенциальных багов конкурентности, которые мы видели в Apple Thread Checker».8

## **Заключение**

Проведение глубокого исследования практик мировых технологических лидеров позволяет заключить, что автономное тестирование в эпоху вайбкодинга — это не просто запуск скриптов, а сложная оркестрация намерений, архитектурных ограничений и превентивного контроля. AI-агент Codex, вооруженный правилами Google по атомарности изменений, принципами Amazon по изоляции через API и протоколами безопасности Anthropic, становится не просто «умным редактором», а полноценным стражем качества.

Ключевым фактором успеха Codex является его переход от реактивного исправления багов к проактивному проектированию через Spec-Driven Development. В мире, где код пишется со скоростью мысли, единственным способом сохранить надежность является создание «цифрового иммунитета» — системы автономных тестов и правил, которые развиваются быстрее, чем пользователь успевает совершить ошибку. Реализация предложенного набора инструкций обеспечит Codex уровень профессионализма, сопоставимый с ведущими инженерами индустрии, гарантируя, что «вайб» разработки всегда будет подкреплен твердым фундаментом качества.

#### **Источники**

1. From QA to Engineering Productivity \- Google Testing Blog, дата последнего обращения: февраля 19, 2026, [https://testing.googleblog.com/2016/03/from-qa-to-engineering-productivity.html](https://testing.googleblog.com/2016/03/from-qa-to-engineering-productivity.html)  
2. What you can learn from how Google tests software \- Rainforest QA Blog, дата последнего обращения: февраля 19, 2026, [https://www.rainforestqa.com/blog/2018-01-11-what-growing-teams-can-learn-about-qa-from-how-google-tests-software](https://www.rainforestqa.com/blog/2018-01-11-what-growing-teams-can-learn-about-qa-from-how-google-tests-software)  
3. DevOps Case Study: Amazon AWS \- Software Engineering Institute, дата последнего обращения: февраля 19, 2026, [https://www.sei.cmu.edu/blog/devops-case-study-amazon-aws/](https://www.sei.cmu.edu/blog/devops-case-study-amazon-aws/)  
4. \[QA.TEM.6\] Enhance developer experience through scalable quality assurance platforms \- DevOps Guidance \- AWS Documentation, дата последнего обращения: февраля 19, 2026, [https://docs.aws.amazon.com/wellarchitected/latest/devops-guidance/qa.tem.6-enhance-developer-experience-through-scalable-quality-assurance-platforms.html](https://docs.aws.amazon.com/wellarchitected/latest/devops-guidance/qa.tem.6-enhance-developer-experience-through-scalable-quality-assurance-platforms.html)  
5. DevOps Case Studies Compilation \- DevOpsSchool.com, дата последнего обращения: февраля 19, 2026, [https://www.devopsschool.com/blog/devops-case-studies-compilation/](https://www.devopsschool.com/blog/devops-case-studies-compilation/)  
6. A Comprehensive Guide To Automated Testing for CI/CD Pipelines \- Blog- Qameta.io, дата последнего обращения: февраля 19, 2026, [https://qameta.io/blog/automated-testing-ci-cd-guide/](https://qameta.io/blog/automated-testing-ci-cd-guide/)  
7. DevOps at Meta \- Unrival.AI, дата последнего обращения: февраля 19, 2026, [https://www.unrival.ai/technology-stacks/devops-at-meta](https://www.unrival.ai/technology-stacks/devops-at-meta)  
8. Diagnosing performance issues early | Apple Developer ..., дата последнего обращения: февраля 19, 2026, [https://developer.apple.com/documentation/xcode/diagnosing-performance-issues-early](https://developer.apple.com/documentation/xcode/diagnosing-performance-issues-early)  
9. Performance and metrics | Apple Developer Documentation, дата последнего обращения: февраля 19, 2026, [https://developer.apple.com/documentation/xcode/performance-and-metrics](https://developer.apple.com/documentation/xcode/performance-and-metrics)  
10. Tuning your code's performance for Apple silicon | Apple Developer Documentation, дата последнего обращения: февраля 19, 2026, [https://developer.apple.com/documentation/apple-silicon/tuning-your-code-s-performance-for-apple-silicon](https://developer.apple.com/documentation/apple-silicon/tuning-your-code-s-performance-for-apple-silicon)  
11. Findings from a Pilot Anthropic \- OpenAI Alignment Evaluation ..., дата последнего обращения: февраля 19, 2026, [https://alignment.anthropic.com/2025/openai-findings/](https://alignment.anthropic.com/2025/openai-findings/)  
12. Anthropic's Transparency Hub, дата последнего обращения: февраля 19, 2026, [https://www.anthropic.com/transparency](https://www.anthropic.com/transparency)  
13. Anthropic: Pioneering AI Safety and Innovation | by ByteBridge \- Medium, дата последнего обращения: февраля 19, 2026, [https://bytebridge.medium.com/anthropic-pioneering-ai-safety-and-innovation-28da9172a50d](https://bytebridge.medium.com/anthropic-pioneering-ai-safety-and-innovation-28da9172a50d)  
14. LLM Testing Strategies from OpenAI, Google, Anthropic, Meta \- Azilen Technologies, дата последнего обращения: февраля 19, 2026, [https://www.azilen.com/blog/llm-testing/](https://www.azilen.com/blog/llm-testing/)  
15. Findings from a pilot Anthropic–OpenAI alignment evaluation exercise: OpenAI Safety Tests, дата последнего обращения: февраля 19, 2026, [https://openai.com/index/openai-anthropic-safety-evaluation/](https://openai.com/index/openai-anthropic-safety-evaluation/)  
16. Demystifying evals for AI agents \- Anthropic, дата последнего обращения: февраля 19, 2026, [https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents)  
17. SDD and the Future of Software Development \- César Soto Valero, дата последнего обращения: февраля 19, 2026, [https://www.cesarsotovalero.net/blog/sdd-and-the-future-of-software-development.html](https://www.cesarsotovalero.net/blog/sdd-and-the-future-of-software-development.html)  
18. AI-Driven SDLC: How to Build Secure, Governed, and Scalable Software with AI, дата последнего обращения: февраля 19, 2026, [https://www.ranthebuilder.cloud/post/ai-driven-sdlc](https://www.ranthebuilder.cloud/post/ai-driven-sdlc)  
19. Spec-Driven Development for iOS: A Practical Spec-kit Guide \- Mad Devs, дата последнего обращения: февраля 19, 2026, [https://maddevs.io/writeups/spec-driven-development-in-ios/](https://maddevs.io/writeups/spec-driven-development-in-ios/)  
20. How to write a good spec for AI agents \- Addy Osmani, дата последнего обращения: февраля 19, 2026, [https://addyosmani.com/blog/good-spec/](https://addyosmani.com/blog/good-spec/)  
21. Spec-Driven Development: From Code to Contract in the Age of AI Coding Assistants, дата последнего обращения: февраля 19, 2026, [https://arxiv.org/html/2602.00180v1](https://arxiv.org/html/2602.00180v1)  
22. Google Testing Blog, дата последнего обращения: февраля 19, 2026, [https://testing.googleblog.com/](https://testing.googleblog.com/)  
23. Reviewing and Testing Code | Cursor Learn, дата последнего обращения: февраля 19, 2026, [https://cursor.com/learn/reviewing-testing](https://cursor.com/learn/reviewing-testing)  
24. Best practices for coding with agents \- Cursor, дата последнего обращения: февраля 19, 2026, [https://cursor.com/blog/agent-best-practices](https://cursor.com/blog/agent-best-practices)  
25. What makes Claude Code so damn good (and how to recreate that magic in your agent)\!?, дата последнего обращения: февраля 19, 2026, [https://minusx.ai/blog/decoding-claude-code/](https://minusx.ai/blog/decoding-claude-code/)  
26. Reviewing Code with Cursor, дата последнего обращения: февраля 19, 2026, [https://cursor.com/for/code-review](https://cursor.com/for/code-review)  
27. baz-scm/awesome-reviewers: Ready-to-use system ... \- GitHub, дата последнего обращения: февраля 19, 2026, [https://github.com/baz-scm/awesome-reviewers](https://github.com/baz-scm/awesome-reviewers)  
28. Best practices for Claude Code subagents \- PubNub, дата последнего обращения: февраля 19, 2026, [https://www.pubnub.com/blog/best-practices-for-claude-code-sub-agents/](https://www.pubnub.com/blog/best-practices-for-claude-code-sub-agents/)  
29. What is the Definition of Done (DoD) in software development? \- Future Processing, дата последнего обращения: февраля 19, 2026, [https://www.future-processing.com/blog/what-is-the-definition-of-done-dod-in-software-development/](https://www.future-processing.com/blog/what-is-the-definition-of-done-dod-in-software-development/)  
30. Testing in .NET \- Microsoft Learn, дата последнего обращения: февраля 19, 2026, [https://learn.microsoft.com/en-us/dotnet/core/testing/](https://learn.microsoft.com/en-us/dotnet/core/testing/)  
31. Code Review with Cursor CLI | Cursor Docs, дата последнего обращения: февраля 19, 2026, [https://cursor.com/docs/cli/cookbook/code-review](https://cursor.com/docs/cli/cookbook/code-review)  
32. Bringing DoR and DoD to AI Coding Agents: Why Your AI Needs Clear Definitions Too | by eamonn faherty | Medium, дата последнего обращения: февраля 19, 2026, [https://medium.com/@eamonn.faherty\_58176/bringing-dor-and-dod-to-ai-coding-agents-why-your-ai-needs-clear-definitions-too-ba7a72d774d8](https://medium.com/@eamonn.faherty_58176/bringing-dor-and-dod-to-ai-coding-agents-why-your-ai-needs-clear-definitions-too-ba7a72d774d8)

[image1]: <data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAC0AAAAYCAYAAABurXSEAAABqklEQVR4Xu2WzytFQRTHD4qFH6HkD2AhlqzsRFkQoSQrZWNHWfgLRCn+AAtLlBXZIq9sCCVKEUlIIYlQfnxPM/Pe6Rh5WNzpdT/16c585753z5s53R5RTExmsgQ/fmEQcCHdnkwXWOXJIqGUzE5LsskUt6ty5kwHUbAMs1Q2RKbodpXnwkmVRcKgDsAd+dugGJbrMBR8/Rw0OWQK3tILITNCpugWvRAR+Trw8UDhtEYr+d9gXwipn3dghw41/EpLp5+P4By8F9k+mVNiGuGLWMuDt3AGHtqsh0xRdXAbzlJqV6sptXksP+tbpsnc1KdyiTyFMXt1D5Nrblyk8g17nYcD8FWs6RPW8ySd8InMu/nGyjvGX6Y/tACf4Qp8hDVirRmeiHnCXq/gBVyH17AseQfROawXc/m8Nkqzn3+Cf1y/Di2XsMGOuR1ccVxIhR1rZJHDcFHMuWV4Q/8N9x1/uaNXjN/I/Gdh9kTOu1wr5hNiLIt+hyXwWK1xfxfa8Z85JdMeXAzvqKOSzEnwjrviHdxKa/BAZE1wSszH4SYssPNRuAq7knfExGQon5tUcF2AavYoAAAAAElFTkSuQmCC>

[image2]: <data:image/png;base64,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>

[image3]: <data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAADUAAAAYCAYAAABa1LWYAAAB3klEQVR4Xu2VyytHQRTHj0ceJa+SlRXFkoiythPKQhaSBbJCWdhI2Ugp/gCJhcKWSNnIQsozC1FshEQor2SB7+nM1TGG6Ofyu3U/9ek3c840v5l758wlCgkJ8YNZ+PIDAwEvtM4RszdQ4IhFJZkkb0oTS7L4bSvOHNmBaGQOxlixTpJN1VjxBDhkxaKSDjsArsl9zNJhth0MCq56CjRxJBtatxNBpptkU5V24g8YJ59OyC35NPE3yIcPdvA3+M96moK9djBS+Mr+qp4K4TxsgatwR+US4RUcg/smVg+3YAnchJP08dtXDdfgHcl/8zwevMEDkvWkmRjPcwPbSY5rg4l/ygjJxE1W3OMcFsFn0/feaKpqMyvmdxq2wSeV0+Oq4LHq6xw/sGbV7yF5mAyPS4F7cPhthKKW5Bzzt+nSyHXFC3EdQz4ifJlozuApXCbZeJbK8aLLVV/Pye0c086Dj6bt3cALJPP1m7iHa10RwRPGO2K5VsxDL6ALzqi+zk3APtMutXKaVpIS+FVcf8ZvqVj1B1Vbj+djmwEPHTluJ5O8GTvHD3HUtE9gmcpFTBJJobq4h0twV8Uq6P2ZHyC5FLgemEaSulgkqb0NkvpkuH9BUhZ84Xi4HmpISIiPvAK8Hn7lXF1vUAAAAABJRU5ErkJggg==>