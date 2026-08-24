import type {
  PlanningStopCode,
  PlanningStopDiagnostic,
} from "@/lib/planning-optimization/types";

export type PlanningDiagnosticEvidence = Partial<Record<PlanningStopCode, {
  affectedObjectIds: string[];
  currentValue: number | string | null;
  requiredChange: number | string | null;
  direction: PlanningStopDiagnostic["direction"];
  provenRange?: { min: number | null; max: number | null } | null;
  evidence: string[];
}>>;

const descriptions: Record<PlanningStopCode, Pick<PlanningStopDiagnostic, "expectedEffect" | "risk" | "targetControl">> = {
  resource_capacity_shortage: {
    expectedEffect: "Проверить дополнительную доступность роли или перераспределить разрешённые назначения.",
    risk: "Дополнительная нагрузка может вытеснить уже запланированную работу.",
    targetControl: "team-capacity",
  },
  required_role_unavailable: {
    expectedEffect: "Назначить доступного сотрудника требуемой роли или явно изменить допустимую роль.",
    risk: "Замена роли без подтверждения может изменить качество или состав работы.",
    targetControl: "team-roles",
  },
  deadline_unreachable_in_checked_space: {
    expectedEffect: "Изменить целевой срок либо один из доказанных ограничителей расписания.",
    risk: "Более поздний срок меняет обещание проекта.",
    targetControl: "deadline",
  },
  budget_deficit: {
    expectedEffect: "Увеличить лимит на доказанный дефицит или выбрать более дешёвую точку frontier.",
    risk: "Увеличение бюджета требует отдельного управленческого решения.",
    targetControl: "budget",
  },
  wip_too_low: {
    expectedEffect: "Повысить WIP до доказанного минимального значения и пересчитать.",
    risk: "Больший WIP повышает незавершённость и конкуренцию за ресурсы.",
    targetControl: "wip",
  },
  wip_contention: {
    expectedEffect: "Снизить WIP или убрать конкуренцию активных блоков за один ресурс.",
    risk: "Слишком низкий WIP может удлинить независимые ветки.",
    targetControl: "wip",
  },
  dependency_cycle: {
    expectedEffect: "Разорвать указанный цикл зависимостей до нового расчёта.",
    risk: "Удаление реальной зависимости может сделать план недостоверным.",
    targetControl: "dependencies",
  },
  calendar_no_working_intervals: {
    expectedEffect: "Добавить подтверждённые рабочие интервалы или выбрать доступный ресурс.",
    risk: "Изменение календаря влияет на другие планы сотрудника.",
    targetControl: "availability",
  },
  fixed_scope_conflict: {
    expectedEffect: "Исправить конфликт на границе fixed past и изменяемого хвоста, не двигая прошлое.",
    risk: "Ослабление fixed scope может переписать фактическую историю.",
    targetControl: "freeze-boundary",
  },
  objective_plateau: {
    expectedEffect: "Оставить найденный frontier или изменить входное ограничение; дополнительные проходы того же пространства не нужны.",
    risk: "Расширение пространства увеличит время расчёта и не гарантирует улучшение.",
    targetControl: "optimization-goal",
  },
};

export const buildPlanningStopDiagnostics = (
  evidence: PlanningDiagnosticEvidence
): PlanningStopDiagnostic[] => (Object.keys(descriptions) as PlanningStopCode[])
  .flatMap(code => {
    const item = evidence[code];
    if (!item || item.evidence.length === 0) return [];
    return [{
      code,
      affectedObjectIds: [...new Set(item.affectedObjectIds)].sort(),
      currentValue: item.currentValue,
      requiredChange: item.requiredChange,
      direction: item.direction,
      provenRange: item.provenRange ?? null,
      ...descriptions[code],
      evidence: item.evidence,
    }];
  });
