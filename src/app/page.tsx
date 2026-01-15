"use client";

import { Plus, Minus, Calendar, ChevronLeft, ChevronRight, Trash2, ChevronDown, ChevronUp } from "lucide-react";
import { useState, useMemo, useRef, useEffect } from "react";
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

// TypeScript интерфейс Task
interface Task {
  id: string;
  name: string;
  startDate: Date;
  duration: number;
  dependencies: string[];
  status: "todo" | "in-progress" | "done";
  groupId: string;
  parentId: string | null;
  isParent: boolean;
  isCollapsed: boolean;
  level: number;
  // Критический путь (CPM)
  earlyStart?: Date;
  earlyFinish?: Date;
  lateStart?: Date;
  lateFinish?: Date;
  float?: number; // Запас времени в днях (0 = критическая задача)
  isCritical?: boolean;
}

// Константы для строгого выравнивания
const ROW_HEIGHT = 64;
const HEADER_HEIGHT = 48;
const TASK_NAME_WIDTH = 250;
const DAY_WIDTH = 100;
const TOTAL_DAYS = 20;
const BAR_HEIGHT = 32;

// Функция расчета расписания на основе CPM (Critical Path Method) из research/
// Implements Forward Pass + Backward Pass + Critical Path Detection
function calculateSchedule(tasks: Task[], projectStartDate: Date): Task[] {
  const taskMap = new Map<string, Task>();
  const calculated = new Map<string, Task>();
  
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
    
    // Если нет зависимостей - начинаем от начала проекта (ASAP - As Soon As Possible)
    if (!task.dependencies || task.dependencies.length === 0) {
      task.startDate = new Date(projectStartDate);
      task.earlyStart = new Date(projectStartDate);
      const efTime = projectStartDate.getTime() + task.duration * 24 * 60 * 60 * 1000;
      task.earlyFinish = new Date(efTime);
      calculated.set(taskId, task);
      return task;
    }
    
    // Если есть зависимости - находим максимальную дату окончания (Finish-to-Start logic)
    let latestEndDate = projectStartDate.getTime();
    
    for (const depId of task.dependencies) {
      const depTask = calculateTaskDate(depId);
      // EF (Early Finish) = ES (Early Start) + Duration
      const depEndTime = depTask.startDate.getTime() + depTask.duration * 24 * 60 * 60 * 1000;
      latestEndDate = Math.max(latestEndDate, depEndTime);
    }
    
    // ES_successor = max(EF_predecessors) + Lag (в нашем случае Lag = 0)
    task.startDate = new Date(latestEndDate);
    task.earlyStart = new Date(latestEndDate);
    const efTime = latestEndDate + task.duration * 24 * 60 * 60 * 1000;
    task.earlyFinish = new Date(efTime);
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
  
  // Строим граф зависимостей (обратный)
  const successors = new Map<string, string[]>();
  result.forEach(task => {
    if (!successors.has(task.id)) {
      successors.set(task.id, []);
    }
    
    task.dependencies.forEach(depId => {
      if (!successors.has(depId)) {
        successors.set(depId, []);
      }
      successors.get(depId)!.push(task.id);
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
    
    const taskSuccessors = successors.get(taskId) || [];
    
    // Если нет последователей - это конечная задача (LF = EF)
    if (taskSuccessors.length === 0) {
      task.lateFinish = new Date(task.earlyFinish!);
      const lsTime = task.lateFinish.getTime() - task.duration * 24 * 60 * 60 * 1000;
      task.lateStart = new Date(lsTime);
      lateCalculated.set(taskId, true);
      return;
    }
    
    // Если есть последователи - находим минимальный LS последователей
    let earliestSuccessorLS = Infinity;
    
    for (const succId of taskSuccessors) {
      calculateLateDates(succId);
      const succTask = taskMap.get(succId);
      if (succTask && succTask.lateStart) {
        earliestSuccessorLS = Math.min(earliestSuccessorLS, succTask.lateStart.getTime());
      }
    }
    
    // LF = min(LS_successors)
    task.lateFinish = new Date(earliestSuccessorLS);
    const lsTime = task.lateFinish.getTime() - task.duration * 24 * 60 * 60 * 1000;
    task.lateStart = new Date(lsTime);
    lateCalculated.set(taskId, true);
  }
  
  // Вычисляем LS/LF для всех задач
  result.forEach(task => {
    calculateLateDates(task.id);
  });
  
  // === CRITICAL PATH: Вычисление Float и определение критических задач ===
  result.forEach(task => {
    if (task.earlyStart && task.lateStart) {
      // Float = LS - ES (в днях)
      const floatMs = task.lateStart.getTime() - task.earlyStart.getTime();
      task.float = Math.round(floatMs / (24 * 60 * 60 * 1000));
      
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
        
        // Duration в днях
        task.duration = Math.ceil((maxEnd - minStart) / (24 * 60 * 60 * 1000));
      }
    }
  });
  
  return result;
}

export default function Home() {
  // Группы по умолчанию
  const [groups, setGroups] = useState<Group[]>([
    { 
      id: "default-group", 
      name: "Основные задачи", 
      color: "#FFD200", 
      isCollapsed: false,
      order: 0 
    }
  ]);

  // Начальные данные задач (без вычисленных дат)
  const [tasksData, setTasksData] = useState<Task[]>([
    {
      id: "task-1",
      name: "Research Phase",
      startDate: new Date(), // будет пересчитано
      duration: 3,
      dependencies: [],
      status: "in-progress",
      groupId: "default-group",
      parentId: null,
      isParent: false,
      isCollapsed: false,
      level: 0,
    },
    {
      id: "task-2",
      name: "Design Concept",
      startDate: new Date(), // будет пересчитано
      duration: 4,
      dependencies: ["task-1"],
      status: "todo",
      groupId: "default-group",
      parentId: null,
      isParent: false,
      isCollapsed: false,
      level: 0,
    },
    {
      id: "task-3",
      name: "Development",
      startDate: new Date(), // будет пересчитано
      duration: 10,
      dependencies: ["task-2"],
      status: "todo",
      groupId: "default-group",
      parentId: null,
      isParent: false,
      isCollapsed: false,
      level: 0,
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
  const [projectName, setProjectName] = useState<string>("VibeCode Gantt");
  const [editingProjectName, setEditingProjectName] = useState(false);

  // State для popup удаления
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);

  // State для dropdown зависимостей
  const [dependencyDropdownOpen, setDependencyDropdownOpen] = useState<string | null>(null);
  const dependencyDropdownRef = useRef<HTMLDivElement>(null);

  // State для редактирования групп
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);

  // Автоматический пересчет расписания при изменении задач (Forward Pass algorithm)
  const tasks = useMemo(() => {
    return calculateSchedule(tasksData, projectStartDate);
  }, [tasksData, projectStartDate]);

  // Видимые задачи с учетом свернутых родителей
  const visibleTasks = useMemo(() => {
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/9af4cbf1-5d3b-4d1d-bfab-d4a428a9a223',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'page.tsx:visibleTasks:before',message:'Calculating visible tasks',data:{totalTasks:tasks.length,taskIds:tasks.map(t=>t.id)},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'C'})}).catch(()=>{});
    // #endregion
    
    const result = tasks.filter(task => {
      // Если есть родитель и он свернут - скрываем
      if (task.parentId) {
        const parent = tasks.find(t => t.id === task.parentId);
        if (parent && parent.isCollapsed) return false;
      }
      return true;
    });
    
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/9af4cbf1-5d3b-4d1d-bfab-d4a428a9a223',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'page.tsx:visibleTasks:after',message:'Visible tasks calculated',data:{visibleCount:result.length,visibleIds:result.map(t=>t.id)},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'C'})}).catch(()=>{});
    // #endregion
    
    return result;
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

  // Функция для добавления новой задачи
  const addTask = () => {
    const newTask: Task = {
      id: `task-${Date.now()}`,
      name: "Новая задача",
      startDate: new Date(projectStartDate),
      duration: 1,
      dependencies: [],
      status: "todo",
      groupId: "default-group",
      parentId: null,
      isParent: false,
      isCollapsed: false,
      level: 0,
    };
    setTasksData([...tasksData, newTask]);
    // Автоматически начинаем редактирование названия
    setTimeout(() => setEditingNameId(newTask.id), 0);
  };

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
        dependencies: t.dependencies.filter(depId => !toDelete.has(depId))
      }));
      
      setTasksData(cleaned);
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
        dependencies: t.dependencies.filter(depId => depId !== taskId)
      }));
      
      setTasksData(cleaned);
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
    return tasksData.filter(t => t.dependencies.includes(taskId));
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
      return task?.dependencies.some(depId => dfs(depId)) || false;
    };
    
    return dfs(newDepId);
  };

  // Обновление зависимостей задачи
  const updateDependencies = (taskId: string, newDeps: string[]) => {
    setTasksData(prevTasks =>
      prevTasks.map(task =>
        task.id === taskId
          ? { ...task, dependencies: newDeps }
          : task
      )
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
      ...tasks.map(t => t.startDate.getTime() + t.duration * 24 * 60 * 60 * 1000)
    );
    const days = Math.ceil((maxEndDate - projectStartDate.getTime()) / (24 * 60 * 60 * 1000));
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
  const getTaskPosition = (task: Task) => {
    const daysFromStart = getDaysFromStart(task.startDate);
    const left = daysFromStart * DAY_WIDTH;
    const width = task.duration * DAY_WIDTH;
    return { left, width, right: left + width };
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
        task.dependencies.forEach(depId => {
          const fromTask = tasks.find(t => t.id === depId);
          const fromIndex = tasks.findIndex(t => t.id === depId);
          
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
      ...tasks.map(t => t.startDate.getTime() + t.duration * 24 * 60 * 60 * 1000)
    );
    
    return new Date(maxEndDate);
  }, [tasks]);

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

  // Рекурсивная функция для рендеринга задачи и её подзадач
  const renderTask = (task: Task): React.ReactNode => {
    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/9af4cbf1-5d3b-4d1d-bfab-d4a428a9a223',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'page.tsx:renderTask:entry',message:'Rendering task',data:{taskId:task.id,taskName:task.name,level:task.level,parentId:task.parentId,groupId:task.groupId,isParent:task.isParent},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'B,D'})}).catch(()=>{});
    // #endregion
    
    const daysFromStart = getDaysFromStart(task.startDate);
    const leftPosition = daysFromStart * DAY_WIDTH;
    const barWidth = (task.duration || 1) * DAY_WIDTH;
    const isEditingDuration = editingId === task.id;
    const isEditingName = editingNameId === task.id;

    // Найти подзадачи
    const children = visibleTasks.filter(t => t.parentId === task.id);

    // #region agent log
    fetch('http://127.0.0.1:7242/ingest/9af4cbf1-5d3b-4d1d-bfab-d4a428a9a223',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'page.tsx:renderTask:children',message:'Found children',data:{taskId:task.id,childrenCount:children.length,childrenIds:children.map(c=>c.id)},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'B,C'})}).catch(()=>{});
    // #endregion

    return (
      <React.Fragment key={task.id}>
        <div
          className="flex border-b border-brand-gray hover:bg-gray-50/50 transition-colors group-task"
          style={{ height: `${ROW_HEIGHT}px` }}
        >
          {/* Task Name Part - Sticky Left */}
          <div
            className="flex items-center justify-between px-4 border-r border-brand-gray bg-white sticky left-0 group"
            style={{ 
              width: `${TASK_NAME_WIDTH}px`, 
              minWidth: `${TASK_NAME_WIDTH}px`,
              zIndex: 20,
              paddingLeft: `${16 + task.level * 20}px` // Отступ по уровню вложенности
            }}
          >
            {/* #region agent log */}
            {(() => { fetch('http://127.0.0.1:7242/ingest/9af4cbf1-5d3b-4d1d-bfab-d4a428a9a223',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'page.tsx:task:padding',message:'Task padding calculated',data:{taskId:task.id,taskName:task.name,level:task.level,calculatedPadding:16+task.level*20},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'E'})}).catch(()=>{}); return null; })()}
            {/* #endregion */}
            <div className="flex items-center gap-2 flex-1 min-w-0">
              {/* Toggle для родительской задачи */}
              {task.isParent && (
                <button 
                  onClick={() => toggleTaskCollapse(task.id)}
                  className="flex-shrink-0 hover:bg-brand-yellow/20 p-0.5 rounded transition-colors"
                >
                  {task.isCollapsed ? (
                    <ChevronRight className="w-3 h-3 text-brand-black/60" />
                  ) : (
                    <ChevronDown className="w-3 h-3 text-brand-black/60" />
                  )}
                </button>
              )}
              
              <span className="text-brand-yellow text-lg flex-shrink-0">
                {getStatusText(task.status)}
              </span>
              <div className="flex flex-col min-w-0 flex-1">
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
                    className={`w-full text-sm text-brand-black bg-transparent border-b-2 border-brand-yellow focus:outline-none px-0 ${
                      task.isParent ? 'font-bold' : 'font-medium'
                    }`}
                  />
                ) : (
                  <button
                    onClick={() => setEditingNameId(task.id)}
                    className={`text-sm text-brand-black truncate text-left hover:text-brand-yellow transition-colors w-full ${
                      task.isParent ? 'font-bold' : 'font-medium'
                    }`}
                  >
                    {task.name}
                  </button>
                )}
                
                {/* Duration Controls - только для не-родительских задач */}
                {!task.isParent && (
                  <div className="flex items-center gap-1 mt-1">
                    {/* Minus Button */}
                    <button
                      onClick={() => decreaseDuration(task.id)}
                      disabled={task.duration <= 1}
                      className="w-5 h-5 rounded flex items-center justify-center bg-brand-yellow text-brand-black hover:bg-brand-yellow/80 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                      title="Уменьшить длительность"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    
                    {/* Duration Text or Input */}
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
                        className="w-12 h-5 text-xs text-brand-black text-center border-2 border-brand-yellow rounded px-1 focus:outline-none focus:ring-0"
                      />
                    ) : (
                      <button
                        onClick={() => setEditingId(task.id)}
                        className="text-xs text-brand-black/70 font-medium px-1 min-w-[2.5rem] text-center hover:text-brand-black hover:underline cursor-text"
                      >
                        {task.duration} {task.duration === 1 ? "день" : "дней"}
                      </button>
                    )}
                    
                    {/* Plus Button */}
                    <button
                      onClick={() => increaseDuration(task.id)}
                      className="w-5 h-5 rounded flex items-center justify-center bg-brand-yellow text-brand-black hover:bg-brand-yellow/80 transition-colors"
                      title="Увеличить длительность"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                )}

                {/* Длительность родительской задачи - только чтение */}
                {task.isParent && (
                  <div className="text-xs text-brand-black/50 mt-1">
                    {task.duration} {task.duration === 1 ? "день" : "дней"} (авто)
                  </div>
                )}

                {/* Float/Critical Path Indicator */}
                {task.isCritical ? (
                  <div className="flex items-center gap-1 mt-1">
                    <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse"></div>
                    <span className="text-[10px] font-bold text-red-600 uppercase tracking-wide">
                      Критический путь
                    </span>
                  </div>
                ) : task.float !== undefined && task.float > 0 ? (
                  <div className="flex items-center gap-1 mt-1">
                    <span className="text-[10px] text-brand-black/50">
                      Запас: {task.float} {task.float === 1 ? "день" : "дней"}
                    </span>
                  </div>
                ) : null}

                {/* Dependencies selector */}
                <div className="relative mt-1">
                  <button
                    onClick={() => setDependencyDropdownOpen(dependencyDropdownOpen === task.id ? null : task.id)}
                    className="flex items-center gap-1 text-[10px] text-brand-black/60 hover:text-brand-yellow transition-colors"
                  >
                    <span>⚡</span>
                    <span>Зависимости ({task.dependencies.length})</span>
                  </button>

                  {dependencyDropdownOpen === task.id && (
                    <div 
                      ref={dependencyDropdownRef}
                      className="absolute left-0 top-full mt-1 bg-white border-2 border-brand-yellow rounded shadow-lg z-50 min-w-[200px] max-h-[200px] overflow-y-auto"
                    >
                      {tasksData
                        .filter(t => t.id !== task.id && !wouldCreateCycle(task.id, t.id))
                        .map(availableTask => {
                          const isSelected = task.dependencies.includes(availableTask.id);
                          return (
                            <label
                              key={availableTask.id}
                              className="flex items-center gap-2 px-3 py-2 hover:bg-brand-gray cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => {
                                  const newDeps = isSelected
                                    ? task.dependencies.filter(id => id !== availableTask.id)
                                    : [...task.dependencies, availableTask.id];
                                  updateDependencies(task.id, newDeps);
                                }}
                                className="cursor-pointer"
                              />
                              <span className="text-xs text-brand-black truncate">
                                {availableTask.name}
                              </span>
                            </label>
                          );
                        })}
                      {tasksData.filter(t => t.id !== task.id && !wouldCreateCycle(task.id, t.id)).length === 0 && (
                        <div className="px-3 py-2 text-xs text-brand-black/50">
                          Нет доступных задач
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Add Subtask Button */}
                <button
                  onClick={() => addSubtask(task.id)}
                  className="opacity-0 group-hover:opacity-100 flex items-center gap-1 text-[10px] text-brand-yellow hover:text-brand-yellow/80 transition-opacity mt-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>Подзадача</span>
                </button>
              </div>
            </div>
            
            {/* Delete button - appears on hover */}
            <button
              onClick={() => setTaskToDelete(task)}
              className="opacity-0 group-hover:opacity-100 transition-opacity p-1 hover:bg-red-100 rounded"
              title="Удалить задачу"
            >
              <Trash2 className="w-4 h-4 text-red-500" />
            </button>
          </div>

          {/* Timeline Part - Grid + Task Bar */}
          <div className="relative flex">
            {/* Grid Cells */}
            {Array.from({ length: totalProjectDays }).map((_, index) => (
              <div
                key={index}
                className="border-r border-brand-gray"
                style={{ width: `${DAY_WIDTH}px`, minWidth: `${DAY_WIDTH}px` }}
              />
            ))}

            {/* Task Bar - Positioned Absolutely */}
            <div
              className={`absolute top-1/2 -translate-y-1/2 rounded-md shadow-sm hover:shadow-md transition-all cursor-pointer flex items-center px-3 z-10 ${
                task.isCritical 
                  ? 'bg-red-500 ring-2 ring-red-600/30' 
                  : task.isParent
                  ? 'bg-brand-black/80'
                  : 'bg-brand-yellow'
              }`}
              style={{
                left: `${leftPosition}px`,
                width: `${barWidth}px`,
                height: `${BAR_HEIGHT}px`,
              }}
              title={task.isCritical ? `Критическая задача (Float: 0 дней)` : `Float: ${task.float || 0} дней`}
            >
              <div className="flex items-center justify-between w-full">
                <span className={`text-xs font-semibold truncate ${
                  task.isParent ? 'text-white' : 'text-brand-black'
                }`}>
                  {task.name}
                </span>
                <div className="flex items-center gap-1.5 ml-2">
                  <span className={`text-xs font-bold whitespace-nowrap ${
                    task.isParent ? 'text-white/90' : 'text-brand-black/70'
                  }`}>
                    {task.duration}д
                  </span>
                  {task.isCritical && (
                    <span className="text-xs font-bold text-white bg-red-700 px-1 rounded" title="Критический путь">
                      CP
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Render children recursively */}
        {!task.isCollapsed && children.map(child => renderTask(child))}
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
                    setProjectName("VibeCode Gantt");
                  }
                  setEditingProjectName(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (projectName.trim().length === 0) {
                      setProjectName("VibeCode Gantt");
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
          {/* Critical Path Statistics */}
          <div className="flex items-center gap-3 px-4 py-2 bg-red-50 border border-red-200 rounded-md">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 bg-red-500 rounded-sm"></div>
              <span className="text-xs font-medium text-brand-black">
                Критический путь:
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
              {Array.from({ length: totalProjectDays }).map((_, index) => (
                <div
                  key={index}
                  className="flex flex-col items-center justify-center border-r border-brand-gray text-xs font-semibold text-brand-black py-2"
                  style={{ width: `${DAY_WIDTH}px`, minWidth: `${DAY_WIDTH}px` }}
                >
                  <div>{getTimelineDate(index)}</div>
                  <div className="text-[10px] font-normal text-brand-black/50 mt-0.5">
                    {getDayOfWeek(index)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Body - Task Rows */}
          <div className="relative">
            {/* SVG Overlay for Dependency Lines */}
            <svg
              className="absolute pointer-events-none"
              style={{ 
                width: `${totalProjectDays * DAY_WIDTH}px`,
                height: `${tasks.length * ROW_HEIGHT}px`,
                left: `${TASK_NAME_WIDTH}px`,
                top: 0,
                zIndex: 1,
              }}
            >
              <defs>
                {/* Arrow marker definition - darker gray for better visibility */}
                <marker
                  id="arrowhead-brand"
                  markerWidth="10"
                  markerHeight="10"
                  refX="9"
                  refY="3"
                  orient="auto"
                  markerUnits="strokeWidth"
                >
                  <path
                    d="M0,0 L0,6 L9,3 z"
                    fill="#9CA3AF"
                  />
                </marker>
                {/* Arrow marker for critical path - red */}
                <marker
                  id="arrowhead-critical"
                  markerWidth="10"
                  markerHeight="10"
                  refX="9"
                  refY="3"
                  orient="auto"
                  markerUnits="strokeWidth"
                >
                  <path
                    d="M0,0 L0,6 L9,3 z"
                    fill="#EF4444"
                  />
                </marker>
              </defs>
              
              {/* Draw all dependency lines with darker gray for visibility */}
              {dependencies.map((dep, index) => (
                <g key={index}>
                  {/* Main path line - Smooth S-curve with Cubic Bezier */}
                  <path
                    d={dep.path}
                    stroke={dep.isCritical ? "#EF4444" : "#9CA3AF"}
                    strokeWidth={dep.isCritical ? "3" : "2"}
                    fill="none"
                    markerEnd={dep.isCritical ? "url(#arrowhead-critical)" : "url(#arrowhead-brand)"}
                    className={dep.isCritical ? "animate-pulse" : ""}
                  />
                </g>
              ))}
            </svg>

            {/* Task Rows - Grouped by Groups */}
            {groups
              .sort((a, b) => a.order - b.order)
              .map(group => {
                const groupTasks = tasks.filter(t => t.groupId === group.id && t.parentId === null);
                
                return (
                  <React.Fragment key={group.id}>
                    {/* Group Header */}
                    <div 
                      className="flex border-b-2 border-brand-gray sticky left-0 z-10"
                      style={{ 
                        backgroundColor: `${group.color}20`,
                        height: '40px'
                      }}
                    >
                      <div 
                        className="flex items-center gap-3 px-4"
                        style={{ width: `${TASK_NAME_WIDTH}px`, minWidth: `${TASK_NAME_WIDTH}px` }}
                      >
                        {/* #region agent log */}
                        {(() => { fetch('http://127.0.0.1:7242/ingest/9af4cbf1-5d3b-4d1d-bfab-d4a428a9a223',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'page.tsx:group:header',message:'Group header render',data:{groupId:group.id,groupName:group.name,groupTasksCount:groupTasks.length,groupTasksIds:groupTasks.map(t=>t.id)},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'A'})}).catch(()=>{}); return null; })()}
                        {/* #endregion */}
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
                          ({groupTasks.length} {groupTasks.length === 1 ? 'задача' : 'задач'})
                        </span>
                      </div>
                      <div className="flex-1" style={{ backgroundColor: `${group.color}20` }}></div>
                    </div>

                    {/* Tasks in Group */}
                    {!group.isCollapsed && (() => {
                      const rootTasks = visibleTasks.filter(t => t.groupId === group.id && t.parentId === null);
                      // #region agent log
                      fetch('http://127.0.0.1:7242/ingest/9af4cbf1-5d3b-4d1d-bfab-d4a428a9a223',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'page.tsx:group:rootTasks',message:'Rendering group root tasks',data:{groupId:group.id,groupName:group.name,rootTasksCount:rootTasks.length,rootTaskIds:rootTasks.map(t=>t.id),rootTaskNames:rootTasks.map(t=>t.name)},timestamp:Date.now(),sessionId:'debug-session',hypothesisId:'A,C'})}).catch(()=>{});
                      // #endregion
                      return rootTasks.map((task) => renderTask(task));
                    })()}
                  </React.Fragment>
                );
              })
            }
            
            {/* Кнопка добавления новой задачи */}
            <div
              className="flex border-b border-brand-gray"
              style={{ height: `${ROW_HEIGHT}px` }}
            >
              <div
                className="flex items-center px-4 border-r border-brand-gray bg-white sticky left-0"
                style={{ 
                  width: `${TASK_NAME_WIDTH}px`, 
                  minWidth: `${TASK_NAME_WIDTH}px`,
                  zIndex: 20
                }}
              >
                <button
                  onClick={addTask}
                  className="flex items-center gap-2 text-sm text-brand-black/60 hover:text-brand-yellow hover:bg-brand-yellow/10 px-3 py-2 rounded transition-colors w-full"
                >
                  <Plus className="w-4 h-4" />
                  <span>Добавить задачу</span>
                </button>
              </div>
              {/* Empty timeline part */}
              <div className="flex-1"></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
