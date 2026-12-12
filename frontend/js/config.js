/**
 * Frontend runtime configuration.
 * Developer 2 updates these values after AWS SAM deployment (Phase 7).
 * Never place AWS IAM credentials or secrets in this file.
 */
export const CONFIG = {
  APP_NAME: "ExamPulse",
  AWS_REGION: "ap-south-1",
  COGNITO_APP_CLIENT_ID: "4ahhj0c570ab0kf2glfcqltad9",
  API_BASE_URL: "https://iv1wn4kr0c.execute-api.ap-south-1.amazonaws.com/dev",
};

export function isAwsConfigured() {
  return Boolean(CONFIG.COGNITO_APP_CLIENT_ID && CONFIG.API_BASE_URL);
}
