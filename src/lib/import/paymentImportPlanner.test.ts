import { describe, expect, it } from "vitest";

import type { Resource, ResourcePayment, ResourceRateEntry, Role } from "@/lib/types";
import { formatProjectDateKey } from "@/lib/schedule/projectTimeZone";
import {
  buildPaymentImportPreview,
  buildPaymentImportResult,
  rebuildPaymentImportPreviewAfterMasterData,
} from "@/lib/import/paymentImportPlanner";

const resources: Resource[] = [
  {
    id: "res-1",
    firstName: "Анна",
    lastName: "Иванова",
    nickname: "Anna Ivanova",
    roleId: null,
    color: "#111111",
    maxUnits: 40,
    hourlyRate: 50,
    isActive: true,
  },
  {
    id: "res-2",
    firstName: "Борис",
    lastName: "Петров",
    nickname: "Boris Petrov",
    roleId: null,
    color: "#222222",
    maxUnits: 40,
    hourlyRate: 60,
    isActive: true,
  },
];

const roles: Role[] = [
  {
    id: "role-pm",
    name: "Project Manager",
    color: "#FACC15",
  },
];

const resourceRates: ResourceRateEntry[] = [
  {
    id: "rate-res-1",
    resourceId: "res-1",
    effectiveDate: new Date(2026, 2, 1),
    hourlyRate: 50,
  },
  {
    id: "rate-res-2",
    resourceId: "res-2",
    effectiveDate: new Date(2026, 2, 1),
    hourlyRate: 60,
  },
];

describe("paymentImportPlanner", () => {
  it("строит preview по CSV выплат, считает строки до фильтра и поддерживает фильтр по проекту", () => {
    const csvText = [
      "Название проекта,ФИО сотрудника,Сумма оплаты,Период,Код проекта,Должность",
      "Разработка нового ББ,Анна Иванова,1000,ФОТ 04.03-17.03.2026,2025-BB New-01,Developer",
      "УК - Развитие BB6.0,Борис Петров,500,ФОТ 04.03-17.03.2026,2026-BB New - Развитие -01,Developer",
    ].join("\n");

    const preview = buildPaymentImportPreview({
      csvText,
      fileName: "payments.csv",
      resources,
    });

    expect(preview.rowsTotal).toBe(2);
    expect(preview.rowsSelected).toBe(2);
    expect(preview.projectOptions).toHaveLength(2);
    expect(preview.selectedProjectKeys).toHaveLength(2);
    expect(preview.entries).toHaveLength(2);
    expect(preview.totalAmount).toBe(1500);
    expect(preview.entries[0]?.paymentDate).toEqual(new Date(2026, 2, 17));

    const filteredPreview = buildPaymentImportPreview({
      csvText,
      fileName: "payments.csv",
      resources,
      selectedProjectKeys: [preview.projectOptions[0].key],
    });

    expect(filteredPreview.rowsTotal).toBe(2);
    expect(filteredPreview.rowsSelected).toBe(1);
    expect(filteredPreview.entries).toHaveLength(1);
    expect(filteredPreview.totalAmount).toBe(1000);
  });

  it("по умолчанию создает неизвестного сотрудника, но позволяет вручную сопоставить его с существующим", () => {
    const csvText = [
      "ФИО сотрудника,Должность,Код проекта,Период,Название проекта,Сумма оплаты",
      "Неизвестный Сотрудник,Developer,2025-BB New-01,ФОТ 04.03-17.03.2026,Разработка нового ББ,700",
    ].join("\n");

    const preview = buildPaymentImportPreview({
      csvText,
      fileName: "payments.csv",
      resources,
    });

    expect(preview.hasBlockingPeople).toBe(false);
    expect(preview.people[0]?.matchedResourceId).toBe(null);
    expect(preview.people[0]?.createResource).toBe(true);

    const confirmedPreview = buildPaymentImportPreview({
      csvText,
      fileName: "payments.csv",
      resources,
      personOverrides: {
        [preview.people[0].id]: { matchedResourceId: "res-2", createResource: false },
      },
    });

    expect(confirmedPreview.hasBlockingPeople).toBe(false);
    expect(confirmedPreview.people[0]?.matchedResourceId).toBe("res-2");
    expect(confirmedPreview.people[0]?.createResource).toBe(false);
  });

  it("не дублирует повторный импорт и режим replace чистит только выбранную область", () => {
    const csvText = [
      "ФИО сотрудника,Должность,Код проекта,Период,Название проекта,Сумма оплаты",
      "Анна Иванова,Developer,2025-BB New-01,ФОТ 04.03-17.03.2026,Разработка нового ББ,1000",
    ].join("\n");

    const preview = buildPaymentImportPreview({
      csvText,
      fileName: "payments.csv",
      resources,
    });

    const firstResult = buildPaymentImportResult({
      preview,
      existingPayments: [],
      mode: "append",
    });
    expect(firstResult.resourcePaymentsNext).toHaveLength(1);
    expect(firstResult.resourcePaymentsNext[0]?.amount).toBe(1000);

    const repeatedResult = buildPaymentImportResult({
      preview,
      existingPayments: firstResult.resourcePaymentsNext,
      mode: "append",
    });
    expect(repeatedResult.resourcePaymentsNext).toHaveLength(1);
    expect(repeatedResult.resourcePaymentsNext[0]?.amount).toBe(1000);

    const existingPayments: ResourcePayment[] = [
      ...firstResult.resourcePaymentsNext,
      {
        id: "manual-1",
        resourceId: "res-1",
        date: new Date(2026, 2, 17),
        amount: 300,
        note: "manual payment",
      },
      {
        id: "payment-import-other",
        resourceId: "res-2",
        date: new Date(2026, 2, 31),
        amount: 400,
        note:
          'payment_csv_import::{"v":1,"kind":"payment_csv_import","personKey":"boris petrov","projectCode":"OTHER","projectName":"Другой проект","periodLabel":"ФОТ 18.03-31.03.2026","fileName":"other.csv"}',
      },
    ];

    const updatedPreview = buildPaymentImportPreview({
      csvText: [
        "ФИО сотрудника,Должность,Код проекта,Период,Название проекта,Сумма оплаты",
        "Анна Иванова,Developer,2025-BB New-01,ФОТ 04.03-17.03.2026,Разработка нового ББ,1200",
      ].join("\n"),
      fileName: "payments.csv",
      resources,
    });

    const replaced = buildPaymentImportResult({
      preview: updatedPreview,
      existingPayments,
      mode: "replace",
    });

    expect(replaced.replacedCount).toBe(1);
    expect(replaced.resourcePaymentsNext).toHaveLength(3);
    expect(replaced.resourcePaymentsNext.find((item) => item.id === "manual-1")).toBeTruthy();
    expect(replaced.resourcePaymentsNext.find((item) => item.id === "payment-import-other")).toBeTruthy();
    expect(replaced.resourcePaymentsNext.find((item) => item.id.startsWith("payment-import-"))?.amount).toBe(1200);
  });

  it("распознает формат листа 1,26, группирует выплаты по названию проекта и использует сумму в долларах", () => {
    const csvText = [
      "ФИО сотрудника,Должность,Период,Код проекта,Название проекта,Ставка в час,Время,Сумма в дол",
      "Анна Иванова,Developer,ФОТ 01.04-14.04.2026,Нет кода,MBA Rus,50,2:00:00,100",
      "Борис Петров,Developer,ФОТ 01.04-14.04.2026,2025-BB New-01,MBA Rus,60,1:00:00,60",
    ].join("\n");

    const preview = buildPaymentImportPreview({
      csvText,
      fileName: "payments-126.csv",
      resources,
      roles,
      resourceRates,
    });

    expect(preview.hasBlockingColumnIssues).toBe(false);
    expect(preview.projectOptions).toHaveLength(1);
    expect(preview.projectOptions[0]?.projectName).toBe("MBA Rus");
    expect(preview.projectOptions[0]?.projectCodes).toEqual(["2025-BB New-01", "Нет кода"]);
    expect(preview.entries).toHaveLength(2);
    expect(preview.totalAmount).toBe(160);
    expect(preview.entries[0]?.periodStartDate).toEqual(new Date(2026, 3, 1));
    expect(preview.entries[0]?.paymentDate).toEqual(new Date(2026, 3, 14));
  });

  it("по умолчанию выбирает только проект с названием текущего проекта и поднимает его наверх", () => {
    const csvText = [
      "ФИО сотрудника,Должность,Период,Код проекта,Название проекта,Ставка в час,Время,Сумма в дол",
      "Борис Петров,Project Manager,ФОТ 01.04-14.04.2026,2025-BB New-01,Другой проект,60,1:00:00,60",
      "Анна Иванова,Project Manager,ФОТ 01.04-14.04.2026,2025-BB New-01,Разработка нового ББ,50,2:00:00,100",
    ].join("\n");

    const preview = buildPaymentImportPreview({
      csvText,
      fileName: "payments-126.csv",
      resources,
      roles,
      resourceRates,
      currentProjectName: "Разработка нового ББ",
    });

    expect(preview.projectOptions.map((option) => option.projectName)).toEqual([
      "Разработка нового ББ",
      "Другой проект",
    ]);
    expect(preview.selectedProjectKeys).toEqual([preview.projectOptions[0]!.key]);
    expect(preview.entries).toHaveLength(1);
    expect(preview.entries[0]?.projectName).toBe("Разработка нового ББ");
    expect(preview.totalAmount).toBe(100);
    expect(preview.totalHours).toBe(2);
  });

  it("строит компактную сводку сотрудников по выбранным строкам", () => {
    const csvText = [
      "ФИО сотрудника,Должность,Период,Код проекта,Название проекта,Ставка в час,Время,Сумма в дол",
      "Анна Иванова,Project Manager,ФОТ 01.04-14.04.2026,2025-BB New-01,Разработка нового ББ,50,1:30:00,75",
      "Анна Иванова,Project Manager,ФОТ 15.04-28.04.2026,Нет кода,Разработка нового ББ,50,0:30:00,25",
      "Борис Петров,Project Manager,ФОТ 01.04-14.04.2026,2025-BB New-01,Другой проект,60,1:00:00,60",
    ].join("\n");

    const preview = buildPaymentImportPreview({
      csvText,
      fileName: "payments-126.csv",
      resources,
      roles,
      resourceRates,
      currentProjectName: "Разработка нового ББ",
    });

    expect(preview.employeeSummaries).toEqual([
      {
        id: "payment-summary-payment-person-анна иванова-project manager-50",
        personId: "payment-person-анна иванова",
        sourceName: "Анна Иванова",
        roleName: "Project Manager",
        csvRate: 50,
        hours: 2,
        totalAmount: 100,
        rowCount: 2,
      },
    ]);
    expect(preview.totalHours).toBe(2);
  });

  it("показывает изменение ставки с начала ФОТ-периода и дает отменить отдельную выплату", () => {
    const csvText = [
      "ФИО сотрудника,Должность,Период,Код проекта,Название проекта,Ставка в час,Время,Сумма в дол",
      "Анна Иванова,Developer,ФОТ 01.04-14.04.2026,2025-BB New-01,Разработка нового ББ,55,2:00:00,110",
    ].join("\n");

    const initialPreview = buildPaymentImportPreview({
      csvText,
      fileName: "payments.csv",
      resources,
      roles,
      resourceRates,
    });

    expect(initialPreview.entries[0]?.rateDecision).toEqual({
      currentRate: 50,
      csvRate: 55,
      effectiveDate: new Date(2026, 3, 1),
      action: "update-rate",
    });

    const skippedPreview = buildPaymentImportPreview({
      csvText,
      fileName: "payments.csv",
      resources,
      roles,
      resourceRates,
      rateActionOverrides: {
        [initialPreview.entries[0]!.importId]: "skip-payment",
      },
    });
    const skippedResult = buildPaymentImportResult({
      preview: skippedPreview,
      existingPayments: [],
      mode: "append",
      resources,
      roles,
      resourceRates,
      resourceLoads: [],
      resourceCalendars: [],
    });

    expect(skippedPreview.totalAmount).toBe(0);
    expect(skippedResult.resourcePaymentsNext).toHaveLength(0);
    expect(skippedResult.resourceRatesNext).toEqual(resourceRates);
  });

  it("replaces every rate of the project day during an approved rate import and preserves other dates", () => {
    const old: ResourceRateEntry[] = [...resourceRates,
      { id: "day-first", resourceId: "res-1", effectiveDate: new Date("2026-03-31T22:00:00Z"), hourlyRate: 10 },
      { id: "day-duplicate", resourceId: "res-1", effectiveDate: new Date("2026-04-01T15:00:00Z"), hourlyRate: 11 },
      { id: "future", resourceId: "res-1", effectiveDate: new Date("2026-04-15T12:00:00Z"), hourlyRate: 70 },
    ];
    const csvText = [
      "ФИО сотрудника,Должность,Период,Код проекта,Название проекта,Ставка в час,Время,Сумма в дол",
      "Анна Иванова,Developer,ФОТ 01.04-14.04.2026,2025-BB New-01,Разработка нового ББ,55,2:00:00,110",
    ].join("\n");
    const preview = buildPaymentImportPreview({ csvText, fileName: "rates.csv", resources, roles, resourceRates: old });
    expect(preview.entries[0].rateDecision?.currentRate).toBe(11);
    const result = buildPaymentImportResult({ preview, existingPayments: [], mode: "append", resources, roles,
      resourceRates: old, resourceLoads: [], resourceCalendars: [],
      effects: { payments: false, rates: true, masterData: false } });
    const targetDay = result.resourceRatesNext.filter(entry => entry.resourceId === "res-1" && formatProjectDateKey(entry.effectiveDate) === "2026-04-01");
    expect(targetDay).toHaveLength(1);
    expect(targetDay[0]).toMatchObject({ id: "day-first", hourlyRate: 55 });
    for (const id of ["future", "rate-res-1", "rate-res-2"]) {
      expect(result.resourceRatesNext.find(entry => entry.id === id)).toEqual(old.find(entry => entry.id === id));
    }
    expect(old).toHaveLength(5);
  });

  it("сохраняет десятичную ставку из CSV без округления и сдвига колонок", () => {
    const csvText = [
      "ФИО сотрудника,Должность,Период,Код проекта,Название проекта,Ставка в час,Время,Сумма в дол",
      "Анна Иванова,Project Manager,ФОТ 15.04-28.04.2026,2025-BB New-01,Разработка нового ББ,7,5,1:00:00,7.5",
    ].join("\n");

    const preview = buildPaymentImportPreview({
      csvText,
      fileName: "payments.csv",
      resources,
      roles,
      resourceRates,
    });

    expect(preview.skipped).toHaveLength(0);
    expect(preview.entries[0]).toMatchObject({
      csvRate: 7.5,
      hours: 1,
      amount: 7.5,
    });
    expect(preview.employeeSummaries[0]).toMatchObject({
      csvRate: 7.5,
      hours: 1,
      totalAmount: 7.5,
    });
  });

  it("предлагает обновить должность существующего сотрудника или игнорировать должность из CSV", () => {
    const resourcesWithRole = resources.map((resource) =>
      resource.id === "res-1" ? { ...resource, roleId: "role-pm" } : resource,
    );
    const csvText = [
      "ФИО сотрудника,Должность,Период,Код проекта,Название проекта,Ставка в час,Время,Сумма в дол",
      "Анна Иванова,Ведущий дизайнер по работе с генеративным изображением,ФОТ 15.04-28.04.2026,2025-BB New-01,Разработка нового ББ,50,1:00:00,50",
    ].join("\n");

    const preview = buildPaymentImportPreview({
      csvText,
      fileName: "payments.csv",
      resources: resourcesWithRole,
      roles,
      resourceRates,
    });
    const createdRole = preview.newRoles.find((role) => role.name === "Ведущий дизайнер по работе с генеративным изображением");

    expect(preview.roleDecisionCount).toBe(1);
    expect(preview.people[0]).toMatchObject({
      matchedResourceId: "res-1",
      roleDecision: {
        currentRoleId: "role-pm",
        currentRoleName: "Project Manager",
        csvRoleId: createdRole?.id,
        csvRoleName: "Ведущий дизайнер по работе с генеративным изображением",
        action: "update-role",
      },
    });

    const updatedResult = buildPaymentImportResult({
      preview,
      existingPayments: [],
      mode: "append",
      resources: resourcesWithRole,
      roles,
      resourceRates,
      resourceLoads: [],
      resourceCalendars: [],
    });

    expect(updatedResult.roleUpdateCount).toBe(1);
    expect(updatedResult.resourcesNext.find((resource) => resource.id === "res-1")?.roleId).toBe(createdRole?.id);

    const ignoredPreview = buildPaymentImportPreview({
      csvText,
      fileName: "payments.csv",
      resources: resourcesWithRole,
      roles,
      resourceRates,
      roleActionOverrides: {
        [preview.people[0]!.id]: "ignore-role",
      },
    });

    const ignoredResult = buildPaymentImportResult({
      preview: ignoredPreview,
      existingPayments: [],
      mode: "append",
      resources: resourcesWithRole,
      roles,
      resourceRates,
      resourceLoads: [],
      resourceCalendars: [],
    });

    expect(ignoredPreview.roleDecisionCount).toBe(1);
    expect(ignoredPreview.newRoles).toHaveLength(0);
    expect(ignoredPreview.people[0]).toMatchObject({
      roleId: "role-pm",
      roleDecision: {
        action: "ignore-role",
      },
    });
    expect(ignoredResult.roleUpdateCount).toBe(0);
    expect(ignoredResult.resourcesNext.find((resource) => resource.id === "res-1")?.roleId).toBe("role-pm");
  });

  it("создает новую должность и нового сотрудника автоматически вместе с выплатой", () => {
    const csvText = [
      "ФИО сотрудника,Должность,Период,Код проекта,Название проекта,Ставка в час,Время,Сумма в дол",
      "Новый Методист,Методист,ФОТ 15.04-28.04.2026,2025-BB New-01,Разработка нового ББ,9,3:00:00,27",
    ].join("\n");

    const preview = buildPaymentImportPreview({
      csvText,
      fileName: "payments.csv",
      resources,
      roles,
      resourceRates,
    });

    expect(preview.hasBlockingPeople).toBe(false);
    expect(preview.newRoles.map((role) => role.name)).toEqual(["Методист"]);
    expect(preview.people[0]?.createResource).toBe(true);
    expect(preview.people[0]?.roleId).toBe(preview.newRoles[0]?.id);

    const result = buildPaymentImportResult({
      preview,
      existingPayments: [],
      mode: "append",
      resources,
      roles,
      resourceRates,
      resourceLoads: [],
      resourceCalendars: [],
    });

    expect(result.rolesNext.map((role) => role.name)).toContain("Методист");
    expect(result.resourcesNext).toHaveLength(3);
    expect(result.resourcesNext.find((resource) => resource.firstName === "Новый" && resource.lastName === "Методист"))
      .toMatchObject({
        hourlyRate: 9,
        roleId: preview.newRoles[0]?.id,
      });
    expect(result.resourcePaymentsNext).toHaveLength(1);
    expect(result.resourceRatesNext.some((entry) => entry.hourlyRate === 9)).toBe(true);
  });

  it("суммирует повторяющиеся строки одного сотрудника по названию проекта и периоду", () => {
    const csvText = [
      "ФИО сотрудника,Должность,Период,Код проекта,Название проекта,Ставка в час,Время,Сумма в дол",
      "Анна Иванова,Project Manager,ФОТ 15.04-28.04.2026,Нет кода,MBA Rus,50,1:00:00,50",
      "Анна Иванова,Project Manager,ФОТ 15.04-28.04.2026,2025-BB New-01,MBA Rus,50,2:00:00,100",
    ].join("\n");

    const preview = buildPaymentImportPreview({
      csvText,
      fileName: "payments.csv",
      resources,
      roles,
      resourceRates,
    });

    expect(preview.projectOptions).toHaveLength(1);
    expect(preview.entries).toHaveLength(1);
    expect(preview.entries[0]).toMatchObject({
      amount: 150,
      hours: 3,
      projectCodes: ["2025-BB New-01", "Нет кода"],
      rowNumbers: [2, 3],
    });

    const result = buildPaymentImportResult({
      preview,
      existingPayments: [],
      mode: "append",
      resources,
      roles,
      resourceRates,
      resourceLoads: [],
      resourceCalendars: [],
    });

    expect(result.resourcePaymentsNext).toHaveLength(1);
    expect(result.resourcePaymentsNext[0]?.amount).toBe(150);
  });

  it("продолжает импорт тем же CSV после отдельного применения справочников и сохраняет решения", () => {
    const resourcesWithRole = resources.map((resource) =>
      resource.id === "res-1" ? { ...resource, roleId: "role-pm" } : resource,
    );
    const csvText = [
      "ФИО сотрудника,Должность,Период,Код проекта,Название проекта,Ставка в час,Время,Сумма в дол",
      "Анна Иванова,Методист,ФОТ 15.04-28.04.2026,2025-BB-01,MBA Rus,75,2:00:00,150",
      "Новый Методист,Методист,ФОТ 15.04-28.04.2026,2025-BB-01,MBA Rus,9,3:00:00,27",
    ].join("\n");
    const initialPreview = buildPaymentImportPreview({
      csvText,
      fileName: "payments.csv",
      resources: resourcesWithRole,
      roles,
      resourceRates,
    });
    const anna = initialPreview.people.find((person) => person.sourceName === "Анна Иванова");
    const annaEntry = initialPreview.entries.find((entry) => entry.sourceName === "Анна Иванова");
    expect(anna?.roleDecision).toBeTruthy();
    expect(annaEntry?.rateDecision).toBeTruthy();

    const decidedPreview = buildPaymentImportPreview({
      csvText,
      fileName: "payments.csv",
      resources: resourcesWithRole,
      roles,
      resourceRates,
      roleActionOverrides: anna ? { [anna.id]: "ignore-role" } : {},
      rateActionOverrides: annaEntry ? { [annaEntry.importId]: "skip-payment" } : {},
    });
    decidedPreview.sourceHash = "sha256:test";
    const masterDataOnly = buildPaymentImportResult({
      preview: decidedPreview,
      existingPayments: [],
      mode: "append",
      resources: resourcesWithRole,
      roles,
      resourceRates,
      resourceLoads: [],
      resourceCalendars: [],
      effects: { payments: false, rates: true, masterData: true },
    });

    expect(masterDataOnly.resourcePaymentsNext).toEqual([]);
    const rebasedPreview = rebuildPaymentImportPreviewAfterMasterData({
      preview: decidedPreview,
      result: masterDataOnly,
      currentProjectName: "MBA Rus",
    });

    expect(rebasedPreview.rawCsvText).toBe(csvText);
    expect(rebasedPreview.sourceHash).toBe("sha256:test");
    expect(rebasedPreview.people.every((person) => person.matchedResourceId)).toBe(true);
    expect(rebasedPreview.people.find((person) => person.sourceName === "Анна Иванова")?.roleDecision?.action)
      .toBe("ignore-role");
    expect(rebasedPreview.entries.find((entry) => entry.sourceName === "Анна Иванова")?.rateDecision?.action)
      .toBe("skip-payment");

    const paymentOnly = buildPaymentImportResult({
      preview: rebasedPreview,
      existingPayments: [],
      mode: "append",
      resources: masterDataOnly.resourcesNext,
      roles: masterDataOnly.rolesNext,
      resourceRates: masterDataOnly.resourceRatesNext,
      resourceLoads: masterDataOnly.resourceLoadsNext,
      resourceCalendars: masterDataOnly.resourceCalendarsNext,
      effects: { payments: true, rates: false, masterData: false },
    });
    expect(paymentOnly.importedCount).toBe(1);
    expect(paymentOnly.resourcePaymentsNext).toHaveLength(1);
    expect(paymentOnly.resourcePaymentsNext[0]?.amount).toBe(27);
  });

  it("разделяет payment-only и RateFact/master-data effects", () => {
    const csvText = [
      "ФИО сотрудника,Должность,Период,Код проекта,Название проекта,Ставка в час,Время,Сумма в дол",
      "Анна Иванова,Project Manager,ФОТ 15.04-28.04.2026,2025-BB-01,MBA Rus,75,2:00:00,150",
    ].join("\n");
    const existingPayments: ResourcePayment[] = [];
    const preview = buildPaymentImportPreview({
      csvText,
      fileName: "payments.csv",
      resources,
      roles,
      resourceRates,
    });

    const paymentOnly = buildPaymentImportResult({
      preview,
      existingPayments,
      mode: "append",
      resources,
      roles,
      resourceRates,
      resourceLoads: [],
      resourceCalendars: [],
      effects: { payments: true, rates: false, masterData: false },
    });

    expect(paymentOnly.resourcePaymentsNext).toHaveLength(1);
    expect(paymentOnly.resourceRatesNext).toEqual(resourceRates);
    expect(paymentOnly.resourcesNext).toEqual(resources);
    expect(paymentOnly.rolesNext).toEqual(roles);
    expect(paymentOnly.resourceLoadsNext).toEqual([]);
    expect(paymentOnly.resourceCalendarsNext).toEqual([]);

    const masterDataOnly = buildPaymentImportResult({
      preview,
      existingPayments,
      mode: "append",
      resources,
      roles,
      resourceRates,
      resourceLoads: [],
      resourceCalendars: [],
      effects: { payments: false, rates: true, masterData: true },
    });

    expect(masterDataOnly.resourcePaymentsNext).toEqual(existingPayments);
    expect(masterDataOnly.resourceRatesNext.some(entry => entry.hourlyRate === 75)).toBe(true);
  });
});
