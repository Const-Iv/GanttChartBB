import { previewManualMove, type MoveIntent } from "@/lib/gantt/manualMove";
import { calculateProjectFromSnapshot, type ProjectCalculationInputSnapshot } from "@/lib/calculation/projectCalculation";

let current: { input: ProjectCalculationInputSnapshot; baseline: ReturnType<typeof calculateProjectFromSnapshot> } | undefined;

self.onmessage = ({ data }: MessageEvent<{ input?: ProjectCalculationInputSnapshot; intent: MoveIntent }>) => {
  try {
    if (data.input) current = { input: data.input, baseline: calculateProjectFromSnapshot(data.input, {includeActiveBlocks:true}) };
    if (!current) throw new Error("Не удалось получить актуальные данные проекта.");
    self.postMessage({ options: previewManualMove(current.input, data.intent, current.baseline) });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Не удалось рассчитать перенос." });
  }
};
