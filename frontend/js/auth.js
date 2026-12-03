/**
 * Cognito authentication & in-memory session manager.
 * Tokens are stored ONLY in memory (never in localStorage).
 */
import { CONFIG, isAwsConfigured } from "./config.js";

let _session = {
  idToken: null,
  accessToken: null,
  refreshToken: null,
  user: null,
};

function _cognitoEndpoint() {
  return `https://cognito-idp.${CONFIG.AWS_REGION}.amazonaws.com/`;
}

async function _cognitoCall(target, payload) {
  if (!isAwsConfigured()) {
    throw new Error(
      "AWS Cognito & API Gateway are not configured yet in frontend/js/config.js."
    );
  }

  const response = await fetch(_cognitoEndpoint(), {
    method: "POST",
    headers: {
      "Content-Type": "application/x-amz-json-1.1",
      "X-Amz-Target": `AWSCognitoIdentityProviderService.${target}`,
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || data.__type || "Cognito request failed.");
  }
  return data;
}

export function getSession() {
  return _session;
}

export function isAuthenticated() {
  return Boolean(_session.idToken && _session.user);
}

export function getIdToken() {
  return _session.idToken;
}

export function setCurrentUser(user) {
  _session.user = user;
}

export function clearSession() {
  _session = {
    idToken: null,
    accessToken: null,
    refreshToken: null,
    user: null,
  };
}

export async function registerUser({ fullName, email, password, role }) {
  const safeRole = role === "TEACHER" ? "TEACHER" : "STUDENT";
  return _cognitoCall("SignUp", {
    ClientId: CONFIG.COGNITO_APP_CLIENT_ID,
    Username: email.trim().toLowerCase(),
    Password: password,
    UserAttributes: [
      { Name: "email", Value: email.trim().toLowerCase() },
      { Name: "name", Value: fullName.trim() },
      { Name: "custom:requestedRole", Value: safeRole },
    ],
  });
}

export async function confirmRegistration({ email, code }) {
  return _cognitoCall("ConfirmSignUp", {
    ClientId: CONFIG.COGNITO_APP_CLIENT_ID,
    Username: email.trim().toLowerCase(),
    ConfirmationCode: code.trim(),
  });
}

export async function resendConfirmationCode(email) {
  return _cognitoCall("ResendConfirmationCode", {
    ClientId: CONFIG.COGNITO_APP_CLIENT_ID,
    Username: email.trim().toLowerCase(),
  });
}

export async function loginUser({ email, password }, fetchProfileFn) {
  const authResp = await _cognitoCall("InitiateAuth", {
    AuthFlow: "USER_PASSWORD_AUTH",
    ClientId: CONFIG.COGNITO_APP_CLIENT_ID,
    AuthParameters: {
      USERNAME: email.trim().toLowerCase(),
      PASSWORD: password,
    },
  });

  const result = authResp.AuthenticationResult;
  if (!result || !result.IdToken) {
    throw new Error("Authentication challenge required or token missing.");
  }

  _session.idToken = result.IdToken;
  _session.accessToken = result.AccessToken || null;
  _session.refreshToken = result.RefreshToken || null;

  try {
    const profile = await fetchProfileFn();
    _session.user = profile;
    return profile;
  } catch (err) {
    clearSession();
    throw err;
  }
}

export async function forgotPassword(email) {
  return _cognitoCall("ForgotPassword", {
    ClientId: CONFIG.COGNITO_APP_CLIENT_ID,
    Username: email.trim().toLowerCase(),
  });
}

export async function resetPassword({ email, code, newPassword }) {
  return _cognitoCall("ConfirmForgotPassword", {
    ClientId: CONFIG.COGNITO_APP_CLIENT_ID,
    Username: email.trim().toLowerCase(),
    ConfirmationCode: code.trim(),
    Password: newPassword,
  });
}

export async function logoutUser() {
  const accessToken = _session.accessToken;
  clearSession();
  if (accessToken && isAwsConfigured()) {
    try {
      await _cognitoCall("GlobalSignOut", { AccessToken: accessToken });
    } catch {
      // Local in-memory session is already cleared.
    }
  }
}
