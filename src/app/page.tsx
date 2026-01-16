"use client";

import { Plus, Minus, Calendar, ChevronLeft, ChevronRight, Trash2, ChevronDown, ChevronUp, FolderOpen, GripVertical } from "lucide-react";
import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import Image from "next/image";
import React from "react";

// TypeScript интерфейс Group
interface Group {
  id: string;
  name: string;
  color: string;
  isCollapsed: boolean;
  order: number;
}

// Типы зависимостей согласно PMI
type DependencyType = 'FS' | 'SS' | 'FF' | 'SF';

// Интерфейс зависимости с типом и Lag/Lead
interface Dependency {
  predecessorId: string;
  type: DependencyType;  // FS=Finish-to-Start, SS=Start-to-Start, FF=Finish-to-Finish, SF=Start-to-Finish
  lag: number;  // Положительное = Lag (задержка), отрицательное = Lead (опережение)
}

// Типы ограничений дат (Date Constraints) согласно PMI
type ConstraintType = 
  | 'ASAP'  // As Soon As Possible - как можно раньше (по умолчанию)
  | 'ALAP'  // As Late As Possible - как можно позже
  | 'SNET'  // Start No Earlier Than - начать не раньше
  | 'SNLT'  // Start No Later Than - начать не позже
  | 'FNET'  // Finish No Earlier Than - закончить не раньше
  | 'FNLT'  // Finish No Later Than - закончить не позже
  | 'MSO'   // Must Start On - должно начаться точно
  | 'MFO';  // Must Finish On - должно закончиться точно

// Справочники для ролей, типов задач и нормативов
interface Role {
  id: string;
  name: string;
  color: string;
  sortOrder: number;
}

interface TaskType {
  id: string;
  name: string;
  preferredRoleIds: string[];
  defaultUnits?: number;
}

interface WorkNorm {
  id: string;
  taskTypeId: string;
  unitLabel: string;
  minutesPerUnit: number;
}

// Сотрудники
interface Resource {
  id: string;
  firstName: string;
  lastName: string;
  roleId: string | null;
  color: string;
  maxUnits: number; // часы в неделю
}

interface TaskAssignment {
  taskId: string;
  resourceId: string;
  units: number; // %
}

interface CalendarException {
  id: string;
  startDate: Date;
  endDate: Date;
  type: 'vacation' | 'sick' | 'dayoff';
  description?: string;
}

interface ResourceCalendar {
  resourceId: string;
  workingDays: number[]; // [1..5]
  workingHoursPerDay: number;
  exceptions: CalendarException[];
}

// TypeScript интерфейс Task
interface Task {
  id: string;
  name: string;
  startDate: Date;
  duration: number;
  dependencies: Dependency[];  // Массив зависимостей с типами
  status: "todo" | "in-progress" | "done";
  groupId: string;
  parentId: string | null;
  isParent: boolean;
  isCollapsed: boolean;
  level: number;
  order: number; // Порядок сортировки внутри группы/родителя
  taskTypeId?: string | null;
  workUnits?: number;
  work?: number; // часы
  assignedResources?: string[];
  // Критический путь (CPM)
  earlyStart?: Date;
  earlyFinish?: Date;
  lateStart?: Date;
  lateFinish?: Date;
  float?: number; // Запас времени в днях (0 = критическая задача)
  isCritical?: boolean;
  // Ограничения дат (Phase 5)
  constraintType?: ConstraintType;
  constraintDate?: Date | null;
  // Прогресс выполнения (Phase 6)
  progress: number; // 0-100%
  actualStart?: Date | null;
  actualFinish?: Date | null;
  breakDates?: string[]; // YYYY-MM-DD, дни паузы внутри задачи
}

// Константы для строгого выравнивания
const ROW_HEIGHT = 72;
const HEADER_HEIGHT = 48;
const TASK_NAME_WIDTH = 375;
const DAY_WIDTH = 100;
const TOTAL_DAYS = 20;
const BAR_HEIGHT = 24;
const HOURS_PER_DAY = 8;

const DAY_MS = 24 * 60 * 60 * 1000;
const formatDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
const parseDateKey = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
};
const isWorkingDay = (date: Date) => ![0, 6].includes(date.getDay());
const alignToWorkingDayForward = (date: Date) => {
  const result = new Date(date);
  while (!isWorkingDay(result)) {
    result.setDate(result.getDate() + 1);
  }
  return result;
};
const shiftWorkingDays = (date: Date, days: number) => {
  const result = new Date(date);
  if (days === 0) return result;
  const step = days > 0 ? 1 : -1;
  let remaining = Math.abs(days);
  while (remaining > 0) {
    result.setDate(result.getDate() + step);
    if (isWorkingDay(result)) {
      remaining -= 1;
    }
  }
  return result;
};
const shiftWorkingDaysWithBreaks = (date: Date, days: number, breakSet?: Set<string>) => {
  const result = new Date(date);
  if (days === 0) return result;
  const step = days > 0 ? 1 : -1;
  let remaining = Math.abs(days);
  while (remaining > 0) {
    result.setDate(result.getDate() + step);
    if (!isWorkingDay(result)) continue;
    if (breakSet && breakSet.has(formatDateKey(result))) continue;
    remaining -= 1;
  }
  return result;
};
const countWorkingDaysBetween = (start: Date, end: Date) => {
  const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const endDate = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  let count = 0;
  while (cursor < endDate) {
    if (isWorkingDay(cursor)) {
      count += 1;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
};

const getTaskBreakDateSet = (task: Task) => new Set(task.breakDates || []);

const getTaskWorkingDates = (task: Task): Date[] => {
  const dates: Date[] = [];
  if (!task.startDate || isNaN(task.startDate.getTime()) || task.duration <= 0) return dates;
  const startDate = alignToWorkingDayForward(task.startDate);
  const breakSet = getTaskBreakDateSet(task);
  let cursor = new Date(startDate);
  while (dates.length < task.duration) {
    if (isWorkingDay(cursor) && !breakSet.has(formatDateKey(cursor))) {
      dates.push(new Date(cursor));
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
};

// Функция расчета расписания на основе CPM (Critical Path Method) из research/
// Implements Forward Pass + Backward Pass + Critical Path Detection
// Поддерживает все типы зависимостей: FS, SS, FF, SF с Lag/Lead
// Поддерживает ограничения дат: ASAP, ALAP, SNET, SNLT, FNET, FNLT, MSO, MFO
function calculateSchedule(tasks: Task[], projectStartDate: Date): Task[] {
  const taskMap = new Map<string, Task>();
  const calculated = new Map<string, Task>();
  const projectStart = alignToWorkingDayForward(projectStartDate);
  
  // Создаем копии задач
  tasks.forEach(task => {
    taskMap.set(task.id, { ...task });
  });
  
  // === FORWARD PASS: Вычисление Early Start (ES) и Early Finish (EF) ===
  function calculateTaskDate(taskId: string): Task {
    if (calculated.has(taskId)) {
      return calculated.get(taskId)!;
    }
    
    const task = taskMap.get(taskId);
    if (!task) throw new Error(`Task ${taskId} not found`);
    const breakSet = getTaskBreakDateSet(task);
    
    // Начинаем от начала проекта (ASAP - As Soon As Possible по умолчанию)
    let earliestStartDate = new Date(projectStart);
    
    // Если есть зависимости - вычисляем с учетом типа и Lag
    if (task.dependencies && task.dependencies.length > 0) {
      for (const dep of task.dependencies) {
        const depTask = calculateTaskDate(dep.predecessorId);
        const depES = new Date(depTask.earlyStart!);
        const depEF = new Date(depTask.earlyFinish!);
        const lagDays = dep.lag || 0;
        
        // Вычисляем ограничение в зависимости от типа связи (рабочие дни)
        let constraintStartDate: Date;
        
        switch (dep.type) {
          case 'FS': // Finish-to-Start: ES_succ >= EF_pred + Lag
            constraintStartDate = shiftWorkingDays(depEF, lagDays);
            break;
          case 'SS': // Start-to-Start: ES_succ >= ES_pred + Lag
            constraintStartDate = shiftWorkingDays(depES, lagDays);
            break;
          case 'FF': // Finish-to-Finish: EF_succ >= EF_pred + Lag
            {
              const finishConstraint = shiftWorkingDays(depEF, lagDays);
              constraintStartDate = shiftWorkingDaysWithBreaks(finishConstraint, -task.duration, breakSet);
            }
            break;
          case 'SF': // Start-to-Finish: EF_succ >= ES_pred + Lag
            {
              const finishConstraint = shiftWorkingDays(depES, lagDays);
              constraintStartDate = shiftWorkingDaysWithBreaks(finishConstraint, -task.duration, breakSet);
            }
            break;
          default:
            constraintStartDate = shiftWorkingDays(depEF, lagDays);
        }
        
        // Берем максимальный Start среди всех зависимостей
        if (constraintStartDate.getTime() > earliestStartDate.getTime()) {
          earliestStartDate = constraintStartDate;
        }
      }
    }
    
    // === Применение ограничений дат (Date Constraints) ===
    const constraintType = task.constraintType || 'ASAP';
    const constraintDate = task.constraintDate ? new Date(task.constraintDate) : null;
    
    switch (constraintType) {
      case 'ASAP':
        // По умолчанию - как можно раньше (уже вычислено)
        break;
        
      case 'SNET': // Start No Earlier Than
        if (constraintDate) {
          const limit = constraintDate.getTime();
          if (limit > earliestStartDate.getTime()) {
            earliestStartDate = constraintDate;
          }
        }
        break;
        
      case 'MSO': // Must Start On - жёсткое ограничение
        if (constraintDate) {
          earliestStartDate = constraintDate;
        }
        break;
        
      case 'FNET': // Finish No Earlier Than
        if (constraintDate) {
          // Finish >= constraintDate => Start >= constraintDate - duration
          const minStart = shiftWorkingDaysWithBreaks(constraintDate, -task.duration, breakSet);
          if (minStart.getTime() > earliestStartDate.getTime()) {
            earliestStartDate = minStart;
          }
        }
        break;
        
      case 'MFO': // Must Finish On - жёсткое ограничение
        if (constraintDate) {
          // Finish = constraintDate => Start = constraintDate - duration
          earliestStartDate = shiftWorkingDaysWithBreaks(constraintDate, -task.duration, breakSet);
        }
        break;
        
      // SNLT, FNLT, ALAP будут обработаны в Backward Pass
      case 'SNLT':
      case 'FNLT':
      case 'ALAP':
        // Forward pass: как можно раньше, ограничения применятся позже
        break;
    }
    
    // ES не может быть раньше начала проекта
    if (projectStart.getTime() > earliestStartDate.getTime()) {
      earliestStartDate = new Date(projectStart);
    }

    earliestStartDate = alignToWorkingDayForward(earliestStartDate);
    
    task.startDate = new Date(earliestStartDate);
    task.earlyStart = new Date(earliestStartDate);
    task.earlyFinish = shiftWorkingDaysWithBreaks(task.earlyStart, task.duration, breakSet);
    calculated.set(taskId, task);
    return task;
  }
  
  // Вычисляем ES/EF для всех задач
  const result: Task[] = [];
  tasks.forEach(task => {
    result.push(calculateTaskDate(task.id));
  });
  
  // === BACKWARD PASS: Вычисление Late Start (LS) и Late Finish (LF) ===
  
  // Находим максимальную EF (конец проекта)
  const projectEndTime = Math.max(
    ...result.map(t => t.earlyFinish!.getTime())
  );
  
  // Строим граф зависимостей (обратный) с сохранением типа и Lag
  const successors = new Map<string, { succId: string; type: DependencyType; lag: number }[]>();
  result.forEach(task => {
    if (!successors.has(task.id)) {
      successors.set(task.id, []);
    }
    
    task.dependencies.forEach(dep => {
      if (!successors.has(dep.predecessorId)) {
        successors.set(dep.predecessorId, []);
      }
      successors.get(dep.predecessorId)!.push({ 
        succId: task.id, 
        type: dep.type, 
        lag: dep.lag || 0 
      });
    });
  });
  
  const lateCalculated = new Map<string, boolean>();
  
  // Рекурсивная функция для вычисления Late Start (LS) и Late Finish (LF)
  function calculateLateDates(taskId: string) {
    if (lateCalculated.has(taskId)) {
      return;
    }
    
    const task = taskMap.get(taskId);
    if (!task) return;
    const breakSet = getTaskBreakDateSet(task);
    
    const taskSuccessors = successors.get(taskId) || [];
    
    // Если нет последователей - это конечная задача (LF = ProjectEnd)
    let latestFinish = new Date(projectEndTime);
    
    if (taskSuccessors.length > 0) {
      // Если есть последователи - вычисляем с учетом типа связи
      let minFinish: Date | null = null;
      
      for (const succ of taskSuccessors) {
        calculateLateDates(succ.succId);
        const succTask = taskMap.get(succ.succId);
        if (!succTask || !succTask.lateStart || !succTask.lateFinish) continue;
        
        const succLS = new Date(succTask.lateStart);
        const succLF = new Date(succTask.lateFinish);
        const lagDays = succ.lag || 0;
        
        let constraintLF: Date;
        
        switch (succ.type) {
          case 'FS': // Finish-to-Start: LF_pred <= LS_succ - Lag
            constraintLF = shiftWorkingDays(succLS, -lagDays);
            break;
          case 'SS': // Start-to-Start: LS_pred <= LS_succ - Lag
            // LS_pred <= succLS - Lag, так что LF_pred = LS_pred + duration
            constraintLF = shiftWorkingDaysWithBreaks(shiftWorkingDays(succLS, -lagDays), task.duration, breakSet);
            break;
          case 'FF': // Finish-to-Finish: LF_pred <= LF_succ - Lag
            constraintLF = shiftWorkingDays(succLF, -lagDays);
            break;
          case 'SF': // Start-to-Finish: LS_pred <= LF_succ - Lag
            constraintLF = shiftWorkingDaysWithBreaks(shiftWorkingDays(succLF, -lagDays), task.duration, breakSet);
            break;
          default:
            constraintLF = shiftWorkingDays(succLS, -lagDays);
        }
        
        if (!minFinish || constraintLF.getTime() < minFinish.getTime()) {
          minFinish = constraintLF;
        }
      }

      if (minFinish) {
        latestFinish = minFinish;
      }
    }
    
    // === Применение ограничений дат в Backward Pass ===
    const constraintType = task.constraintType || 'ASAP';
    const constraintDate = task.constraintDate ? new Date(task.constraintDate) : null;
    
    switch (constraintType) {
      case 'SNLT': // Start No Later Than
        if (constraintDate) {
          // LS <= constraintDate => LF <= constraintDate + duration
          const maxLF = shiftWorkingDaysWithBreaks(constraintDate, task.duration, breakSet);
          if (maxLF.getTime() < latestFinish.getTime()) {
            latestFinish = maxLF;
          }
        }
        break;
        
      case 'FNLT': // Finish No Later Than
        if (constraintDate) {
          if (constraintDate.getTime() < latestFinish.getTime()) {
            latestFinish = constraintDate;
          }
        }
        break;
        
      case 'ALAP': // As Late As Possible
        // LS = LF - duration (уже вычислено, максимально поздно)
        // Для ALAP задач: startDate = lateStart (двигаем к концу)
        break;
        
      case 'MSO': // Must Start On - жёсткое ограничение
        if (constraintDate) {
          latestFinish = shiftWorkingDaysWithBreaks(constraintDate, task.duration, breakSet);
        }
        break;
        
      case 'MFO': // Must Finish On - жёсткое ограничение
        if (constraintDate) {
          latestFinish = constraintDate;
        }
        break;
    }
    
    task.lateFinish = new Date(latestFinish);
    task.lateStart = shiftWorkingDaysWithBreaks(task.lateFinish, -task.duration, breakSet);
    
    // Для ALAP задач: используем Late Start как фактический старт
    if (constraintType === 'ALAP') {
      task.startDate = new Date(task.lateStart);
      task.earlyStart = new Date(task.lateStart);
      task.earlyFinish = new Date(task.lateFinish);
    }
    
    lateCalculated.set(taskId, true);
  }
  
  // Вычисляем LS/LF для всех задач
  result.forEach(task => {
    calculateLateDates(task.id);
  });
  
  // === CRITICAL PATH: Вычисление Float и определение критических задач ===
  result.forEach(task => {
    if (task.earlyStart && task.lateStart) {
      // Float = LS - ES (в рабочих днях)
      const floatDays = countWorkingDaysBetween(task.earlyStart, task.lateStart);
      task.float = floatDays;
      
      // Критическая задача = Float = 0
      task.isCritical = task.float === 0;
    }
  });

  // === PARENT TASKS: Автоматический расчет длительности родительских задач ===
  result.forEach(task => {
    if (task.isParent) {
      const children = result.filter(t => t.parentId === task.id);
      if (children.length > 0) {
        // Находим самую раннюю ES и самую позднюю EF среди детей
        const minStart = Math.min(...children.map(c => c.earlyStart!.getTime()));
        const maxEnd = Math.max(...children.map(c => c.earlyFinish!.getTime()));
        
        task.startDate = new Date(minStart);
        task.earlyStart = new Date(minStart);
        task.earlyFinish = new Date(maxEnd);
        
        const durationWorkingDays = Math.max(1, countWorkingDaysBetween(task.earlyStart, task.earlyFinish));
        const durationCalendarDays = Math.ceil((maxEnd - minStart) / (24 * 60 * 60 * 1000));
        task.duration = durationWorkingDays;

      }
    }
  });
  
  return result;
}

export default function Home() {
  // Группы по умолчанию
  const [groups, setGroups] = useState<Group[]>([
    { 
      id: "group-course-1",
      name: "Курс 1",
      color: "#10B981",
      isCollapsed: false,
      order: 0,
    },
    {
      id: "group-course-2",
      name: "Курс 2",
      color: "#FFD200", 
      isCollapsed: false,
      order: 1,
    },
    {
      id: "group-course-3",
      name: "Курс 3",
      color: "#3B82F6",
      isCollapsed: false,
      order: 2,
    },
  ]);

  // Справочники ролей, типов задач и нормативов
  const [roles, setRoles] = useState<Role[]>([
    { id: "role-methodist", name: "Методист", color: "#10B981", sortOrder: 0 },
    { id: "role-designer", name: "Дизайнер", color: "#FFD200", sortOrder: 1 },
    { id: "role-video", name: "Видеомонтажер", color: "#3B82F6", sortOrder: 2 },
  ]);

  const [taskTypes, setTaskTypes] = useState<TaskType[]>([
    { id: "type-theses", name: "Написать тезисы", preferredRoleIds: ["role-methodist"], defaultUnits: 1000 },
    { id: "type-slides", name: "Создать слайды", preferredRoleIds: ["role-designer"], defaultUnits: 20 },
    { id: "type-editing", name: "Монтаж ролика", preferredRoleIds: ["role-video"], defaultUnits: 1 },
  ]);

  const [workNorms, setWorkNorms] = useState<WorkNorm[]>([
    { id: "norm-theses", taskTypeId: "type-theses", unitLabel: "символов", minutesPerUnit: 0.24 },
    { id: "norm-slides", taskTypeId: "type-slides", unitLabel: "слайд", minutesPerUnit: 30 },
    { id: "norm-editing", taskTypeId: "type-editing", unitLabel: "ролик", minutesPerUnit: 90 },
  ]);

  // Сотрудники и назначения
  const [resources, setResources] = useState<Resource[]>([
    { id: "res-polina", firstName: "Полина", lastName: "Ефремова", roleId: "role-methodist", color: "#10B981", maxUnits: 40 },
    { id: "res-asya", firstName: "Ася", lastName: "Борсук", roleId: "role-designer", color: "#FFD200", maxUnits: 40 },
    { id: "res-ilya", firstName: "Илья", lastName: "Чернышев", roleId: "role-video", color: "#3B82F6", maxUnits: 40 },
  ]);

  const [assignments, setAssignments] = useState<TaskAssignment[]>([
    { taskId: "task-1-1-theses", resourceId: "res-polina", units: 100 },
    { taskId: "task-1-1-slides", resourceId: "res-asya", units: 100 },
    { taskId: "task-1-1-editing", resourceId: "res-ilya", units: 100 },
    { taskId: "task-1-2-theses", resourceId: "res-polina", units: 100 },
    { taskId: "task-1-2-slides", resourceId: "res-asya", units: 100 },
    { taskId: "task-1-2-editing", resourceId: "res-ilya", units: 100 },
    { taskId: "task-2-1-theses", resourceId: "res-polina", units: 100 },
    { taskId: "task-2-1-slides", resourceId: "res-asya", units: 100 },
    { taskId: "task-2-1-editing", resourceId: "res-ilya", units: 100 },
    { taskId: "task-2-2-theses", resourceId: "res-polina", units: 100 },
    { taskId: "task-2-2-slides", resourceId: "res-asya", units: 100 },
    { taskId: "task-2-2-editing", resourceId: "res-ilya", units: 100 },
    { taskId: "task-3-1-theses", resourceId: "res-polina", units: 100 },
    { taskId: "task-3-1-slides", resourceId: "res-asya", units: 100 },
    { taskId: "task-3-1-editing", resourceId: "res-ilya", units: 100 },
    { taskId: "task-3-2-theses", resourceId: "res-polina", units: 100 },
    { taskId: "task-3-2-slides", resourceId: "res-asya", units: 100 },
    { taskId: "task-3-2-editing", resourceId: "res-ilya", units: 100 },
  ]);

  const [resourceCalendars, setResourceCalendars] = useState<ResourceCalendar[]>([
    { resourceId: "res-polina", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: HOURS_PER_DAY, exceptions: [] },
    { resourceId: "res-asya", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: HOURS_PER_DAY, exceptions: [] },
    { resourceId: "res-ilya", workingDays: [1, 2, 3, 4, 5], workingHoursPerDay: HOURS_PER_DAY, exceptions: [] },
  ]);

  // Начальные данные задач (без вычисленных дат)
  const [tasksData, setTasksData] = useState<Task[]>([
    {
      id: "epic-1-1",
      name: "Урок 1.1",
      startDate: new Date(),
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: "group-course-1",
      parentId: null,
      isParent: true,
      isCollapsed: false,
      level: 0,
      order: 0,
      taskTypeId: null,
      workUnits: undefined,
      work: undefined,
      assignedResources: [],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-1-1-theses",
      name: "Урок 1.1 - Написать тезисы",
      startDate: new Date(),
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: "group-course-1",
      parentId: "epic-1-1",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 0,
      taskTypeId: "type-theses",
      workUnits: 1000,
      work: undefined,
      assignedResources: ["res-polina"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-1-1-slides",
      name: "Урок 1.1 - Сделать слайды",
      startDate: new Date(),
      duration: 1,
      dependencies: [{ predecessorId: "task-1-1-theses", type: "FS", lag: 0 }],
      status: "todo",
      groupId: "group-course-1",
      parentId: "epic-1-1",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 1,
      taskTypeId: "type-slides",
      workUnits: 20,
      work: undefined,
      assignedResources: ["res-asya"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-1-1-editing",
      name: "Урок 1.1 - Монтаж ролика",
      startDate: new Date(),
      duration: 1,
      dependencies: [{ predecessorId: "task-1-1-slides", type: "FS", lag: 0 }],
      status: "todo",
      groupId: "group-course-1",
      parentId: "epic-1-1",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 2,
      taskTypeId: "type-editing",
      workUnits: 1,
      work: undefined,
      assignedResources: ["res-ilya"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "epic-1-2",
      name: "Урок 1.2",
      startDate: new Date(),
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: "group-course-1",
      parentId: null,
      isParent: true,
      isCollapsed: false,
      level: 0,
      order: 1,
      taskTypeId: null,
      workUnits: undefined,
      work: undefined,
      assignedResources: [],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-1-2-theses",
      name: "Урок 1.2 - Написать тезисы",
      startDate: new Date(),
      duration: 1,
      dependencies: [{ predecessorId: "task-1-1-theses", type: "FS", lag: 0 }],
      status: "todo",
      groupId: "group-course-1",
      parentId: "epic-1-2",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 0,
      taskTypeId: "type-theses",
      workUnits: 1000,
      work: undefined,
      assignedResources: ["res-polina"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-1-2-slides",
      name: "Урок 1.2 - Сделать слайды",
      startDate: new Date(),
      duration: 1,
      dependencies: [{ predecessorId: "task-1-2-theses", type: "FS", lag: 0 }],
      status: "todo",
      groupId: "group-course-1",
      parentId: "epic-1-2",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 1,
      taskTypeId: "type-slides",
      workUnits: 20,
      work: undefined,
      assignedResources: ["res-asya"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-1-2-editing",
      name: "Урок 1.2 - Монтаж ролика",
      startDate: new Date(),
      duration: 1,
      dependencies: [{ predecessorId: "task-1-2-slides", type: "FS", lag: 0 }],
      status: "todo",
      groupId: "group-course-1",
      parentId: "epic-1-2",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 2,
      taskTypeId: "type-editing",
      workUnits: 1,
      work: undefined,
      assignedResources: ["res-ilya"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "epic-2-1",
      name: "Урок 2.1",
      startDate: new Date(),
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: "group-course-2",
      parentId: null,
      isParent: true,
      isCollapsed: false,
      level: 0,
      order: 0,
      taskTypeId: null,
      workUnits: undefined,
      work: undefined,
      assignedResources: [],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-2-1-theses",
      name: "Урок 2.1 - Написать тезисы",
      startDate: new Date(),
      duration: 1,
      dependencies: [{ predecessorId: "task-1-2-theses", type: "FS", lag: 0 }],
      status: "todo",
      groupId: "group-course-2",
      parentId: "epic-2-1",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 0,
      taskTypeId: "type-theses",
      workUnits: 1000,
      work: undefined,
      assignedResources: ["res-polina"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-2-1-slides",
      name: "Урок 2.1 - Сделать слайды",
      startDate: new Date(),
      duration: 1,
      dependencies: [{ predecessorId: "task-2-1-theses", type: "FS", lag: 0 }],
      status: "todo",
      groupId: "group-course-2",
      parentId: "epic-2-1",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 1,
      taskTypeId: "type-slides",
      workUnits: 20,
      work: undefined,
      assignedResources: ["res-asya"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-2-1-editing",
      name: "Урок 2.1 - Монтаж ролика",
      startDate: new Date(),
      duration: 1,
      dependencies: [{ predecessorId: "task-2-1-slides", type: "FS", lag: 0 }],
      status: "todo",
      groupId: "group-course-2",
      parentId: "epic-2-1",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 2,
      taskTypeId: "type-editing",
      workUnits: 1,
      work: undefined,
      assignedResources: ["res-ilya"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "epic-2-2",
      name: "Урок 2.2",
      startDate: new Date(),
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: "group-course-2",
      parentId: null,
      isParent: true,
      isCollapsed: false,
      level: 0,
      order: 1,
      taskTypeId: null,
      workUnits: undefined,
      work: undefined,
      assignedResources: [],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-2-2-theses",
      name: "Урок 2.2 - Написать тезисы",
      startDate: new Date(),
      duration: 1,
      dependencies: [{ predecessorId: "task-2-1-theses", type: "FS", lag: 0 }],
      status: "todo",
      groupId: "group-course-2",
      parentId: "epic-2-2",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 0,
      taskTypeId: "type-theses",
      workUnits: 1000,
      work: undefined,
      assignedResources: ["res-polina"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-2-2-slides",
      name: "Урок 2.2 - Сделать слайды",
      startDate: new Date(),
      duration: 1,
      dependencies: [{ predecessorId: "task-2-2-theses", type: "FS", lag: 0 }],
      status: "todo",
      groupId: "group-course-2",
      parentId: "epic-2-2",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 1,
      taskTypeId: "type-slides",
      workUnits: 20,
      work: undefined,
      assignedResources: ["res-asya"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-2-2-editing",
      name: "Урок 2.2 - Монтаж ролика",
      startDate: new Date(),
      duration: 1,
      dependencies: [{ predecessorId: "task-2-2-slides", type: "FS", lag: 0 }],
      status: "todo",
      groupId: "group-course-2",
      parentId: "epic-2-2",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 2,
      taskTypeId: "type-editing",
      workUnits: 1,
      work: undefined,
      assignedResources: ["res-ilya"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "epic-3-1",
      name: "Урок 3.1",
      startDate: new Date(),
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: "group-course-3",
      parentId: null,
      isParent: true,
      isCollapsed: false,
      level: 0,
      order: 0,
      taskTypeId: null,
      workUnits: undefined,
      work: undefined,
      assignedResources: [],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-3-1-theses",
      name: "Урок 3.1 - Написать тезисы",
      startDate: new Date(),
      duration: 1,
      dependencies: [{ predecessorId: "task-2-2-theses", type: "FS", lag: 0 }],
      status: "todo",
      groupId: "group-course-3",
      parentId: "epic-3-1",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 0,
      taskTypeId: "type-theses",
      workUnits: 1000,
      work: undefined,
      assignedResources: ["res-polina"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-3-1-slides",
      name: "Урок 3.1 - Сделать слайды",
      startDate: new Date(),
      duration: 1,
      dependencies: [{ predecessorId: "task-3-1-theses", type: "FS", lag: 0 }],
      status: "todo",
      groupId: "group-course-3",
      parentId: "epic-3-1",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 1,
      taskTypeId: "type-slides",
      workUnits: 20,
      work: undefined,
      assignedResources: ["res-asya"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-3-1-editing",
      name: "Урок 3.1 - Монтаж ролика",
      startDate: new Date(),
      duration: 1,
      dependencies: [{ predecessorId: "task-3-1-slides", type: "FS", lag: 0 }],
      status: "todo",
      groupId: "group-course-3",
      parentId: "epic-3-1",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 2,
      taskTypeId: "type-editing",
      workUnits: 1,
      work: undefined,
      assignedResources: ["res-ilya"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "epic-3-2",
      name: "Урок 3.2",
      startDate: new Date(),
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: "group-course-3",
      parentId: null,
      isParent: true,
      isCollapsed: false,
      level: 0,
      order: 1,
      taskTypeId: null,
      workUnits: undefined,
      work: undefined,
      assignedResources: [],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-3-2-theses",
      name: "Урок 3.2 - Написать тезисы",
      startDate: new Date(),
      duration: 1,
      dependencies: [{ predecessorId: "task-3-1-theses", type: "FS", lag: 0 }],
      status: "todo",
      groupId: "group-course-3",
      parentId: "epic-3-2",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 0,
      taskTypeId: "type-theses",
      workUnits: 1000,
      work: undefined,
      assignedResources: ["res-polina"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-3-2-slides",
      name: "Урок 3.2 - Сделать слайды",
      startDate: new Date(),
      duration: 1,
      dependencies: [{ predecessorId: "task-3-2-theses", type: "FS", lag: 0 }],
      status: "todo",
      groupId: "group-course-3",
      parentId: "epic-3-2",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 1,
      taskTypeId: "type-slides",
      workUnits: 20,
      work: undefined,
      assignedResources: ["res-asya"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
    {
      id: "task-3-2-editing",
      name: "Урок 3.2 - Монтаж ролика",
      startDate: new Date(),
      duration: 1,
      dependencies: [{ predecessorId: "task-3-2-slides", type: "FS", lag: 0 }],
      status: "todo",
      groupId: "group-course-3",
      parentId: "epic-3-2",
      isParent: false,
      isCollapsed: false,
      level: 1,
      order: 2,
      taskTypeId: "type-editing",
      workUnits: 1,
      work: undefined,
      assignedResources: ["res-ilya"],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
    },
  ]);

  // Состояние для отслеживания редактируемой длительности
  const [editingId, setEditingId] = useState<string | null>(null);
  
  // Состояние для отслеживания редактируемого названия
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  
  // Состояние для отображения календаря
  const [showDatePicker, setShowDatePicker] = useState(false);
  const datePickerRef = useRef<HTMLDivElement>(null);

  // Дата начала проекта (теперь редактируемая)
  const [projectStartDate, setProjectStartDate] = useState<Date>(new Date());

  // Название проекта (редактируемое)
  const [projectName, setProjectName] = useState<string>("Business Booster 6.0");
  const [editingProjectName, setEditingProjectName] = useState(false);

  // State для popup удаления
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);

  // State для dropdown зависимостей
  const [dependencyDropdownOpen, setDependencyDropdownOpen] = useState<string | null>(null);
  const dependencyDropdownRef = useRef<HTMLDivElement>(null);

  // State для редактирования групп
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);

  // State для hover линии вставки
  const [hoveredInsertLine, setHoveredInsertLine] = useState<string | null>(null);

  // State для drag-and-drop
  const [draggedTask, setDraggedTask] = useState<Task | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    taskId: string | null;
    position: 'before' | 'after' | 'child' | 'group';
    groupId?: string;
  } | null>(null);
  const [ganttDragState, setGanttDragState] = useState<{
    taskId: string;
    splitIndex: number;
    startX: number;
    originalBreakDates: string[];
  } | null>(null);

  // State для редактирования ограничений дат
  const [constraintDropdownOpen, setConstraintDropdownOpen] = useState<string | null>(null);
  const constraintDropdownRef = useRef<HTMLDivElement>(null);

  // State для назначения сотрудников
  const [assigneeDropdownOpen, setAssigneeDropdownOpen] = useState<string | null>(null);
  const assigneeDropdownRef = useRef<HTMLDivElement>(null);

  // Панели управления
  const [isTeamPanelOpen, setIsTeamPanelOpen] = useState(false);
  const [isDictPanelOpen, setIsDictPanelOpen] = useState(false);
  const [dictTab, setDictTab] = useState<'roles' | 'taskTypes' | 'norms'>('roles');
  const [expandedResourceId, setExpandedResourceId] = useState<string | null>(null);
  const [showHeatmap, setShowHeatmap] = useState(false);

  const getRoleById = (roleId: string | null) => roles.find(role => role.id === roleId) || null;
  const getRoleName = (roleId: string | null) => getRoleById(roleId)?.name || "Без роли";
  const getRoleColor = (roleId: string | null) => getRoleById(roleId)?.color || "#E5E7EB";

  const getTaskTypeById = (taskTypeId: string | null | undefined) =>
    taskTypes.find(taskType => taskType.id === taskTypeId) || null;

  const getWorkNormForTaskType = (taskTypeId: string | null | undefined) =>
    workNorms.find(norm => norm.taskTypeId === taskTypeId) || null;

  const getDefaultResourceForTaskType = (taskTypeId: string | null | undefined) => {
    const taskType = getTaskTypeById(taskTypeId ?? null);
    if (!taskType || taskType.preferredRoleIds.length === 0) return null;
    return resources.find(resource => taskType.preferredRoleIds.includes(resource.roleId ?? "")) || null;
  };

  const getResourceDisplayName = (resource: Resource) =>
    `${resource.firstName} ${resource.lastName.charAt(0)}.`;

  const getResourceCalendar = (resourceId: string): ResourceCalendar => {
    const existing = resourceCalendars.find(calendar => calendar.resourceId === resourceId);
    const resource = resources.find(item => item.id === resourceId);
    const workingDays = existing?.workingDays || [1, 2, 3, 4, 5];
    const weeklyHours = resource?.maxUnits ?? HOURS_PER_DAY * workingDays.length;
    const workingHoursPerDay = workingDays.length > 0 ? weeklyHours / workingDays.length : 0;
    return {
      resourceId,
      workingDays,
      workingHoursPerDay,
      exceptions: existing?.exceptions || [],
    };
  };

  const normalizeDate = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate());

  const isDateInRange = (date: Date, start: Date, end: Date) => {
    const normalizedDate = normalizeDate(date).getTime();
    const normalizedStart = normalizeDate(start).getTime();
    const normalizedEnd = normalizeDate(end).getTime();
    return normalizedDate >= normalizedStart && normalizedDate <= normalizedEnd;
  };

  const isResourceAvailableOnDate = (resourceId: string, date: Date) => {
    const calendar = getResourceCalendar(resourceId);
    const dayOfWeek = date.getDay();
    const isWorkingDay = calendar.workingDays.includes(dayOfWeek);
    if (!isWorkingDay) return false;
    return !calendar.exceptions.some(exception => isDateInRange(date, exception.startDate, exception.endDate));
  };

  const formatDateInput = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const parseDateInput = (value: string) => {
    const [year, month, day] = value.split("-").map(Number);
    if (!year || !month || !day) return new Date();
    return new Date(year, month - 1, day);
  };

  const formatShortDate = (date: Date) => {
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    return `${day}.${month}`;
  };

  const getTaskAssignments = (taskId: string) =>
    assignments.filter(assignment => assignment.taskId === taskId);

  const getTaskWorkHours = (task: Task) => {
    const norm = getWorkNormForTaskType(task.taskTypeId);
    if (norm) {
      const units = task.workUnits ?? 1;
      if (units > 0) {
        return (units * norm.minutesPerUnit) / 60;
      }
    }
    if (typeof task.work === "number" && task.work > 0) {
      return task.work;
    }
    return 0;
  };

  const getTaskDailyCapacityHours = (taskId: string) => {
    const taskAssignments = getTaskAssignments(taskId);
    if (taskAssignments.length === 0) return 0;
    return taskAssignments.reduce((sum, assignment) => {
      const resource = resources.find(item => item.id === assignment.resourceId);
      if (!resource) return sum;
      const calendar = getResourceCalendar(resource.id);
      return sum + (assignment.units / 100) * calendar.workingHoursPerDay;
    }, 0);
  };

  const applyAutoDurations = (taskList: Task[]) =>
    taskList.map(task => {
      if (task.isParent) return task;
      const workHours = getTaskWorkHours(task);
      if (workHours <= 0) return task;
      const dailyCapacity = getTaskDailyCapacityHours(task.id);
      if (dailyCapacity <= 0) {
        return { ...task, work: workHours };
      }
      const computedDuration = Math.max(1, Math.ceil(workHours / dailyCapacity));
      return { ...task, duration: computedDuration, work: workHours };
    });

  const tasksForSchedule = useMemo(() => {
    return applyAutoDurations(tasksData);
  }, [tasksData, assignments, taskTypes, workNorms, resources, resourceCalendars]);

  // Автоматический пересчет расписания при изменении задач (Forward Pass algorithm)
  const tasks = useMemo(() => {
    return calculateSchedule(tasksForSchedule, projectStartDate);
  }, [tasksForSchedule, projectStartDate]);

  // Видимые задачи с учетом свернутых родителей, отсортированные по order
  const visibleTasks = useMemo(() => {
    return tasks
      .filter(task => {
        // Если есть родитель и он свернут - скрываем
        if (task.parentId) {
          const parent = tasks.find(t => t.id === task.parentId);
          if (parent && parent.isCollapsed) return false;
        }
        return true;
      })
      .sort((a, b) => a.order - b.order);
  }, [tasks]);



  // Функция для увеличения длительности задачи
  const increaseDuration = (taskId: string) => {
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.id === taskId
          ? { ...task, duration: task.duration + 1 }
          : task
      )
    );
  };

  // Функция для уменьшения длительности задачи (минимум 1 день)
  const decreaseDuration = (taskId: string) => {
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.id === taskId
          ? { ...task, duration: Math.max(1, task.duration - 1) }
          : task
      )
    );
  };

  // Функция для обновления длительности задачи (при ручном вводе)
  const updateDuration = (taskId: string, newDuration: number) => {
    const validDuration = Math.max(1, Math.floor(newDuration)); // минимум 1, целое число
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.id === taskId
          ? { ...task, duration: validDuration }
          : task
      )
    );
  };

  // Функция для обновления названия задачи
  const updateTaskName = (taskId: string, newName: string) => {
    const validName = newName.trim();
    if (validName.length === 0) return; // Предотвращаем пустые названия
    
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.id === taskId
          ? { ...task, name: validName }
          : task
      )
    );
  };

  const normalizeBreakDates = (breakDates: string[]) =>
    Array.from(new Set(breakDates)).sort();

  const updateTaskBreakDates = (taskId: string, breakDates: string[]) => {
    const normalized = normalizeBreakDates(breakDates);
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.id === taskId ? { ...task, breakDates: normalized } : task
      )
    );
  };

  const applyTaskBreakShift = useCallback(
    (taskId: string, splitIndex: number, offsetDays: number, originalBreakDates: string[]) => {
      if (offsetDays === 0) return;
      const task = tasks.find(item => item.id === taskId);
      if (!task) return;
      const baseTask: Task = { ...task, breakDates: originalBreakDates };
      const workingDates = getTaskWorkingDates(baseTask);
      if (splitIndex <= 0 || splitIndex >= workingDates.length) return;
      const leftEndDate = workingDates[splitIndex - 1];
      const breakSet = new Set(originalBreakDates);

      if (offsetDays > 0) {
        let cursor = new Date(leftEndDate);
        let added = 0;
        while (added < offsetDays && added < 5000) {
          cursor.setDate(cursor.getDate() + 1);
          if (!isWorkingDay(cursor)) continue;
          const key = formatDateKey(cursor);
          if (breakSet.has(key)) continue;
          breakSet.add(key);
          added += 1;
        }
      } else {
        const candidates = Array.from(breakSet)
          .map(key => ({ key, date: parseDateKey(key) }))
          .filter(item => item.date.getTime() > leftEndDate.getTime() && isWorkingDay(item.date))
          .sort((a, b) => a.date.getTime() - b.date.getTime());
        const removeCount = Math.min(candidates.length, Math.abs(offsetDays));
        for (let i = 0; i < removeCount; i += 1) {
          breakSet.delete(candidates[i].key);
        }
      }

      updateTaskBreakDates(taskId, Array.from(breakSet));
    },
    [tasks, updateTaskBreakDates]
  );

  const updateTaskType = (taskId: string, taskTypeId: string | null) => {
    const defaultResource = getDefaultResourceForTaskType(taskTypeId);
    setTasksData(prevTasks =>
      prevTasks.map(task => {
        if (task.id !== taskId) return task;
        const norm = getWorkNormForTaskType(taskTypeId);
        const taskType = getTaskTypeById(taskTypeId);
        const shouldAutoAssign =
          !task.isParent &&
          (!task.assignedResources || task.assignedResources.length === 0) &&
          defaultResource;
        return {
          ...task,
          taskTypeId,
          workUnits: norm ? (taskType?.defaultUnits ?? task.workUnits ?? 1) : undefined,
          work: norm ? undefined : task.work,
          assignedResources: shouldAutoAssign ? [defaultResource.id] : task.assignedResources,
        };
      })
    );
    if (defaultResource) {
      setAssignments(prev => {
        const hasAssignment = prev.some(assignment => assignment.taskId === taskId);
        if (hasAssignment) return prev;
        return [...prev, { taskId, resourceId: defaultResource.id, units: 100 }];
      });
    }
  };

  const updateTaskWorkUnits = (taskId: string, value: number) => {
    const units = Math.max(1, Math.floor(value));
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.id === taskId
          ? { ...task, workUnits: units }
          : task
      )
    );
  };

  const updateTaskWorkHours = (taskId: string, value: number) => {
    const hours = Math.max(0, value);
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.id === taskId
          ? { ...task, work: hours }
          : task
      )
    );
  };

  const setTaskAssignments = (taskId: string, nextAssignments: TaskAssignment[]) => {
    setAssignments(nextAssignments);
    const assignedIds = nextAssignments
      .filter(assignment => assignment.taskId === taskId)
      .map(assignment => assignment.resourceId);
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.id === taskId
          ? { ...task, assignedResources: assignedIds }
          : task
      )
    );
  };

  const toggleAssignment = (taskId: string, resourceId: string) => {
    const existing = assignments.find(
      assignment => assignment.taskId === taskId && assignment.resourceId === resourceId
    );
    const nextAssignments = existing
      ? assignments.filter(assignment => !(assignment.taskId === taskId && assignment.resourceId === resourceId))
      : [...assignments, { taskId, resourceId, units: 100 }];
    setTaskAssignments(taskId, nextAssignments);
  };

  const updateAssignmentUnits = (taskId: string, resourceId: string, value: number) => {
    const units = Math.max(10, Math.min(200, Math.floor(value)));
    const nextAssignments = assignments.map(assignment =>
      assignment.taskId === taskId && assignment.resourceId === resourceId
        ? { ...assignment, units }
        : assignment
    );
    setTaskAssignments(taskId, nextAssignments);
  };

  const addRole = () => {
    const newRole: Role = {
      id: `role-${Date.now()}`,
      name: "Новая роль",
      color: "#E5E7EB",
      sortOrder: roles.length,
    };
    setRoles(prev => [...prev, newRole]);
  };

  const updateRole = (roleId: string, updates: Partial<Role>) => {
    setRoles(prev => prev.map(role => (role.id === roleId ? { ...role, ...updates } : role)));
  };

  const deleteRole = (roleId: string) => {
    setRoles(prev => prev.filter(role => role.id !== roleId));
    setResources(prev =>
      prev.map(resource => (resource.roleId === roleId ? { ...resource, roleId: null } : resource))
    );
    setTaskTypes(prev =>
      prev.map(taskType => ({
        ...taskType,
        preferredRoleIds: taskType.preferredRoleIds.filter(id => id !== roleId),
      }))
    );
  };

  const addTaskType = () => {
    const newTaskType: TaskType = {
      id: `type-${Date.now()}`,
      name: "Новый тип",
      preferredRoleIds: [],
      defaultUnits: 1,
    };
    setTaskTypes(prev => [...prev, newTaskType]);
  };

  const updateTaskTypeEntry = (taskTypeId: string, updates: Partial<TaskType>) => {
    setTaskTypes(prev =>
      prev.map(taskType => (taskType.id === taskTypeId ? { ...taskType, ...updates } : taskType))
    );
  };

  const deleteTaskType = (taskTypeId: string) => {
    setTaskTypes(prev => prev.filter(taskType => taskType.id !== taskTypeId));
    setWorkNorms(prev => prev.filter(norm => norm.taskTypeId !== taskTypeId));
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.taskTypeId === taskTypeId
          ? { ...task, taskTypeId: null, workUnits: undefined, work: undefined }
          : task
      )
    );
  };

  const upsertWorkNorm = (taskTypeId: string, updates: Partial<WorkNorm>) => {
    setWorkNorms(prev => {
      const existing = prev.find(norm => norm.taskTypeId === taskTypeId);
      if (!existing) {
        return [
          ...prev,
          {
            id: `norm-${Date.now()}`,
            taskTypeId,
            unitLabel: updates.unitLabel || "",
            minutesPerUnit: updates.minutesPerUnit || 0,
          },
        ];
      }
      return prev.map(norm =>
        norm.taskTypeId === taskTypeId ? { ...norm, ...updates } : norm
      );
    });
  };

  const deleteWorkNorm = (taskTypeId: string) => {
    setWorkNorms(prev => prev.filter(norm => norm.taskTypeId !== taskTypeId));
  };

  const addResource = () => {
    const newResource: Resource = {
      id: `res-${Date.now()}`,
      firstName: "Новый",
      lastName: "Сотрудник",
      roleId: null,
      color: "#E5E7EB",
      maxUnits: 40,
    };
    setResources(prev => [...prev, newResource]);
    setResourceCalendars(prev => [
      ...prev,
      {
        resourceId: newResource.id,
        workingDays: [1, 2, 3, 4, 5],
        workingHoursPerDay: HOURS_PER_DAY,
        exceptions: [],
      },
    ]);
  };

  const updateResource = (resourceId: string, updates: Partial<Resource>) => {
    setResources(prev =>
      prev.map(resource => (resource.id === resourceId ? { ...resource, ...updates } : resource))
    );
  };

  const deleteResource = (resourceId: string) => {
    setResources(prev => prev.filter(resource => resource.id !== resourceId));
    setAssignments(prev => prev.filter(assignment => assignment.resourceId !== resourceId));
    setResourceCalendars(prev => prev.filter(calendar => calendar.resourceId !== resourceId));
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.assignedResources && task.assignedResources.includes(resourceId)
          ? { ...task, assignedResources: task.assignedResources.filter(id => id !== resourceId) }
          : task
      )
    );
  };

  const updateResourceCalendar = (resourceId: string, updates: Partial<ResourceCalendar>) => {
    setResourceCalendars(prev => {
      const existing = prev.find(calendar => calendar.resourceId === resourceId);
      if (!existing) {
        return [
          ...prev,
          {
            resourceId,
            workingDays: [1, 2, 3, 4, 5],
            workingHoursPerDay: HOURS_PER_DAY,
            exceptions: [],
            ...updates,
          },
        ];
      }
      return prev.map(calendar =>
        calendar.resourceId === resourceId ? { ...calendar, ...updates } : calendar
      );
    });
  };

  const addCalendarException = (resourceId: string) => {
    const newException: CalendarException = {
      id: `ex-${Date.now()}`,
      startDate: new Date(),
      endDate: new Date(),
      type: "vacation",
      description: "",
    };
    const calendar = getResourceCalendar(resourceId);
    updateResourceCalendar(resourceId, {
      exceptions: [...calendar.exceptions, newException],
    });
  };

  const updateCalendarException = (
    resourceId: string,
    exceptionId: string,
    updates: Partial<CalendarException>
  ) => {
    const calendar = getResourceCalendar(resourceId);
    const nextExceptions = calendar.exceptions.map(exception =>
      exception.id === exceptionId ? { ...exception, ...updates } : exception
    );
    updateResourceCalendar(resourceId, { exceptions: nextExceptions });
  };

  const deleteCalendarException = (resourceId: string, exceptionId: string) => {
    const calendar = getResourceCalendar(resourceId);
    updateResourceCalendar(resourceId, {
      exceptions: calendar.exceptions.filter(exception => exception.id !== exceptionId),
    });
  };

  // Функция для добавления новой задачи (в конец первой группы)
  const addTask = () => {
    const firstGroup = groups[0];
    const groupTasks = tasksData.filter(t => t.groupId === firstGroup.id && t.parentId === null);
    const maxOrder = groupTasks.length > 0 ? Math.max(...groupTasks.map(t => t.order)) + 1 : 0;
    
    const newTask: Task = {
      id: `task-${Date.now()}`,
      name: "Новая задача",
      startDate: new Date(projectStartDate),
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: firstGroup.id,
      parentId: null,
      isParent: false,
      isCollapsed: false,
      level: 0,
      order: maxOrder,
      taskTypeId: null,
      workUnits: undefined,
      work: undefined,
      assignedResources: [],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
      breakDates: [],
    };
    setTasksData([...tasksData, newTask]);
    // Автоматически начинаем редактирование названия
    setTimeout(() => setEditingNameId(newTask.id), 0);
  };

  // Функция для вставки задачи в определенную позицию
  const insertTaskAt = useCallback((
    afterTaskId: string | null,
    groupId: string,
    parentId: string | null,
    level: number,
    isEpic: boolean = false
  ) => {
    // Находим задачи на том же уровне (в той же группе и с тем же родителем)
    const siblingTasks = tasksData.filter(t => 
      t.groupId === groupId && t.parentId === parentId
    ).sort((a, b) => a.order - b.order);
    
    let newOrder: number;
    
    if (afterTaskId === null) {
      // Вставляем в начало
      newOrder = siblingTasks.length > 0 ? siblingTasks[0].order - 1 : 0;
    } else {
      // Находим индекс задачи, после которой вставляем
      const afterTaskIndex = siblingTasks.findIndex(t => t.id === afterTaskId);
      if (afterTaskIndex >= 0) {
        const afterTask = siblingTasks[afterTaskIndex];
        const nextTask = siblingTasks[afterTaskIndex + 1];
        if (nextTask) {
          // Вставляем между двумя задачами
          newOrder = (afterTask.order + nextTask.order) / 2;
        } else {
          // Вставляем в конец
          newOrder = afterTask.order + 1;
        }
      } else {
        newOrder = siblingTasks.length > 0 ? Math.max(...siblingTasks.map(t => t.order)) + 1 : 0;
      }
    }
    
    const newTask: Task = {
      id: `task-${Date.now()}`,
      name: isEpic ? "Новый эпик" : "Новая задача",
      startDate: new Date(projectStartDate),
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: groupId,
      parentId: isEpic ? null : parentId, // Эпики всегда корневые
      isParent: isEpic, // Эпики создаются как родительские задачи сразу
      isCollapsed: false,
      level: isEpic ? 0 : level,
      order: newOrder,
      taskTypeId: null,
      workUnits: undefined,
      work: undefined,
      assignedResources: [],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
      breakDates: [],
    };
    
    setTasksData(prev => [...prev, newTask]);
    
    // Автоматически начинаем редактирование названия
    setTimeout(() => setEditingNameId(newTask.id), 0);
  }, [tasksData, projectStartDate]);


  // === Drag-and-Drop обработчики ===
  
  // Начало перетаскивания
  const handleDragStart = useCallback((e: React.DragEvent, task: Task) => {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', task.id);
    setDraggedTask(task);
  }, []);

  // Конец перетаскивания
  const handleDragEnd = useCallback(() => {
    setDraggedTask(null);
    setDropTarget(null);
  }, []);

  // Перетаскивание над задачей - определяем позицию drop
  const handleDragOver = useCallback((e: React.DragEvent, targetTask: Task) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (!draggedTask || draggedTask.id === targetTask.id) return;
    
    // Нельзя перетащить задачу в собственного потомка
    const isDescendant = (parentId: string | null, childId: string): boolean => {
      if (!parentId) return false;
      if (parentId === childId) return true;
      const parent = tasksData.find(t => t.id === parentId);
      return parent ? isDescendant(parent.parentId, childId) : false;
    };
    
    if (isDescendant(targetTask.parentId, draggedTask.id) || targetTask.parentId === draggedTask.id) {
      return;
    }
    
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = e.clientY - rect.top;
    const height = rect.height;
    
    // Определяем позицию: верхняя треть = before, нижняя треть = after, середина = child
    let position: 'before' | 'after' | 'child';
    if (y < height * 0.25) {
      position = 'before';
    } else if (y > height * 0.75) {
      position = 'after';
    } else {
      // Ограничение 2-уровневой иерархии: не позволяем вложение в подзадачу
      // Если целевая задача уже подзадача (level > 0), переводим в 'after'
      if (targetTask.parentId !== null) {
        position = 'after'; // Не показываем 'child' для подзадач
      } else {
        position = 'child';
      }
    }
    
    setDropTarget({ taskId: targetTask.id, position });
  }, [draggedTask, tasksData]);

  // Перетаскивание над группой
  const handleGroupDragOver = useCallback((e: React.DragEvent, groupId: string) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (!draggedTask) return;
    
    setDropTarget({ taskId: null, position: 'group', groupId });
  }, [draggedTask]);

  // Drop на задачу
  const handleDrop = useCallback((e: React.DragEvent, targetTask: Task | null, groupId?: string) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (!draggedTask || !dropTarget) {
      handleDragEnd();
      return;
    }
    
    moveTask(draggedTask.id, dropTarget);
    handleDragEnd();
  }, [draggedTask, dropTarget]);

  // Функция перемещения задачи
  const moveTask = useCallback((taskId: string, target: typeof dropTarget) => {
    if (!target) return;
    
    setTasksData(prevTasks => {
      const tasks = [...prevTasks];
      const taskIndex = tasks.findIndex(t => t.id === taskId);
      if (taskIndex === -1) return prevTasks;
      
      const task = { ...tasks[taskIndex] };
      
      if (target.position === 'group' && target.groupId) {
        // Перемещение в группу (в конец)
        const groupTasks = tasks.filter(t => t.groupId === target.groupId && t.parentId === null);
        const maxOrder = groupTasks.length > 0 ? Math.max(...groupTasks.map(t => t.order)) + 1 : 0;
        
        task.groupId = target.groupId;
        task.parentId = null;
        task.level = 0;
        task.order = maxOrder;
        
        // Если задача была родителем, обновляем детей
        const updateChildrenGroup = (parentId: string) => {
          tasks.forEach((t, i) => {
            if (t.parentId === parentId) {
              tasks[i] = { ...t, groupId: target.groupId! };
              updateChildrenGroup(t.id);
            }
          });
        };
        if (task.isParent) {
          updateChildrenGroup(taskId);
        }
        
      } else if (target.taskId) {
        const targetIndex = tasks.findIndex(t => t.id === target.taskId);
        if (targetIndex === -1) return prevTasks;
        
        const targetTask = tasks[targetIndex];
        
        if (target.position === 'child') {
          // Ограничение: не позволяем вложенность глубже 2 уровней (Epic -> Subtask)
          // Если целевая задача уже является подзадачей (имеет parentId), отменяем операцию
          if (targetTask.parentId !== null) {
            return prevTasks; // Не разрешаем вложение в подзадачу
          }
          
          // Сделать подзадачей
          const siblings = tasks.filter(t => t.parentId === target.taskId);
          const maxOrder = siblings.length > 0 ? Math.max(...siblings.map(t => t.order)) + 1 : 0;
          
          task.parentId = target.taskId;
          task.groupId = targetTask.groupId;
          task.level = targetTask.level + 1;
          task.order = maxOrder;
          
          // Обновляем целевую задачу как родителя
          tasks[targetIndex] = { ...targetTask, isParent: true };
          
          // Обновляем детей перемещаемой задачи - при 2-уровневом ограничении детей быть не должно
          // но оставляем логику на случай если перетаскиваем задачу с детьми
          const updateChildrenLevel = (parentId: string, levelDiff: number) => {
            tasks.forEach((t, i) => {
              if (t.parentId === parentId) {
                tasks[i] = { ...t, level: t.level + levelDiff, groupId: targetTask.groupId };
                updateChildrenLevel(t.id, levelDiff);
              }
            });
          };
          if (task.isParent) {
            const levelDiff = targetTask.level + 1 - (task.level);
            updateChildrenLevel(taskId, levelDiff);
          }
          
        } else {
          // before или after - вставить рядом
          const siblings = tasks.filter(t => 
            t.groupId === targetTask.groupId && t.parentId === targetTask.parentId
          ).sort((a, b) => a.order - b.order);
          
          const targetOrder = targetTask.order;
          const siblingIndex = siblings.findIndex(s => s.id === target.taskId);
          
          let newOrder: number;
          if (target.position === 'before') {
            const prevSibling = siblings[siblingIndex - 1];
            newOrder = prevSibling ? (prevSibling.order + targetOrder) / 2 : targetOrder - 1;
          } else {
            const nextSibling = siblings[siblingIndex + 1];
            newOrder = nextSibling ? (targetOrder + nextSibling.order) / 2 : targetOrder + 1;
          }
          
          task.parentId = targetTask.parentId;
          task.groupId = targetTask.groupId;
          task.level = targetTask.level;
          task.order = newOrder;
          
          // Обновляем детей если есть
          const updateChildrenGroup = (parentId: string) => {
            tasks.forEach((t, i) => {
              if (t.parentId === parentId) {
                tasks[i] = { ...t, groupId: targetTask.groupId };
                updateChildrenGroup(t.id);
              }
            });
          };
          if (task.isParent) {
            updateChildrenGroup(taskId);
          }
        }
      }
      
      tasks[taskIndex] = task;
      
      // Проверяем, остались ли дети у старого родителя
      if (tasks[taskIndex].parentId !== task.parentId) {
        const oldParentId = prevTasks[taskIndex].parentId;
        if (oldParentId) {
          const hasChildren = tasks.some(t => t.parentId === oldParentId && t.id !== taskId);
          if (!hasChildren) {
            const oldParentIndex = tasks.findIndex(t => t.id === oldParentId);
            if (oldParentIndex >= 0) {
              tasks[oldParentIndex] = { ...tasks[oldParentIndex], isParent: false };
            }
          }
        }
      }
      
      return tasks;
    });
  }, []);

  // Функция для удаления задачи
  const deleteTask = (taskId: string, deleteChildren: boolean = true) => {
    if (deleteChildren) {
      // Каскадное удаление - удаляем задачу и все её подзадачи
      const toDelete = new Set([taskId]);
      const findChildren = (id: string) => {
        tasksData.forEach(t => {
          if (t.parentId === id) {
            toDelete.add(t.id);
            findChildren(t.id); // Рекурсивно ищем потомков
          }
        });
      };
      findChildren(taskId);
      
      const updatedTasks = tasksData.filter(t => !toDelete.has(t.id));
      
      // Очищаем зависимости в других задачах
      const cleaned = updatedTasks.map(t => ({
        ...t,
        dependencies: t.dependencies.filter(dep => !toDelete.has(dep.predecessorId))
      }));
      
      setTasksData(cleaned);
      setAssignments(prev => prev.filter(assignment => !toDelete.has(assignment.taskId)));
    } else {
      // Делаем детей корневыми задачами
      const updatedTasks = tasksData
        .filter(t => t.id !== taskId)
        .map(t => t.parentId === taskId 
          ? { ...t, parentId: null, level: 0 } 
          : t
        );
      
      // Очищаем зависимости
      const cleaned = updatedTasks.map(t => ({
        ...t,
        dependencies: t.dependencies.filter(dep => dep.predecessorId !== taskId)
      }));
      
      setTasksData(cleaned);
      setAssignments(prev => prev.filter(assignment => assignment.taskId !== taskId));
    }
    
    setTaskToDelete(null);
  };

  // Получить всех потомков задачи
  const getChildrenCount = (taskId: string): number => {
    let count = 0;
    const findChildren = (id: string) => {
      tasksData.forEach(t => {
        if (t.parentId === id) {
          count++;
          findChildren(t.id);
        }
      });
    };
    findChildren(taskId);
    return count;
  };

  // Проверка зависимостей перед удалением
  const getDependentTasks = (taskId: string): Task[] => {
    return tasksData.filter(t => t.dependencies.some(dep => dep.predecessorId === taskId));
  };

  // Проверка на циклические зависимости
  const wouldCreateCycle = (taskId: string, newDepId: string): boolean => {
    if (taskId === newDepId) return true;
    
    const visited = new Set<string>();
    
    const dfs = (currentId: string): boolean => {
      if (currentId === taskId) return true;
      if (visited.has(currentId)) return false;
      visited.add(currentId);
      
      const task = tasksData.find(t => t.id === currentId);
      return task?.dependencies.some(dep => dfs(dep.predecessorId)) || false;
    };
    
    return dfs(newDepId);
  };

  // Обновление зависимостей задачи
  const updateDependencies = (taskId: string, newDeps: Dependency[]) => {
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.id === taskId
          ? { ...task, dependencies: newDeps }
          : task
      )
    );
  };

  // Обновление ограничений дат задачи
  const updateConstraint = (taskId: string, constraintType: ConstraintType, constraintDate: Date | null) => {
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.id === taskId
          ? { ...task, constraintType, constraintDate }
          : task
      )
    );
  };

  // Получить название ограничения на русском
  const getConstraintName = (type: ConstraintType): string => {
    const names: Record<ConstraintType, string> = {
      'ASAP': 'Как можно раньше',
      'ALAP': 'Как можно позже',
      'SNET': 'Начать не раньше',
      'SNLT': 'Начать не позже',
      'FNET': 'Закончить не раньше',
      'FNLT': 'Закончить не позже',
      'MSO': 'Начать точно',
      'MFO': 'Закончить точно',
    };
    return names[type] || type;
  };

  // Проверяет, требует ли тип ограничения указания даты
  const constraintRequiresDate = (type: ConstraintType): boolean => {
    return type !== 'ASAP' && type !== 'ALAP';
  };

  // Обновление прогресса задачи (0-100%)
  const updateProgress = (taskId: string, progress: number) => {
    const validProgress = Math.max(0, Math.min(100, Math.round(progress)));
    setTasksData(prevTasks =>
      prevTasks.map(task => {
        if (task.id !== taskId) return task;
        
        // Автоматически обновляем статус на основе прогресса
        let newStatus: Task['status'] = task.status;
        if (validProgress === 0) newStatus = 'todo';
        else if (validProgress === 100) newStatus = 'done';
        else newStatus = 'in-progress';
        
        return { ...task, progress: validProgress, status: newStatus };
      })
    );
  };

  // Переключение состояния collapse группы
  const toggleGroupCollapse = (groupId: string) => {
    setGroups(prevGroups =>
      prevGroups.map(g =>
        g.id === groupId ? { ...g, isCollapsed: !g.isCollapsed } : g
      )
    );
  };

  // Добавление новой группы
  const addGroup = () => {
    const newGroup: Group = {
      id: `group-${Date.now()}`,
      name: "Новая группа",
      color: "#FFD200",
      isCollapsed: false,
      order: groups.length,
    };
    setGroups([...groups, newGroup]);
    setTimeout(() => setEditingGroupId(newGroup.id), 0);
  };

  // Обновление названия группы
  const updateGroupName = (groupId: string, newName: string) => {
    const validName = newName.trim();
    if (validName.length === 0) return;
    
    setGroups(prevGroups =>
      prevGroups.map(g =>
        g.id === groupId ? { ...g, name: validName } : g
      )
    );
  };

  // Обновление цвета группы
  const updateGroupColor = (groupId: string, newColor: string) => {
    setGroups(prevGroups =>
      prevGroups.map(g =>
        g.id === groupId ? { ...g, color: newColor } : g
      )
    );
  };

  // Добавление подзадачи
  const addSubtask = (parentId: string) => {
    const parent = tasksData.find(t => t.id === parentId);
    if (!parent) return;
    
    const siblingTasks = tasksData.filter(t => t.parentId === parentId);
    const maxOrder = siblingTasks.length > 0 ? Math.max(...siblingTasks.map(t => t.order)) + 1 : 0;
    
    const newSubtask: Task = {
      id: `task-${Date.now()}`,
      name: "Подзадача",
      startDate: parent.startDate,
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: parent.groupId,
      parentId: parentId,
      isParent: false,
      isCollapsed: false,
      level: parent.level + 1,
      order: maxOrder,
      taskTypeId: null,
      workUnits: undefined,
      work: undefined,
      assignedResources: [],
      constraintType: 'ASAP',
      constraintDate: null,
      progress: 0,
      actualStart: null,
      actualFinish: null,
      breakDates: [],
    };
    
    // Обновляем родителя
    const updated = tasksData.map(t => 
      t.id === parentId ? { ...t, isParent: true } : t
    );
    
    setTasksData([...updated, newSubtask]);
    setTimeout(() => setEditingNameId(newSubtask.id), 0);
  };

  // Переключение состояния collapse задачи
  const toggleTaskCollapse = (taskId: string) => {
    setTasksData(prevTasks =>
      prevTasks.map(t =>
        t.id === taskId ? { ...t, isCollapsed: !t.isCollapsed } : t
      )
    );
  };

  // Вычисляем общую длительность проекта для корректного отображения
  const totalProjectDays = useMemo(() => {
    if (tasks.length === 0) return TOTAL_DAYS;
    const maxEndDate = Math.max(
      ...tasks.map(t => (t.earlyFinish ? t.earlyFinish.getTime() : t.startDate.getTime() + t.duration * DAY_MS))
    );
    const days = Math.ceil((maxEndDate - projectStartDate.getTime()) / DAY_MS);
    return Math.max(days + 2, TOTAL_DAYS); // +2 дня запаса
  }, [tasks, projectStartDate]);

  // Функция для вычисления дней от начала проекта
  const getDaysFromStart = (taskStartDate: Date): number => {
    if (!taskStartDate || isNaN(taskStartDate.getTime())) return 0;
    if (!projectStartDate || isNaN(projectStartDate.getTime())) return 0;
    
    const diffTime = taskStartDate.getTime() - projectStartDate.getTime();
    const days = Math.floor(diffTime / (24 * 60 * 60 * 1000));
    return days >= 0 ? days : 0;
  };

  // Функция для получения позиции задачи на таймлайне
  const getTaskWorkingSegments = (task: Task) => {
    const segments: { left: number; width: number; days: number; startIndex: number }[] = [];
    const workingDates = getTaskWorkingDates(task);
    if (workingDates.length === 0) {
      const fallbackDate = alignToWorkingDayForward(task.startDate);
      const left = getDaysFromStart(fallbackDate) * DAY_WIDTH;
      segments.push({ left, width: DAY_WIDTH, days: 1, startIndex: 0 });
      return segments;
    }

    let segmentStartIndex = 0;
    for (let i = 1; i <= workingDates.length; i += 1) {
      const prev = workingDates[i - 1];
      const current = workingDates[i];
      const isBreak = !current || (current.getTime() - prev.getTime()) / DAY_MS !== 1;
      if (isBreak) {
        const segmentDays = i - segmentStartIndex;
        const segmentStartDate = workingDates[segmentStartIndex];
        const left = getDaysFromStart(segmentStartDate) * DAY_WIDTH;
        const width = segmentDays * DAY_WIDTH;
        segments.push({ left, width, days: segmentDays, startIndex: segmentStartIndex });
        segmentStartIndex = i;
      }
    }

    return segments;
  };

  const getTaskPosition = (task: Task) => {
    const segments = getTaskWorkingSegments(task);
    const first = segments[0];
    const last = segments[segments.length - 1];
    return { left: first.left, width: last.left + last.width - first.left, right: last.left + last.width };
  };

  // Функция для создания очень плавной S-образной кривой между задачами (FS - Finish-to-Start)
  // Smooth Cubic Bezier curve with extended control points for maximum smoothness
  const createDependencyPath = (
    fromTask: Task,
    toTask: Task,
    fromIndex: number,
    toIndex: number
  ): string => {
    const fromPos = getTaskPosition(fromTask);
    const toPos = getTaskPosition(toTask);
    
    // Начальная точка: конец бара предшественника, центр по вертикали
    const startX = fromPos.right;
    const startY = (fromIndex + 0.5) * ROW_HEIGHT;
    
    // Конечная точка: начало бара последователя, центр по вертикали
    const endX = toPos.left;
    const endY = (toIndex + 0.5) * ROW_HEIGHT;
    
    // Расстояние между задачами
    const distance = endX - startX;
    
    // Контрольные точки для очень плавной S-кривой
    // CP1: далеко вправо от старта (70% расстояния), на уровне старта
    const controlPoint1X = startX + distance * 0.7;
    const controlPoint1Y = startY;
    
    // CP2: близко к концу (30% от начала), на уровне конца
    const controlPoint2X = startX + distance * 0.3;
    const controlPoint2Y = endY;
    
    // Создаем очень плавную кривую Безье (команда C)
    const path = `
      M ${startX} ${startY}
      C ${controlPoint1X} ${controlPoint1Y}, ${controlPoint2X} ${controlPoint2Y}, ${endX - 8} ${endY}
    `;
    
    return path;
  };

  // Вычисляем все зависимости для отрисовки
  const dependencies = useMemo(() => {
    const deps: Array<{
      from: Task;
      to: Task;
      fromIndex: number;
      toIndex: number;
      path: string;
      isCritical: boolean;
    }> = [];
    
    tasks.forEach((task, toIndex) => {
      if (task.dependencies && task.dependencies.length > 0) {
        task.dependencies.forEach(dep => {
          const fromTask = tasks.find(t => t.id === dep.predecessorId);
          const fromIndex = tasks.findIndex(t => t.id === dep.predecessorId);
          
          if (fromTask && fromIndex >= 0) {
            const path = createDependencyPath(fromTask, task, fromIndex, toIndex);
            // Связь критическая, если обе задачи критические
            const isCritical = (fromTask.isCritical && task.isCritical) || false;
            deps.push({ from: fromTask, to: task, fromIndex, toIndex, path, isCritical });
          }
        });
      }
    });
    
    return deps;
  }, [tasks]);

  // Функция для получения текста статуса
  const getStatusText = (status: Task["status"]) => {
    switch (status) {
      case "done":
        return "✓";
      case "in-progress":
        return "●";
      case "todo":
        return "○";
      default:
        return "○";
    }
  };

  // Закрытие календаря при клике вне его
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (datePickerRef.current && !datePickerRef.current.contains(event.target as Node)) {
        setShowDatePicker(false);
      }
    };

    if (showDatePicker) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showDatePicker]);

  // Закрытие dropdown зависимостей при клике вне его
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dependencyDropdownRef.current && !dependencyDropdownRef.current.contains(event.target as Node)) {
        setDependencyDropdownOpen(null);
      }
    };

    if (dependencyDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [dependencyDropdownOpen]);

  // Закрытие dropdown ограничений при клике вне его
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (constraintDropdownRef.current && !constraintDropdownRef.current.contains(event.target as Node)) {
        setConstraintDropdownOpen(null);
      }
    };

    if (constraintDropdownOpen) {
      // Добавляем listener с задержкой, чтобы избежать немедленного закрытия
      const timeoutId = setTimeout(() => {
        document.addEventListener('mousedown', handleClickOutside);
      }, 0);
      return () => {
        clearTimeout(timeoutId);
        document.removeEventListener('mousedown', handleClickOutside);
      };
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [constraintDropdownOpen]);

  // Закрытие dropdown назначений при клике вне его
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (assigneeDropdownRef.current && !assigneeDropdownRef.current.contains(event.target as Node)) {
        setAssigneeDropdownOpen(null);
      }
    };

    if (assigneeDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [assigneeDropdownOpen]);

  useEffect(() => {
    if (!ganttDragState) return;

    const handleMouseUp = (event: MouseEvent) => {
      const offsetDays = Math.round((event.clientX - ganttDragState.startX) / DAY_WIDTH);
      applyTaskBreakShift(
        ganttDragState.taskId,
        ganttDragState.splitIndex,
        offsetDays,
        ganttDragState.originalBreakDates
      );
      setGanttDragState(null);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setGanttDragState(null);
      }
    };

    window.addEventListener("mouseup", handleMouseUp);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("mouseup", handleMouseUp);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [applyTaskBreakShift, ganttDragState]);

  // Календарь - состояние для текущего отображаемого месяца
  const [calendarDate, setCalendarDate] = useState(new Date());

  // Функция для получения дней месяца
  const getDaysInMonth = (date: Date) => {
    const year = date.getFullYear();
    const month = date.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    const startingDayOfWeek = firstDay.getDay();

    const days: (number | null)[] = [];
    
    // Добавляем пустые ячейки для выравнивания
    for (let i = 0; i < startingDayOfWeek; i++) {
      days.push(null);
    }
    
    // Добавляем дни месяца
    for (let i = 1; i <= daysInMonth; i++) {
      days.push(i);
    }
    
    return days;
  };

  // Функция для выбора даты
  const selectDate = (day: number) => {
    const newDate = new Date(
      calendarDate.getFullYear(),
      calendarDate.getMonth(),
      day
    );
    setProjectStartDate(newDate);
    setShowDatePicker(false);
  };

  // Навигация по месяцам
  const prevMonth = () => {
    setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1));
  };

  const nextMonth = () => {
    setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1));
  };

  // Вычисляем дату окончания проекта (дедлайн) - конец последней задачи
  const projectDeadline = useMemo(() => {
    if (tasks.length === 0) return new Date();
    
    const maxEndDate = Math.max(
      ...tasks.map(t => (t.earlyFinish ? t.earlyFinish.getTime() : t.startDate.getTime() + t.duration * DAY_MS))
    );
    
    return new Date(maxEndDate);
  }, [tasks]);

  const deadlineDayIndex = useMemo(() => {
    const diff = normalizeDate(projectDeadline).getTime() - normalizeDate(projectStartDate).getTime();
    return Math.max(0, Math.floor(diff / DAY_MS));
  }, [projectDeadline, projectStartDate]);

  // Вычисляем статистику критического пути
  const criticalPathStats = useMemo(() => {
    const criticalTasks = tasks.filter(t => t.isCritical);
    const totalTasks = tasks.length;
    const criticalCount = criticalTasks.length;
    const criticalPercentage = totalTasks > 0 ? Math.round((criticalCount / totalTasks) * 100) : 0;
    
    // Длина критического пути = длительность проекта (от старта до дедлайна)
    const projectLengthMs = projectDeadline.getTime() - projectStartDate.getTime();
    const projectLengthDays = Math.ceil(projectLengthMs / (24 * 60 * 60 * 1000));
    
    return {
      criticalCount,
      totalTasks,
      criticalPercentage,
      projectLengthDays
    };
  }, [tasks, projectDeadline, projectStartDate]);

  const resourceLoadMap = useMemo(() => {
    const load = new Map<string, Record<string, number>>();
    resources.forEach(resource => load.set(resource.id, {}));

    const groupOrder = new Map(groups.map(group => [group.id, group.order]));
    const taskOrderIndex = new Map(
      [...tasks]
        .sort((a, b) => {
          const groupDiff = (groupOrder.get(a.groupId) ?? 0) - (groupOrder.get(b.groupId) ?? 0);
          if (groupDiff !== 0) return groupDiff;
          if (a.order !== b.order) return a.order - b.order;
          return a.level - b.level;
        })
        .map((task, index) => [task.id, index])
    );

    const tasksById = new Map(tasks.map(task => [task.id, task]));

    resources.forEach(resource => {
      const calendar = getResourceCalendar(resource.id);
      const resourceDailyCapacity = calendar.workingHoursPerDay;
      if (resourceDailyCapacity <= 0) return;

      const resourceAssignments = assignments
        .filter(assignment => assignment.resourceId === resource.id)
        .map(assignment => ({
          assignment,
          task: tasksById.get(assignment.taskId),
        }))
        .filter(item => item.task);

      resourceAssignments.sort((a, b) => {
        const aIndex = taskOrderIndex.get(a.task!.id) ?? 0;
        const bIndex = taskOrderIndex.get(b.task!.id) ?? 0;
        return aIndex - bIndex;
      });

      const resourceLoad = load.get(resource.id) ?? {};

      resourceAssignments.forEach(({ assignment, task }) => {
        if (!task) return;
        const taskAssignments = getTaskAssignments(task.id);
        if (taskAssignments.length === 0) return;

        const taskWorkHours = getTaskWorkHours(task);
        const taskDailyCapacities = taskAssignments.map(item => {
          const taskResource = resources.find(res => res.id === item.resourceId);
          if (!taskResource) return 0;
          const taskCalendar = getResourceCalendar(taskResource.id);
          return (item.units / 100) * taskCalendar.workingHoursPerDay;
        });
        const totalDailyCapacity = taskDailyCapacities.reduce((sum, value) => sum + value, 0);
        const taskDailyCapacity = (assignment.units / 100) * resourceDailyCapacity;
        if (taskDailyCapacity <= 0) return;

        let totalHours = 0;
        if (taskWorkHours > 0 && totalDailyCapacity > 0) {
          totalHours = taskWorkHours * (taskDailyCapacity / totalDailyCapacity);
        } else if (taskWorkHours <= 0) {
          totalHours = task.duration * taskDailyCapacity;
        }
        if (totalHours <= 0) return;

        const breakSet = getTaskBreakDateSet(task);
        let currentDate = alignToWorkingDayForward(task.startDate);
        let remainingHours = totalHours;
        let safety = 0;
        const maxIterations = 10000;

        while (remainingHours > 0 && safety < maxIterations) {
          safety += 1;
          const dateKey = formatDateKey(currentDate);
          const isTaskDay = isWorkingDay(currentDate) && !breakSet.has(dateKey);
          const isAvailable = isResourceAvailableOnDate(resource.id, currentDate);
          if (isTaskDay && isAvailable) {
            const usedHours = resourceLoad[dateKey] || 0;
            const remainingCapacity = Math.max(0, resourceDailyCapacity - usedHours);
            const availableForTask = Math.min(remainingCapacity, taskDailyCapacity);
            if (availableForTask > 0) {
              const allocation = Math.min(remainingHours, availableForTask);
              resourceLoad[dateKey] = usedHours + allocation;
              remainingHours -= allocation;
            }
          }
          currentDate.setDate(currentDate.getDate() + 1);
        }
      });

      load.set(resource.id, resourceLoad);
    });

    return load;
  }, [assignments, groups, resources, resourceCalendars, tasks]);

  const getResourceLoadForDate = (resourceId: string, date: Date) => {
    const calendar = getResourceCalendar(resourceId);
    if (calendar.workingHoursPerDay <= 0) return { totalHours: 0, percent: 0 };
    const load = resourceLoadMap.get(resourceId) || {};
    const totalHours = load[formatDateKey(date)] || 0;
    return {
      totalHours,
      percent: (totalHours / calendar.workingHoursPerDay) * 100,
    };
  };

  const getResourceLoadPercent = (resourceId: string, date: Date) =>
    getResourceLoadForDate(resourceId, date).percent;

  const formatHoursLabel = (hours: number) => {
    const rounded = Math.round(hours * 10) / 10;
    const value = Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1);
    return `${value}ч`;
  };

  // Функция для получения даты дня на таймлайне (День 0 = projectStartDate)
  const getTimelineDate = (dayIndex: number): string => {
    const date = new Date(projectStartDate);
    date.setDate(date.getDate() + dayIndex);
    
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    
    return `${day}.${month}`;
  };

  // Функция для получения дня недели (двухбуквенное обозначение)
  const getDayOfWeek = (dayIndex: number): string => {
    const date = new Date(projectStartDate);
    date.setDate(date.getDate() + dayIndex);
    
    const days = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
    return days[date.getDay()];
  };

  const isWeekendIndex = (dayIndex: number) => {
    const date = new Date(projectStartDate);
    date.setDate(date.getDate() + dayIndex);
    return !isWorkingDay(date);
  };

  // Компонент линии вставки задачи
  const InsertTaskLine = ({ 
    afterTaskId, 
    groupId, 
    parentId, 
    level,
    isFirst = false,
    source = 'unknown',
  }: { 
    afterTaskId: string | null; 
    groupId: string; 
    parentId: string | null;
    level: number;
    isFirst?: boolean;
    source?: string;
  }) => {
    const lineId = `insert-${afterTaskId || 'start'}-${groupId}-${parentId || 'root'}`;
    const isHovered = hoveredInsertLine === lineId;
    
    return (
      <div
        className="relative flex h-4"
        style={{ zIndex: isHovered ? 2000 : 1 }}
      >
        <div
          className="relative flex items-center border-r border-brand-gray bg-white sticky left-0 group/insert"
          style={{ 
            width: `${TASK_NAME_WIDTH}px`, 
            minWidth: `${TASK_NAME_WIDTH}px`,
            zIndex: isHovered ? 2001 : 20,
            paddingLeft: `${12 + level * 20}px`,
          }}
          onMouseEnter={() => setHoveredInsertLine(lineId)}
          onMouseLeave={() => setHoveredInsertLine(null)}
        >
          <button
            type="button"
            className={`w-4 h-4 rounded-full flex items-center justify-center transition-colors ${
              isHovered ? 'bg-brand-yellow text-brand-black' : 'bg-brand-black text-brand-yellow'
            }`}
            title={isFirst ? 'Добавить задачу' : 'Вставить'}
          >
            <Plus className="w-2.5 h-2.5" />
          </button>

          <div
            className={`absolute left-0 top-full mt-1 bg-white border border-brand-gray rounded-md shadow-lg z-[2000] min-w-[140px] transition-opacity ${
              isHovered ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
            }`}
          >
            <button
              onClick={() => insertTaskAt(afterTaskId, groupId, parentId, level, false)}
              className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-brand-black hover:bg-brand-yellow/20 transition-colors"
            >
              <Plus className="w-3 h-3 text-brand-yellow" />
              <span>Добавить задачу</span>
            </button>
            <button
              onClick={() => insertTaskAt(afterTaskId, groupId, null, 0, true)}
              className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-brand-black hover:bg-brand-yellow/20 transition-colors"
            >
              <FolderOpen className="w-3 h-3 text-brand-black/70" />
              <span>Добавить эпик</span>
            </button>
          </div>
        </div>
        
        <div className="flex-1 pointer-events-none" />
      </div>
    );
  };

  // Рекурсивная функция для рендеринга задачи и её подзадач
  const renderTask = (task: Task, showInsertBefore: boolean = false): React.ReactNode => {
    const isEditingDuration = editingId === task.id;
    const isEditingName = editingNameId === task.id;

    // Найти подзадачи, отсортированные по order
    const children = visibleTasks.filter(t => t.parentId === task.id).sort((a, b) => a.order - b.order);
    const hasVisibleChildren = !task.isCollapsed && children.length > 0;

    // Определяем тип задачи для визуальных стилей
    const isEpic = task.isParent && task.level === 0;
    const isSubtask = task.level > 0;
    
    // Высота бара в зависимости от типа задачи
    const taskBarHeight = isEpic ? 30 : isSubtask ? 22 : BAR_HEIGHT;
    
    // Получаем цвет группы для эпиков
    const groupColor = groups.find(g => g.id === task.groupId)?.color || '#FFD200';

    const taskType = getTaskTypeById(task.taskTypeId ?? null);
    const taskNorm = getWorkNormForTaskType(task.taskTypeId ?? null);
    const taskWorkHours = getTaskWorkHours(task);
    const taskAssignments = getTaskAssignments(task.id);
    const assignedResources = taskAssignments
      .map(assignment => resources.find(resource => resource.id === assignment.resourceId))
      .filter((resource): resource is Resource => Boolean(resource));
    const preferredRoleIds = new Set(taskType?.preferredRoleIds || []);
    const preferredResources = resources
      .filter(resource => resource.roleId && preferredRoleIds.has(resource.roleId))
      .sort((a, b) => a.firstName.localeCompare(b.firstName, 'ru'));
    const otherResources = resources
      .filter(resource => !resource.roleId || !preferredRoleIds.has(resource.roleId))
      .sort((a, b) => a.firstName.localeCompare(b.firstName, 'ru'));
    const hasAssignments = taskAssignments.length > 0;
    const isAutoDuration = !task.isParent && taskWorkHours > 0 && hasAssignments;
    const manualStartValue =
      task.constraintType === 'MSO' && task.constraintDate
        ? formatDateInput(new Date(task.constraintDate))
        : "";

    const taskWorkingDates = getTaskWorkingDates(task);
    const taskSegments = getTaskWorkingSegments(task);
    const totalSegmentDays = taskSegments.reduce((sum, segment) => sum + segment.days, 0);
    let remainingFillDays = Math.round(totalSegmentDays * ((task.progress || 0) / 100));

    return (
      <React.Fragment key={task.id}>
        {/* Линия вставки перед задачей */}
        {showInsertBefore && (
          <InsertTaskLine
            afterTaskId={null}
            groupId={task.groupId}
            parentId={task.parentId}
            level={task.level}
            isFirst={true}
            source="before-task"
          />
        )}
        <div
          className={`flex border-b-2 border-black/30 hover:bg-gray-50/50 transition-colors group-task ${
            isEpic ? 'bg-brand-gray/30' : ''
          } ${draggedTask?.id === task.id ? 'opacity-50' : ''} ${
            dropTarget?.taskId === task.id 
              ? dropTarget.position === 'before' 
                ? 'border-t-2 border-t-blue-500' 
                : dropTarget.position === 'after'
                ? 'border-b-2 border-b-blue-500'
                : 'ring-2 ring-blue-400 ring-inset'
              : ''
          }`}
          style={{ height: `${ROW_HEIGHT}px` }}
          onDragOver={(e) => handleDragOver(e, task)}
          onDrop={(e) => handleDrop(e, task)}
          onDragLeave={() => setDropTarget(null)}
        >
          {/* Task Name Part - Sticky Left */}
          <div
            className={`relative flex flex-col h-full justify-center gap-0 py-0.5 px-2 border-r border-brand-gray border-b-2 border-black/30 sticky left-0 group overflow-visible divide-y divide-brand-gray/40 ${
              isEpic ? 'bg-yellow-50' : 'bg-white'
            }`}
            style={{ 
              width: `${TASK_NAME_WIDTH}px`, 
              minWidth: `${TASK_NAME_WIDTH}px`,
              height: `${ROW_HEIGHT}px`,
              zIndex: dependencyDropdownOpen === task.id || constraintDropdownOpen === task.id || assigneeDropdownOpen === task.id ? 100 : 20,
              paddingLeft: `${(isEpic ? 4 : 6) + task.level * 20}px`,
              paddingRight: '28px', // Space for delete button
              borderLeft: isEpic ? `4px solid ${groupColor}` : 'none',
            }}
          >
            {/* Top Row: Task Name with Status and Toggle */}
            <div className="flex items-center gap-1.5 min-w-0 py-0">
              {/* Drag Handle */}
              <div 
                className="flex-shrink-0 cursor-grab active:cursor-grabbing opacity-0 group-hover:opacity-50 hover:!opacity-100 transition-opacity"
                title="Перетащить задачу"
                draggable
                onDragStart={(e) => handleDragStart(e, task)}
                onDragEnd={handleDragEnd}
              >
                <GripVertical className="w-3 h-3 text-brand-black/40" />
              </div>
              
              {/* Toggle для родительской задачи */}
              {task.isParent && (
                <button 
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleTaskCollapse(task.id);
                  }}
                  className="flex-shrink-0 hover:bg-brand-yellow/20 p-0.5 rounded transition-colors"
                >
                  {task.isCollapsed ? (
                    <ChevronRight className={`${isEpic ? 'w-4 h-4' : 'w-3 h-3'} text-brand-black/60`} />
                  ) : (
                    <ChevronDown className={`${isEpic ? 'w-4 h-4' : 'w-3 h-3'} text-brand-black/60`} />
                  )}
                </button>
              )}
              
              {/* Иконка папки для эпиков */}
              {isEpic && (
                <FolderOpen className="w-4 h-4 text-brand-black/50 flex-shrink-0" />
              )}
              
              {/* Индикатор подзадачи */}
              {isSubtask && (
                <span className="text-brand-black/30 text-xs flex-shrink-0">└</span>
              )}
              
              <span className={`text-brand-yellow flex-shrink-0 ${isEpic ? 'text-lg' : 'text-base'}`}>
                {getStatusText(task.status)}
              </span>

              {/* Task Name - Editable */}
              {isEditingName ? (
                <input
                  type="text"
                  value={task.name}
                  onChange={(e) => {
                    const newName = e.target.value;
                    setTasksData(prevTasks =>
                      prevTasks.map(t =>
                        t.id === task.id ? { ...t, name: newName } : t
                      )
                    );
                  }}
                  onBlur={() => {
                    updateTaskName(task.id, task.name);
                    setEditingNameId(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      updateTaskName(task.id, task.name);
                      setEditingNameId(null);
                    }
                  }}
                  autoFocus
                  className={`flex-1 min-w-0 text-brand-black bg-transparent border-b border-brand-yellow focus:outline-none ${
                    isEpic ? 'text-base font-bold' : isSubtask ? 'text-xs font-medium' : 'text-sm font-medium'
                  }`}
                />
              ) : (
                <button
                  onClick={() => setEditingNameId(task.id)}
                  className={`flex-1 min-w-0 text-brand-black truncate text-left hover:text-brand-yellow transition-colors ${
                    isEpic ? 'text-base font-bold' : isSubtask ? 'text-xs font-medium text-brand-black/80' : 'text-sm font-medium'
                  }`}
                >
                  {task.name}
                </button>
              )}
            </div>

            {!task.isParent && (
              <div className="flex items-center gap-1 py-0">
                <select
                  value={task.taskTypeId || ""}
                  onChange={(e) => updateTaskType(task.id, e.target.value || null)}
                  className="text-[10px] px-1 py-0.5 border border-brand-gray rounded bg-white text-brand-black/70"
                >
                  <option value="">Тип</option>
                  {taskTypes
                    .slice()
                    .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
                    .map(type => (
                      <option key={type.id} value={type.id}>
                        {type.name}
                      </option>
                    ))}
                </select>

                {taskNorm ? (
                  <>
                    <input
                      type="number"
                      min="1"
                      value={task.workUnits || 1}
                      onChange={(e) => updateTaskWorkUnits(task.id, parseInt(e.target.value) || 1)}
                      className="w-12 h-4 text-[10px] text-brand-black text-center border border-brand-gray rounded px-0.5 focus:outline-none"
                    />
                    <span className="text-[10px] text-brand-black/50">
                      {taskNorm.unitLabel}
                    </span>
                  </>
                ) : (
                  <>
                    <input
                      type="number"
                      min="0"
                      value={task.work ?? ""}
                      onChange={(e) => updateTaskWorkHours(task.id, parseFloat(e.target.value) || 0)}
                      className="w-12 h-4 text-[10px] text-brand-black text-center border border-brand-gray rounded px-0.5 focus:outline-none"
                    />
                    <span className="text-[10px] text-brand-black/50">ч</span>
                  </>
                )}

                <span className="text-[10px] text-brand-black/40">
                  {taskWorkHours > 0 ? `${taskWorkHours.toFixed(1)}ч` : "0ч"}
                </span>

                <div className="relative ml-auto">
                  <button
                    onClick={() => setAssigneeDropdownOpen(assigneeDropdownOpen === task.id ? null : task.id)}
                    className="flex items-center gap-1.5 text-[10px] text-brand-black/70 hover:text-brand-yellow transition-colors"
                  >
                    {assignedResources.length > 0 ? (
                      <>
                        <div
                          className="w-4 h-4 rounded-full flex items-center justify-center text-[8px] text-brand-black"
                          style={{ backgroundColor: assignedResources[0].color }}
                        >
                          {assignedResources[0].firstName.charAt(0)}
                        </div>
                        <span className="truncate max-w-[110px]">
                          {getResourceDisplayName(assignedResources[0])}
                        </span>
                        {assignedResources.length > 1 && (
                          <span className="text-[9px] text-brand-black/40">
                            +{assignedResources.length - 1}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-[10px] text-brand-black/40">Назначить</span>
                    )}
                  </button>

                  {assigneeDropdownOpen === task.id && (
                    <div
                      ref={assigneeDropdownRef}
                      className="absolute right-0 top-full mt-1 bg-white border-2 border-brand-yellow rounded shadow-xl z-[1000] min-w-[260px] max-h-[260px] overflow-y-auto"
                    >
                      {preferredResources.length > 0 && (
                        <>
                          <div className="px-2 py-1 bg-brand-gray/50 text-[10px] font-semibold text-brand-black/60 border-b border-brand-gray">
                            Рекомендуемые
                          </div>
                          {preferredResources.map(resource => {
                            const assignment = taskAssignments.find(
                              item => item.resourceId === resource.id
                            );
                            const isSelected = Boolean(assignment);
                            return (
                              <div
                                key={resource.id}
                                className={`flex items-center gap-2 px-2 py-1.5 hover:bg-brand-gray ${isSelected ? 'bg-brand-yellow/10' : ''}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleAssignment(task.id, resource.id)}
                                  className="cursor-pointer w-3 h-3"
                                />
                                <div
                                  className="w-3 h-3 rounded-full"
                                  style={{ backgroundColor: resource.color }}
                                />
                                <span className="text-xs text-brand-black truncate flex-1">
                                  {getResourceDisplayName(resource)}
                                </span>
                                <span className="text-[9px] text-brand-black/40">
                                  {getRoleName(resource.roleId)}
                                </span>
                                {isSelected && (
                                  <input
                                    type="number"
                                    min="10"
                                    max="200"
                                    value={assignment?.units || 100}
                                    onChange={(e) => updateAssignmentUnits(task.id, resource.id, parseInt(e.target.value) || 100)}
                                    className="w-10 h-4 text-[9px] text-brand-black text-center border border-brand-gray rounded px-0.5"
                                    title="Загрузка (%)"
                                  />
                                )}
                              </div>
                            );
                          })}
                        </>
                      )}

                      {otherResources.length > 0 && (
                        <>
                          <div className="px-2 py-1 bg-brand-gray/50 text-[10px] font-semibold text-brand-black/60 border-b border-brand-gray">
                            Остальные
                          </div>
                          {otherResources.map(resource => {
                            const assignment = taskAssignments.find(
                              item => item.resourceId === resource.id
                            );
                            const isSelected = Boolean(assignment);
                            return (
                              <div
                                key={resource.id}
                                className={`flex items-center gap-2 px-2 py-1.5 hover:bg-brand-gray ${isSelected ? 'bg-brand-yellow/10' : ''}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleAssignment(task.id, resource.id)}
                                  className="cursor-pointer w-3 h-3"
                                />
                                <div
                                  className="w-3 h-3 rounded-full"
                                  style={{ backgroundColor: resource.color }}
                                />
                                <span className="text-xs text-brand-black truncate flex-1">
                                  {getResourceDisplayName(resource)}
                                </span>
                                <span className="text-[9px] text-brand-black/40">
                                  {getRoleName(resource.roleId)}
                                </span>
                                {isSelected && (
                                  <input
                                    type="number"
                                    min="10"
                                    max="200"
                                    value={assignment?.units || 100}
                                    onChange={(e) => updateAssignmentUnits(task.id, resource.id, parseInt(e.target.value) || 100)}
                                    className="w-10 h-4 text-[9px] text-brand-black text-center border border-brand-gray rounded px-0.5"
                                    title="Загрузка (%)"
                                  />
                                )}
                              </div>
                            );
                          })}
                        </>
                      )}

                      {resources.length === 0 && (
                        <div className="px-2 py-2 text-[10px] text-brand-black/50">
                          Сначала добавьте сотрудников в «Команда»
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Middle Row: Duration Controls */}
            {!task.isParent && (
              <div className="flex items-center justify-between gap-2 py-0">
                <div className="flex items-center gap-1">
                  {isAutoDuration ? (
                    <div className="text-[10px] text-brand-black/60">
                      Авто: {task.duration} {task.duration === 1 ? "день" : "дней"}
                    </div>
                  ) : (
                    <>
                      <button
                        onClick={() => decreaseDuration(task.id)}
                        disabled={task.duration <= 1}
                        className="w-4 h-4 rounded flex items-center justify-center bg-brand-yellow text-brand-black hover:bg-brand-yellow/80 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                        title="Уменьшить длительность"
                      >
                        <Minus className="w-2.5 h-2.5" />
                      </button>

                      {isEditingDuration ? (
                        <input
                          type="number"
                          min="1"
                          value={task.duration}
                          onChange={(e) => {
                            const value = parseInt(e.target.value) || 1;
                            updateDuration(task.id, value);
                          }}
                          onBlur={() => setEditingId(null)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              setEditingId(null);
                            }
                          }}
                          autoFocus
                          className="w-10 h-4 text-[10px] text-brand-black text-center border border-brand-yellow rounded px-0.5 focus:outline-none"
                        />
                      ) : (
                        <button
                          onClick={() => setEditingId(task.id)}
                          className="text-[10px] text-brand-black/70 font-medium px-0.5 hover:text-brand-black hover:underline cursor-text"
                        >
                          {task.duration} {task.duration === 1 ? "день" : "дней"}
                        </button>
                      )}

                      <button
                        onClick={() => increaseDuration(task.id)}
                        className="w-4 h-4 rounded flex items-center justify-center bg-brand-yellow text-brand-black hover:bg-brand-yellow/80 transition-colors"
                        title="Увеличить длительность"
                      >
                        <Plus className="w-2.5 h-2.5" />
                      </button>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    {task.isCritical && (
                      <div className="flex items-center gap-0.5">
                        <div className="w-1.5 h-1.5 bg-red-500 rounded-full animate-pulse"></div>
                        <span className="text-[10px] font-bold text-red-600 uppercase tracking-wide">CP</span>
                      </div>
                    )}
                    <div 
                      className="relative w-14 h-2 bg-gray-200 rounded-full overflow-hidden cursor-pointer"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const x = e.clientX - rect.left;
                        const percentage = Math.round((x / rect.width) * 100);
                        updateProgress(task.id, percentage);
                      }}
                      title={`Прогресс: ${task.progress || 0}% (кликните чтобы изменить)`}
                    >
                      <div 
                        className={`absolute top-0 left-0 h-full transition-all ${
                          task.progress === 100 
                            ? 'bg-green-500' 
                            : task.progress > 0 
                            ? 'bg-brand-yellow' 
                            : 'bg-gray-300'
                        }`}
                        style={{ width: `${task.progress || 0}%` }}
                      />
                    </div>
                    <span className={`text-[10px] font-medium min-w-[24px] ${
                      task.progress === 100 
                        ? 'text-green-600' 
                        : task.progress > 0 
                        ? 'text-brand-black/70' 
                        : 'text-brand-black/40'
                    }`}>
                      {task.progress || 0}%
                    </span>
                  </div>

                  <div className="relative">
                    <button
                      onClick={() => setDependencyDropdownOpen(dependencyDropdownOpen === task.id ? null : task.id)}
                      className="flex items-center gap-0.5 text-[10px] text-brand-black/60 hover:text-brand-yellow transition-colors"
                    >
                      <span className="text-xs">⚡</span>
                      <span>Dep: {task.dependencies.length > 0 
                        ? task.dependencies.map(dep => {
                            const predTask = tasksData.find(t => t.id === dep.predecessorId);
                            return `${predTask?.name.slice(0, 3) || '?'}(${dep.type})`;
                          }).join(',') 
                        : '0'}</span>
                    </button>

                    {dependencyDropdownOpen === task.id && (
                      <div 
                        ref={dependencyDropdownRef}
                            className="absolute right-0 top-full mt-1 bg-white border-2 border-brand-yellow rounded shadow-xl z-[1000] min-w-[250px] max-h-[300px] overflow-y-auto"
                      >
                        <div className="px-2 py-1 bg-brand-gray/50 text-[10px] font-semibold text-brand-black/60 border-b border-brand-gray">
                          Зависимости (Тип + Lag)
                        </div>
                        {tasksData
                          .filter(t => t.id !== task.id && !wouldCreateCycle(task.id, t.id))
                          .map(availableTask => {
                            const existingDep = task.dependencies.find(d => d.predecessorId === availableTask.id);
                            const isSelected = !!existingDep;
                            return (
                              <div
                                key={availableTask.id}
                                className={`flex items-center gap-2 px-2 py-1.5 hover:bg-brand-gray ${isSelected ? 'bg-brand-yellow/10' : ''}`}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => {
                                    const newDeps = isSelected
                                      ? task.dependencies.filter(d => d.predecessorId !== availableTask.id)
                                      : [...task.dependencies, { predecessorId: availableTask.id, type: 'FS' as DependencyType, lag: 0 }];
                                    updateDependencies(task.id, newDeps);
                                  }}
                                  className="cursor-pointer w-3 h-3"
                                />
                                <span className="text-xs text-brand-black truncate flex-1">
                                  {availableTask.name}
                                </span>
                                {isSelected && (
                                  <>
                                    <select
                                      value={existingDep?.type || 'FS'}
                                      onChange={(e) => {
                                        const newDeps = task.dependencies.map(d => 
                                          d.predecessorId === availableTask.id 
                                            ? { ...d, type: e.target.value as DependencyType }
                                            : d
                                        );
                                        updateDependencies(task.id, newDeps);
                                      }}
                                      className="text-[10px] px-1 py-0.5 border border-brand-gray rounded bg-white"
                                      title="Тип связи"
                                    >
                                      <option value="FS">FS</option>
                                      <option value="SS">SS</option>
                                      <option value="FF">FF</option>
                                      <option value="SF">SF</option>
                                    </select>
                                    <input
                                      type="number"
                                      value={existingDep?.lag || 0}
                                      onChange={(e) => {
                                        const newDeps = task.dependencies.map(d => 
                                          d.predecessorId === availableTask.id 
                                            ? { ...d, lag: parseInt(e.target.value) || 0 }
                                            : d
                                        );
                                        updateDependencies(task.id, newDeps);
                                      }}
                                      className="w-10 text-[10px] px-1 py-0.5 border border-brand-gray rounded text-center"
                                      title="Lag (+ задержка, - опережение)"
                                    />
                                  </>
                                )}
                              </div>
                            );
                          })}
                        {tasksData.filter(t => t.id !== task.id && !wouldCreateCycle(task.id, t.id)).length === 0 && (
                          <div className="px-2 py-1.5 text-xs text-brand-black/50">
                            Нет доступных
                          </div>
                        )}
                        <div className="px-2 py-1 bg-brand-gray/30 text-[9px] text-brand-black/50 border-t border-brand-gray">
                          FS=Finish→Start, SS=Start→Start, FF=Finish→Finish, SF=Start→Finish
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="relative">
                    <button
                      onClick={() => setConstraintDropdownOpen(constraintDropdownOpen === task.id ? null : task.id)}
                      className={`flex items-center gap-0.5 text-[10px] transition-colors ${
                        task.constraintType && task.constraintType !== 'ASAP'
                          ? 'text-blue-600 hover:text-blue-800'
                          : 'text-brand-black/40 hover:text-brand-black/60'
                      }`}
                      title="Ограничение даты"
                    >
                      <span className="text-xs">📅</span>
                      <span>{task.constraintType || 'ASAP'}</span>
                    </button>

                    {constraintDropdownOpen === task.id && (
                      <div 
                        ref={constraintDropdownRef}
                            className="absolute right-0 top-full mt-1 bg-white border-2 border-blue-400 rounded shadow-xl z-[1000] min-w-[200px]"
                      >
                        <div className="px-2 py-1 bg-blue-50 text-[10px] font-semibold text-blue-800 border-b border-blue-200">
                          Ограничение даты
                        </div>
                        
                        <div className="p-2 space-y-1">
                          {(['ASAP', 'ALAP', 'SNET', 'SNLT', 'FNET', 'FNLT', 'MSO', 'MFO'] as ConstraintType[]).map(type => (
                            <button
                              key={type}
                              onClick={() => {
                                if (!constraintRequiresDate(type)) {
                                  updateConstraint(task.id, type, null);
                                } else {
                                  updateConstraint(task.id, type, task.constraintDate || task.startDate);
                                }
                              }}
                              className={`w-full text-left px-2 py-1 text-xs rounded transition-colors ${
                                (task.constraintType || 'ASAP') === type
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'hover:bg-gray-100 text-brand-black'
                              }`}
                            >
                              <span className="font-mono mr-2">{type}</span>
                              <span className="text-brand-black/60">{getConstraintName(type)}</span>
                            </button>
                          ))}
                        </div>

                        {constraintRequiresDate(task.constraintType || 'ASAP') && (
                          <div className="px-2 pb-2 border-t border-gray-200 pt-2">
                            <label className="text-[10px] text-brand-black/60 mb-1 block">Дата ограничения:</label>
                            <input
                              type="date"
                              value={task.constraintDate 
                                ? new Date(task.constraintDate).toISOString().split('T')[0]
                                : new Date().toISOString().split('T')[0]
                              }
                              onChange={(e) => {
                                const date = e.target.value ? new Date(e.target.value) : null;
                                updateConstraint(task.id, task.constraintType || 'SNET', date);
                              }}
                              className="w-full text-xs px-2 py-1 border border-gray-300 rounded focus:outline-none focus:border-blue-400"
                            />
                          </div>
                        )}

                        <div className="px-2 py-1 bg-gray-50 text-[9px] text-brand-black/50 border-t border-gray-200">
                          ASAP/ALAP: авто • Остальные требуют дату
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <span className="text-[9px] text-brand-black/40">Старт</span>
                    <input
                      type="date"
                      value={manualStartValue}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (!value) {
                          updateConstraint(task.id, 'ASAP', null);
                        } else {
                          updateConstraint(task.id, 'MSO', parseDateInput(value));
                        }
                      }}
                      className="w-[90px] h-4 text-[9px] text-brand-black/70 border border-brand-gray rounded px-1 focus:outline-none"
                    />
                    {manualStartValue && (
                      <button
                        onClick={() => updateConstraint(task.id, 'ASAP', null)}
                        className="text-[10px] text-brand-black/40 hover:text-brand-black"
                        title="Сбросить старт"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {task.isParent && (
              <div className="flex items-center justify-between text-[10px] text-brand-black/50">
                <span>
                  {task.duration} {task.duration === 1 ? "день" : "дней"} (авто)
                </span>
                <div className="flex items-center gap-1">
                  <span className="text-[9px] text-brand-black/40">Старт</span>
                  <input
                    type="date"
                    value={manualStartValue}
                    onChange={(e) => {
                      const value = e.target.value;
                      if (!value) {
                        updateConstraint(task.id, 'ASAP', null);
                      } else {
                        updateConstraint(task.id, 'MSO', parseDateInput(value));
                      }
                    }}
                    className="w-[90px] h-4 text-[9px] text-brand-black/70 border border-brand-gray rounded px-1 focus:outline-none"
                  />
                  {manualStartValue && (
                    <button
                      onClick={() => updateConstraint(task.id, 'ASAP', null)}
                      className="text-[10px] text-brand-black/40 hover:text-brand-black"
                      title="Сбросить старт"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            )}

              {/* Кнопка добавления подзадачи - ТОЛЬКО для корневых задач (уровень 0) */}
              {/* Ограничение 2-уровневой иерархии: Epic -> Subtask */}
              {task.level === 0 && (
              <div className="flex items-center justify-end py-0">
                <button
                  onClick={() => addSubtask(task.id)}
                  className={`opacity-0 group-hover:opacity-100 flex items-center gap-0.5 text-[10px] transition-opacity ${
                    isEpic ? 'text-brand-black/60 hover:text-brand-black' : 'text-brand-yellow hover:text-brand-yellow/80'
                  }`}
                  title={task.isParent ? 'Добавить подзадачу' : 'Превратить в эпик'}
                >
                  <Plus className="w-2.5 h-2.5" />
                  <span>{task.isParent ? 'Sub' : 'Epic'}</span>
                </button>
            </div>
            )}
            
            {/* Delete button - appears on hover */}
            <button
              onClick={() => setTaskToDelete(task)}
              className="absolute right-1 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity p-0.5 hover:bg-red-100 rounded"
              title="Удалить задачу"
            >
              <Trash2 className="w-3.5 h-3.5 text-red-500" />
            </button>
          </div>

          {/* Timeline Part - Grid + Task Bar */}
          <div className="relative flex">
            {/* Grid Cells */}
            {Array.from({ length: totalProjectDays }).map((_, index) => {
              const isWeekend = isWeekendIndex(index);
              const isDeadline = index === deadlineDayIndex;
              return (
              <div
                key={index}
                  className={`border-r border-brand-gray ${
                    isDeadline ? 'bg-purple-200/40' : isWeekend ? 'bg-gray-100/80' : ''
                  }`}
                style={{ width: `${DAY_WIDTH}px`, minWidth: `${DAY_WIDTH}px` }}
              />
              );
            })}

            {/* Task Bars - Positioned Absolutely */}
            {taskSegments.map((segment, segmentIndex) => {
              const fillDays = Math.min(segment.days, remainingFillDays);
              remainingFillDays -= fillDays;
              const fillWidth = fillDays * DAY_WIDTH;

              return (
                <div
                  key={`${task.id}-segment-${segmentIndex}`}
              className={`absolute top-1/2 -translate-y-1/2 shadow-sm hover:shadow-md transition-all z-10 overflow-hidden ${
                task.isParent ? 'cursor-default' : 'cursor-ew-resize'
              } ${
                task.isCritical 
                  ? 'ring-2 ring-red-600/30 rounded-md' 
                  : isEpic
                  ? 'rounded-sm'
                  : isSubtask
                  ? 'rounded-sm'
                  : 'rounded-md'
              }`}
              style={{
                    left: `${segment.left}px`,
                    width: `${segment.width}px`,
                height: `${taskBarHeight}px`,
              }}
              title={`${task.progress || 0}% выполнено${task.isCritical ? ' | CP: Float = 0' : ` | Float: ${task.float || 0} дней`}`}
              onMouseDown={(event) => {
                if (task.isParent || taskWorkingDates.length === 0) return;
                event.preventDefault();
                event.stopPropagation();
                const rect = event.currentTarget.getBoundingClientRect();
                const localX = event.clientX - rect.left;
                const dayOffset = Math.floor(localX / DAY_WIDTH);
                const splitIndex = Math.min(
                  taskWorkingDates.length - 1,
                  segment.startIndex + dayOffset + 1
                );
                if (splitIndex <= 0 || splitIndex >= taskWorkingDates.length) return;
                setGanttDragState({
                  taskId: task.id,
                  splitIndex,
                  startX: event.clientX,
                  originalBreakDates: [...(task.breakDates || [])],
                });
              }}
            >
              {/* Background layer */}
              <div className={`absolute inset-0 ${
                task.isCritical 
                  ? 'bg-red-300' 
                  : isEpic
                  ? 'bg-brand-black/60'
                  : isSubtask
                  ? 'bg-brand-yellow/50'
                  : 'bg-brand-yellow/60'
              }`} />
              
              {/* Progress fill layer */}
              <div 
                className={`absolute top-0 left-0 h-full transition-all duration-300 ${
                  task.isCritical 
                    ? 'bg-red-500' 
                    : isEpic
                    ? 'bg-brand-black/90'
                    : isSubtask
                    ? 'bg-brand-yellow/80'
                    : 'bg-brand-yellow'
                }`}
                    style={{ width: `${fillWidth}px` }}
              />
              
              {/* Content layer */}
              <div className="relative flex items-center justify-between w-full h-full px-2">
                <div className="flex items-center min-w-0 gap-1">
                  {/* Иконка папки для эпиков на баре */}
                  {isEpic && segmentIndex === 0 && (
                    <FolderOpen className="w-4 h-4 text-white/70 flex-shrink-0" />
                  )}
                  <span className={`font-semibold truncate ${
                    isEpic ? 'text-sm text-white' : isSubtask ? 'text-[11px] text-brand-black/80' : 'text-xs text-brand-black'
                  }`}>
                    {task.name}
                  </span>
                </div>
                {segmentIndex === 0 && (
                  <div className="flex items-center gap-1.5 ml-2">
                    {/* Progress percentage */}
                    {!isEpic && task.progress > 0 && (
                      <span className={`text-[10px] font-bold whitespace-nowrap ${
                        task.progress === 100 
                          ? 'text-green-700' 
                          : task.isCritical 
                          ? 'text-white' 
                          : 'text-brand-black/60'
                      }`}>
                        {task.progress}%
                      </span>
                    )}
                    <span className={`font-bold whitespace-nowrap ${
                      isEpic ? 'text-sm text-white/90' : isSubtask ? 'text-[10px] text-brand-black/60' : 'text-xs text-brand-black/70'
                    }`}>
                      {task.duration}д
                    </span>
                    {task.isCritical && (
                      <span className="text-xs font-bold text-white bg-red-700 px-1 rounded" title="Критический путь">
                        CP
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
              );
            })}
          </div>
        </div>

        {/* Линия вставки после задачи (если нет видимых детей) */}
        {!hasVisibleChildren && (
          <InsertTaskLine
            afterTaskId={task.id}
            groupId={task.groupId}
            parentId={task.parentId}
            level={task.level}
            source="after-task"
          />
        )}

        {/* Render children recursively with insert lines */}
        {/* Ограничение 2-уровневой иерархии: показываем InsertTaskLine только для корневых задач (level=0) */}
        {hasVisibleChildren && (
          <>
            {/* Линия вставки перед первым ребенком - только для эпиков (level=0) */}
            {task.level === 0 && (
              <InsertTaskLine
                afterTaskId={null}
                groupId={task.groupId}
                parentId={task.id}
                level={task.level + 1}
                isFirst={true}
                source="before-children"
              />
            )}
            {children.map((child) => (
              <React.Fragment key={child.id}>
                {renderTask(child, false)}
              </React.Fragment>
            ))}
            {/* Линия вставки после блока детей */}
            <InsertTaskLine
              afterTaskId={task.id}
              groupId={task.groupId}
              parentId={task.parentId}
              level={task.level}
              source="after-task"
            />
          </>
        )}
      </React.Fragment>
    );
  };

  return (
    <div className="flex h-screen flex-col bg-white">
      {/* Popup подтверждения удаления */}
      {taskToDelete && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center">
          <div className="bg-white rounded-lg p-6 shadow-xl max-w-md">
            <h3 className="text-lg font-semibold text-brand-black mb-2">
              Удалить задачу?
            </h3>
            <p className="text-sm text-brand-black/70 mb-2">
              Задача "{taskToDelete.name}" будет удалена без возможности восстановления.
            </p>
            
            {/* Информация о подзадачах */}
            {taskToDelete.isParent && getChildrenCount(taskToDelete.id) > 0 && (
              <div className="bg-yellow-50 border border-yellow-200 rounded p-3 mb-4">
                <p className="text-sm text-brand-black font-medium mb-2">
                  ⚠️ Эта задача имеет {getChildrenCount(taskToDelete.id)} подзадач(и)
                </p>
                <p className="text-xs text-brand-black/70 mb-3">
                  Выберите действие:
                </p>
                <div className="flex flex-col gap-2">
                  <button
                    onClick={() => deleteTask(taskToDelete.id, true)}
                    className="px-4 py-2 bg-red-500 text-white rounded hover:bg-red-600 transition-colors text-sm"
                  >
                    Удалить всё (задачу и все подзадачи)
                  </button>
                  <button
                    onClick={() => deleteTask(taskToDelete.id, false)}
                    className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors text-sm"
                  >
                    Сделать подзадачи корневыми
                  </button>
                  <button
                    onClick={() => setTaskToDelete(null)}
                    className="px-4 py-2 bg-brand-gray text-brand-black rounded hover:bg-brand-gray/80 transition-colors text-sm"
                  >
                    Отменить
                  </button>
                </div>
              </div>
            )}

            {/* Предупреждение о зависимостях */}
            {getDependentTasks(taskToDelete.id).length > 0 && (
              <p className="text-sm text-red-600 mb-4">
                ⚠️ Внимание: {getDependentTasks(taskToDelete.id).length} задач(и) зависят от этой задачи. 
                Зависимости будут автоматически удалены.
              </p>
            )}

            {/* Обычные кнопки для задач без подзадач */}
            {(!taskToDelete.isParent || getChildrenCount(taskToDelete.id) === 0) && (
              <div className="flex gap-3 justify-end mt-4">
                <button 
                  onClick={() => setTaskToDelete(null)} 
                  className="px-4 py-2 bg-brand-gray text-brand-black rounded hover:bg-brand-gray/80 transition-colors"
                >
                  Отменить
                </button>
                <button 
                  onClick={() => deleteTask(taskToDelete.id)} 
                  className="px-4 py-2 bg-red-500 text-white rounded hover:bg-red-600 transition-colors"
                >
                  Удалить
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {isDictPanelOpen && (
        <div className="fixed inset-0 z-[1200]">
          <div
            className="absolute inset-0 bg-black/20"
            onClick={() => setIsDictPanelOpen(false)}
          />
          <div className="absolute right-0 top-0 h-full w-[380px] bg-white border-l border-brand-gray shadow-xl p-4 overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-brand-black">Справочники</h3>
              <button
                onClick={() => setIsDictPanelOpen(false)}
                className="text-xs text-brand-black/60 hover:text-brand-black"
              >
                Закрыть
              </button>
            </div>

            <div className="flex items-center gap-2 mb-4">
              {[
                { id: "roles", label: "Роли" },
                { id: "taskTypes", label: "Типы задач" },
                { id: "norms", label: "Нормативы" },
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setDictTab(tab.id as "roles" | "taskTypes" | "norms")}
                  className={`px-2 py-1 text-xs rounded border ${
                    dictTab === tab.id
                      ? "bg-brand-yellow/30 border-brand-yellow text-brand-black"
                      : "border-brand-gray text-brand-black/60 hover:text-brand-black"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {dictTab === "roles" && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-brand-black">Роли</span>
                  <button
                    onClick={addRole}
                    className="text-xs text-brand-black hover:text-brand-yellow"
                  >
                    + Роль
                  </button>
                </div>
                {roles
                  .slice()
                  .sort((a, b) => a.sortOrder - b.sortOrder)
                  .map(role => (
                    <div key={role.id} className="flex items-center gap-2 mb-2">
                      <input
                        type="color"
                        value={role.color}
                        onChange={(e) => updateRole(role.id, { color: e.target.value })}
                        className="w-6 h-6 rounded cursor-pointer border border-brand-gray"
                        title="Цвет"
                      />
                      <input
                        type="text"
                        value={role.name}
                        onChange={(e) => updateRole(role.id, { name: e.target.value })}
                        className="flex-1 text-xs border border-brand-gray rounded px-2 py-1"
                      />
                      <input
                        type="number"
                        value={role.sortOrder}
                        onChange={(e) => updateRole(role.id, { sortOrder: parseInt(e.target.value) || 0 })}
                        className="w-14 text-xs border border-brand-gray rounded px-1 py-1"
                        title="Приоритет"
                      />
                      <button
                        onClick={() => deleteRole(role.id)}
                        className="text-[10px] text-red-500 hover:text-red-600"
                      >
                        Удалить
                      </button>
                    </div>
                  ))}
                {roles.length === 0 && (
                  <div className="text-[10px] text-brand-black/40">
                    Добавьте роли для команды
                  </div>
                )}
              </div>
            )}

            {dictTab === "taskTypes" && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-brand-black">Типы задач</span>
                  <button
                    onClick={addTaskType}
                    className="text-xs text-brand-black hover:text-brand-yellow"
                  >
                    + Тип
                  </button>
                </div>
                {taskTypes.map(taskType => (
                  <div key={taskType.id} className="border border-brand-gray rounded p-2 mb-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={taskType.name}
                        onChange={(e) => updateTaskTypeEntry(taskType.id, { name: e.target.value })}
                        className="flex-1 text-xs border border-brand-gray rounded px-2 py-1"
                      />
                      <input
                        type="number"
                        min="1"
                        value={taskType.defaultUnits ?? ""}
                        onChange={(e) =>
                          updateTaskTypeEntry(taskType.id, {
                            defaultUnits: parseInt(e.target.value) || 1,
                          })
                        }
                        className="w-16 text-xs border border-brand-gray rounded px-1 py-1"
                        title="Единицы по умолчанию"
                      />
                      <button
                        onClick={() => deleteTaskType(taskType.id)}
                        className="text-[10px] text-red-500 hover:text-red-600"
                      >
                        Удалить
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2 mt-2">
                      {roles.map(role => {
                        const isPreferred = taskType.preferredRoleIds.includes(role.id);
                        return (
                          <label key={role.id} className="flex items-center gap-1 text-[10px] text-brand-black/70">
                            <input
                              type="checkbox"
                              checked={isPreferred}
                              onChange={() => {
                                const nextIds = isPreferred
                                  ? taskType.preferredRoleIds.filter(id => id !== role.id)
                                  : [...taskType.preferredRoleIds, role.id];
                                updateTaskTypeEntry(taskType.id, { preferredRoleIds: nextIds });
                              }}
                              className="w-3 h-3 cursor-pointer"
                            />
                            {role.name}
                          </label>
                        );
                      })}
                      {roles.length === 0 && (
                        <span className="text-[10px] text-brand-black/40">
                          Сначала добавьте роли
                        </span>
                      )}
                    </div>
                  </div>
                ))}
                {taskTypes.length === 0 && (
                  <div className="text-[10px] text-brand-black/40">
                    Добавьте типы задач
                  </div>
                )}
              </div>
            )}

            {dictTab === "norms" && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-semibold text-brand-black">Нормативы</span>
                </div>
                {taskTypes.map(taskType => {
                  const norm = getWorkNormForTaskType(taskType.id);
                  return (
                    <div key={taskType.id} className="border border-brand-gray rounded p-2 mb-2">
                      <div className="text-xs font-semibold text-brand-black">
                        {taskType.name}
                      </div>
                      <div className="flex items-center gap-2 mt-2">
                        <input
                          type="text"
                          value={norm?.unitLabel || ""}
                          onChange={(e) => upsertWorkNorm(taskType.id, { unitLabel: e.target.value })}
                          className="flex-1 text-xs border border-brand-gray rounded px-2 py-1"
                          placeholder="Ед. измерения"
                        />
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={norm ? norm.minutesPerUnit : ""}
                          onChange={(e) => upsertWorkNorm(taskType.id, { minutesPerUnit: parseFloat(e.target.value) || 0 })}
                          className="w-16 text-xs border border-brand-gray rounded px-2 py-1"
                          placeholder="Мин"
                        />
                        <span className="text-[10px] text-brand-black/40">мин/ед</span>
                        {norm && (
                          <button
                            onClick={() => deleteWorkNorm(taskType.id)}
                            className="text-[10px] text-red-500 hover:text-red-600"
                          >
                            Удалить
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {taskTypes.length === 0 && (
                  <div className="text-[10px] text-brand-black/40">
                    Сначала добавьте типы задач
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {isTeamPanelOpen && (
        <div className="fixed inset-0 z-[1200]">
          <div
            className="absolute inset-0 bg-black/20"
            onClick={() => setIsTeamPanelOpen(false)}
          />
          <div className="absolute right-0 top-0 h-full w-[420px] bg-white border-l border-brand-gray shadow-xl p-4 overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-brand-black">Команда</h3>
              <button
                onClick={() => setIsTeamPanelOpen(false)}
                className="text-xs text-brand-black/60 hover:text-brand-black"
              >
                Закрыть
              </button>
            </div>

            <button
              onClick={addResource}
              className="mb-4 text-xs text-brand-black hover:text-brand-yellow"
            >
              + Добавить сотрудника
            </button>

            {resources.map(resource => {
              const calendar = getResourceCalendar(resource.id);
              const isExpanded = expandedResourceId === resource.id;
              return (
                <div key={resource.id} className="border border-brand-gray rounded p-3 mb-3">
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={resource.color}
                      onChange={(e) => updateResource(resource.id, { color: e.target.value })}
                      className="w-6 h-6 rounded cursor-pointer border border-brand-gray"
                      title="Цвет"
                    />
                    <input
                      type="text"
                      value={resource.firstName}
                      onChange={(e) => updateResource(resource.id, { firstName: e.target.value })}
                      className="w-20 text-xs border border-brand-gray rounded px-2 py-1"
                    />
                    <input
                      type="text"
                      value={resource.lastName}
                      onChange={(e) => updateResource(resource.id, { lastName: e.target.value })}
                      className="w-24 text-xs border border-brand-gray rounded px-2 py-1"
                    />
                    <select
                      value={resource.roleId || ""}
                      onChange={(e) => updateResource(resource.id, { roleId: e.target.value || null })}
                      className="text-xs border border-brand-gray rounded px-2 py-1"
                    >
                      <option value="">Без роли</option>
                      {roles
                        .slice()
                        .sort((a, b) => a.sortOrder - b.sortOrder)
                        .map(role => (
                          <option key={role.id} value={role.id}>
                            {role.name}
                          </option>
                        ))}
                    </select>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="1"
                        max="168"
                        value={resource.maxUnits}
                        onChange={(e) => updateResource(resource.id, { maxUnits: parseInt(e.target.value) || 40 })}
                        className="w-16 text-xs border border-brand-gray rounded px-1 py-1"
                        title="Часы в неделю"
                      />
                      <span className="text-[10px] text-brand-black/60">ч/нед</span>
                    </div>
                    <button
                      onClick={() => deleteResource(resource.id)}
                      className="text-[10px] text-red-500 hover:text-red-600"
                    >
                      Удалить
                    </button>
                  </div>

                  <div className="flex items-center justify-between mt-2">
                    <span className="text-[10px] text-brand-black/60">
                      {getRoleName(resource.roleId)}
                    </span>
                    <button
                      onClick={() => setExpandedResourceId(isExpanded ? null : resource.id)}
                      className="text-[10px] text-brand-black/60 hover:text-brand-black"
                    >
                      {isExpanded ? "Скрыть календарь" : "Календарь"}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 border-t border-brand-gray/40 pt-3">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-brand-black/60">Часы/день</span>
                        <span className="text-[10px] font-semibold text-brand-black">
                          {calendar.workingHoursPerDay.toFixed(1)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2 mt-2">
                        {[
                          { id: 1, label: "Пн" },
                          { id: 2, label: "Вт" },
                          { id: 3, label: "Ср" },
                          { id: 4, label: "Чт" },
                          { id: 5, label: "Пт" },
                          { id: 6, label: "Сб" },
                          { id: 0, label: "Вс" },
                        ].map(day => {
                          const isChecked = calendar.workingDays.includes(day.id);
                          return (
                            <label key={day.id} className="flex items-center gap-1 text-[10px] text-brand-black/70">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {
                                  const nextDays = isChecked
                                    ? calendar.workingDays.filter(d => d !== day.id)
                                    : [...calendar.workingDays, day.id];
                                  updateResourceCalendar(resource.id, { workingDays: nextDays });
                                }}
                                className="w-3 h-3 cursor-pointer"
                              />
                              {day.label}
                            </label>
                          );
                        })}
                      </div>

                      <div className="mt-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-brand-black/60">Отсутствия</span>
                          <button
                            onClick={() => addCalendarException(resource.id)}
                            className="text-[10px] text-brand-black/60 hover:text-brand-black"
                          >
                            + Добавить
                          </button>
                        </div>
                        {calendar.exceptions.map(exception => (
                          <div key={exception.id} className="flex flex-wrap items-center gap-2 mt-2">
                            <input
                              type="date"
                              value={formatDateInput(exception.startDate)}
                              onChange={(e) =>
                                updateCalendarException(resource.id, exception.id, {
                                  startDate: parseDateInput(e.target.value),
                                })
                              }
                              className="text-xs border border-brand-gray rounded px-1 py-1"
                            />
                            <input
                              type="date"
                              value={formatDateInput(exception.endDate)}
                              onChange={(e) =>
                                updateCalendarException(resource.id, exception.id, {
                                  endDate: parseDateInput(e.target.value),
                                })
                              }
                              className="text-xs border border-brand-gray rounded px-1 py-1"
                            />
                            <select
                              value={exception.type}
                              onChange={(e) =>
                                updateCalendarException(resource.id, exception.id, {
                                  type: e.target.value as CalendarException["type"],
                                })
                              }
                              className="text-xs border border-brand-gray rounded px-1 py-1"
                            >
                              <option value="vacation">Отпуск</option>
                              <option value="sick">Больничный</option>
                              <option value="dayoff">Отгул</option>
                            </select>
                            <input
                              type="text"
                              value={exception.description || ""}
                              onChange={(e) =>
                                updateCalendarException(resource.id, exception.id, {
                                  description: e.target.value,
                                })
                              }
                              className="flex-1 text-xs border border-brand-gray rounded px-2 py-1"
                              placeholder="Комментарий"
                            />
                            <button
                              onClick={() => deleteCalendarException(resource.id, exception.id)}
                              className="text-[10px] text-red-500 hover:text-red-600"
                            >
                              Удалить
                            </button>
                          </div>
                        ))}
                        {calendar.exceptions.length === 0 && (
                          <div className="text-[10px] text-brand-black/40 mt-2">
                            Нет записей
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {resources.length === 0 && (
              <div className="text-[10px] text-brand-black/40">
                Добавьте сотрудников для назначения
              </div>
            )}
          </div>
        </div>
      )}

      {/* Top Application Header */}
      <header className="flex h-20 items-center justify-between border-b border-brand-gray bg-white px-6 shadow-sm">
        <div className="flex items-center gap-8">
          {/* Company Logo - Larger */}
          <Image
            src="/logo-bb.png"
            alt="Business Booster Logo"
            width={100}
            height={100}
            className="object-contain"
          />
          
          <div className="flex items-center gap-6">
            {/* Editable Project Name */}
            {editingProjectName ? (
              <input
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                onBlur={() => {
                  if (projectName.trim().length === 0) {
                    setProjectName("Business Booster 6.0");
                  }
                  setEditingProjectName(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (projectName.trim().length === 0) {
                      setProjectName("Business Booster 6.0");
                    }
                    setEditingProjectName(false);
                  }
                }}
                autoFocus
                className="text-2xl font-semibold text-brand-black bg-transparent border-b-2 border-brand-yellow focus:outline-none px-1"
              />
            ) : (
              <button
                onClick={() => setEditingProjectName(true)}
                className="text-2xl font-semibold text-brand-black hover:text-brand-yellow transition-colors"
              >
                {projectName}
              </button>
            )}
            
            {/* Project Start Date - Editable */}
            <div className="relative" ref={datePickerRef}>
              <button
                onClick={() => setShowDatePicker(!showDatePicker)}
                className="flex items-center gap-2 px-3 py-1.5 bg-brand-yellow/10 border border-brand-gray rounded-md hover:bg-brand-yellow/20 transition-colors"
              >
                <Calendar className="w-4 h-4 text-brand-black/60" />
                <span className="text-xs font-medium text-brand-black/60">
                  Старт:
                </span>
                <span className="text-sm font-semibold text-brand-black">
                  {projectStartDate.getFullYear().toString().slice(-2)}.
                  {String(projectStartDate.getMonth() + 1).padStart(2, '0')}.
                  {String(projectStartDate.getDate()).padStart(2, '0')}
                </span>
              </button>

              {/* Custom Calendar Dropdown */}
              {showDatePicker && (
                <div className="absolute top-full mt-2 left-0 bg-white border-2 border-brand-yellow rounded-lg shadow-lg p-4 z-50 w-72">
                  {/* Calendar Header */}
                  <div className="flex items-center justify-between mb-4">
                    <button
                      onClick={prevMonth}
                      className="p-1 hover:bg-brand-yellow/20 rounded transition-colors"
                    >
                      <ChevronLeft className="w-5 h-5 text-brand-black" />
                    </button>
                    <span className="text-sm font-semibold text-brand-black">
                      {calendarDate.toLocaleString('ru-RU', { month: 'long', year: 'numeric' })}
                    </span>
                    <button
                      onClick={nextMonth}
                      className="p-1 hover:bg-brand-yellow/20 rounded transition-colors"
                    >
                      <ChevronRight className="w-5 h-5 text-brand-black" />
                    </button>
                  </div>

                  {/* Days of Week */}
                  <div className="grid grid-cols-7 gap-1 mb-2">
                    {['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'].map((day) => (
                      <div
                        key={day}
                        className="text-xs font-medium text-brand-black/60 text-center py-1"
                      >
                        {day}
                      </div>
                    ))}
                  </div>

                  {/* Calendar Days */}
                  <div className="grid grid-cols-7 gap-1">
                    {getDaysInMonth(calendarDate).map((day, index) => {
                      if (day === null) {
                        return <div key={`empty-${index}`} />;
                      }

                      const isSelected =
                        day === projectStartDate.getDate() &&
                        calendarDate.getMonth() === projectStartDate.getMonth() &&
                        calendarDate.getFullYear() === projectStartDate.getFullYear();

                      const isToday =
                        day === new Date().getDate() &&
                        calendarDate.getMonth() === new Date().getMonth() &&
                        calendarDate.getFullYear() === new Date().getFullYear();

                      return (
                        <button
                          key={day}
                          onClick={() => selectDate(day)}
                          className={`
                            py-2 text-sm rounded transition-colors
                            ${isSelected
                              ? 'bg-brand-yellow text-brand-black font-bold'
                              : isToday
                              ? 'bg-brand-yellow/20 text-brand-black font-medium'
                              : 'hover:bg-brand-gray text-brand-black'
                            }
                          `}
                        >
                          {day}
                        </button>
                      );
                    })}
                  </div>

                  {/* Today Button */}
                  <button
                    onClick={() => {
                      const today = new Date();
                      setProjectStartDate(today);
                      setCalendarDate(today);
                      setShowDatePicker(false);
                    }}
                    className="w-full mt-4 py-2 text-xs font-medium bg-brand-yellow text-brand-black rounded hover:bg-brand-yellow/80 transition-colors"
                  >
                    Сегодня
                  </button>
                </div>
              )}
            </div>

            {/* Project Deadline - Auto-calculated */}
            <div className="flex items-center gap-2 px-3 py-1.5 bg-red-500/10 border border-red-300 rounded-md">
              <Calendar className="w-4 h-4 text-brand-black/60" />
              <span className="text-xs font-medium text-brand-black/60">
                Дедлайн:
              </span>
              <span className="text-sm font-semibold text-brand-black">
                {projectDeadline.getFullYear().toString().slice(-2)}.
                {String(projectDeadline.getMonth() + 1).padStart(2, '0')}.
                {String(projectDeadline.getDate()).padStart(2, '0')}
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsTeamPanelOpen(true)}
              className="flex items-center gap-2 px-3 py-2 text-xs text-brand-black hover:bg-brand-yellow/20 border border-brand-gray rounded transition-colors"
            >
              <span>Команда</span>
            </button>
            <button
              onClick={() => setIsDictPanelOpen(true)}
              className="flex items-center gap-2 px-3 py-2 text-xs text-brand-black hover:bg-brand-yellow/20 border border-brand-gray rounded transition-colors"
            >
              <span>Справочники</span>
            </button>
            <label className="flex items-center gap-2 text-xs text-brand-black/70">
              <input
                type="checkbox"
                checked={showHeatmap}
                onChange={(e) => setShowHeatmap(e.target.checked)}
                className="w-3 h-3 cursor-pointer"
              />
              Загрузка
            </label>
          </div>

          {/* Critical Path Statistics */}
          <div className="flex items-center gap-3 px-4 py-2 bg-red-50 border border-red-200 rounded-md">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 bg-red-500 rounded-sm"></div>
              <span className="text-xs font-medium text-brand-black">
                CP:
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="font-semibold text-brand-black">
                {criticalPathStats.criticalCount} из {criticalPathStats.totalTasks} задач
              </span>
              <span className="text-brand-black/60">•</span>
              <span className="font-semibold text-brand-black">
                {criticalPathStats.projectLengthDays} дней
              </span>
              <span className="text-brand-black/60">•</span>
              <span className="font-semibold text-red-600">
                {criticalPathStats.criticalPercentage}% критичных
              </span>
            </div>
          </div>

          {/* Add Group Button */}
          <button
            onClick={addGroup}
            className="flex items-center gap-2 px-3 py-2 text-xs text-brand-black hover:bg-brand-yellow/20 border border-brand-gray rounded transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Добавить группу</span>
          </button>
          
          <div className="text-xs text-brand-black/60">
            CPM Auto-Scheduling • {tasks.length} задач
          </div>
        </div>
      </header>

      {/* Main Gantt Container */}
      <div className="flex-1 overflow-auto">
        <div className="min-w-max">
          {/* Header Row - Tasks + Timeline Days */}
          <div
            className="flex border-b-2 border-brand-gray bg-white sticky top-0 z-20"
            style={{ height: `${HEADER_HEIGHT}px` }}
          >
            {/* Task Names Header */}
            <div
              className="flex items-center px-4 border-r border-brand-gray bg-white sticky left-0"
              style={{ 
                width: `${TASK_NAME_WIDTH}px`, 
                minWidth: `${TASK_NAME_WIDTH}px`,
                zIndex: 30
              }}
            >
              <h2 className="text-sm font-semibold text-brand-black">
                Задачи
              </h2>
            </div>

            {/* Timeline Days Header */}
            <div className="flex">
              {Array.from({ length: totalProjectDays }).map((_, index) => {
                const isWeekend = isWeekendIndex(index);
                const isDeadline = index === deadlineDayIndex;
                return (
                <div
                  key={index}
                    className={`flex flex-col items-center justify-center border-r border-brand-gray text-xs font-semibold text-brand-black py-2 ${
                      isDeadline ? 'bg-purple-200/70' : isWeekend ? 'bg-gray-100/80' : ''
                    }`}
                  style={{ width: `${DAY_WIDTH}px`, minWidth: `${DAY_WIDTH}px` }}
                >
                  <div>{getTimelineDate(index)}</div>
                  <div className="text-[10px] font-normal text-brand-black/50 mt-0.5">
                    {getDayOfWeek(index)}
                  </div>
                </div>
                );
              })}
            </div>
          </div>

          {/* Body - Task Rows */}
          <div className="relative">
            {/* SVG Overlay for Dependency Lines (temporarily disabled) */}

            {/* Task Rows - Grouped by Groups */}
            {groups
              .sort((a, b) => a.order - b.order)
              .map(group => {
                const groupTasks = tasks.filter(t => t.groupId === group.id && t.parentId === null);
                const groupRange = tasks
                  .filter(t => t.groupId === group.id)
                  .reduce<{ start: Date | null; end: Date | null }>((acc, task) => {
                    const workingDates = getTaskWorkingDates(task);
                    if (workingDates.length === 0) return acc;
                    const start = workingDates[0];
                    const end = workingDates[workingDates.length - 1];
                    if (!acc.start || start.getTime() < acc.start.getTime()) acc.start = start;
                    if (!acc.end || end.getTime() > acc.end.getTime()) acc.end = end;
                    return acc;
                  }, { start: null, end: null });
                const groupRangeLabel =
                  groupRange.start && groupRange.end
                    ? `${formatShortDate(groupRange.start)}–${formatShortDate(groupRange.end)}`
                    : "—";
                
                return (
                  <React.Fragment key={group.id}>
                    {/* Group Header */}
                    <div 
                      className={`flex border-b-2 border-brand-gray sticky left-0 z-10 ${
                        dropTarget?.position === 'group' && dropTarget?.groupId === group.id 
                          ? 'ring-2 ring-blue-400 ring-inset' 
                          : ''
                      }`}
                      style={{ 
                        backgroundColor: `${group.color}20`,
                        height: '40px'
                      }}
                      onDragOver={(e) => handleGroupDragOver(e, group.id)}
                      onDrop={(e) => handleDrop(e, null, group.id)}
                      onDragLeave={() => setDropTarget(null)}
                    >
                      <div 
                        className="flex items-center gap-3 px-4"
                        style={{ width: `${TASK_NAME_WIDTH}px`, minWidth: `${TASK_NAME_WIDTH}px` }}
                      >
                        <button 
                          onClick={() => toggleGroupCollapse(group.id)}
                          className="hover:bg-brand-yellow/20 p-1 rounded transition-colors"
                        >
                          {group.isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>

                        {/* Color Picker */}
                        <input
                          type="color"
                          value={group.color}
                          onChange={(e) => updateGroupColor(group.id, e.target.value)}
                          className="w-6 h-6 rounded cursor-pointer border border-brand-gray"
                          title="Изменить цвет группы"
                        />

                        {/* Editable Group Name */}
                        {editingGroupId === group.id ? (
                          <input
                            type="text"
                            value={group.name}
                            onChange={(e) => {
                              const newName = e.target.value;
                              setGroups(prevGroups =>
                                prevGroups.map(g =>
                                  g.id === group.id ? { ...g, name: newName } : g
                                )
                              );
                            }}
                            onBlur={() => {
                              updateGroupName(group.id, group.name);
                              setEditingGroupId(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                updateGroupName(group.id, group.name);
                                setEditingGroupId(null);
                              }
                            }}
                            autoFocus
                            className="font-bold text-brand-black bg-transparent border-b-2 border-brand-yellow focus:outline-none px-1"
                          />
                        ) : (
                          <button
                            onClick={() => setEditingGroupId(group.id)}
                            className="font-bold text-brand-black hover:text-brand-yellow transition-colors"
                          >
                            {group.name}
                          </button>
                        )}

                        <span className="text-xs text-brand-black/60">
                          ({groupTasks.length} {groupTasks.length === 1 ? 'задача' : 'задач'}) • {groupRangeLabel}
                        </span>
                      </div>
                      <div className="flex">
                        {Array.from({ length: totalProjectDays }).map((_, index) => {
                          const isWeekend = isWeekendIndex(index);
                          const isDeadline = index === deadlineDayIndex;
                          return (
                            <div
                              key={`${group.id}-header-${index}`}
                              className={`border-r border-brand-gray ${
                                isDeadline ? 'bg-purple-200/40' : isWeekend ? 'bg-gray-100/80' : ''
                              }`}
                              style={{
                                width: `${DAY_WIDTH}px`,
                                minWidth: `${DAY_WIDTH}px`,
                                backgroundColor: !isDeadline && !isWeekend ? `${group.color}20` : undefined,
                              }}
                            />
                          );
                        })}
                      </div>
                    </div>

                    {/* Tasks in Group */}
                    {!group.isCollapsed && (() => {
                      const rootTasks = visibleTasks
                        .filter(t => t.groupId === group.id && t.parentId === null)
                        .sort((a, b) => a.order - b.order);
                      
                      return (
                        <>
                          {/* Линия вставки перед первой задачей группы */}
                          {rootTasks.length === 0 ? (
                            <InsertTaskLine
                              afterTaskId={null}
                              groupId={group.id}
                              parentId={null}
                              level={0}
                              isFirst={true}
                              source="group-start"
                            />
                          ) : (
                            <>
                              <InsertTaskLine
                                afterTaskId={null}
                                groupId={group.id}
                                parentId={null}
                                level={0}
                                isFirst={true}
                                source="group-start"
                              />
                              {rootTasks.map((task) => renderTask(task, false))}
                            </>
                          )}
                        </>
                      );
                    })()}
                  </React.Fragment>
                );
              })
            }

            {showHeatmap && (
              <div className="border-t-2 border-brand-gray bg-white">
                {resources.map(resource => {
                  return (
                    <div key={resource.id} className="flex border-b border-brand-gray">
                      <div
                        className="flex items-center gap-2 px-3 border-r border-brand-gray bg-white sticky left-0"
                        style={{
                          width: `${TASK_NAME_WIDTH}px`,
                          minWidth: `${TASK_NAME_WIDTH}px`,
                          zIndex: 20,
                        }}
                      >
                        <div
                          className="w-4 h-4 rounded-full"
                          style={{ backgroundColor: resource.color }}
                        />
                        <span className="text-xs text-brand-black truncate">
                          {getResourceDisplayName(resource)}
                        </span>
                      </div>
                      <div className="flex">
                        {Array.from({ length: totalProjectDays }).map((_, index) => {
                          const date = new Date(projectStartDate);
                          date.setDate(date.getDate() + index);
                          const available = isResourceAvailableOnDate(resource.id, date);
                          const loadData = available ? getResourceLoadForDate(resource.id, date) : { totalHours: 0, percent: 0 };
                          const roundedLoad = Math.round(loadData.percent);
                          const isDeadline = index === deadlineDayIndex;
                          const cellClass = !available
                            ? "bg-gray-200"
                            : loadData.percent > 100
                            ? "bg-red-200"
                            : loadData.percent >= 80
                            ? "bg-gray-300"
                            : loadData.percent >= 50
                            ? "bg-brand-yellow/40"
                            : "bg-green-100";
                          const finalCellClass = isDeadline ? "bg-purple-200/60" : cellClass;
                          const hoursLabel = available ? formatHoursLabel(loadData.totalHours) : "—";
                          return (
                            <div
                              key={`${resource.id}-${index}`}
                              className={`border-r border-brand-gray ${finalCellClass} flex items-center justify-center text-[10px] font-semibold ${
                                available ? "text-brand-black/70" : "text-brand-black/40"
                              }`}
                              style={{ width: `${DAY_WIDTH}px`, minWidth: `${DAY_WIDTH}px`, height: "24px" }}
                              title={
                                available
                                  ? `Загрузка: ${formatHoursLabel(loadData.totalHours)} (${roundedLoad}%)`
                                  : "Нерабочий день"
                              }
                            >
                              {hoursLabel}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {resources.length === 0 && (
                  <div className="px-4 py-3 text-xs text-brand-black/40">
                    Добавьте сотрудников, чтобы увидеть загрузку
                  </div>
                )}
              </div>
            )}
            
            {/* Пустое пространство внизу для лучшего UX */}
            <div className="h-8" />
          </div>
        </div>
      </div>
    </div>
  );
}
