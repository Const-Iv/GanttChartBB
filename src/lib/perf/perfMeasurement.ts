export type PerfMeasurementBatch = {
  index: number;
  minMs: number;
  maxMs: number;
  medianMs: number;
  samplesMs: number[];
};

export type StablePerfMeasurement = {
  medianMs: number;
  batchMedians: number[];
  batches: PerfMeasurementBatch[];
  batchCount: number;
  iterationsPerBatch: number;
  warmup: number;
};

export type StablePerfMeasurementOptions = {
  warmup?: number;
  batchCount?: number;
  iterationsPerBatch?: number;
  now?: () => number;
};

export type PerfGateEvaluation = {
  status: "pass" | "retryable" | "fail";
  retryCeilingMs: number;
};

const upperMedian = (values: number[]) => {
  if (values.length === 0) {
    return Number.POSITIVE_INFINITY;
  }
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)];
};

export const measureStableMedianMs = (
  fn: () => void,
  {
    warmup = 15,
    batchCount = 5,
    iterationsPerBatch = 21,
    now = () => performance.now(),
  }: StablePerfMeasurementOptions = {},
): StablePerfMeasurement => {
  for (let i = 0; i < warmup; i += 1) {
    fn();
  }

  const batches = Array.from({ length: batchCount }, (_, batchIndex) => {
    const samplesMs: number[] = [];
    for (let i = 0; i < iterationsPerBatch; i += 1) {
      const started = now();
      fn();
      samplesMs.push(now() - started);
    }
    return {
      index: batchIndex + 1,
      minMs: Math.min(...samplesMs),
      maxMs: Math.max(...samplesMs),
      medianMs: upperMedian(samplesMs),
      samplesMs,
    };
  });
  const batchMedians = batches.map((batch) => batch.medianMs);

  return {
    medianMs: upperMedian(batchMedians),
    batchMedians,
    batches,
    batchCount,
    iterationsPerBatch,
    warmup,
  };
};

export const evaluatePerfGate = ({
  medianMs,
  allowedMs,
  retryCeilingMultiplier = 1.5,
}: {
  medianMs: number;
  allowedMs: number;
  retryCeilingMultiplier?: number;
}): PerfGateEvaluation => {
  const retryCeilingMs = allowedMs * retryCeilingMultiplier;
  if (medianMs <= allowedMs) {
    return { status: "pass", retryCeilingMs };
  }
  if (medianMs <= retryCeilingMs) {
    return { status: "retryable", retryCeilingMs };
  }
  return { status: "fail", retryCeilingMs };
};
