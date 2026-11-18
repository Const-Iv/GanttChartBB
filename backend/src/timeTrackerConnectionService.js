const db = require("./db");
const {
  createTimeTrackerApiClient,
  loadTimeTrackerCatalog,
  loadTimeTrackerReport,
} = require("./timeTrackerApi");
const { createTimeTrackerCredentialCrypto } = require("./timeTrackerCredentialCrypto");

class TimeTrackerConnectionError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = "TimeTrackerConnectionError";
    this.code = code;
    this.status = status;
  }
}

const requirePrincipal = (username) => {
  const principal = typeof username === "string" ? username.trim() : "";
  if (!principal) {
    throw new TimeTrackerConnectionError(
      "integration_requires_auth",
      "Персональное подключение Time Tracker доступно только при включённой авторизации.",
      503,
    );
  }
  return principal;
};

const validateConnectInput = (input) => {
  const { token, accountLabel } = input || {};
  const normalizedToken = typeof token === "string" ? token.trim() : "";
  if (!normalizedToken || normalizedToken.length > 4096 || /[\x00-\x1f\x7f]/.test(normalizedToken)) {
    throw new TimeTrackerConnectionError("invalid_token", "Укажите корректный Time Tracker API-ключ.", 400);
  }
  const normalizedLabel = typeof accountLabel === "string" && accountLabel.trim()
    ? accountLabel.trim()
    : null;
  if (normalizedLabel && normalizedLabel.length > 128) {
    throw new TimeTrackerConnectionError("invalid_account_label", "Название подключения слишком длинное.", 400);
  }
  if (normalizedLabel && /[\p{Cc}\p{Cf}]/u.test(normalizedLabel)) {
    throw new TimeTrackerConnectionError("invalid_account_label", "Укажите название подключения без управляющих символов.", 400);
  }
  return { token: normalizedToken, accountLabel: normalizedLabel };
};

const toStatus = (connection) => {
  if (!connection) return { status: "disconnected" };
  return {
    status: connection.reconnectRequired ? "reconnect_required" : "connected",
    authType: connection.authType,
    accountLabel: connection.accountLabel,
    lastVerifiedAt: connection.lastVerifiedAt,
  };
};

const createTimeTrackerConnectionService = ({
  store = {
    get: db.getTimeTrackerConnection,
    upsert: db.upsertTimeTrackerConnection,
    delete: db.deleteTimeTrackerConnection,
    markReconnectRequired: db.markTimeTrackerConnectionReconnectRequired,
  },
  createCredentialCrypto = () => createTimeTrackerCredentialCrypto({
    encodedKey: process.env.TIME_DOCTOR_CREDENTIALS_KEY_BASE64,
  }),
  createApiClient = createTimeTrackerApiClient,
  loadCatalog = loadTimeTrackerCatalog,
  loadReport = loadTimeTrackerReport,
  now = () => new Date(),
} = {}) => {
  const pendingMutations = new Map();
  const mutateConnection = (principal, operation) => {
    const key = principal.toLowerCase();
    const result = (pendingMutations.get(key) || Promise.resolve()).then(operation);
    const clear = () => {
      if (pendingMutations.get(key) === tail) pendingMutations.delete(key);
    };
    const tail = result.then(clear, clear);
    pendingMutations.set(key, tail);
    return result;
  };

  const readConnection = (username) => {
    const principal = requirePrincipal(username);
    return { principal, connection: store.get(principal) };
  };

  const withConnection = async (username, operation) => {
    const { principal, connection } = readConnection(username);
    if (!connection) {
      throw new TimeTrackerConnectionError(
        "not_connected",
        "Подключите Time Tracker API-ключ.",
        409,
      );
    }
    if (connection.reconnectRequired) {
      throw new TimeTrackerConnectionError(
        "reconnect_required",
        "Time Tracker отклонил сохранённый доступ. Подключите ключ заново.",
        409,
      );
    }

    const envelope = connection.envelope;
    try {
      const token = createCredentialCrypto().decrypt(envelope);
      return await operation({ api: createApiClient({ token }) });
    } catch (error) {
      if (error?.status === 401 || error?.status === 403) {
        store.markReconnectRequired(principal, envelope);
      }
      throw error;
    }
  };

  return {
    async getStatus(username) {
      const principal = requirePrincipal(username);
      await pendingMutations.get(principal.toLowerCase());
      return toStatus(store.get(principal));
    },

    async connect(username, input) {
      const principal = requirePrincipal(username);
      const { token, accountLabel } = validateConnectInput(input);
      return mutateConnection(principal, async () => {
        const credentialCrypto = createCredentialCrypto();
        const api = createApiClient({ token });
        const catalog = await loadCatalog({ api });
        if (!catalog?.company?.id) {
          throw new TimeTrackerConnectionError(
            "no_accessible_company",
            "Time Tracker не вернул доступную компанию. Проверьте ключ и права пользователя.",
            403,
          );
        }
        const verifiedAt = now().toISOString();
        const connection = store.upsert(principal, {
          envelope: credentialCrypto.encrypt(token),
          authType: "api_key",
          accountLabel,
          verifiedAt,
        });
        return toStatus(connection);
      });
    },

    async disconnect(username) {
      const principal = requirePrincipal(username);
      return mutateConnection(principal, () => {
        store.delete(principal);
        return { status: "disconnected" };
      });
    },

    async loadCatalog(username) {
      return withConnection(username, async ({ api }) => {
        const catalog = await loadCatalog({ api });
        return {
          source: "time-tracker",
          company: { id: catalog.company.id, name: catalog.company.name, timezone: catalog.company.timezone },
          projects: catalog.projects.map(({ id, companyId, name, archived }) => ({ id, companyId, name, archived })),
        };
      });
    },

    async loadReport(username, input) {
      return withConnection(username, async ({ api }) => {
        const catalog = await loadCatalog({ api });
        return loadReport({ api, catalog, projectId: input?.projectId, from: input?.from, to: input?.to });
      });
    },
  };
};

module.exports = {
  TimeTrackerConnectionError,
  createTimeTrackerConnectionService,
};
