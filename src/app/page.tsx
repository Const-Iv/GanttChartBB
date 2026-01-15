"use client";

import { LayoutGrid } from "lucide-react";
import { useState } from "react";

// TypeScript интерфейс Task на основе исследования из research/
// Включает основные поля для управления проектами с зависимостями
interface Task {
  id: string;
  name: string;
  startDate: Date;
  duration: number; // длительность в днях
  dependencies: string[]; // массив ID задач-предшественников
  status: "todo" | "in-progress" | "done";
}

export default function Home() {
  // Инициализация состояния с 3 примерными задачами
  const [tasks, setTasks] = useState<Task[]>([
    {
      id: "task-1",
      name: "Research Phase",
      startDate: new Date(), // начинается сегодня
      duration: 3, // 3 дня
      dependencies: [], // нет зависимостей
      status: "in-progress",
    },
    {
      id: "task-2",
      name: "Design Concept",
      startDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000), // начинается после Research Phase (через 3 дня)
      duration: 4, // 4 дня
      dependencies: ["task-1"], // зависит от первой задачи
      status: "todo",
    },
    {
      id: "task-3",
      name: "Development",
      startDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // начинается после Design (через 7 дней)
      duration: 10, // 10 дней
      dependencies: ["task-2"], // зависит от второй задачи
      status: "todo",
    },
  ]);

  // Функция для форматирования даты
  const formatDate = (date: Date): string => {
    return date.toLocaleDateString("ru-RU", {
      day: "2-digit",
      month: "short",
    });
  };

  // Функция для получения текста статуса на русском
  const getStatusText = (status: Task["status"]) => {
    switch (status) {
      case "done":
        return "Завершено";
      case "in-progress":
        return "В работе";
      case "todo":
        return "К выполнению";
    }
  };

  return (
    <div className="flex h-screen flex-col bg-white">
      {/* Top Header - Используем brand-black для текста и brand-gray для границы */}
      <header className="flex h-16 items-center justify-between border-b border-brand-gray bg-white px-6 shadow-sm">
        <div className="flex items-center gap-3">
          <LayoutGrid className="h-6 w-6 text-brand-black" />
          <h1 className="text-2xl font-semibold text-brand-black">
            VibeCode Gantt
          </h1>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left Sidebar - Чистый белый фон для воздушности */}
        <aside className="w-80 border-r border-brand-gray bg-white p-6 overflow-y-auto">
          <h2 className="mb-4 text-lg font-semibold text-brand-black">
            Список задач
          </h2>

          {/* Task Cards */}
          <div className="space-y-3">
            {tasks.map((task) => (
              <div
                key={task.id}
                className="rounded-lg border-2 border-brand-gray bg-white p-4 shadow-sm hover:shadow-md transition-shadow"
              >
                {/* Task Name - brand-black для заголовков */}
                <h3 className="font-semibold text-brand-black mb-2">
                  {task.name}
                </h3>

                {/* Status Badge - brand-yellow для всех индикаторов статуса */}
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-2 h-2 rounded-full bg-brand-yellow"></div>
                  <span className="text-xs px-2 py-1 rounded-full border border-brand-gray bg-brand-yellow/10 text-brand-black font-medium">
                    {getStatusText(task.status)}
                  </span>
                </div>

                {/* Task Details - brand-black для основного текста */}
                <div className="space-y-1 text-sm">
                  <div className="flex justify-between">
                    <span className="text-brand-black/60">Начало:</span>
                    <span className="font-medium text-brand-black">
                      {formatDate(task.startDate)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-brand-black/60">Длительность:</span>
                    <span className="font-medium text-brand-black">
                      {task.duration} {task.duration === 1 ? "день" : "дней"}
                    </span>
                  </div>
                  {task.dependencies.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-brand-gray">
                      <span className="text-xs text-brand-black/60">
                        Зависит от:{" "}
                        <span className="text-brand-black font-medium">
                          {task.dependencies
                            .map(
                              (depId) =>
                                tasks.find((t) => t.id === depId)?.name ||
                                depId
                            )
                            .join(", ")}
                        </span>
                      </span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* Main Content - Gantt Timeline */}
        <main className="flex-1 bg-white p-6 overflow-auto">
          <h2 className="mb-4 text-lg font-semibold text-brand-black">
            Диаграмма Ганта
          </h2>
          <div className="text-brand-black/70">
            <p className="text-sm mb-4">
              Временная шкала проекта будет отображена здесь...
            </p>
            <div className="border border-brand-gray rounded-lg p-8 bg-white">
              <p className="text-center text-brand-black/40">
                Визуализация Gantt Timeline
              </p>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
