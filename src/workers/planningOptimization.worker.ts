import {
  processPlanningOptimizationWorkerRequest,
  type PlanningOptimizationWorkerRequest,
  type PlanningOptimizationWorkerResponse,
} from "@/lib/planning-optimization/workerProtocol";

type PlanningWorkerScope = {
  onmessage: ((event: MessageEvent<PlanningOptimizationWorkerRequest>) => void) | null;
  postMessage: (message: PlanningOptimizationWorkerResponse) => void;
};

const workerScope = self as unknown as PlanningWorkerScope;

workerScope.onmessage = (event: MessageEvent<PlanningOptimizationWorkerRequest>) => {
  const response = processPlanningOptimizationWorkerRequest(
    event.data,
    progress => workerScope.postMessage(progress)
  );
  workerScope.postMessage(response);
};
