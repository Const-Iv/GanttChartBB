import {
  processProjectCalculationRequest,
  type ProjectCalculationRequest,
  type ProjectCalculationWorkerResponse,
} from "@/lib/calculation/projectCalculation";

type ProjectCalculationWorkerScope = {
  onmessage: ((event: MessageEvent<ProjectCalculationRequest>) => void) | null;
  postMessage: (message: ProjectCalculationWorkerResponse) => void;
};

const workerScope = self as unknown as ProjectCalculationWorkerScope;

workerScope.onmessage = (event: MessageEvent<ProjectCalculationRequest>) => {
  workerScope.postMessage(processProjectCalculationRequest(event.data));
};
