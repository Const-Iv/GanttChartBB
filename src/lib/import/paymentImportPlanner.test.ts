import { describe, expect, it } from "vitest";

import type { Resource, ResourcePayment } from "@/lib/types";
import {
  buildPaymentImportPreview,
  buildPaymentImportResult,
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

  it("блокирует импорт без сопоставленного сотрудника и снимает блокировку после ручного маппинга", () => {
    const csvText = [
      "ФИО сотрудника,Должность,Код проекта,Период,Название проекта,Сумма оплаты",
      "Неизвестный Сотрудник,Developer,2025-BB New-01,ФОТ 04.03-17.03.2026,Разработка нового ББ,700",
    ].join("\n");

    const preview = buildPaymentImportPreview({
      csvText,
      fileName: "payments.csv",
      resources,
    });

    expect(preview.hasBlockingPeople).toBe(true);
    expect(preview.people[0]?.matchedResourceId).toBe(null);

    const confirmedPreview = buildPaymentImportPreview({
      csvText,
      fileName: "payments.csv",
      resources,
      personOverrides: {
        [preview.people[0].id]: "res-2",
      },
    });

    expect(confirmedPreview.hasBlockingPeople).toBe(false);
    expect(confirmedPreview.people[0]?.matchedResourceId).toBe("res-2");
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
});
