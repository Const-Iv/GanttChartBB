const CHECKS = [
  { id: "backend.health", capability: "backend", location: "backend health" },
  { id: "backend.auth.root", capability: "backend", location: "/api/auth/session" },
  { id: "backend.auth.gant", capability: "backend", location: "/gant/api/auth/session" },
  { id: "frontend.health", capability: "frontend", location: "frontend health" },
];

export const resolveOwnedCapabilities = ({ fromStep, toStep }) => {
  const owned = [];
  if (fromStep <= 1 && toStep >= 1) owned.push("backend");
  if (fromStep <= 2 && toStep >= 2) owned.push("frontend");
  return owned;
};

const toIssue = (check, result) => ({
  id: check.id,
  capability: check.capability,
  severity: "critical",
  location: check.location,
  fingerprint: `${check.id}:exit-${result.exitCode}`,
});

export const captureScopedHealthSnapshot = (runtime) => {
  const checks = CHECKS.map((check) => {
    let result;
    if (check.id === "backend.health") {
      result = runtime.runRemote({
        remoteCommand: `curl -fsS '${runtime.config.backendHealthUrl}'`,
        mutating: false,
        allowFailure: true,
      });
    } else if (check.id.startsWith("backend.auth.")) {
      const suffix = check.id === "backend.auth.root" ? "/api/auth/session" : "/gant/api/auth/session";
      const url = new URL(suffix, runtime.config.backendHealthUrl).toString();
      result = runtime.runRemote({
        remoteCommand: `test "$(curl -sS -o /dev/null -w '%{http_code}' '${url}')" = "401"`,
        mutating: false,
        allowFailure: true,
      });
    } else {
      result = runtime.runLocal({
        command: "curl",
        commandArgs: ["-fsSIL", "--max-time", "20", runtime.config.frontendHealthUrl],
        mutating: false,
        allowFailure: true,
      });
    }
    return {
      ...check,
      status: result.status === 0 ? "healthy" : "critical",
      exitCode: result.status,
    };
  });
  return {
    version: 1,
    capturedAt: new Date().toISOString(),
    checks,
    criticalIssues: checks.filter((check) => check.status === "critical").map((check) => toIssue(check, check)),
  };
};

const issueKey = (issue) => `${issue.id}\u0000${issue.fingerprint}`;

export const evaluateScopedHealthDelta = ({ baseline, after, ownedCapabilities }) => {
  const owned = new Set(ownedCapabilities);
  const baselineByKey = new Map(baseline.criticalIssues.map((issue) => [issueKey(issue), issue]));
  const afterByKey = new Map(after.criticalIssues.map((issue) => [issueKey(issue), issue]));
  const unresolvedOwned = baseline.criticalIssues.filter((issue) => owned.has(issue.capability) && afterByKey.has(issueKey(issue)));
  const newCritical = after.criticalIssues.filter((issue) => !baselineByKey.has(issueKey(issue)));
  const changedOutsideScope = after.criticalIssues.filter((issue) =>
    !owned.has(issue.capability)
    && baseline.criticalIssues.some((prior) => prior.id === issue.id && prior.fingerprint !== issue.fingerprint));
  const residualGaps = after.criticalIssues.filter((issue) => !owned.has(issue.capability) && baselineByKey.has(issueKey(issue)));
  const resolvedOwned = baseline.criticalIssues.filter((issue) => owned.has(issue.capability) && !afterByKey.has(issueKey(issue)));
  const status = unresolvedOwned.length === 0 && newCritical.length === 0 && changedOutsideScope.length === 0
    ? "passed"
    : "failed";
  return {
    version: 1,
    status,
    ownedCapabilities: [...owned].sort(),
    resolvedOwned,
    unresolvedOwned,
    newCritical,
    changedOutsideScope,
    residualGaps,
  };
};

export const assertScopedHealthDelta = (delta) => {
  if (delta.status === "passed") return delta;
  const details = [
    ...delta.unresolvedOwned.map((issue) => `owned issue remains: ${issue.id}`),
    ...delta.newCritical.map((issue) => `new critical issue: ${issue.id}`),
    ...delta.changedOutsideScope.map((issue) => `outside-scope issue changed: ${issue.id}`),
  ];
  throw new Error(`Scoped health delta failed: ${details.join("; ")}`);
};
