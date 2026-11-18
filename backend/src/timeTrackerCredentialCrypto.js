const { hkdfSync } = require("node:crypto");
const { createTimeDoctorCredentialCrypto } = require("./timeDoctorCredentialCrypto");

class TimeTrackerCredentialError extends Error {
  constructor(code, message, status = 503) {
    super(message);
    this.name = "TimeTrackerCredentialError";
    this.code = code;
    this.status = status;
  }
}

const messages = {
  integration_not_configured: "Персональное подключение Time Tracker не настроено на сервере.",
  credential_unavailable: "Сохранённое подключение Time Tracker недоступно. Подключите его заново.",
  invalid_token: "Укажите корректный ключ Time Tracker API.",
};

const createTimeTrackerCredentialCrypto = ({ encodedKey = process.env.TIME_DOCTOR_CREDENTIALS_KEY_BASE64 } = {}) => {
  // Validate canonical master encoding before deriving a provider-specific key.
  if (typeof encodedKey !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(encodedKey)) {
    throw new TimeTrackerCredentialError("integration_not_configured", messages.integration_not_configured);
  }
  const master = Buffer.from(encodedKey, "base64");
  if (master.length !== 32 || master.toString("base64") !== encodedKey) {
    throw new TimeTrackerCredentialError("integration_not_configured", messages.integration_not_configured);
  }
  const key = Buffer.from(hkdfSync("sha256", master, Buffer.alloc(0), "gantt-bb/time-tracker/credentials/v1", 32));
  const crypto = createTimeDoctorCredentialCrypto({ encodedKey: key.toString("base64") });
  const translate = (operation) => (value) => {
    try {
      return crypto[operation](value);
    } catch (error) {
      const code = Object.hasOwn(messages, error?.code) ? error.code : "credential_unavailable";
      throw new TimeTrackerCredentialError(code, messages[code], code === "invalid_token" ? 400 : 503);
    }
  };
  return { encrypt: translate("encrypt"), decrypt: translate("decrypt") };
};

module.exports = { TimeTrackerCredentialError, createTimeTrackerCredentialCrypto };
