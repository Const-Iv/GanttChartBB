"use client";

import { LayoutGrid } from "lucide-react";
import { useState, useMemo } from "react";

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
const ROW_HEIGHT = 64; // Высота каждой строки
const HEADER_HEIGHT = 48; // Высота заголовка
const TASK_NAME_WIDTH = 250; // Ширина колонки с названиями задач
const DAY_WIDTH = 100; // Ширина одного дня
const TOTAL_DAYS = 14; // Количество дней
const BAR_HEIGHT = 32; // Высота бара задачи

export default function Home() {
  // Инициализация задач
  const [tasks] = useState<Task[]>([
    {
      id: "task-1",
      name: "Research Phase",
      startDate: new Date(),
      duration: 3,
      dependencies: [],
      status: "in-progress",
    },
    {
      id: "task-2",
      name: "Design Concept",
      startDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      duration: 4,
      dependencies: ["task-1"],
      status: "todo",
    },
    {
      id: "task-3",
      name: "Development",
      startDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      duration: 10,
      dependencies: ["task-2"],
      status: "todo",
    },
  ]);

  // Вычисляем дату начала проекта
  const projectStartDate = useMemo(() => {
    if (tasks.length === 0) return new Date();
    const dates = tasks.map((t) => t.startDate.getTime()).filter((d) => !isNaN(d));
    if (dates.length === 0) return new Date();
    return new Date(Math.min(...dates));
  }, [tasks]);

  // Функция для вычисления дней от начала проекта
  const getDaysFromStart = (taskStartDate: Date): number => {
    if (!taskStartDate || isNaN(taskStartDate.getTime())) return 0;
    if (!projectStartDate || isNaN(projectStartDate.getTime())) return 0;
    
    const diffTime = taskStartDate.getTime() - projectStartDate.getTime();
    const days = Math.floor(diffTime / (24 * 60 * 60 * 1000));
    return days >= 0 ? days : 0;
  };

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

  return (
    <div className="flex h-screen flex-col bg-white">
      {/* Top Application Header */}
      <header className="flex h-16 items-center justify-between border-b border-brand-gray bg-white px-6 shadow-sm">
        <div className="flex items-center gap-3">
          <LayoutGrid className="h-6 w-6 text-brand-black" />
          <h1 className="text-2xl font-semibold text-brand-black">
            VibeCode Gantt
          </h1>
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
              className="flex items-center px-4 border-r border-brand-gray bg-white sticky left-0 z-10"
              style={{ width: `${TASK_NAME_WIDTH}px`, minWidth: `${TASK_NAME_WIDTH}px` }}
            >
              <h2 className="text-sm font-semibold text-brand-black">
                Задачи
              </h2>
            </div>

            {/* Timeline Days Header */}
            <div className="flex">
              {Array.from({ length: TOTAL_DAYS }).map((_, index) => (
                <div
                  key={index}
                  className="flex items-center justify-center border-r border-brand-gray text-xs font-semibold text-brand-black"
                  style={{ width: `${DAY_WIDTH}px`, minWidth: `${DAY_WIDTH}px` }}
                >
                  День {index + 1}
                </div>
              ))}
            </div>
          </div>

          {/* Body - Task Rows */}
          {tasks.map((task) => {
            const daysFromStart = getDaysFromStart(task.startDate);
            const leftPosition = daysFromStart * DAY_WIDTH;
            const barWidth = (task.duration || 1) * DAY_WIDTH;

            return (
              <div
                key={task.id}
                className="flex border-b border-brand-gray"
                style={{ height: `${ROW_HEIGHT}px` }}
              >
                {/* Task Name Part - Sticky Left */}
                <div
                  className="flex items-center px-4 border-r border-brand-gray bg-white sticky left-0 z-10"
                  style={{ 
                    width: `${TASK_NAME_WIDTH}px`, 
                    minWidth: `${TASK_NAME_WIDTH}px` 
                  }}
                >
                  <div className="flex items-center gap-2 w-full">
                    <span className="text-brand-yellow text-lg">
                      {getStatusText(task.status)}
                    </span>
                    <span className="text-sm font-medium text-brand-black truncate">
                      {task.name}
                    </span>
                  </div>
                </div>

                {/* Timeline Part - Grid + Task Bar */}
                <div className="relative flex">
                  {/* Grid Cells */}
                  {Array.from({ length: TOTAL_DAYS }).map((_, index) => (
                    <div
                      key={index}
                      className="border-r border-brand-gray"
                      style={{ width: `${DAY_WIDTH}px`, minWidth: `${DAY_WIDTH}px` }}
                    />
                  ))}

                  {/* Task Bar - Positioned Absolutely */}
                  <div
                    className="absolute top-1/2 -translate-y-1/2 bg-brand-yellow rounded-md shadow-sm hover:shadow-md transition-all cursor-pointer flex items-center px-3"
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

                  {/* Dependency Lines */}
                  {task.dependencies && task.dependencies.length > 0 && (
                    <>
                      {task.dependencies.map((depId) => {
                        const depTask = tasks.find((t) => t.id === depId);
                        if (!depTask) return null;

                        const depDaysFromStart = getDaysFromStart(depTask.startDate);
                        const depEndPosition = (depDaysFromStart + (depTask.duration || 1)) * DAY_WIDTH;
                        const lineStart = depEndPosition;
                        const lineEnd = leftPosition;

                        if (lineEnd > lineStart && !isNaN(lineStart) && !isNaN(lineEnd)) {
                          return (
                            <div
                              key={depId}
                              className="absolute top-1/2 -translate-y-1/2 h-0.5 bg-brand-black/30 rounded pointer-events-none"
                              style={{
                                left: `${lineStart}px`,
                                width: `${lineEnd - lineStart}px`,
                              }}
                            />
                          );
                        }
                        return null;
                      })}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
