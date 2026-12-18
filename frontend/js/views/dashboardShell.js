/**
 * Authenticated SaaS dashboard shell with role-specific sidebar navigation.
 */
import { getSession, logoutUser } from "../auth.js";
import { escapeHtml, refreshIcons, renderAlert, showToast } from "../ui.js";

function _getNavItemsForRole(role, status) {
  const items = [{ hash: "#/dashboard", label: "Dashboard", icon: "layout-dashboard" }];

  if (role === "ADMIN") {
    items.push(
      { hash: "#/admin/users", label: "User Management", icon: "users" },
      { hash: "#/admin/audit-logs", label: "Audit Logs", icon: "shield-check" }
    );
  } else if (role === "TEACHER" && status === "ACTIVE") {
    items.push(
      { hash: "#/teacher/exams", label: "Examinations", icon: "file-text" },
      { hash: "#/teacher/analytics", label: "Analytics", icon: "bar-chart-3" }
    );
  } else if (role === "STUDENT") {
    items.push(
      { hash: "#/student/exams", label: "Available Exams", icon: "book-open" },
      { hash: "#/student/results", label: "My Results", icon: "award" },
      { hash: "#/materials", label: "Study Materials", icon: "folder-open" }
    );
  }

  items.push(
    { hash: "#/notices", label: "Notices", icon: "megaphone" },
    { hash: "#/profile", label: "Profile & Settings", icon: "user-cog" },
    { hash: "#/help", label: "Help & Support", icon: "help-circle" }
  );
  return items;
}

export function renderAppShell(container, activeRoute, navigate, renderContentFn) {
  const { user } = getSession();
  if (!user) return;

  const navItems = _getNavItemsForRole(user.role, user.status);

  const statusBanner =
    user.role === "TEACHER" && user.status === "PENDING_APPROVAL"
      ? `<div class="mb-6">${renderAlert(
          "Your Teacher account is currently PENDING APPROVAL. An Administrator must approve your account before you can create or manage examinations.",
          "warning"
        )}</div>`
      : user.status !== "ACTIVE"
      ? `<div class="mb-6">${renderAlert(
          `Your account status is ${user.status}. Please contact an administrator.`,
          "error"
        )}</div>`
      : "";

  container.innerHTML = `
    <div class="flex h-screen overflow-hidden bg-neutral-50">
      <aside class="hidden w-64 shrink-0 flex-col overflow-y-auto border-r border-neutral-200 bg-white md:flex">
        <div class="flex h-16 items-center gap-2.5 border-b border-neutral-200 px-6">
          <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
            <i data-lucide="graduation-cap" class="h-4 w-4"></i>
          </div>
          <span class="text-base font-semibold tracking-tight text-neutral-900">ExamPulse</span>
        </div>

        <nav class="flex-1 space-y-1 p-4">
          ${navItems
            .map((item) => {
              const active = activeRoute === item.hash;
              const cls = active
                ? "bg-blue-50 text-blue-700 font-medium"
                : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900";
              return `
                <a href="${item.hash}" class="flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${cls}">
                  <i data-lucide="${item.icon}" class="h-4 w-4"></i>
                  <span>${escapeHtml(item.label)}</span>
                </a>
              `;
            })
            .join("")}
        </nav>

        <div class="border-t border-neutral-200 p-4">
          <div class="mb-3 flex items-center gap-3">
            ${
              user.avatarUrl
                ? `<img src="${escapeHtml(user.avatarUrl)}" alt="Avatar" class="h-9 w-9 shrink-0 rounded-full border border-neutral-200 object-cover" />`
                : `<div class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white">${escapeHtml((user.fullName || "U").slice(0, 2).toUpperCase())}</div>`
            }
            <div class="min-w-0">
              <p class="truncate text-sm font-medium text-neutral-900">${escapeHtml(user.fullName)}</p>
              <p class="truncate text-xs text-neutral-500">${escapeHtml(user.role)} · ${escapeHtml(user.status)}</p>
            </div>
          </div>
          <button id="logout-btn" type="button"
            class="flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
            <i data-lucide="log-out" class="h-4 w-4"></i>
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div class="flex flex-1 flex-col overflow-hidden">
        <header class="flex h-16 items-center justify-between border-b border-neutral-200 bg-white px-6 md:hidden">
          <span class="text-base font-semibold text-neutral-900">ExamPulse</span>
          <div class="flex items-center gap-4">
            <a href="#/dashboard" class="text-sm text-neutral-700">Dashboard</a>
            <a href="#/profile" class="text-sm text-neutral-700">Profile</a>
            <button id="mobile-logout-btn" type="button" class="text-sm font-medium text-red-600">Sign out</button>
          </div>
        </header>

        <div class="hidden items-center justify-end border-b border-neutral-200 bg-white px-6 py-3 md:flex">
          <div class="relative">
            <button id="notif-bell-btn" type="button" aria-label="Notifications"
              class="relative rounded-lg border border-neutral-200 p-2 text-neutral-600 hover:bg-neutral-50">
              <i data-lucide="bell" class="h-4 w-4"></i>
              <span id="notif-dot" class="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-blue-600"></span>
            </button>
            <div id="notif-menu" class="hidden absolute right-0 z-40 mt-2 w-72 rounded-xl border border-neutral-200 bg-white p-3 shadow-lg">
              <p class="text-xs font-semibold text-neutral-900">Notifications</p>
              <p class="mt-2 text-xs text-neutral-500">No new exam or result notifications.</p>
            </div>
          </div>
        </div>

        <main class="flex-1 overflow-y-auto p-6 lg:p-8">
          ${statusBanner}
          <div id="shell-main"></div>
        </main>
      </div>
    </div>
  `;

  const mainEl = document.getElementById("shell-main");
  renderContentFn(mainEl);
  refreshIcons();

  const handleLogout = async () => {
    await logoutUser();
    showToast("Signed out.", "info");
    navigate("#/login");
  };
  document.getElementById("logout-btn")?.addEventListener("click", handleLogout);
  document.getElementById("mobile-logout-btn")?.addEventListener("click", handleLogout);

  const notifBtn = document.getElementById("notif-bell-btn");
  const notifMenu = document.getElementById("notif-menu");
  if (notifBtn && notifMenu) {
    notifBtn.addEventListener("click", () => {
      notifMenu.classList.toggle("hidden");
      document.getElementById("notif-dot")?.classList.add("hidden");
    });
  }
}
