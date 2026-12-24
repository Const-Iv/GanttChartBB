"use strict";

// The report is computed on demand from the private journal, without a second database.
const urgent = new Set(["SQLITE_FULL", "SQLITE_CORRUPT", "SQLITE_READONLY", "JSON_CORRUPTION",
  "IMPORT_RECEIPT_READBACK_MISMATCH", "PERIOD_REPLAN_READBACK_MISMATCH", "LOW_DISK", "SINK_UNAVAILABLE", "QUEUE_FULL"]);
const reasons = {
  SQLITE_BUSY: "База занята", SQLITE_LOCKED: "Запись заблокирована", SQLITE_FULL: "Нет места для записи",
  SQLITE_CORRUPT: "База повреждена", SQLITE_READONLY: "База доступна только для чтения",
  PROJECT_REVISION_CONFLICT: "Проект изменился в другой операции", VIEW_REVISION_CONFLICT: "Настройки вида изменились",
  PROJECT_ARCHIVED: "Проект в архиве", ACCESS_DENIED: "Недостаточно прав", AUTH_REQUIRED: "Требуется вход",
  NETWORK_ERROR: "Нет ответа по сети", REQUEST_TIMEOUT: "Истекло время ожидания",
  CLIENT_ERROR: "Ошибка в браузере", CLIENT_REJECTION: "Необработанный отказ в браузере",
  CLIENT_RESOURCE_ERROR: "Не удалось загрузить ресурс", EXTERNAL_API_ERROR: "Ошибка внешнего сервиса",
  PERIOD_REPLAN_READBACK_MISMATCH: "Проверка результата перепланирования выявила расхождение",
  IMPORT_RECEIPT_READBACK_MISMATCH: "Результат импорта расходится с проверкой",
  DELIVERY_UNKNOWN: "Доставка событий не подтверждена", BUFFER_OVERFLOW: "Очередь переполнена",
  LINKS_TRUNCATED: "Список связей сокращён", LOW_DISK: "Недостаточно места для журнала",
  SINK_UNAVAILABLE: "Запись журнала недоступна", QUEUE_FULL: "Часть событий потеряна",
  SHELL_LOAD_FAILED: "Не загрузились сведения о проекте", SECTION_LOAD_FAILED: "Не загрузился основной раздел",
  BACKGROUND_LOAD_FAILED: "Не загрузились дополнительные разделы", PERIOD_REPLAN_STALE: "Результат перепланирования устарел",
  PERIOD_REPLAN_ROLLBACK_STALE: "После применения плана данные изменились. Откат заблокирован",
  PERIOD_REPLAN_ROLLBACK_NOT_LATEST: "Отменить можно только последнее применение плана",
  PERIOD_REPLAN_ROLLBACK_UNVERIFIED: "Нет подтверждения исходных данных для отката",
  PERIOD_REPLAN_ROLLBACK_VERSION_MISSING: "Недоступна предыдущая версия плана",
  PERIOD_REPLAN_ROLLBACK_SNAPSHOT_INVALID: "Снимок для отката некорректен",
  IMPORT_REVIEW_CHANGED: "Данные изменились после проверки импорта",
  SCENARIO_TRANSFER_INVALID: "Сценарий не прошёл проверку перед переносом",
  SAVED_STATE_NOT_FOUND: "Сохранённое состояние не найдено", SAVED_STATE_PIN_LIMIT: "Достигнут предел закреплённых состояний",
  SAVED_STATE_PAYLOAD_INVALID: "Файл не содержит необходимых данных проекта", INVALID_JSON: "Неверный формат JSON",
  REQUEST_TOO_LARGE: "Превышен размер загрузки", MOVE_BLOCKED: "Перенос заблокирован ограничениями",
  SAVE_PENDING: "Сначала нужно дождаться сохранения проекта",
  REVISION_CHANGED: "Разделы проекта загрузились из разных версий",
  INVALID_WRITE_ACK: "Браузер не смог подтвердить результат записи",
  READBACK_REVISION_CHANGED: "При сверке прочитана другая версия проекта",
  FILE_CHANGED: "Файл изменился после предварительной проверки", EXTERNAL_DATA_CHANGED: "Изменились данные внешнего отчёта",
  TOTALS_MISMATCH: "Не совпали итоги отчёта", EXTERNAL_ACCESS_DENIED: "Внешний сервис отказал в доступе",
  UNKNOWN_ERROR: "Причину установить не удалось",
};
const isFailure = e => !["cancelled", "rejected"].includes(e.outcome) && (e.level === "error" || e.status >= 500 || e.outcome === "error");
const confirmed = e => e.source === "server" && e.applied !== false && e.outcome !== "noop" && ["write_ack", "transaction"].includes(e.confirmation);
const maxOperations = 50000;
const createReport = () => {
  const operations = new Map();
  const aggregate = new Map();
  let limited = false;
  let gaps = 0;
  let unlinked = 0;
  let recoveredAt;
  const observe = e => {
    if (e.source === "server" && e.code === "SINK_RECOVERED" && (!recoveredAt || e.receivedAt > recoveredAt)) recoveredAt = e.receivedAt;
    if (e.event === "client.gap" || e.event === "diagnostics.status" && e.dropped > 0 && e.code !== "RETENTION") gaps++;
    if (e.event === "client.gap" || e.event === "diagnostics.count" || e.event.startsWith("runtime.")) return;
    const counted = e.action === "background" && !e.operationId && e.event === "planning.finished"
      || e.action === "periodDraft" && e.decision === "save" && e.event === "client.action";
    if (counted && e.outcome === "success") {
      const release = e.serverRelease ?? "unknown";
      const key = release + "/" + (e.clientRelease ?? "unknown") + "/" + e.action;
      const row = aggregate.get(key) ?? { release, clientRelease: e.clientRelease, action: e.action, operations: 0, failed: 0, unknown: 0 };
      row.operations += e.repeatCount ?? 1;
      aggregate.set(key, row);
      return;
    }
    const key = e.operationId ?? e.requestId;
    if (!key) { unlinked++; return; }
    if (!operations.has(key) && operations.size >= maxOperations) { limited = true; return; }
    const op = operations.get(key) ?? { id: key };
    operations.set(key, op);
    if (e.projectKey) op.project = e.projectKey;
    if (e.action && (!op.action || e.source === "server" && e.event !== "request.started")) op.action = e.action;
    if (e.serverRelease && (!op.release || e.source === "server")) op.release = e.serverRelease;
    if (e.clientRelease && e.clientRelease !== "unknown") op.clientRelease = e.clientRelease;
    if (confirmed(e)) op.committed = true;
    if (e.source === "server" && (e.applied === false || e.outcome === "noop")) op.unchanged = true;
    if (e.source === "client" && e.outcome === "unknown") op.clientUnknown = true;
    if (!op.last || e.receivedAt >= op.last) {
      op.last = e.receivedAt;
      op.stage = e.event;
      op.outcome = e.outcome;
    }
    if (e.outcome === "rejected") {
      op.rejected = true;
      if (!op.denial || e.source === "server") op.denial = e.code;
    }
    if (e.source === "server" && e.outcome === "success") op.successAt = e.receivedAt;
    if (!isFailure(e) && !(e.source === "server" && urgent.has(e.code))) return;
    if (e.status >= 400 && e.status < 500 && !urgent.has(e.code) && e.code !== "EXTERNAL_API_ERROR") return;
    const rank = (e.source === "server" ? 4 : 0) + (e.code ? 1 : 0) + (urgent.has(e.code) ? 2 : 0);
    if (!op.failure || op.failure.rank < rank) {
      op.failure = { rank, code: e.code ?? "UNKNOWN_ERROR", at: e.receivedAt, phase: e.phase, site: e.positions?.[0],
        source: e.source };
    }
  };
  const finish = (sink, invalidLines, now = Date.now()) => {
    const groups = new Map();
    const totals = new Map(Array.from(aggregate, ([key, row]) => [key, { ...row }]));
    const signals = [];
    const verifiedRetries = new Map();
    const evidence = [];
    const ordered = [...operations.values()].sort((a, b) => (a.failure?.at ?? a.last).localeCompare(b.failure?.at ?? b.last));
    const prioritized = ordered.filter(op => op.failure || op.rejected || op.clientUnknown).slice(-50);
    const evidenceIds = new Set(prioritized.map(op => op.id));
    for (let index = ordered.length - 1; index >= 0 && evidenceIds.size < 50; index--) {
      const op = ordered[index];
      if (op.committed || op.unchanged) evidenceIds.add(op.id);
    }
    for (const op of ordered) {
      const { failure, action = op.stage, release = "unknown" } = op;
      const version = release + "/" + (op.clientRelease ?? "unknown") + "/" + action;
      const row = totals.get(version) ?? { release, clientRelease: op.clientRelease, action, operations: 0, failed: 0, unknown: 0 };
      totals.set(version, row);
      row.operations++;
      if (failure) row.failed++;
      if (failure?.code === "UNKNOWN_ERROR") row.unknown++;
      if (evidenceIds.has(op.id)) {
        evidence.push({ operation: op.id, action, last: op.last, stage: op.stage, outcome: op.outcome,
          reason: failure ? reasons[failure.code] ?? failure.code : reasons[op.denial] ?? op.denial,
          result: op.committed ? "Сервер подтвердил запись" : op.unchanged ? "Сервер не изменил проект" : op.rejected ? "Есть отказ, проверьте итог остальных попыток" : "Нет подтверждения записи",
          client: op.clientUnknown ? "Есть попытка с неизвестным исходом в браузере" : undefined,
          next: op.committed ? "Сверить версию и последующее чтение" : "Проверить состояние до повтора операции" });
      }
      if (!failure) continue;
      const { code, phase, site, at, source } = failure;
      const key = [version, code, phase, site, source].join("/");
      const group = groups.get(key) ?? { action, release, clientRelease: op.clientRelease, code, phase, site, source,
        reason: reasons[code] ?? code, first: at, count: 0, projects: new Set(), recent: [] };
      groups.set(key, group);
      group.last = at;
      group.count++;
      if (op.project) group.projects.add(op.project);
      group.recent.push(at);
      if (group.recent.length > 3) group.recent.shift();
      if (op.committed && op.successAt && op.successAt > at && code.startsWith("SQLITE_") && !urgent.has(code)) {
        verifiedRetries.set(key, op.successAt);
      }
      const critical = source === "server" && urgent.has(code);
      if (!group.triggered && (critical || group.recent.length === 3 && Date.parse(at) - Date.parse(group.recent[0]) <= 600000)) {
        group.triggered = at;
        group.priority = critical ? "critical" : "repeated";
      }
    }
    const causes = [];
    for (const [key, { projects, recent, ...group }] of groups) {
      const item = { ...group, projects: projects.size, recentOperations: recent.length };
      causes.push(item);
      if (group.triggered) {
        const verified = group.action === "diagnostics.status" && sink.state === "ready" && !sink.stale
          ? recoveredAt : verifiedRetries.get(key);
        const recovered = verified && verified >= group.last;
        signals.push({ ...item, state: recovered ? "recovered" : "open", recoveredAt: recovered ? verified : undefined });
      }
    }
    if ((sink.state === "degraded" || sink.state === "disabled") && !signals.some(item => item.code === sink.lastFailure)) {
      signals.push({ priority: "critical", state: "open", code: sink.lastFailure ?? "SINK_UNAVAILABLE", reason: "Сбор событий нарушен" });
    }
    if (sink.state !== "disabled" && (!sink.observedAt || now - Date.parse(sink.observedAt) > 120000)) {
      signals.push({ priority: "critical", state: "unknown", reason: "Нет свежего подтверждения работы журнала" });
    }
    const incomplete = limited || gaps > 0 || invalidLines > 0 || sink.stale || sink.state !== "ready";
    return { signals, causes, evidence, gaps, unlinked, limited, incomplete,
      note: incomplete ? "История неполная. Проверьте границы периода и пропуски." : "Учтены только наблюдаемые операции.",
      byVersion: [...totals.values()].map(row => ({ ...row, errorShare: row.failed / row.operations,
        unknownShareOfFailures: row.failed ? row.unknown / row.failed : null })) };
  };
  return { observe, finish };
};
module.exports = { createReport };
