import sharedCertificate from "../../../backend/src/lib/periodPlanCertificate";
import type { ProjectSnapshot } from "@/lib/types";
import type { PeriodPlanningRequest } from "./types";
import type { PeriodPlanValidation } from "./validatePeriodPlan";

export interface PeriodPlanCertificate {
  version: string;
  modelVersions: { validator: string; ledger: string; costs: string; forecast: string; allocation: string };
  projectRevision: number;
  sourceHash: string;
  candidateHash: string;
  requestHash: string;
  activeBlockLimitPerResource: number;
  validation: PeriodPlanValidation;
  hash: string;
}

type CertificateInput = { source: ProjectSnapshot; candidate: ProjectSnapshot; request: PeriodPlanningRequest;
  activeBlockLimitPerResource: number; projectRevision: number };
const certificates = sharedCertificate as unknown as {
  createPeriodPlanCertificate: (input: CertificateInput) => PeriodPlanCertificate;
  snapshotHash: (snapshot: ProjectSnapshot) => string;
};
export const createPeriodPlanCertificate = certificates.createPeriodPlanCertificate;
export const getPeriodPlanSnapshotHash = certificates.snapshotHash;
