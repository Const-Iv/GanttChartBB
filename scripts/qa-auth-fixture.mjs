export const QA_AUTH_USERNAME = "qa-owner";
export const QA_AUTH_PASSWORD = "qa-auth-password";

const QA_AUTH_PASSWORD_HASH =
  "scrypt:16384:8:1:32:CQkJCQkJCQkJCQkJCQkJCQ:iRF8k4MnLUQ1CTyDiLmfPcxUG4PyS-xK0r1_OYQmNxY";
const QA_AUTH_SESSION_SECRET = "qa-only-session-secret-never-used-in-production";

export const buildLocalQaAuthEnv = (frontendBaseUrl) => ({
  AUTH_ENABLED: "1",
  AUTH_USERS_JSON: JSON.stringify([
    { username: QA_AUTH_USERNAME, passwordHash: QA_AUTH_PASSWORD_HASH, access: { kind: "full" } },
  ]),
  AUTH_SESSION_SECRET: QA_AUTH_SESSION_SECRET,
  FRONTEND_ORIGIN: new URL(frontendBaseUrl).origin,
  QA_AUTH_USERNAME,
  QA_AUTH_PASSWORD,
});
