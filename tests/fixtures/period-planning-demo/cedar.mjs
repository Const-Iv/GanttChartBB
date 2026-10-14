import reportingCalendar from "../../../backend/src/lib/reportingCalendar.js";

export const DEMO_VERSION = "cedar-v1";
export const PROJECT_START = "2026-10-07";
export const REFERENCE_DATE = "2026-10-12";
export const DEMO_AS_OF = "2026-10-14";
const money = value => Math.round((value + Number.EPSILON) * 100) / 100;
const hours = value => Math.round(value * 10000) / 10000;
const date = key => new Date(`${key}T12:00:00.000Z`);
const key = value => new Date(value).toISOString().slice(0, 10);
const nextDay = value => key(new Date(date(value).getTime() + 86400000));
const isWeekday = value => ![0, 6].includes(date(value).getUTCDay());

// Rates are fictional project inputs. No target weekly budget is used to build the work.
export const TEAM = [
  { id: "emma", firstName: "Emma", lastName: "Brooks", role: "Аналитик и проектировщик", rate: 42, weekly: 16, admin: 1, reserve: 0.15, color: "#2563eb" },
  { id: "john", firstName: "John", lastName: "Miller", role: "Разработчик", rate: 58, weekly: 36, admin: 2, reserve: 0.18, color: "#7c3aed" },
  { id: "liam", firstName: "Liam", lastName: "Carter", role: "Тестировщик", rate: 34, weekly: 24, admin: 1, reserve: 0.1, color: "#059669" },
  { id: "olivia", firstName: "Olivia", lastName: "Reed", role: "Руководитель проекта", rate: 48, weekly: 14, admin: 5, reserve: 0.1, color: "#d97706" },
];

export const EPICS = [
  ["foundation", "Основа проекта"], ["intake", "Создание заявки"], ["routing", "Обработка заявок"],
  ["reports", "Отчёты"], ["pilot", "Учебный запуск"],
];

// Each estimate describes a deliverable; dependencies are explicit finish-to-start handoffs.
export const WORK = [
  ["F01", "foundation", "Карта процесса обработки заявки", "emma", 6, []],
  ["F02", "foundation", "Критерии успеха и границы пилота", "olivia", 4, []],
  ["F03", "foundation", "Словарь полей и статусов", "emma", 8, ["F01"]],
  ["F04", "foundation", "Репозиторий и проверка сборки", "john", 8, []],
  ["F05", "foundation", "Тестовое окружение и модель заявки", "john", 10, ["F04", "F03"]],
  ["F06", "foundation", "Матрица проверок основного потока", "liam", 6, ["F01"]],
  ["F07", "foundation", "Проверка каркаса и тестового стенда", "liam", 4, ["F05", "F06"]],
  ["F08", "foundation", "Согласование сценариев первой версии", "olivia", 4, ["F03", "F02"]],
  ["I01", "intake", "Прототип формы новой заявки", "emma", 8, ["F03"]],
  ["I02", "intake", "Поля и сохранение черновика формы", "john", 16, ["F05", "I01"]],
  ["I03", "intake", "Проверки данных и отправка заявки", "john", 20, ["I02"]],
  ["I04", "intake", "Тексты ошибок и подсказки", "emma", 5, ["I01"]],
  ["I05", "intake", "Проверка формы и негативных вводов", "liam", 8, ["I03", "I04"]],
  ["I06", "intake", "Вложения и повторная отправка", "john", 16, ["I03"]],
  ["I07", "intake", "Проверка вложений и восстановления", "liam", 8, ["I06"]],
  ["I08", "intake", "Уточнения формы по проверкам", "john", 8, ["I05"]],
  ["I09", "intake", "Регрессия сценария создания заявки", "liam", 12, ["I07", "I08"]],
  ["I10", "intake", "Приёмка первой пользовательской возможности", "olivia", 2, ["I09"]],
  ["R01", "routing", "Правила очередей и назначения", "emma", 10, ["F08"]],
  ["R02", "routing", "Матрица ролей и прав", "emma", 6, ["R01"]],
  ["R03", "routing", "Очередь и фильтры заявок", "john", 24, ["I03", "R01"]],
  ["R04", "routing", "Маршрутизация заявок по правилам", "john", 20, ["R03"]],
  ["R05", "routing", "Проверка очереди и фильтров", "liam", 10, ["R03"]],
  ["R06", "routing", "Роли доступа к заявкам", "john", 16, ["R02", "R03"]],
  ["R07", "routing", "Проверка прав и изоляции заявок", "liam", 12, ["R06"]],
  ["R08", "routing", "История переходов и комментарии", "john", 20, ["R04"]],
  ["R09", "routing", "Проверка маршрутов и исключений", "liam", 12, ["R04", "R08"]],
  ["R10", "routing", "Исправления обработки конфликтов", "john", 12, ["R09"]],
  ["R11", "routing", "Повторная проверка обработки заявки", "liam", 8, ["R10", "R07"]],
  ["R12", "routing", "Приёмка обработки заявок", "olivia", 3, ["R11", "I10"]],
  ["B01", "reports", "Макет отчёта для руководителя", "emma", 8, ["F08"]],
  ["B02", "reports", "Определения показателей и примеры", "emma", 6, ["B01"]],
  ["B03", "reports", "События для расчёта показателей", "john", 12, ["B02", "R03"]],
  ["B04", "reports", "Расчёт сроков и количества заявок", "john", 20, ["B03"]],
  ["B05", "reports", "Проверка формул на учебных данных", "liam", 8, ["B04"]],
  ["B06", "reports", "Экран отчёта и фильтры периода", "john", 24, ["B04"]],
  ["B07", "reports", "Выгрузка отчёта и права доступа", "john", 16, ["B06", "R06"]],
  ["B08", "reports", "Проверка фильтров и выгрузки", "liam", 10, ["B07"]],
  ["B09", "reports", "Регрессия отчётов и границ дат", "liam", 12, ["B08", "B05"]],
  ["B10", "reports", "Приёмка управленческого отчёта", "olivia", 3, ["B09"]],
  ["P01", "pilot", "Уведомления о смене статуса", "john", 8, ["R08"]],
  ["P02", "pilot", "Инструкция пользователя", "emma", 8, ["I10", "R12"]],
  ["P03", "pilot", "Сценарий учебного пилота", "olivia", 4, ["R12", "B10"]],
  ["P04", "pilot", "Сквозная проверка готового сервиса", "liam", 12, ["P01", "P03"]],
  ["P05", "pilot", "Исправления первой итерации пилота", "john", 16, ["P04"]],
  ["P06", "pilot", "Проверка исправлений и второй пилот", "liam", 16, ["P05"]],
  ["P07", "pilot", "Уточнение инструкции по пилоту", "emma", 4, ["P02", "P06"]],
  ["P08", "pilot", "Обработка обратной связи второй итерации", "john", 12, ["P06"]],
  ["P09", "pilot", "Проверка готовности к запуску", "liam", 12, ["P08"]],
  ["P10", "pilot", "Настройки запуска и контрольная проверка", "john", 10, ["P09"]],
  ["P11", "pilot", "План поддержки после запуска", "olivia", 4, ["P03", "P07"]],
  ["P12", "pilot", "Итоговая приёмка учебного сервиса", "olivia", 6, ["P10", "P11", "P07"]],
];

const ABSENCES = [
  { resourceId: "emma", startDate: "2026-11-16", endDate: "2026-11-17", type: "vacation" },
  { resourceId: "john", startDate: "2026-12-28", endDate: "2027-01-01", type: "vacation" },
  { resourceId: "liam", startDate: "2027-01-04", endDate: "2027-01-05", type: "dayoff" },
];

export const independentDailyCapacity = (person, day, reserve = false) => {
  if (!isWeekday(day) || ABSENCES.some(a => a.resourceId === person.id && a.startDate <= day && a.endDate >= day)) return 0;
  return hours((person.weekly - person.admin) / 5 * (reserve ? 1 - person.reserve : 1));
};

const allocateBaseline = () => {
  const used = new Map();
  const placed = new Map();
  return WORK.map(([id, epic, name, resourceId, work, predecessors], order) => {
    const person = TEAM.find(p => p.id === resourceId);
    let cursor = PROJECT_START;
    for (const predecessor of predecessors) {
      const previous = placed.get(predecessor);
      if (!previous) throw new Error(`Unordered dependency ${predecessor}`);
      const availableFrom = nextDay(previous.finish);
      if (availableFrom > cursor) cursor = availableFrom;
    }
    const daily = {};
    let remaining = work;
    for (let guard = 0; remaining > 0.00001 && guard < 730; guard++, cursor = nextDay(cursor)) {
      const stamp = `${resourceId}/${cursor}`;
      const available = Math.max(0, independentDailyCapacity(person, cursor, true) - (used.get(stamp) || 0));
      const allocated = hours(Math.min(remaining, available));
      if (allocated <= 0) continue;
      daily[cursor] = allocated;
      used.set(stamp, hours((used.get(stamp) || 0) + allocated));
      remaining = hours(remaining - allocated);
    }
    if (remaining > 0.00001) throw new Error(`Cannot place ${id}`);
    const dates = Object.keys(daily);
    const start = dates[0];
    const finish = dates.at(-1);
    placed.set(id, { finish });
    // Explicit breaks keep the visible task window identical to its dated work profile.
    const breaks = [];
    let duration = 0;
    for (let d = start; d <= finish; d = nextDay(d)) {
      if (!isWeekday(d)) continue;
      if (!daily[d]) breaks.push(d);
      else duration++;
    }
    return { id: `cedar-${id}`, name, startDate: date(start), duration, dependencies: predecessors.map(p => ({ predecessorId: `cedar-${p}`, type: "FS", lag: 1 })),
      status: "todo", groupId: "cedar-delivery", parentId: `cedar-${epic}`, isParent: false, isCollapsed: false, level: 1, order,
      taskTypeId: null, work, workPlan: { source: "manual" }, remainingHours: work, assignedResources: [resourceId],
      progress: 0, constraintType: "ASAP", constraintDate: date(start), plannedDailyHours: daily, breakDates: breaks };
  });
};

export const createCedarProject = (asOf = REFERENCE_DATE) => {
  const leaves = allocateBaseline();
  const parents = EPICS.map(([id, name], order) => ({
    id: `cedar-${id}`, name, startDate: date(PROJECT_START), duration: 1, dependencies: [], status: "todo",
    groupId: "cedar-delivery", parentId: null, isParent: true, isCollapsed: false, level: 0, order, progress: 0,
  }));
  const resources = TEAM.map(p => ({ id: p.id, firstName: p.firstName, lastName: p.lastName,
    roleId: `role-${p.id}`, color: p.color, maxUnits: p.weekly, hourlyRate: p.rate, isActive: true }));
  const assignments = leaves.map(task => {
    const actualDaily = Object.fromEntries(Object.entries(task.plannedDailyHours).filter(([day]) => day < asOf));
    const actualHours = hours(Object.values(actualDaily).reduce((sum, h) => sum + h, 0));
    task.remainingHours = hours(task.work - actualHours);
    task.status = task.remainingHours === 0 ? "done" : actualHours > 0 ? "in-progress" : "todo";
    task.progress = task.work ? money(actualHours / task.work * 100) : 0;
    if (actualHours > 0) task.actualStart = date(Object.keys(actualDaily)[0]);
    if (task.status === "done") task.actualFinish = date(Object.keys(actualDaily).at(-1));
    return { taskId: task.id, resourceId: task.assignedResources[0], units: 100, actualHours, actualDaily };
  });
  const administrativeWorkloadFacts = [];
  for (let day = PROJECT_START; day < asOf; day = nextDay(day)) {
    if (!isWeekday(day)) continue;
    for (const p of TEAM) {
      if (!independentDailyCapacity(p, day)) continue;
      administrativeWorkloadFacts.push({ id: `admin-${p.id}-${day}`, resourceId: p.id, date: date(day), category: "other", hours: p.admin / 5 });
    }
  }
  const services = [
    ["setup", "Подготовка учебного стенда", "2026-10-07", 180],
    ["nov", "Тестовый стенд · ноябрь", "2026-11-02", 74],
    ["dec", "Тестовый стенд · декабрь", "2026-12-01", 74],
    ["jan", "Тестовый стенд · январь", "2027-01-04", 74],
    ["feb", "Тестовый стенд · февраль", "2027-02-01", 74],
  ];
  return {
    projectName: `Cedar · учебный сервис заявок · состояние ${asOf}`,
    projectStartDate: date(PROJECT_START), planningPolicy: { activeBlockLimitPerResource: 3 },
    tasksData: EPICS.flatMap(([id]) => [parents.find(p => p.id === `cedar-${id}`), ...leaves.filter(t => t.parentId === `cedar-${id}`)]),
    groups: [{ id: "cedar-delivery", name: "Cedar · учебный проект", color: "#2563eb", isCollapsed: false, order: 0 }],
    resources, roles: TEAM.map(p => ({ id: `role-${p.id}`, name: p.role, color: p.color })), taskTypes: [], workNorms: [], epicTemplates: [],
    resourceRates: TEAM.map(p => ({ id: `rate-${p.id}`, resourceId: p.id, effectiveDate: date(PROJECT_START), hourlyRate: p.rate })),
    resourceLoads: TEAM.map(p => ({ id: `load-${p.id}`, resourceId: p.id, effectiveDate: date(PROJECT_START), maxUnits: p.weekly })),
    administrativeWorkloadNorms: TEAM.map(p => ({ id: `norm-${p.id}`, resourceId: p.id, effectiveDate: date(PROJECT_START), mode: "hours",
      capacityPercent: 0, fixedWeeklyHours: p.admin, dailyHoursPerWorkingDay: 0, weeklyCategoryHours: 0, otherWeeklyHours: 0 })),
    administrativeWorkloadFacts,
    resourceCalendars: TEAM.map(p => ({ resourceId: p.id, workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: p.weekly / 5,
      exceptions: ABSENCES.filter(a => a.resourceId === p.id).map((a, i) => ({ id: `absence-${p.id}-${i}`, type: a.type,
        startDate: date(a.startDate), endDate: date(a.endDate), description: "Вымышленное отсутствие для учебного проекта" })) })),
    serviceExpenses: services.map(([id, name, day, amount]) => ({ id: `service-${id}`, name, date: date(day), amount, kind: day < asOf ? "actual" : "plan" })),
    assignments, resourcePayments: [], reportingPeriods: reportingCalendar.getReportingPeriodsForYear(date(REFERENCE_DATE)),
    weeklyProfile: null, weeklyReportHistory: [], weeklyReportLineConfig: [],
  };
};

export const independentPeriodCost = (snapshot, start, end) => {
  let labor = 0;
  let workHours = 0;
  const byPerson = Object.fromEntries(TEAM.map(p => [p.id, { hours: 0, taskCost: 0, adminHours: 0, adminCost: 0 }]));
  for (const task of snapshot.tasksData.filter(t => !t.isParent)) {
    const p = TEAM.find(person => person.id === task.assignedResources[0]);
    for (const [day, amount] of Object.entries(task.plannedDailyHours)) {
      if (day < start || day > end) continue;
      byPerson[p.id].hours += amount;
      byPerson[p.id].taskCost += amount * p.rate;
      workHours += amount;
    }
  }
  for (let day = start; day <= end; day = nextDay(day)) {
    if (!isWeekday(day)) continue;
    for (const p of TEAM) {
      if (!independentDailyCapacity(p, day)) continue;
      byPerson[p.id].adminHours += p.admin / 5;
      byPerson[p.id].adminCost += p.admin / 5 * p.rate;
    }
  }
  for (const row of Object.values(byPerson)) {
    row.hours = hours(row.hours); row.adminHours = hours(row.adminHours);
    row.taskCost = money(row.taskCost); row.adminCost = money(row.adminCost);
    labor += row.taskCost + row.adminCost;
  }
  const services = snapshot.serviceExpenses.filter(s => key(s.date) >= start && key(s.date) <= end).reduce((sum, s) => sum + s.amount, 0);
  return { workHours: hours(workHours), laborCost: money(labor), serviceCost: money(services), totalCost: money(labor + services), people: byPerson };
};

export const summarizeCedar = snapshot => {
  const leaves = snapshot.tasksData.filter(t => !t.isParent);
  const end = leaves.flatMap(t => Object.keys(t.plannedDailyHours)).sort().at(-1);
  const weeks = reportingCalendar.getReportingPeriodsForRange({ startDate: PROJECT_START, endDate: end, kinds: ["week"] });
  return { version: DEMO_VERSION, referenceDate: REFERENCE_DATE, start: PROJECT_START, end, weekCount: weeks.length,
    taskCount: leaves.length, totalTaskHours: hours(leaves.reduce((sum, t) => sum + t.work, 0)),
    weeks: weeks.map(p => ({ id: p.id, label: p.label, start: reportingCalendar.formatDateKey(p.startDate), end: reportingCalendar.formatDateKey(p.endDate),
      ...independentPeriodCost(snapshot, reportingCalendar.formatDateKey(p.startDate), reportingCalendar.formatDateKey(p.endDate)) })),
    project: independentPeriodCost(snapshot, PROJECT_START, end) };
};

/** @param {import('../../../src/lib/types').ProjectSnapshot} [snapshot] */
export const createCedarRequest = (snapshot = createCedarProject(DEMO_AS_OF), step = "baseline", startDate = DEMO_AS_OF) => {
  const weeks = summarizeCedar(snapshot).weeks.filter(w => w.start >= startDate).slice(0, 4);
  const budgetRows = weeks.map(w => ({ id: w.id, label: w.label, startDate: w.start, endDate: w.end, budget: w.totalCost }));
  // A temporary cash restriction covers administration and two analyst hours.
  const essentialCost = TEAM.reduce((sum, p) => sum + p.admin * p.rate, 0) + 2 * TEAM.find(p => p.id === "emma").rate;
  const deferredCost = money(budgetRows[0].budget - essentialCost);
  if (step !== "baseline") budgetRows[0].budget = money(budgetRows[0].budget - deferredCost);
  if (["recovery", "capacity"].includes(step)) budgetRows[1].budget = money(budgetRows[1].budget + deferredCost);
  if (step === "capacity") {
    let capacityCost = 0;
    for (let day = weeks[2].start; day <= weeks[2].end; day = nextDay(day)) {
      for (const p of TEAM) if (independentDailyCapacity(p, day)) capacityCost += p.weekly / 5 * p.rate;
    }
    budgetRows[2].budget = money(capacityCost + weeks[2].serviceCost + deferredCost);
  }
  const cycle = reportingCalendar.resolveReportingPeriodForDate("cycle", date(startDate));
  return { kind: "cycle", range: { kind: "cycle", id: cycle.id, label: cycle.label,
    startDate, endDate: weeks.at(-1).end }, freezeMode: "boundary", freezeBoundary: startDate,
    activeBlockLimitPerResource: 3, budgetRows, availabilityDrafts: [] };
};
