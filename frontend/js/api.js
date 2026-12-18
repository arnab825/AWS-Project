/**
 * Fetch API client for backend REST endpoints.
 */
import { clearSession, getIdToken } from "./auth.js";
import { CONFIG } from "./config.js";

export async function apiRequest(method, path, body = null) {
  if (!CONFIG.API_BASE_URL) {
    throw new Error("API_BASE_URL is not configured in frontend/js/config.js.");
  }

  const headers = {
    "Content-Type": "application/json",
  };

  const token = getIdToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const options = {
    method,
    headers,
  };
  if (body !== null) {
    options.body = JSON.stringify(body);
  }

  const baseUrl = CONFIG.API_BASE_URL.replace(/\/+$/, "");
  const response = await fetch(`${baseUrl}${path}`, options);
  const payload = await response.json().catch(() => null);

  if (response.status === 401) {
    clearSession();
  }

  if (!response.ok || (payload && payload.success === false)) {
    const message =
      payload?.error?.message ||
      payload?.message ||
      `Request failed with status ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    err.code = payload?.error?.code || "API_ERROR";
    throw err;
  }

  return payload?.data ?? payload;
}

export function fetchMyProfile() {
  return apiRequest("GET", "/users/me");
}

export function updateMyProfile(updates) {
  return apiRequest("PUT", "/users/profile", updates);
}

export function requestAvatarUploadUrl(contentType) {
  return apiRequest("POST", "/users/avatar-upload-url", { contentType });
}

// Notices endpoints
export function fetchNotices() {
  return apiRequest("GET", "/notices");
}

export function createNotice(payload) {
  return apiRequest("POST", "/notices", payload);
}

export function requestNoticePdfUploadUrl() {
  return apiRequest("POST", "/notices/upload-url", {});
}

export function deleteNotice(noticeId) {
  return apiRequest("DELETE", `/notices/${encodeURIComponent(noticeId)}`);
}

// Administrator endpoints
export function fetchAdminOverview() {
  return apiRequest("GET", "/admin/overview");
}

export function fetchAdminUsers(role = "", status = "") {
  const params = new URLSearchParams();
  if (role) params.set("role", role);
  if (status) params.set("status", status);
  const qs = params.toString();
  return apiRequest("GET", `/admin/users${qs ? `?${qs}` : ""}`);
}

export function approveTeacher(userId, decision) {
  return apiRequest("PUT", `/admin/teachers/${encodeURIComponent(userId)}/approval`, {
    decision,
  });
}

export function updateUserStatus(userId, payload) {
  return apiRequest("PUT", `/admin/users/${encodeURIComponent(userId)}/status`, payload);
}

export function fetchAuditLogs(entityType = "ALL", limit = 50) {
  const params = new URLSearchParams({ entityType, limit: String(limit) });
  return apiRequest("GET", `/admin/audit-logs?${params.toString()}`);
}

// Examinations & Questions endpoints
export function fetchExams() {
  return apiRequest("GET", "/exams");
}

export function fetchExam(examId) {
  return apiRequest("GET", `/exams/${encodeURIComponent(examId)}`);
}

export function createExam(payload) {
  return apiRequest("POST", "/exams", payload);
}

export function updateExam(examId, payload) {
  return apiRequest("PUT", `/exams/${encodeURIComponent(examId)}`, payload);
}

export function deleteExam(examId) {
  return apiRequest("DELETE", `/exams/${encodeURIComponent(examId)}`);
}

export function fetchExamQuestions(examId) {
  return apiRequest("GET", `/exams/${encodeURIComponent(examId)}/questions`);
}

export function createQuestion(examId, payload) {
  return apiRequest("POST", `/exams/${encodeURIComponent(examId)}/questions`, payload);
}

export function updateQuestion(questionId, payload) {
  return apiRequest("PUT", `/questions/${encodeURIComponent(questionId)}`, payload);
}

export function deleteQuestion(questionId, examId) {
  return apiRequest(
    "DELETE",
    `/questions/${encodeURIComponent(questionId)}?examId=${encodeURIComponent(examId)}`
  );
}

// Attempts & Examination Engine endpoints
export function startAttempt(examId) {
  return apiRequest("POST", "/attempts/start", { examId });
}

export function fetchAttempt(attemptId) {
  return apiRequest("GET", `/attempts/${encodeURIComponent(attemptId)}`);
}

export function saveAttemptAnswers(attemptId, answers, markedForReview) {
  return apiRequest("PUT", `/attempts/${encodeURIComponent(attemptId)}/answers`, {
    answers,
    markedForReview,
  });
}

export function submitAttempt(attemptId, answers) {
  return apiRequest("POST", `/attempts/${encodeURIComponent(attemptId)}/submit`, {
    answers,
  });
}

// Results endpoints
export function fetchResults() {
  return apiRequest("GET", "/results");
}

export function fetchResult(resultId) {
  return apiRequest("GET", `/results/${encodeURIComponent(resultId)}`);
}

export function fetchExamResults(examId) {
  return apiRequest("GET", `/exams/${encodeURIComponent(examId)}/results`);
}

export async function downloadResultReport(resultId) {
  const baseUrl = CONFIG.API_BASE_URL.replace(/\/+$/, "");
  const token = getIdToken();
  const res = await fetch(`${baseUrl}/results/${encodeURIComponent(resultId)}/report`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error("Failed to download result report.");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `result-${resultId}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Analytics endpoints
export function fetchTeacherAnalytics() {
  return apiRequest("GET", "/analytics/teacher");
}

export function fetchExamAnalytics(examId) {
  return apiRequest("GET", `/analytics/exams/${encodeURIComponent(examId)}`);
}
