import type { ProjectRollup } from "@/lib/types";

export const isProjectMetricEnvelopeFresh = ({
  rollup,
  scheduleRevision,
}: {
  rollup: ProjectRollup;
  scheduleRevision: number;
}) => !rollup.isStale && rollup.scheduleRevision === scheduleRevision;
