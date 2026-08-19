export type WorkspaceSaveStatus = "saved" | "dirty" | "saving" | "error" | "conflict";

export type WorkspaceSaveStatusPresentation = {
  label: string;
  tone: "neutral" | "warning" | "danger";
  busy: boolean;
  retryable: boolean;
};

export const resolveWorkspaceSaveStatusPresentation = (
  status: WorkspaceSaveStatus,
): WorkspaceSaveStatusPresentation => {
  switch (status) {
    case "dirty":
      return { label: "Изменения", tone: "warning", busy: false, retryable: false };
    case "saving":
      return { label: "Сохраняем…", tone: "neutral", busy: true, retryable: false };
    case "error":
      return { label: "Не сохранено", tone: "danger", busy: false, retryable: true };
    case "conflict":
      return { label: "Конфликт", tone: "danger", busy: false, retryable: false };
    case "saved":
      return { label: "Сохранено", tone: "neutral", busy: false, retryable: false };
  }
};
