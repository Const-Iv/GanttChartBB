"use strict";

const { buildSemanticHash } = require("./stableHash");
const { periodPlanningStateIdentity } = require("./periodPlanningStateIdentity");
const { verifyPeriodPlan } = require("./periodPlanVerification");
const { PERIOD_VALIDATOR_VERSION } = require("./periodPlanValidation");
const { WORK_LEDGER_VERSION, stableValue } = require("./periodWorkLedger");
const { COST_MODEL_VERSION } = require("./periodCosts");
const { FORECAST_MODEL_VERSION } = require("./periodForecast");
const { PLANNED_ASSIGNMENT_ALLOCATION_VERSION } = require("./plannedAssignmentAllocation");

const PERIOD_CERTIFICATE_VERSION = "period-certificate-v1";
const modelVersions = Object.freeze({ validator: PERIOD_VALIDATOR_VERSION, ledger: WORK_LEDGER_VERSION,
  costs: COST_MODEL_VERSION, forecast: FORECAST_MODEL_VERSION, allocation: PLANNED_ASSIGNMENT_ALLOCATION_VERSION });
const snapshotIdentity = (snapshot) => {
  const identity = periodPlanningStateIdentity(snapshot);
  // Persisted tasks use an explicit daily profile as the sole hours source. The
  // database drops redundant segment loadHours; dates and segment IDs still bind.
  identity.tasksData = identity.tasksData.map((task) => Object.keys(task.plannedDailyHours).length === 0 ? task : ({
    ...task, segments: task.segments.map((segment) => ({ ...segment, loadHours: null })),
  }));
  return stableValue({ ...identity,
    administrativeWorkloadNorms: snapshot.administrativeWorkloadNorms || [],
    administrativeWorkloadFacts: snapshot.administrativeWorkloadFacts || [],
  });
};
const snapshotHash = (snapshot) => buildSemanticHash(snapshotIdentity(snapshot));

const createPeriodPlanCertificate = ({ source, candidate, request, activeBlockLimitPerResource, projectRevision }) => {
  const validation = verifyPeriodPlan({ source, candidate, request, activeBlockLimitPerResource });
  const evidence = { version: PERIOD_CERTIFICATE_VERSION, modelVersions, projectRevision,
    sourceHash: snapshotHash(source), candidateHash: snapshotHash(candidate), requestHash: buildSemanticHash(request),
    activeBlockLimitPerResource, validation };
  return { ...evidence, hash: buildSemanticHash(evidence) };
};

const certificateError = (code, message, violations = []) => {
  const error = new Error(message);
  error.code = code;
  error.violations = violations;
  return error;
};

const assertPeriodPlanCertificate = (input) => {
  const supplied = input.certificate;
  if (!supplied || supplied.version !== PERIOD_CERTIFICATE_VERSION || !input.request) {
    throw certificateError("PERIOD_REPLAN_CERTIFICATE_REQUIRED", "Period plan requires a current validation certificate. Recalculate the plan.");
  }
  if (!Number.isInteger(input.projectRevision) || input.projectRevision < 0 || supplied.projectRevision !== input.projectRevision) {
    throw certificateError("PERIOD_REPLAN_STALE", "Period planning source is stale. Recalculate the plan.");
  }
  const fresh = createPeriodPlanCertificate(input);
  if (!fresh.validation.valid) {
    throw certificateError("PERIOD_REPLAN_INVALID_CANDIDATE", "Period plan failed independent validation.", fresh.validation.violations);
  }
  if (fresh.hash !== supplied.hash || buildSemanticHash(supplied) !== buildSemanticHash(fresh)) {
    throw certificateError("PERIOD_REPLAN_CERTIFICATE_MISMATCH", "Period plan certificate does not match the current source, result or model.",
      Object.keys(fresh).filter((field) => buildSemanticHash(fresh[field]) !== buildSemanticHash(supplied[field] ?? null))
        .map((field) => ({ code: "certificate_field_mismatch", taskId: null, field })));
  }
  return fresh;
};

module.exports = { PERIOD_CERTIFICATE_VERSION, createPeriodPlanCertificate, assertPeriodPlanCertificate, snapshotHash, snapshotIdentity };
