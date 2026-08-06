import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const pageSource = () =>
  readFileSync(path.resolve(process.cwd(), "src/app/page.tsx"), "utf8");

const sliceBetween = (source: string, startMarker: string, endMarker: string) => {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return source.slice(start, end);
};

describe("team payment interval presentation", () => {
  it("applies the shared project-to-today preset to both matching actions", () => {
    const source = pageSource();

    expect(source).toContain("const applyProjectToTodayTeamInterval = () =>");
    expect(source).toContain("buildProjectToTodayInterval(projectStartDate)");
    expect(source.match(/applyProjectToTodayTeamInterval/g)).toHaveLength(3);
  });

  it("shows the historical payment total with the operation count in the safety dialog", () => {
    const dialog = sliceBetween(
      pageSource(),
      "{resourceDeletePrompt && (() => {",
      "{/* Модальное окно удаления сотрудника из сценария удалено"
    );

    expect(dialog).toContain("formatMoney(usage.paymentTotal)");
    expect(dialog).toContain("formatPaymentOperationCount(usage.paymentCount)");
    expect(dialog).toContain("Сумма выплат");
  });

  it("keeps the compact header and employee identity visible inside the team table scroll", () => {
    const table = sliceBetween(
      pageSource(),
      'className="max-h-[68vh] overflow-auto rounded-md border border-brand-gray"',
      '{activeTab === "services"'
    );
    const header = sliceBetween(table, "<thead", "</thead>");
    const firstResourceRow = sliceBetween(
      table,
      'data-testid="team-overview-row"',
      "{isExpanded && ("
    );

    expect(table).toContain("max-h-[68vh] overflow-auto");
    expect(table).toContain('className="min-w-[1120px] w-full table-fixed text-xs leading-tight"');
    expect(table).toContain('data-testid="team-column-grid"');
    expect(header).toContain("sticky top-0");
    expect(header.indexOf("Сотрудник")).toBeLessThan(header.indexOf("Роль"));
    expect(header.indexOf("Роль")).toBeLessThan(header.indexOf("Ресурс"));
    expect(header.indexOf("Ресурс")).toBeLessThan(header.indexOf("Проект"));
    expect(header.indexOf("Проект")).toBeLessThan(header.indexOf("Интервал"));
    expect(header.indexOf("Интервал")).toBeLessThan(header.indexOf("Выплаты · баланс"));
    expect(header.indexOf("Выплаты · баланс")).toBeLessThan(header.indexOf("Ещё"));
    expect(header).not.toContain("Правка");
    expect(header).toContain("[&>th]:border-r");
    expect(header).toContain("sticky left-0 top-0");
    expect(header).not.toContain("sticky left-28 top-0");
    expect(firstResourceRow).toContain("h-11");
    expect(table).toContain("[&>td]:border-r");
    expect(firstResourceRow).toContain('data-testid="team-cell-employee"');
    expect(firstResourceRow).toContain("resource.firstName");
    expect(firstResourceRow).toContain("resource.lastName");
    expect(firstResourceRow.match(/truncate font-semibold text-brand-black/g)).toHaveLength(2);
    expect(firstResourceRow).toContain("resourceRoleName");
    expect(firstResourceRow).toContain("formatLoadValue(currentLoad)");
    expect(firstResourceRow).toContain("formatMoney(currentRate)");
    expect(firstResourceRow).toContain("formatHoursValue(metrics.totalHours)");
    expect(firstResourceRow).toContain("formatHoursValue(metrics.intervalHours)");
    expect(firstResourceRow).toContain("formatMoney(metrics.intervalPaid)");
    expect(firstResourceRow).not.toContain("<ResponsiveInput");
    expect(firstResourceRow).not.toContain("<select");
    expect(firstResourceRow).not.toContain('aria-expanded={isExpanded}');
    expect(firstResourceRow).toContain('aria-expanded={isActionMenuOpen}');
    expect(table).not.toContain("colSpan={15}");
    expect(table).not.toContain("colSpan={17}");
    expect(table).not.toContain("colSpan={8}");
    expect(table).toContain("colSpan={7}");
  });

  it("moves every editor and secondary action behind explicit disclosures", () => {
    const table = sliceBetween(
      pageSource(),
      'className="max-h-[68vh] overflow-auto rounded-md border border-brand-gray"',
      '{activeTab === "services"'
    );
    const editor = sliceBetween(table, 'data-testid="team-editor-row"', "{isActionMenuOpen && (");
    const actions = sliceBetween(table, 'data-testid="team-actions-row"', "{isCalendarOpen && (");

    expect(editor).toContain("<ColorPalettePicker");
    expect(editor).toContain("applyLoadDraft(resource.id)");
    expect(editor).toContain("applyRateDraft(resource.id)");
    expect(editor).toContain("applyPaymentDraft(resource.id)");
    expect(editor).toContain('aria-label={`Роль сотрудника');
    expect(actions).toContain('aria-controls={`team-editor-${resource.id}`}');
    expect(actions).toContain('aria-expanded={isExpanded}');
    expect(actions).toContain('{isExpanded ? "Скрыть правки" : "Изменить"}');
    expect(actions).toContain("Календарь");
    expect(actions).toContain('"load", "rate", "payment"');
    expect(actions).toContain("История загрузки");
    expect(actions).toContain("История ставок");
    expect(actions).toContain("История выплат");
    expect(actions).toContain("openResourceDeletion(resource.id)");
    expect(actions).toContain('aria-label={`Активность сотрудника');
  });

  it("keeps child panels owned by the More disclosure", () => {
    const source = pageSource();
    const table = sliceBetween(
      source,
      'className="max-h-[68vh] overflow-auto rounded-md border border-brand-gray"',
      '{activeTab === "services"'
    );
    const actions = sliceBetween(table, 'data-testid="team-actions-row"', "{isCalendarOpen && (");

    expect(source).toContain("const closeResourceActionPanels = () =>");
    expect(source).toContain("setExpandedResourceId(null);");
    expect(source).toContain("setResourceCalendarOpenId(null);");
    expect(source).toContain("setResourceHistoryOpen(null);");
    expect(table).toContain("if (isActionMenuOpen)");
    expect(table).toContain("closeResourceActionPanels();");
    expect(actions).toContain("setResourceCalendarOpenId(isCalendarOpen ? null : resource.id)");
    expect(actions).toContain("setResourceHistoryOpen(null)");
    expect(actions).toContain("setResourceCalendarOpenId(null)");
    expect(actions).toContain("setExpandedResourceId(null)");
    expect(actions).not.toContain("setResourceActionMenuOpenId(null)");
  });
});
