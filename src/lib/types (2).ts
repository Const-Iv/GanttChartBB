export interface Group {
  id: string;
  name: string;
  color: string;
  isCollapsed: boolean;
  order: number;
}

export type DependencyType = "FS" | "SS" | "FF" | "SF";

export interface Dependency {
  predecessorId: string;
  type: DependencyType;
  lag: number;
}

export type ConstraintType =
  | "ASAP"
  | "ALAP"
  | "SNET"
  | "SNLT"
  | "FNET"
  | "FNLT"
  | "MSO"
  | "MFO";

export interface Role {
  id: string;
  name: string;
  color: string;
}

export interface TaskType {
  id: string;
  name: string;
  preferredRoleIds: string[];
  defaultUnits?: number;
}

export interface WorkNorm {
  id: string;
  taskTypeId: string;
  unitCount: number;
  unitName: string;
  minutesPerUnit: number;
}

export interface EpicTemplateTask {
  id: string;
  title: string;
  taskTypeId: string | null;
}

export interface EpicTemplate {
  id: string;
  name: string;
  tasks: EpicTemplateTask[];
}

export interface Resource {
  id: string;
  firstName: string;
  lastName: string;
  nickname?: string;
  roleId: string | null;
  color: string;
  maxUnits: number;
  hourlyRate: number;
  isActive: boolean;
}

export interface ResourceRateEntry {
  id: string;
  resourceId: string;
  effectiveDate: Date;
  hourlyRate: number;
}

export interface ResourceLoadEntry {
  id: string;
  resourceId: string;
  effectiveDate: Date;
  maxUnits: number;
}

export interface ResourcePayment {
  id: string;
  resourceId: string;
  date: Date;
  amount: number;
  note?: string;
}

export type ServiceExpenseKind = "plan" | "actual";

export interface ServiceExpense {
  id: string;
  name: string;
  date: Date;
  amount: number;
  kind: ServiceExpenseKind;
  note?: string;
}

export interface TaskAssignment {
  taskId: string;
  resourceId: string;
  units: number;
  actualHours: number;
  actualDaily?: Record<string, number>;
}

export type TaskSegmentStatus = "todo" | "in-progress" | "done";

export interface TaskSegment {
  id: string;
  startDate: Date;
  duration: number;
  status: TaskSegmentStatus;
}

export interface CalendarException {
  id: string;
  startDate: Date;
  endDate: Date;
  type: "vacation" | "sick" | "dayoff";
  description?: string;
}

export interface ResourceCalendar {
  resourceId: string;
  workingDays: number[];
  workingHoursPerDay: number;
  exceptions: CalendarException[];
}

export interface Task {
  id: string;
  name: string;
  startDate: Date;
  duration: number;
  dependencies: Dependency[];
  status: "todo" | "in-progress" | "done";
  groupId: string;
  parentId: string | null;
  isParent: boolean;
  isMilestone?: boolean;
  isCollapsed: boolean;
  level: number;
  order: number;
  taskTypeId?: string | null;
  workUnits?: number;
  work?: number;
  assignedResources?: string[];
  earlyStart?: Date;
  earlyFinish?: Date;
  lateStart?: Date;
  lateFinish?: Date;
  float?: number;
  isCritical?: boolean;
  constraintType?: ConstraintType;
  constraintDate?: Date | null;
  progress: number;
  actualStart?: Date | null;
  actualFinish?: Date | null;
  breakDates?: string[];
  manualWorkingDates?: string[];
  segments?: TaskSegment[];
}

export type TaskViolation =
  | {
      kind: "dependency";
      predecessorId: string;
      dependencyType: DependencyType;
      lag: number;
      requiredStart: Date;
      actualStart: Date;
    }
  | {
      kind: "constraint";
      constraintType: ConstraintType;
      constraintDate: Date;
      actualStart: Date;
      actualFinish: Date;
    }
  | {
      kind: "calendar";
      date: Date;
      reason: "weekend";
    };

export type ReportingPeriodKind = "year" | "quarter" | "cycle" | "week";

export interface ReportingPeriod {
  id: string;
  kind: ReportingPeriodKind;
  label: string;
  startDate: Date;
  endDate: Date;
  order: number;
  parentId?: string | null;
}

export type ProjectSnapshot = {
  tasksData: Task[];
  groups: Group[];
  roles: Role[];
  taskTypes: TaskType[];
  workNorms: WorkNorm[];
  epicTemplates: EpicTemplate[];
  resources: Resource[];
  resourceRates: ResourceRateEntry[];
  resourceLoads: ResourceLoadEntry[];
  resourcePayments: ResourcePayment[];
  serviceExpenses: ServiceExpense[];
  assignments: TaskAssignment[];
  resourceCalendars: ResourceCalendar[];
  reportingPeriods: ReportingPeriod[];
  projectStartDate: Date;
  projectName: string;
};

// ============ Scenario Estimation Module ============

export interface ScenarioAssignment {
  resourceId: string;
  /**
   * Weekly load in hours for this scenario line assignment.
   * Example: 40 = full-time week (default).
   */
  loadHours?: number;
  /**
   * Legacy field (pre-2026): percentage allocation for the task (0-100).
   * Kept for backward compatibility with stored scenarios.
   */
  units?: number;
}

export interface ScenarioDependency {
  predecessorLineId: string;
  type: DependencyType;
  lag: number;
}

export interface ScenarioLine {
  id: string;
  taskTypeId: string;
  /**
   * Optional custom task title for scenarios.
   * If omitted, UI can fall back to the task type name.
   */
  title?: string;
  units: number;
  hoursOverride?: number;
  rateOverride?: number;
  assignments?: ScenarioAssignment[];
  dependencies?: ScenarioDependency[];
}

export type ScenarioCatalog = {
  roles: Role[];
  taskTypes: TaskType[];
  workNorms: WorkNorm[];
  resources: Resource[];
  resourceRates: ResourceRateEntry[];
  resourceLoads: ResourceLoadEntry[];
  resourcePayments: ResourcePayment[];
  resourceCalendars: ResourceCalendar[];
};

export interface Scenario {
  id: string;
  name: string;
  /**
   * Scenario-specific start date (may be null for legacy scenarios).
   * UI should fallback to projectStartDate when missing.
   */
  startDate: Date | null;
  lines: ScenarioLine[];
  catalog?: ScenarioCatalog;
  createdAt: Date;
}
