"use client";

import { Plus, Minus, Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { useState, useMemo, useRef, useEffect } from "react";
import Image from "next/image";

// TypeScript интерфейс Task
interface Task {
  id: string;
  name: string;
  startDate: Date;
  duration: number;
  dependencies: string[];
  status: "todo" | "in-progress" | "done";
}

// Константы для строгого выравнивания
const ROW_HEIGHT = 64;
const HEADER_HEIGHT = 48;
const TASK_NAME_WIDTH = 250;
const DAY_WIDTH = 100;
const TOTAL_DAYS = 20;
const BAR_HEIGHT = 32;

// Функция расчета расписания на основе CPM (Critical Path Method) из research/
// Implements Forward Pass algorithm: ES = max(EF_predecessors)
function calculateSchedule(tasks: Task[], projectStartDate: Date): Task[] {
  const taskMap = new Map<string, Task>();
  const calculated = new Map<string, Task>();
  
  // Создаем копии задач
  tasks.forEach(task => {
    taskMap.set(task.id, { ...task });
  });
  
  // Рекурсивная функция для вычисления Early Start (ES) и Early Finish (EF)
  function calculateTaskDate(taskId: string): Task {
    if (calculated.has(taskId)) {
      return calculated.get(taskId)!;
    }
    
    const task = taskMap.get(taskId);
    if (!task) throw new Error(`Task ${taskId} not found`);
    
    // Если нет зависимостей - начинаем от начала проекта (ASAP - As Soon As Possible)
    if (!task.dependencies || task.dependencies.length === 0) {
      task.startDate = new Date(projectStartDate);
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
    calculated.set(taskId, task);
    return task;
  }
  
  // Вычисляем даты для всех задач
  const result: Task[] = [];
  tasks.forEach(task => {
    result.push(calculateTaskDate(task.id));
  });
  
  return result;
}

export default function Home() {
  // Начальные данные задач (без вычисленных дат)
  const [tasksData, setTasksData] = useState<Task[]>([
    {
      id: "task-1",
      name: "Research Phase",
      startDate: new Date(), // будет пересчитано
      duration: 3,
      dependencies: [],
      status: "in-progress",
    },
    {
      id: "task-2",
      name: "Design Concept",
      startDate: new Date(), // будет пересчитано
      duration: 4,
      dependencies: ["task-1"],
      status: "todo",
    },
    {
      id: "task-3",
      name: "Development",
      startDate: new Date(), // будет пересчитано
      duration: 10,
      dependencies: ["task-2"],
      status: "todo",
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

  // Автоматический пересчет расписания при изменении задач (Forward Pass algorithm)
  const tasks = useMemo(() => {
    return calculateSchedule(tasksData, projectStartDate);
  }, [tasksData, projectStartDate]);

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
    }> = [];
    
    tasks.forEach((task, toIndex) => {
      if (task.dependencies && task.dependencies.length > 0) {
        task.dependencies.forEach(depId => {
          const fromTask = tasks.find(t => t.id === depId);
          const fromIndex = tasks.findIndex(t => t.id === depId);
          
          if (fromTask && fromIndex >= 0) {
            const path = createDependencyPath(fromTask, task, fromIndex, toIndex);
            deps.push({ from: fromTask, to: task, fromIndex, toIndex, path });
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

  return (
    <div className="flex h-screen flex-col bg-white">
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
        <div className="text-xs text-brand-black/60">
          CPM Auto-Scheduling • {tasks.length} задач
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
              </defs>
              
              {/* Draw all dependency lines with darker gray for visibility */}
              {dependencies.map((dep, index) => (
                <g key={index}>
                  {/* Main path line - Smooth S-curve with Cubic Bezier */}
                  <path
                    d={dep.path}
                    stroke="#9CA3AF"
                    strokeWidth="2"
                    fill="none"
                    markerEnd="url(#arrowhead-brand)"
                  />
                </g>
              ))}
            </svg>

            {/* Task Rows */}
            {tasks.map((task) => {
              const daysFromStart = getDaysFromStart(task.startDate);
              const leftPosition = daysFromStart * DAY_WIDTH;
              const barWidth = (task.duration || 1) * DAY_WIDTH;
              const isEditingDuration = editingId === task.id;
              const isEditingName = editingNameId === task.id;

              return (
                <div
                  key={task.id}
                  className="flex border-b border-brand-gray hover:bg-gray-50/50 transition-colors"
                  style={{ height: `${ROW_HEIGHT}px` }}
                >
                  {/* Task Name Part - Sticky Left */}
                  <div
                    className="flex items-center justify-between px-4 border-r border-brand-gray bg-white sticky left-0"
                    style={{ 
                      width: `${TASK_NAME_WIDTH}px`, 
                      minWidth: `${TASK_NAME_WIDTH}px`,
                      zIndex: 20
                    }}
                  >
                    <div className="flex items-center gap-2 flex-1 min-w-0">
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
                            className="w-full text-sm font-medium text-brand-black bg-transparent border-b-2 border-brand-yellow focus:outline-none px-0"
                          />
                        ) : (
                          <button
                            onClick={() => setEditingNameId(task.id)}
                            className="text-sm font-medium text-brand-black truncate text-left hover:text-brand-yellow transition-colors w-full"
                          >
                            {task.name}
                          </button>
                        )}
                        
                        {/* Duration Controls: - [duration/input] + */}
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
                      </div>
                    </div>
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
                      className="absolute top-1/2 -translate-y-1/2 bg-brand-yellow rounded-md shadow-sm hover:shadow-md transition-all cursor-pointer flex items-center px-3 z-10"
                      style={{
                        left: `${leftPosition}px`,
                        width: `${barWidth}px`,
                        height: `${BAR_HEIGHT}px`,
                      }}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span className="text-xs font-semibold text-brand-black truncate">
                          {task.name}
                        </span>
                        <span className="text-xs font-bold text-brand-black/70 ml-2 whitespace-nowrap">
                          {task.duration}д
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
