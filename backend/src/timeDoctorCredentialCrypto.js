const { createCipheriv, createDecipheriv, randomBytes } = require("node:crypto");

const ALGORITHM = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const ENVELOPE_VERSION = 1;
const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

class TimeDoctorCredentialError extends Error {
  constructor(code, message, status = 503) {
    super(message);
    this.name = "TimeDoctorCredentialError";
    this.code = code;
    this.status = status;
  }
}

const integrationNotConfigured = () => new TimeDoctorCredentialError(
  "integration_not_configured",
  "Персональное подключение Time Doctor не настроено на сервере.",
  503,
);

const credentialUnavailable = () => new TimeDoctorCredentialError(
  "credential_unavailable",
  "Сохранённое подключение Time Doctor недоступно. Подключите его заново.",
  503,
);

const decodeBase64 = (value, expectedBytes) => {
  if (typeof value !== "string" || value.length === 0 || !BASE64_PATTERN.test(value)) {
    return null;
  }
  const decoded = Buffer.from(value, "base64");
  if (decoded.length !== expectedBytes || decoded.toString("base64") !== value) {
    return null;
  }
  return decoded;
};

const decodeEnvelope = (envelope) => {
  if (!envelope || typeof envelope !== "object" || envelope.version !== ENVELOPE_VERSION) {
    throw credentialUnavailable();
  }
  const iv = decodeBase64(envelope.iv, IV_BYTES);
  const tag = decodeBase64(envelope.tag, TAG_BYTES);
  const ciphertext = typeof envelope.ciphertext === "string" && BASE64_PATTERN.test(envelope.ciphertext)
    ? Buffer.from(envelope.ciphertext, "base64")
    : null;
  if (!iv || !tag || !ciphertext || ciphertext.length === 0 || ciphertext.toString("base64") !== envelope.ciphertext) {
    throw credentialUnavailable();
  }
  return { iv, tag, ciphertext };
};

const createTimeDoctorCredentialCrypto = ({ encodedKey } = {}) => {
  const key = decodeBase64(encodedKey, KEY_BYTES);
  if (!key) throw integrationNotConfigured();

  return {
    encrypt(token) {
      if (typeof token !== "string" || token.trim().length === 0) {
        throw new TimeDoctorCredentialError("invalid_token", "Укажите Time Doctor API-токен.", 400);
      }
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
      const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
      return {
        version: ENVELOPE_VERSION,
        iv: iv.toString("base64"),
        ciphertext: ciphertext.toString("base64"),
        tag: cipher.getAuthTag().toString("base64"),
      };
    },

    decrypt(envelope) {
      try {
        const { iv, tag, ciphertext } = decodeEnvelope(envelope);
        const decipher = createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_BYTES });
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
      } catch {
        throw credentialUnavailable();
      }
    },
  };
};

module.exports = {
  TimeDoctorCredentialError,
  createTimeDoctorCredentialCrypto,
};
