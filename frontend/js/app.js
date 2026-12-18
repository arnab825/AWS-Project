/**
 * Application entry point & hash router.
 */
import { getSession, isAuthenticated } from "./auth.js";
import {
  renderAdminAuditLogsView,
  renderAdminDashboard,
  renderAdminUsersView,
} from "./views/adminViews.js";
import {
  renderAdminLoginView,
  renderForgotPasswordView,
  renderLoginView,
  renderRegisterView,
  renderResetPasswordView,
  renderVerifyView,
} from "./views/authViews.js";
import { renderAppShell } from "./views/dashboardShell.js";
import { renderHelpSupport } from "./views/helpSupport.js";
import { renderChangePasswordView, renderProfileView } from "./views/profileView.js";
import { renderNoticesView } from "./views/noticesView.js";
import { renderStudyMaterials } from "./views/studyMaterials.js";
import { renderTeacherAnalyticsView } from "./views/analyticsViews.js";
import {
  renderModulePendingView,
  renderStudentDashboard,
  renderTeacherDashboard,
} from "./views/roleDashboards.js";
import {
  renderTeacherExamsView,
  renderTeacherQuestionsView,
} from "./views/teacherExamViews.js";
import {
  renderExamRunnerView,
  renderResultDetailView,
  renderStudentExamsView,
  renderStudentResultsView,
} from "./views/studentExamViews.js";

const PUBLIC_ROUTES = new Set([
  "#/login",
  "#/admin/login",
  "#/register",
  "#/verify",
  "#/forgot-password",
  "#/reset-password",
]);

function navigate(hash) {
  window.location.hash = hash;
}

function parseHash() {
  const raw = window.location.hash || "#/login";
  const [route, queryStr] = raw.split("?");
  const params = new URLSearchParams(queryStr || "");
  return { route, params };
}

function renderRoleDashboard(mainEl) {
  const { user } = getSession();
  if (user?.role === "ADMIN") return renderAdminDashboard(mainEl);
  if (user?.role === "TEACHER") return renderTeacherDashboard(mainEl);
  return renderStudentDashboard(mainEl);
}

function renderRoute() {
  const app = document.getElementById("app");
  if (!app) return;

  const { route, params } = parseHash();
  const authed = isAuthenticated();

  if (!authed && !PUBLIC_ROUTES.has(route)) {
    navigate("#/login");
    return;
  }

  if (authed && PUBLIC_ROUTES.has(route)) {
    navigate("#/dashboard");
    return;
  }

  const { user } = getSession();

  switch (route) {
    case "#/login":
      renderLoginView(app, navigate);
      break;
    case "#/admin/login":
      renderAdminLoginView(app, navigate);
      break;
    case "#/register":
      renderRegisterView(app, navigate);
      break;
    case "#/verify":
      renderVerifyView(app, navigate, params.get("email") || "");
      break;
    case "#/forgot-password":
      renderForgotPasswordView(app, navigate);
      break;
    case "#/reset-password":
      renderResetPasswordView(app, navigate, params.get("email") || "");
      break;
    case "#/notices":
      renderAppShell(app, "#/notices", navigate, renderNoticesView);
      break;
    case "#/profile":
      renderAppShell(app, "#/profile", navigate, renderProfileView);
      break;
    case "#/change-password":
      renderAppShell(app, "#/profile", navigate, renderChangePasswordView);
      break;
    case "#/help":
      renderAppShell(app, "#/help", navigate, renderHelpSupport);
      break;
    case "#/materials":
      renderAppShell(app, "#/materials", navigate, renderStudyMaterials);
      break;
    case "#/admin/users":
      if (user?.role !== "ADMIN") return navigate("#/dashboard");
      renderAppShell(app, "#/admin/users", navigate, renderAdminUsersView);
      break;
    case "#/admin/audit-logs":
      if (user?.role !== "ADMIN") return navigate("#/dashboard");
      renderAppShell(app, "#/admin/audit-logs", navigate, renderAdminAuditLogsView);
      break;
    case "#/teacher/exams":
      renderAppShell(app, "#/teacher/exams", navigate, (el) =>
        renderTeacherExamsView(el, navigate)
      );
      break;
    case "#/teacher/questions":
      renderAppShell(app, "#/teacher/exams", navigate, (el) =>
        renderTeacherQuestionsView(el, params.get("examId") || "", navigate)
      );
      break;
    case "#/teacher/analytics":
      renderAppShell(app, "#/teacher/analytics", navigate, renderTeacherAnalyticsView);
      break;
    case "#/student/exams":
      renderAppShell(app, "#/student/exams", navigate, (el) =>
        renderStudentExamsView(el, navigate)
      );
      break;
    case "#/exam/attempt":
      renderExamRunnerView(app, params.get("attemptId") || "", navigate);
      break;
    case "#/student/results":
      renderAppShell(app, "#/student/results", navigate, (el) =>
        renderStudentResultsView(el, navigate)
      );
      break;
    case "#/results":
      renderAppShell(app, "#/student/results", navigate, (el) =>
        renderResultDetailView(el, params.get("resultId") || "")
      );
      break;
    case "#/dashboard":
    default:
      renderAppShell(app, "#/dashboard", navigate, renderRoleDashboard);
      break;
  }
}

function _syncThemeIcon() {
  const icon = document.getElementById("theme-toggle-icon");
  const label = document.getElementById("theme-toggle-label");
  const isDark = document.documentElement.classList.contains("dark");
  if (icon) {
    icon.setAttribute("data-lucide", isDark ? "sun" : "moon");
  }
  if (label) {
    label.textContent = isDark ? "Light Mode" : "Dark Mode";
  }
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

function _initThemeToggle() {
  _syncThemeIcon();
  const btn = document.getElementById("theme-toggle-btn");
  if (!btn) return;
  btn.addEventListener("click", () => {
    const isDark = document.documentElement.classList.toggle("dark");
    localStorage.setItem("exampulse_theme", isDark ? "dark" : "light");
    _syncThemeIcon();
  });
}

window.addEventListener("hashchange", renderRoute);
if (document.readyState === "loading") {
  window.addEventListener("DOMContentLoaded", () => {
    _initThemeToggle();
    renderRoute();
  });
} else {
  _initThemeToggle();
  renderRoute();
}
