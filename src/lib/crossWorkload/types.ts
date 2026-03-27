export type CrossWorkloadResponse = {
  employees: CrossWorkloadEmployee[];
  projects: { id: string; name: string }[];
  dateRange: { from: string; to: string };
};

export type CrossWorkloadEmployee = {
  matchKey: string;
  firstName: string;
  lastName: string;
  telegramTag?: string;
  color: string;
  /** dateKey → total hours across all projects */
  dailyLoad: Record<string, number>;
  /** dateKey → available hours (max capacity) */
  dailyCapacity: Record<string, number>;
  projectBreakdown: CrossWorkloadProjectEntry[];
};

export type CrossWorkloadProjectEntry = {
  projectId: string;
  projectName: string;
  resourceId: string;
  dailyLoad: Record<string, number>;
  tasks: CrossWorkloadTaskEntry[];
};

export type CrossWorkloadTaskEntry = {
  taskId: string;
  taskName: string;
  groupPath: string;
  startDate: string | null;
  endDate: string | null;
  progress: number;
  status: string;
  dailyLoad: Record<string, number>;
};
