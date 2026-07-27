export const DISABLED_UNVERIFIED = "disabled_unverified";
export const ACTIVE_VERIFIED = "active_verified";

export const buildActivationPreview = ({ action, plistPath, scriptPath, canaryUrl }) => ({
  version: 1,
  action,
  capability: "time_doctor_companion",
  currentDefaultStatus: DISABLED_UNVERIFIED,
  mutations: action === "activate"
    ? [`register:${plistPath}`, `execute:${scriptPath}`]
    : [`unregister:${plistPath}`],
  canary: action === "activate" ? canaryUrl : "launchctl:not_loaded",
  authoritativeReadBack: `launchctl:${plistPath}`,
  rollback: action === "activate" ? "restore_previous_plist_or_remove_new_registration" : "preserve_disabled_plist",
  primaryDeployAffected: false,
  ownerConfirmationRequired: true,
});

const failureMessage = (error) => error instanceof Error ? error.message : String(error);

export const createActivationTransaction = ({
  apply,
  deactivate,
  canary,
  readBack,
  readState,
  writeState,
  now = () => new Date().toISOString(),
}) => {
  const activate = async () => {
    const previousState = await readState();
    await writeState({
      version: 1,
      capability: "time_doctor_companion",
      status: DISABLED_UNVERIFIED,
      phase: "activating",
      updatedAt: now(),
      previousStatus: previousState?.status ?? DISABLED_UNVERIFIED,
    });
    let rollback = null;
    try {
      const applied = await apply();
      rollback = applied?.rollback ?? null;
      const canaryEvidence = await canary();
      if (canaryEvidence?.status !== "passed") throw new Error("Time Doctor capability canary failed.");
      const readBackEvidence = await readBack();
      if (readBackEvidence?.status !== "passed") throw new Error("Time Doctor LaunchAgent read-back failed.");
      const state = {
        version: 1,
        capability: "time_doctor_companion",
        status: ACTIVE_VERIFIED,
        phase: "active",
        updatedAt: now(),
        canary: canaryEvidence,
        readBack: readBackEvidence,
      };
      await writeState(state);
      return state;
    } catch (error) {
      try {
        if (rollback) await rollback();
        else await deactivate();
      } catch {
        // The original failure remains primary; state still records fail-closed status.
      }
      await writeState({
        version: 1,
        capability: "time_doctor_companion",
        status: DISABLED_UNVERIFIED,
        phase: "rollback",
        updatedAt: now(),
        failure: failureMessage(error),
      });
      throw error;
    }
  };

  const disable = async () => {
    await deactivate();
    const readBackEvidence = await readBack();
    if (readBackEvidence?.loaded === true) throw new Error("Time Doctor companion remains loaded after disable.");
    const state = {
      version: 1,
      capability: "time_doctor_companion",
      status: DISABLED_UNVERIFIED,
      phase: "disabled",
      updatedAt: now(),
      readBack: readBackEvidence,
    };
    await writeState(state);
    return state;
  };

  const status = async () => {
    const stored = await readState();
    if (stored?.status !== ACTIVE_VERIFIED) {
      return { status: DISABLED_UNVERIFIED, storedStatus: stored?.status ?? null, verified: false };
    }
    const [canaryEvidence, readBackEvidence] = await Promise.all([canary(), readBack()]);
    const verified = canaryEvidence?.status === "passed" && readBackEvidence?.status === "passed";
    return {
      status: verified ? ACTIVE_VERIFIED : DISABLED_UNVERIFIED,
      storedStatus: stored.status,
      verified,
      canary: canaryEvidence,
      readBack: readBackEvidence,
    };
  };

  return { activate, disable, status };
};

