const db = require("./db");
const {
  createTimeDoctorApiClient,
  loadTimeDoctorCatalog,
  loadTimeDoctorReport,
} = require("./timeDoctorApi");
const { createTimeDoctorCredentialCrypto } = require("./timeDoctorCredentialCrypto");

class TimeDoctorConnectionError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = "TimeDoctorConnectionError";
    this.code = code;
    this.status = status;
  }
}

const requirePrincipal = (username) => {
  const principal = typeof username === "string" ? username.trim() : "";
  if (!principal) {
    throw new TimeDoctorConnectionError(
      "integration_requires_auth",
      "Персональное подключение Time Doctor доступно только при включённой авторизации.",
      503,
    );
  }
  return principal;
};

const validateConnectInput = ({ token, accountLabel } = {}) => {
  const normalizedToken = typeof token === "string" ? token.trim() : "";
  if (!normalizedToken || normalizedToken.length > 16_384) {
    throw new TimeDoctorConnectionError("invalid_token", "Укажите корректный Time Doctor API-токен.", 400);
  }
  const normalizedLabel = typeof accountLabel === "string" && accountLabel.trim()
    ? accountLabel.trim()
    : null;
  if (normalizedLabel && normalizedLabel.length > 128) {
    throw new TimeDoctorConnectionError("invalid_account_label", "Название подключения слишком длинное.", 400);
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

const createTimeDoctorConnectionService = ({
  store = {
    get: db.getTimeDoctorConnection,
    upsert: db.upsertTimeDoctorConnection,
    delete: db.deleteTimeDoctorConnection,
    markReconnectRequired: db.markTimeDoctorConnectionReconnectRequired,
  },
  createCredentialCrypto = () => createTimeDoctorCredentialCrypto({
    encodedKey: process.env.TIME_DOCTOR_CREDENTIALS_KEY_BASE64,
  }),
  createApiClient = createTimeDoctorApiClient,
  loadCatalog = loadTimeDoctorCatalog,
  loadReport = loadTimeDoctorReport,
  now = () => new Date(),
} = {}) => {
  const readConnection = (username) => {
    const principal = requirePrincipal(username);
    return { principal, connection: store.get(principal) };
  };

  const withConnection = async (username, operation) => {
    const { principal, connection } = readConnection(username);
    if (!connection) {
      throw new TimeDoctorConnectionError(
        "not_connected",
        "Подключите Time Doctor API-токен.",
        409,
      );
    }
    if (connection.reconnectRequired) {
      throw new TimeDoctorConnectionError(
        "reconnect_required",
        "Time Doctor отклонил сохранённый доступ. Подключите токен заново.",
        409,
      );
    }

    try {
      const token = createCredentialCrypto().decrypt(connection.envelope);
      return await operation({ api: createApiClient({ token }) });
    } catch (error) {
      if (error?.status === 401 || error?.status === 403) {
        store.markReconnectRequired(principal);
      }
      throw error;
    }
  };

  return {
    async getStatus(username) {
      const { connection } = readConnection(username);
      return toStatus(connection);
    },

    async connect(username, input) {
      const principal = requirePrincipal(username);
      const { token, accountLabel } = validateConnectInput(input);
      const api = createApiClient({ token });
      const catalog = await loadCatalog({ api });
      if (!Array.isArray(catalog?.companies) || catalog.companies.length === 0) {
        throw new TimeDoctorConnectionError(
          "no_accessible_companies",
          "Time Doctor не вернул доступных компаний. Проверьте Premium/Open API и права пользователя.",
          403,
        );
      }
      const verifiedAt = now().toISOString();
      const connection = store.upsert(principal, {
        envelope: createCredentialCrypto().encrypt(token),
        authType: "legacy_jwt",
        accountLabel,
        verifiedAt,
      });
      return toStatus(connection);
    },

    async disconnect(username) {
      const principal = requirePrincipal(username);
      store.delete(principal);
      return { status: "disconnected" };
    },

    async loadCatalog(username) {
      return withConnection(username, ({ api }) => loadCatalog({ api }));
    },

    async loadReport(username, input) {
      return withConnection(username, async ({ api }) => {
        const catalog = await loadCatalog({ api });
        return loadReport({ api, catalog, ...(input || {}) });
      });
    },
  };
};

module.exports = {
  TimeDoctorConnectionError,
  createTimeDoctorConnectionService,
};
