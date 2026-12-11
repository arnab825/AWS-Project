/**
 * Frontend runtime configuration.
 * Developer 2 updates these values after AWS SAM deployment (Phase 7).
 * Never place AWS IAM credentials or secrets in this file.
 */
async function loadEnv() {
  try {
    const res = await fetch(new URL("../.env", import.meta.url));
    if (!res.ok) return {};
    const text = await res.text();
    const env = {};
    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      const val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
      env[key] = val;
    }
    return env;
  } catch {
    return {};
  }
}

const env = await loadEnv();

export const CONFIG = {
  APP_NAME: "ExamPulse",
  AWS_REGION: env.AWS_REGION || "ap-south-1",
  COGNITO_APP_CLIENT_ID: env.COGNITO_APP_CLIENT_ID || "",
  API_BASE_URL: env.API_BASE_URL || "",
};

export function isAwsConfigured() {
  return Boolean(CONFIG.COGNITO_APP_CLIENT_ID && CONFIG.API_BASE_URL);
}
