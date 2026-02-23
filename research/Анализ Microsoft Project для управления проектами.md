# **Архитектура и Функциональность Экосистемы Управления Проектами Microsoft: Исчерпывающий Аналитический Отчет (2025-2026)**

## **1\. Введение: Эволюция Парадигмы Проектного Управления Microsoft**

В середине третьего десятилетия XXI века ландшафт инструментов управления проектами (Project Portfolio Management, PPM) от корпорации Microsoft претерпевает фундаментальную тектоническую трансформацию. Для профессионального аналитика, руководителя проектного офиса (PMO) или практикующего менеджера проектов, текущая ситуация характеризуется беспрецедентной сложностью навигации по продуктовой линейке. Запрос на "полноценный анализ всех фич Microsoft Project" в 2025 году требует не просто перечисления функциональности одного программного продукта, а деконструкции целой экосистемы, состоящей из трех технологически разнородных платформ, объединенных зонтичным брендингом и маркетинговой стратегией.

Традиционное восприятие Microsoft Project как "сложной диаграммы Ганта на рабочем столе" уступает место концепции "Connected Project Experience" (Связанный проектный опыт), где границы между персональным планированием задач и корпоративным управлением портфелями стираются. Однако, как показывает анализ технической документации и реальных пользовательских отзывов, за этим маркетинговым фасадом скрывается жесткая дихотомия между инструментами "старой школы" (Legacy), обладающими невероятной математической мощью, и инструментами "новой волны" (Modern), ориентированными на скорость, визуализацию и совместную работу.1

Цель данного отчета — провести глубокую вивисекцию функциональных возможностей, архитектурных ограничений и сценариев применения всех актуальных итераций сервиса: от классического десктопного клиента Project Professional до новейшего Planner Premium (ранее известного как Project for the Web) и корпоративного Project Operations. Мы детально разберем логику работы планировщика (scheduling engine), механизмы управления ресурсами, возможности кастомизации и интеграции, а также проанализируем "боль" и "восторги" реальных пользователей, чтобы сформировать объективную картину для принятия решения о выборе инструмента.

## ---

**2\. Архитектурная Декомпозиция: Три "Двигателя" Управления**

Понимание архитектуры является ключом к пониманию "фишек" и ограничений. В 2025 году под брендом Microsoft Project/Planner скрываются три принципиально различных вычислительных ядра.

### **2.1. Классический Движок Win32 (Project Desktop)**

Это историческое ядро системы, разрабатываемое с 1984 года. Оно представляет собой локальное Windows-приложение (Project Professional 2024 или Project Online Desktop Client), которое работает с файлами формата .mpp или синхронизируется с сервером.

* **Философия:** Полный контроль пользователя над математической моделью расписания. Это инструмент для инженера-планировщика, требующий глубоких знаний методологии PMBOK или Prince2.  
* **Хранение данных:** Монолитный файл или реляционная база данных SQL (в случае Project Server/Online).  
* **Ключевая особенность:** Вычисления производятся на клиентской машине. Это позволяет обрабатывать огромные массивы данных (десятки тысяч задач) с мгновенным пересчетом критического пути и ресурсным выравниванием, но ограничивает возможности одновременного редактирования файла несколькими пользователями (файл блокируется при открытии).2

### **2.2. Облачный Движок SharePoint (Project Online)**

Это надстройка Enterprise-уровня над классическим движком. Технически Project Online (PWA — Project Web App) базируется на платформе SharePoint.

* **Философия:** Централизация и управление портфелем. Проекты публикуются на сервер, где данные извлекаются для построения сводных отчетов.  
* **Архитектура:** Данные проекта хранятся в специальных таблицах контента SharePoint, а сайты проектов (Project Sites) используются для хранения документов и рисков.  
* **Статус:** Microsoft официально не объявляет дату закрытия (EOL), но развитие функционала остановлено. Система находится в режиме поддержки, и миграция на новые платформы поощряется.4

### **2.3. Современный Движок Dataverse (Planner Premium / Project for the Web)**

Это "будущее", которое Microsoft активно строит. Приложение построено на базе Power Platform и использует базу данных Dataverse (ранее Common Data Service) для хранения каждой задачи, ресурса и связи как отдельной сущности.

* **Философия:** Демократизация управления проектами. Интерфейс должен быть понятен без обучения, а данные должны быть доступны для всей экосистемы Microsoft 365 (Teams, Power Automate, Power BI) в реальном времени.  
* **Архитектура:** Отсутствие понятия "Файл". Проект — это набор записей в облачной базе данных. Это обеспечивает нативное совместное редактирование (Co-authoring), но накладывает ограничения на производительность и сложность вычислений (лимиты на количество задач).6

## ---

**3\. Глубокий Анализ Логики Планирования (Scheduling Logic)**

Сердцем любой системы управления проектами является алгоритм, рассчитывающий даты начала и окончания задач. Именно здесь различия между версиями становятся критическими для выбора сценария.

### **3.1. Математическая Модель Задачи**

В профессиональном планировании (Project Desktop) используется фундаментальное уравнение:

![][image1]

#### **Реализация в Project Desktop**

Система предоставляет пользователю возможность жестко зафиксировать одну из переменных (Task Type), что определяет поведение задачи при изменении других параметров. Это одна из самых мощных, но и сложных для понимания фишек сервиса 8:

1. **Fixed Units (Фиксированный объем ресурсов):** Является типом по умолчанию. Если вы добавляете ресурсы на задачу, длительность сокращается, а объем работ остается прежним. Логика: "Два землекопа выкопают яму в два раза быстрее".  
2. **Fixed Work (Фиксированные трудозатраты):** Если вы меняете длительность задачи, система пересчитывает загрузку ресурса (делает её меньше или больше), чтобы сохранить общее количество часов неизменным. Логика: "Бюджет часов утвержден, растягивание сроков снижает интенсивность".  
3. **Fixed Duration (Фиксированная длительность):** Изменение количества ресурсов или трудозатрат не влияет на срок. Логика: "Совещание длится 1 час, независимо от того, пришло туда 5 человек или 50".

Эта гибкость позволяет моделировать сложнейшие сценарии. Например, в строительстве, где бригады имеют фиксированный состав, используется Fixed Units. В консалтинге, где важен бюджет часов, — Fixed Work.

#### **Реализация в Planner Premium**

В новой веб\-версии Microsoft попыталась упростить эту логику, скрыв сложность от пользователя. Изначально система работала только в режиме Fixed Duration, что вызывало критику профессионалов. В последних обновлениях (2024-2025) в Planner Premium была добавлена поддержка изменения типов задач, но она реализована менее прозрачно, чем в Desktop.10 Пользователь может выбрать режим, но визуальная индикация того, *почему* изменилась дата, часто отсутствует, что приводит к ощущению "магии" или "ошибки" у неопытных пользователей.

### **3.2. Зависимости и Временные Лаги**

Связи между задачами формируют сетевую диаграмму проекта.

* **Project Desktop:** Поддерживает полный спектр зависимостей:  
  * FS (Finish-to-Start / Окончание-Начало).  
  * SS (Start-to-Start / Начало-Начало).  
  * FF (Finish-to-Finish / Окончание-Окончание).  
  * SF (Start-to-Finish / Начало-Окончание). Также поддерживаются **Lag** (задержка, например, "ждать высыхания бетона 3 дня") и **Lead** (опережение, отрицательный лаг, например, "начать подготовку за 2 дня до окончания предыдущей задачи").11  
* **Planner Premium:** Долгое время веб\-версия поддерживала только простые FS связи. Однако, согласно последним данным roadmap и отзывам, поддержка Lead и Lag была добавлена, что значительно приблизило функционал к профессиональному уровню.12 Тем не менее, сложные комбинации связей (например, SS+5d и FF-2d на одной паре задач) могут обрабатываться веб\-движком некорректно или упрощаться, что нужно учитывать при миграции сложных графиков.

### **3.3. Календари и Рабочее Время**

Это одна из "фишек", которая часто упускается из виду, но является решающей.

* **Project Desktop:** Позволяет создавать уникальные календари для каждой задачи и каждого ресурса.  
  * *Сценарий:* У вас есть задача "Термообработка", которая идет 24/7 (календарь "24 часа"), при этом инженер работает 5/2 (стандартный календарь), а оборудование останавливается на ТО по вторникам (календарь ресурса). Desktop-движок идеально сводит эти ограничения, рассчитывая реальное время выполнения.  
* **Planner Premium:** Функционал календарей значительно упрощен. Можно задать рабочие часы для проекта (Project Calendar), но глубокая настройка исключений для конкретных задач (например, "работаем в субботу только над этой задачей") пока реализована слабо или требует использования Project Operations.14 Это делает Planner Premium малопригодным для детального планирования сменной работы на производстве.

### **3.4. Ограничения (Constraints) и Deadlines**

* **Desktop:** Предлагает 8 типов ограничений (Must Start On, Start No Earlier Than и т.д.). Использование жестких ограничений (Must...) приводит к тому, что задача "прибивается гвоздями" к дате, игнорируя связи. Система предупреждает о конфликтах планирования ("Task Scheduling Conflict").  
* **Web:** При перетаскивании задачи на Ганте мышкой, система автоматически ставит ограничение "Start No Earlier Than" (Начало не ранее). Это часто вызывает недоумение у пользователей: "Почему моя задача не двигается назад, когда я сократил предыдущую?". Пользователь должен вручную зайти в свойства и снять ограничение. Эта логика "защиты от дурака" часто мешает опытным планировщикам.15

## ---

**4\. Управление Ресурсами: От "Списка Имен" до "Матрицы Компетенций"**

Анализ реальных сценариев показывает, что именно управление ресурсами является водоразделом между выбором Planner Premium и Project Online/Operations.

### **4.1. Ресурсный Пул и Назначения**

* **Enterprise Resource Pool (Project Online/Desktop):** Это централизованная база данных всех сотрудников, оборудования и материалов компании.  
  * *Generic Resources:* Можно создать абстрактный ресурс "Сеньор Разработчик" или "Экскаватор", назначить его на задачи, оценить потребность, и только потом заменить на конкретного человека.17  
  * *Skill Matching:* Возможность подбора ресурсов по навыкам (требуется настройка).  
* **Project Team (Planner Premium):** Работает на базе Microsoft 365 Groups. Ресурсы — это реальные пользователи Azure AD. Назначение "абстрактного" ресурса затруднено (требует создания фейковых пользователей). Это ограничивает возможности долгосрочного планирования, когда команда еще не нанята.18

### **4.2. Балансировка Загрузки (Leveling vs Balancing)**

* **Автоматическое Выравнивание (Desktop):** Мощнейший алгоритм, который решает задачу оптимизации. Если Иван перегружен (работает 16 часов в день), система сама перенесет менее приоритетные задачи в будущее, чтобы выровнять его график. Настройки позволяют выравнивать "по дням", "по неделям", сохранять даты окончания и т.д..19  
* **Ручная Балансировка (Planner Premium \- "People View"):** В веб\-версии **нет автоматического выравнивания**.21 Вместо этого предлагается режим "Люди" (People View), где менеджер видит колонки с именами и карточки задач. Перегрузка подсвечивается визуально, и менеджер должен *вручную* перетащить задачу на другого человека или другую дату.22  
  * *Инсайт:* Для команды из 10 человек это удобнее автомата. Для завода с 500 рабочими это невозможно использовать.

### **4.3. Финансовая составляющая (Cost Management)**

* **Desktop:** Позволяет задавать ставки (Standard Rate, Overtime Rate, Cost Per Use). Можно моделировать повышение зарплаты с определенной даты (Rate Tables). Затраты считаются автоматически по мере выполнения.  
* **Planner Premium:** В базовой версии финансовый функционал практически отсутствует. Нет возможности задать часовые ставки внутри интерфейса Planner. Для финансового учета необходимо использовать **Project Operations** (часть Dynamics 365), который превращает проектное планирование в полноценный ERP-процесс с инвойсингом, признанием выручки и P\&L проекта.24

## ---

**5\. Мониторинг и Контроль: Базовые Планы и Отчетность**

Сценарий "планирования" — это только половина дела. Вторая половина — контроль исполнения ("План-Факт").

### **5.1. Базовые Планы (Baselines)**

Базовый план — это "снэпшот" утвержденного расписания, с которым сравнивается текущее состояние.

* **Project Desktop:** Поддерживает сохранение до **11 базовых планов** (Baseline 0-10). Это позволяет отслеживать историю изменений: "План при инициации", "План после тендера", "План после Доп. Соглашения №1" и т.д. Можно визуально сравнивать несколько базовых планов на Ганте (Multiple Baselines Gantt).1  
* **Planner Premium:** Изначально функционал отсутствовал, но был добавлен. Однако поддерживается, как правило, только **один** активный базовый план для сравнения. Глубокий анализ отклонений (Variance Analysis) в веб\-интерфейсе ограничен базовыми метриками, хотя данные доступны для экспорта.22

### **5.2. Визуализация и Печать (User Pain Point)**

Анализ отзывов пользователей 26 выявляет критическую проблему веб\-версии: **невозможность качественной печати**.

* **Сценарий:** Менеджеру нужно принести на совещание к директору распечатанный график работ на листе А3.  
* **Project Desktop:** Имеет мощнейшие настройки печати (Print Preview). Можно выбрать масштаб, скрыть пустые строки, добавить легенду, логотип компании, колонтитулы. Это стандарт де\-факто для строительной документации.  
* **Planner Premium:** Не имеет встроенной функции "Print to PDF" с настройкой пагинации. Пользователи вынуждены использовать функцию печати браузера (Ctrl+P), которая "режет" диаграмму Ганта на куски, делая её нечитаемой. Единственный рабочий обходной путь — экспорт в Excel или использование Power BI, что неудобно для оперативной работы.  
  * *Цитата пользователя:* "It takes a bit of manipulation... selecting the right print options to reduce the output to fit a page... I look forward to the Print option being added".26

### **5.3. Power BI Reporting**

Microsoft сознательно не развивает встроенные отчеты в Planner Premium, перекладывая эту задачу на Power BI.

* **Плюс:** Гибкость. Можно создать любой отчет, объединив данные проекта с данными из SAP или 1C.  
* **Минус:** Требуется отдельная лицензия Power BI Pro и навыки настройки.  
* **Шаблоны:** Существуют готовые "Power BI Templates for Planner", которые разворачиваются за 10 минут и дают красивые дашборды портфеля.28 Это "фишка", которую обязательно нужно использовать при внедрении веб\-версии.

## ---

**6\. Кастомизация и Расширяемость: Power Platform**

Здесь кроется главное конкурентное преимущество новой экосистемы (Planner Premium).

### **6.1. Custom Fields (Пользовательские поля)**

* **Desktop:** Позволяет создавать поля с формулами (например, \[Cost\]\*1.2 для расчета цены с НДС) и графическими индикаторами (светофоры).  
* **Planner Premium:** Позволяет создавать локальные поля (текст, дата, число, выбор) прямо в сетке. Но для создания сложных вычисляемых полей или полей, которые видны во всех проектах, необходимо идти в настройки **Dataverse** (Power Apps).  
  * *Ограничение:* В одном проекте Planner лимит составляет 10 локальных кастомных полей.29 Для большего количества нужно настраивать системные сущности.

### **6.2. Автоматизация (Power Automate)**

Это "киллер-фича" для современных сценариев.

* *Сценарий:* Когда задача в Planner помечается как "Готово", отправить письмо заказчику и создать задачу в Outlook для бухгалтера.  
* *Реализация:* В Project Desktop для этого нужен был сложный VBA код или сторонние плагины. В Planner Premium это делается мышкой в Power Automate за 15 минут. Триггеры Dataverse работают надежно и мгновенно.

### **6.3. Лицензионные нюансы кастомизации**

Важно отметить "подводный камень", выявленный в анализе лицензий.30 Если вы начинаете кастомизировать Planner Premium (добавлять свои таблицы в Dataverse, создавать собственные Model-driven apps поверх данных проекта), вам могут потребоваться полноценные лицензии **Power Apps Premium** ($20/мес) для каждого пользователя, так как это выходит за рамки стандартной лицензии Project Plan 3\.

## ---

**7\. Отзывы Пользователей: Реальность против Маркетинга**

Анализ форумов Reddit, TechCommunity и профильных блогов за 2024-2025 годы показывает полярность мнений.

### **7.1. Критика ("За что мы ненавидим новый Project")**

1. **"Игрушечность":** Профессионалы, привыкшие к Desktop, называют веб\-версию "To-Do листом на стероидах".31 Им не хватает возможности открыть два окна с разными проектами и скопировать ветку задач, не хватает WBS-кодов (1.1.2.3), не хватает группировки по любому полю.  
2. **Лимиты:** Ограничение в \~3000 задач на проект (хотя Microsoft работает над его увеличением) делает инструмент непригодным для строительства АЭС или кораблей.7  
3. **Зависимость от Интернета:** Отсутствие полноценного оффлайн-режима в веб\-версии критикуется полевыми сотрудниками. Приложение Planner для iOS/Android имеет ограниченный функционал и не позволяет полноценно редактировать Гант в оффлайне с последующей синхронизацией, как это делает кэшированный файл в Desktop.32

### **7.2. Позитив ("Почему мы перешли на Planner")**

1. **"Оно просто работает":** Новые пользователи, особенно из сферы маркетинга и IT, в восторге от того, что не нужно учиться. "Grid View" работает как Excel, "Board View" как Trello.  
2. **Интеграция с Teams:** Возможность встроить план в канал Teams и обсуждать задачи в контексте проекта (Task Conversations).34 В старом Project коммуникация была оторвана от плана.  
3. **Единый список задач:** Функция "Assigned to Me" в Teams собирает задачи из всех проектов в один список. Сотруднику не нужно заходить в 10 разных планов, чтобы понять, что делать сегодня.

## ---

**8\. Лицензирование и Выбор Редакции (2025 Matrix)**

Система лицензирования запутана переименованиями. Ниже приведена сводная таблица для принятия решения.

| Лицензия / План | Старое название | Что включено (Ключевое) | Цена (Ориентир) | Сценарий применения |
| :---- | :---- | :---- | :---- | :---- |
| **Planner Plan 1** | Project Plan 1 | Доступ только к **Web-версии**. Базовые возможности: Гант, Канбан, Сетки. | \~$10 / чел / мес | Команды, легкое управление, Agile. |
| **Project Plan 3** | Project Professional | **Включает Desktop Client (Win32).** \+ Полный функционал Web-версии. Возможность работы с Project Online. | \~$30 / чел / мес | Профессиональные менеджеры проектов, строительство, инженерия. |
| **Project Plan 5** | Project Premium | Все из Plan 3 \+ Управление портфелем (Portfolio Analysis), Управление спросом (Demand Management), ERP-ресурсы. | \~$55 / чел / мес | PMO, Портфельные менеджеры, Топ-менеджмент. |
| **Project Standard 2024** | \- | Локальная версия без облачных функций. Нет интеграции с Teams/SharePoint. | \~$700 (разово) | Работа в закрытом контуре (без интернета), индивидуальное использование. |

**Важное предупреждение:** Лицензия **Office 365 (E3/E5)** включает только *базовый* Planner (без Ганта и зависимостей). Для получения функционала "Project" (Гант, связи, подзадачи) необходимо докупать минимум **Planner Plan 1**.22

## ---

**9\. Стратегические Сценарии: Какой Сервис Выбрать?**

Основываясь на анализе "фишек" и ограничений, мы выделяем четыре архетипичных сценария.

### **Сценарий А: "Мега-Стройка" (Construction & Engineering)**

* **Контекст:** Проект строительства жилого комплекса. 5000+ задач. 30 подрядчиков. Жесткие штрафы за срыв сроков.  
* **Выбор:** **Project Plan 3 (Desktop Client) \+ Project Online**.  
* **Обоснование:** Вам жизненно необходим движок Desktop для расчета сложной критической цепи, анализа освоенного объема (EVM) и качественной печати чертежей-графиков. Веб-версия не справится с объемом и спецификой (например, календари 24/7 для бетонирования). Риск "порчи файлов" решается использованием Project Online как репозитория.

### **Сценарий Б: "Цифровая Трансформация" (IT & Marketing)**

* **Контекст:** Внутренние проекты компании. Внедрение CRM, запуск нового сайта. Команды кросс-функциональные, используют Agile.  
* **Выбор:** **Planner Premium (Plan 1\)**.  
* **Обоснование:** Коллаборация важнее точности математической модели. Интеграция с Teams и возможность переключаться между Гантом и Канбан-доской ("Sprints") идеально ложится на гибридные методологии. Использование Power Automate позволит автоматизировать отчетность.

### **Сценарий В: "Профессиональные Услуги" (Consulting)**

* **Контекст:** Аудиторская компания. Проекты — это контракты. Люди — это деньги (Billable hours).  
* **Выбор:** **Dynamics 365 Project Operations**.  
* **Обоснование:** Это не просто Project, это ERP. Система не позволит запланировать Иванова, если у него отпуск в HR-системе. Часы, списанные в таймшите, автоматически превратятся в счет для клиента. Обычный Project Plan 3 здесь потребует слишком много ручной работы по сверке финансов.24

### **Сценарий Г: "Корпоративный PMO" (Enterprise Portfolio)**

* **Контекст:** Холдинг выбирает, какие проекты запустить в следующем году. Бюджет ограничен.  
* **Выбор:** **Project Plan 5 (с использованием Roadmap и Power BI)**.  
* **Обоснование:** Нужен функционал Portfolio Analysis для моделирования сценариев ("Что если бюджет сократят на 10%?"). Roadmap позволит визуализировать стратегию для совета директоров, объединяя данные из разных систем.

## ---

**10\. Заключение**

В 2025 году ответ на вопрос "Какой Microsoft Project выбрать?" звучит так: **не выбирайте продукт, выбирайте платформу**.

* Если ваша цель — **точность инженера**, вашим инструментом остается **Project Desktop**. Его "фишки" (выравнивание, макросы, детальные календари) не имеют аналогов в вебе.  
* Если ваша цель — **скорость команды**, переходите на **Planner Premium**. Его "фишки" (Dataverse, Co-authoring, Teams Integration) делают управление проектами прозрачным и современным.

Microsoft четко дает понять: будущее за Dataverse (Planner Premium). Классический Project Desktop останется нишевым инструментом для "тяжелых" индустрий, в то время как массовый рынок будет мигрировать в веб. Выбирая "лучший сервис" сегодня, учитывайте не только текущие фичи, но и этот вектор развития.

#### **Источники**

1. Project for the web and Project Online desktop client \- Microsoft Support, дата последнего обращения: января 23, 2026, [https://support.microsoft.com/en-us/office/project-for-the-web-and-project-online-desktop-client-2dd7583c-eb34-467f-bf63-607bdc816e20](https://support.microsoft.com/en-us/office/project-for-the-web-and-project-online-desktop-client-2dd7583c-eb34-467f-bf63-607bdc816e20)  
2. Project Desktop vs. Project Online vs. Project for the Web \- Pragmatic Works, дата последнего обращения: января 23, 2026, [https://pragmaticworks.com/blog/project-desktop-vs.-project-online-vs.-project-for-the-web](https://pragmaticworks.com/blog/project-desktop-vs.-project-online-vs.-project-for-the-web)  
3. Project Desktop vs. Project Online vs. Project for the Web \- YouTube, дата последнего обращения: января 23, 2026, [https://www.youtube.com/watch?v=EHS\_fyZlw1E](https://www.youtube.com/watch?v=EHS_fyZlw1E)  
4. Microsoft Project on the Web becoming Planner Premium \- Cornell University, дата последнего обращения: января 23, 2026, [https://it.cornell.edu/news/microsoft-project-web-becoming-planner-premium](https://it.cornell.edu/news/microsoft-project-web-becoming-planner-premium)  
5. Has Microsoft discontinued MS Project? : r/microsoftproject \- Reddit, дата последнего обращения: января 23, 2026, [https://www.reddit.com/r/microsoftproject/comments/1nwo2gm/has\_microsoft\_discontinued\_ms\_project/](https://www.reddit.com/r/microsoftproject/comments/1nwo2gm/has_microsoft_discontinued_ms_project/)  
6. Microsoft Project Versions Explained \- Ecostar Plan, дата последнего обращения: января 23, 2026, [https://ecostarplan.com/2024/04/03/microsoft-project-versions-explained/](https://ecostarplan.com/2024/04/03/microsoft-project-versions-explained/)  
7. Project for the web limits and boundaries \- Microsoft Learn, дата последнего обращения: января 23, 2026, [https://learn.microsoft.com/en-us/project-for-the-web/project-for-the-web-limits-and-boundaries](https://learn.microsoft.com/en-us/project-for-the-web/project-for-the-web-limits-and-boundaries)  
8. Understanding Task Types in Microsoft Project \- Wellingtone, дата последнего обращения: января 23, 2026, [https://wellingtone.co.uk/understanding-task-types-in-microsoft-project/](https://wellingtone.co.uk/understanding-task-types-in-microsoft-project/)  
9. Fixed Duration in Microsoft Project vs Fixed Units \- YouTube, дата последнего обращения: января 23, 2026, [https://www.youtube.com/watch?v=lpbqTqV6BgA](https://www.youtube.com/watch?v=lpbqTqV6BgA)  
10. Change the task type for more accurate scheduling \- Microsoft Support, дата последнего обращения: января 23, 2026, [https://support.microsoft.com/en-us/office/change-the-task-type-for-more-accurate-scheduling-b0b969ad-45bc-4e9e-8967-435587548a72](https://support.microsoft.com/en-us/office/change-the-task-type-for-more-accurate-scheduling-b0b969ad-45bc-4e9e-8967-435587548a72)  
11. Add lead or lag time to a task \- Microsoft Support, дата последнего обращения: января 23, 2026, [https://support.microsoft.com/en-us/office/add-lead-or-lag-time-to-a-task-692fde75-0734-47b6-a259-e87aa1a538f4](https://support.microsoft.com/en-us/office/add-lead-or-lag-time-to-a-task-692fde75-0734-47b6-a259-e87aa1a538f4)  
12. Introducing Lead & Lag in Task Dependencies \- Microsoft Community Hub, дата последнего обращения: января 23, 2026, [https://techcommunity.microsoft.com/blog/projectblog/introducing-lead--lag-in-task-dependencies/4031854](https://techcommunity.microsoft.com/blog/projectblog/introducing-lead--lag-in-task-dependencies/4031854)  
13. Why you should use lead and lag when creating project dependencies \- Moovila, дата последнего обращения: января 23, 2026, [https://www.moovila.com/post/why-you-should-use-lead-and-lag-when-creating-project-dependencies](https://www.moovila.com/post/why-you-should-use-lead-and-lag-when-creating-project-dependencies)  
14. Mastering Microsoft Project Schedule Logic: Task Modes, Constraints, Linking, and Critical Path., дата последнего обращения: января 23, 2026, [https://www.msprojecttraining.online/microsoft-project-schedule-logic](https://www.msprojecttraining.online/microsoft-project-schedule-logic)  
15. Manage your project's critical path \- Microsoft Support, дата последнего обращения: января 23, 2026, [https://support.microsoft.com/en-us/office/manage-your-project-s-critical-path-bc692e65-6245-45cf-86b7-f7115c965d2f](https://support.microsoft.com/en-us/office/manage-your-project-s-critical-path-bc692e65-6245-45cf-86b7-f7115c965d2f)  
16. Critical Path & Scheduling Calculation Modes in Microsoft Project \- Ecostar Plan, дата последнего обращения: января 23, 2026, [https://ecostarplan.com/2025/05/26/critical-path-scheduling-calculation-modes-in-microsoft-project/](https://ecostarplan.com/2025/05/26/critical-path-scheduling-calculation-modes-in-microsoft-project/)  
17. Add resources to your project \- Microsoft Support, дата последнего обращения: января 23, 2026, [https://support.microsoft.com/en-us/office/add-resources-to-your-project-1a744960-d960-426a-b687-e42ba3f6c0cb](https://support.microsoft.com/en-us/office/add-resources-to-your-project-1a744960-d960-426a-b687-e42ba3f6c0cb)  
18. Resource Management Software | Microsoft Project, дата последнего обращения: января 23, 2026, [https://www.microsoft.com/en-us/microsoft-365/planner/resource-management](https://www.microsoft.com/en-us/microsoft-365/planner/resource-management)  
19. Resource Management in Microsoft Project: Techniques and Strategies, дата последнего обращения: января 23, 2026, [https://www.seavusprojectviewer.com/microsoft-project/resource-management-with-ms-project/](https://www.seavusprojectviewer.com/microsoft-project/resource-management-with-ms-project/)  
20. Resource Leveling dialog box \- Microsoft Support, дата последнего обращения: января 23, 2026, [https://support.microsoft.com/en-gb/office/resource-leveling-dialog-box-0d280b16-2753-4630-8cca-8c50915df9f5](https://support.microsoft.com/en-gb/office/resource-leveling-dialog-box-0d280b16-2753-4630-8cca-8c50915df9f5)  
21. leveling resources in MS Project Web : r/microsoftproject \- Reddit, дата последнего обращения: января 23, 2026, [https://www.reddit.com/r/microsoftproject/comments/1dhzoaj/leveling\_resources\_in\_ms\_project\_web/](https://www.reddit.com/r/microsoftproject/comments/1dhzoaj/leveling_resources_in_ms_project_web/)  
22. Compare All Planner Options and Prices | Microsoft Planner, дата последнего обращения: января 23, 2026, [https://www.microsoft.com/en-us/microsoft-365/planner/microsoft-planner-plans-and-pricing](https://www.microsoft.com/en-us/microsoft-365/planner/microsoft-planner-plans-and-pricing)  
23. Advanced capabilities with premium plans in Planner \- Microsoft Support, дата последнего обращения: января 23, 2026, [https://support.microsoft.com/en-us/office/advanced-capabilities-with-premium-plans-in-planner-6cdba2aa-da06-4e08-be4c-baaa4fda17ba](https://support.microsoft.com/en-us/office/advanced-capabilities-with-premium-plans-in-planner-6cdba2aa-da06-4e08-be4c-baaa4fda17ba)  
24. Microsoft Dynamics 365 Project Operations: Pros, cons, pricing & best alternatives, дата последнего обращения: января 23, 2026, [https://erpsoftwareblog.com/2025/11/microsoft-dynamics-365-project-operations-pros-cons-pricing-best-alternatives/](https://erpsoftwareblog.com/2025/11/microsoft-dynamics-365-project-operations-pros-cons-pricing-best-alternatives/)  
25. Microsoft Dynamics 365 Project Operations: Pros, Cons & Best Alternatives, дата последнего обращения: января 23, 2026, [https://www.projectmanager.com/blog/microsoft-dynamics-365-project-operations](https://www.projectmanager.com/blog/microsoft-dynamics-365-project-operations)  
26. How do you print a gantt chart from Teams Planner? \- Microsoft Learn, дата последнего обращения: января 23, 2026, [https://learn.microsoft.com/en-us/answers/questions/4440991/how-do-you-print-a-gantt-chart-from-teams-planner](https://learn.microsoft.com/en-us/answers/questions/4440991/how-do-you-print-a-gantt-chart-from-teams-planner)  
27. print to pdf web app ms planner premium and/or ms project \- Microsoft Learn, дата последнего обращения: января 23, 2026, [https://learn.microsoft.com/en-us/answers/questions/5495897/print-to-pdf-web-app-ms-planner-premium-and-or-ms](https://learn.microsoft.com/en-us/answers/questions/5495897/print-to-pdf-web-app-ms-planner-premium-and-or-ms)  
28. Use Power BI Desktop to connect with your Project data \- Microsoft Support, дата последнего обращения: января 23, 2026, [https://support.microsoft.com/en-us/office/use-power-bi-desktop-to-connect-with-your-project-data-df4ccca1-68e9-418c-9d0f-022ac05249a2](https://support.microsoft.com/en-us/office/use-power-bi-desktop-to-connect-with-your-project-data-df4ccca1-68e9-418c-9d0f-022ac05249a2)  
29. Create a custom field in the new Microsoft Planner, дата последнего обращения: января 23, 2026, [https://techcommunity.microsoft.com/blog/plannerblog/create-a-custom-field-in-the-new-microsoft-planner/4194187](https://techcommunity.microsoft.com/blog/plannerblog/create-a-custom-field-in-the-new-microsoft-planner/4194187)  
30. Power Platform licensing FAQs \- Microsoft Learn, дата последнего обращения: января 23, 2026, [https://learn.microsoft.com/en-us/power-platform/admin/powerapps-flow-licensing-faq](https://learn.microsoft.com/en-us/power-platform/admin/powerapps-flow-licensing-faq)  
31. MS Project vs MS Planner : r/projectmanagement \- Reddit, дата последнего обращения: января 23, 2026, [https://www.reddit.com/r/projectmanagement/comments/1mq6svi/ms\_project\_vs\_ms\_planner/](https://www.reddit.com/r/projectmanagement/comments/1mq6svi/ms_project_vs_ms_planner/)  
32. Microsoft Planner for Android help, дата последнего обращения: января 23, 2026, [https://support.microsoft.com/en-us/office/microsoft-planner-for-android-help-cba3a894-a397-47da-861f-2cb7d08c41ef](https://support.microsoft.com/en-us/office/microsoft-planner-for-android-help-cba3a894-a397-47da-861f-2cb7d08c41ef)  
33. Mobile offline for model-driven apps overview \- Power Apps | Microsoft Learn, дата последнего обращения: января 23, 2026, [https://learn.microsoft.com/en-us/power-apps/mobile/mobile-offline-overview](https://learn.microsoft.com/en-us/power-apps/mobile/mobile-offline-overview)  
34. Microsoft Planner vs Ms Project (it's a simple choice, but it's not what you think) \- YouTube, дата последнего обращения: января 23, 2026, [https://www.youtube.com/watch?v=6QYTWaVOuKI](https://www.youtube.com/watch?v=6QYTWaVOuKI)

[image1]: <data:image/png;base64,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>