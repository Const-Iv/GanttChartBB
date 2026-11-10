#!/usr/bin/env node

export const STORAGE_MINIMUM_FREE_BYTES = 10_000_000_000;
export const STORAGE_POLICY_BINARY = "/usr/local/sbin/bb-storage-policy";

export const applyAutomaticRetention = ({ plan, apply }) => {
  const failures = plan.protectedSet.filter((entry) => ["unmanaged_or_manifest_drift", "unresolved_failure", "active_operation"].includes(entry.reason));
  if (failures.length) throw new Error("Release retention requires attention: " + failures.map((entry) => entry.releaseId).join(", "));
  return plan.deleteSet.length ? apply() : { status: "unchanged", deletedReleaseIds: [] };
};

export const storagePreflightCommand = (app = "gantt") => {
  if (!/^[a-z][a-z0-9_-]*$/.test(app)) throw new Error("Invalid storage profile");
  return `sudo -n ${STORAGE_POLICY_BINARY} preflight --app ${app} --backup`;
};

export const runStoragePolicyBeforeDeploy = (runtime) => runtime.runRemote({
  remoteCommand: storagePreflightCommand(),
  mutating: true,
});

export const runStoragePolicyAfterDeploy = (runtime) => {
  let result;
  try {
    result = runtime.runRemote({
      remoteCommand: `sudo -n ${STORAGE_POLICY_BINARY} post-deploy --app gantt`,
      mutating: true,
      allowFailure: true,
    });
  } catch {
    result = { status: 1 };
  }
  if (result.status !== undefined && result.status !== 0) {
    runtime.logger("[storage-policy] Обновление проверено; обслуживание завершилось с ошибкой. Проверьте журнал bb-storage-policy. Откат рабочего приложения не выполняется.");
  }
  return { status: result.status ?? 0 };
};
