import {
  processPlannedResourceLoadWorkerRequest,
  type PlannedResourceLoadWorkerRequest,
  type PlannedResourceLoadWorkerResponse,
} from "@/lib/schedule/plannedResourceLoadWorker";

type PlannedResourceLoadWorkerScope = {
  onmessage: ((event: MessageEvent<PlannedResourceLoadWorkerRequest>) => void) | null;
  postMessage: (message: PlannedResourceLoadWorkerResponse) => void;
};

const workerScope = self as unknown as PlannedResourceLoadWorkerScope;

workerScope.onmessage = (event: MessageEvent<PlannedResourceLoadWorkerRequest>) => {
  const response = processPlannedResourceLoadWorkerRequest(event.data);
  workerScope.postMessage(response);
};
