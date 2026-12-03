/**
 * Administrator views: Overview Dashboard, User & Teacher Approval Management, Audit Logs.
 */
import {
  approveTeacher,
  fetchAdminOverview,
  fetchAdminUsers,
  fetchAuditLogs,
  updateUserStatus,
} from "../api.js";
import { escapeHtml, renderAlert, renderLoading, showToast } from "../ui.js";

function _statCard(label, value) {
  return `
    <div class="rounded-xl border border-neutral-200 bg-white p-5">
      <p class="text-xs font-medium uppercase tracking-wider text-neutral-500">${escapeHtml(label)}</p>
      <p class="mt-2 text-2xl font-semibold text-neutral-900">${escapeHtml(value)}</p>
    </div>
  `;
}

function _statusBadge(status) {
  const map = {
    ACTIVE: "bg-emerald-50 text-emerald-700",
    PENDING_APPROVAL: "bg-amber-50 text-amber-800",
    REJECTED: "bg-red-50 text-red-700",
    DEACTIVATED: "bg-neutral-100 text-neutral-600",
  };
  const cls = map[status] || "bg-neutral-100 text-neutral-700";
  return `<span class="inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${cls}">${escapeHtml(status)}</span>`;
}

export async function renderAdminDashboard(mainEl) {
  mainEl.innerHTML = renderLoading("Loading administrator overview...");
  try {
    const data = await fetchAdminOverview();
    const activity = data.recentActivity || [];

    mainEl.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 class="text-xl font-semibold text-neutral-900">Administrator Dashboard</h1>
            <p class="mt-1 text-sm text-neutral-600">Platform user governance, teacher approvals, and examination health.</p>
          </div>
          <a href="#/admin/users" class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
            Manage Users
          </a>
        </div>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          ${_statCard("Total Users", data.totalUsers ?? 0)}
          ${_statCard("Total Students", data.totalStudents ?? 0)}
          ${_statCard("Total Teachers", data.totalTeachers ?? 0)}
          ${_statCard("Pending Teacher Approvals", data.pendingTeacherApprovals ?? 0)}
          ${_statCard("Total Examinations", data.totalExams ?? 0)}
          ${_statCard("Active Examinations", data.activeExams ?? 0)}
        </div>

        <div class="rounded-xl border border-neutral-200 bg-white">
          <div class="flex items-center justify-between border-b border-neutral-200 px-6 py-4">
            <h2 class="text-sm font-semibold text-neutral-900">Recent Platform Activity</h2>
            <a href="#/admin/audit-logs" class="text-xs font-medium text-blue-600 hover:text-blue-700">View all logs</a>
          </div>
          ${
            activity.length === 0
              ? `<p class="px-6 py-8 text-center text-sm text-neutral-500">No audit activity recorded yet.</p>`
              : `<div class="divide-y divide-neutral-200">
                  ${activity
                    .map(
                      (log) => `
                    <div class="flex items-center justify-between px-6 py-3 text-sm">
                      <div>
                        <span class="font-medium text-neutral-900">${escapeHtml(log.action)}</span>
                        <span class="text-neutral-500"> · ${escapeHtml(log.entityType)} (${escapeHtml(log.targetId)})</span>
                      </div>
                      <span class="text-xs text-neutral-500">${escapeHtml(log.createdAt)}</span>
                    </div>
                  `
                    )
                    .join("")}
                </div>`
          }
        </div>
      </div>
    `;
  } catch (err) {
    mainEl.innerHTML = renderAlert(err.message || "Failed to load administrator overview.");
  }
}

export async function renderAdminUsersView(mainEl) {
  mainEl.innerHTML = `
    <div class="space-y-6">
      <div>
        <h1 class="text-xl font-semibold text-neutral-900">User & Teacher Management</h1>
        <p class="mt-1 text-sm text-neutral-600">Approve or reject teacher registrations and manage account status.</p>
      </div>

      <div class="flex flex-wrap gap-3">
        <select id="filter-role" class="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm">
          <option value="">All Roles</option>
          <option value="TEACHER">Teachers</option>
          <option value="STUDENT">Students</option>
          <option value="ADMIN">Administrators</option>
        </select>
        <select id="filter-status" class="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm">
          <option value="">All Statuses</option>
          <option value="PENDING_APPROVAL">Pending Approval</option>
          <option value="ACTIVE">Active</option>
          <option value="REJECTED">Rejected</option>
          <option value="DEACTIVATED">Deactivated</option>
        </select>
        <button id="refresh-users-btn" type="button"
          class="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
          Apply Filters
        </button>
      </div>

      <div id="users-table-container">${renderLoading("Loading users...")}</div>
    </div>
  `;

  async function loadUsers() {
    const container = document.getElementById("users-table-container");
    const role = document.getElementById("filter-role").value;
    const status = document.getElementById("filter-status").value;
    container.innerHTML = renderLoading("Loading users...");
    try {
      const data = await fetchAdminUsers(role, status);
      const users = data.users || [];
      if (users.length === 0) {
        container.innerHTML = `<div class="rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500">No users match the selected filters.</div>`;
        return;
      }

      container.innerHTML = `
        <div class="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
          <table class="min-w-full divide-y divide-neutral-200 text-left text-sm">
            <thead class="bg-neutral-50 text-xs font-medium uppercase text-neutral-500">
              <tr>
                <th class="px-4 py-3">Name</th>
                <th class="px-4 py-3">Email</th>
                <th class="px-4 py-3">Role</th>
                <th class="px-4 py-3">Status</th>
                <th class="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-neutral-200">
              ${users
                .map((u) => {
                  const isPendingTeacher = u.role === "TEACHER" && u.status === "PENDING_APPROVAL";
                  const toggleStatus = u.status === "ACTIVE" ? "DEACTIVATED" : "ACTIVE";
                  const toggleLabel = u.status === "ACTIVE" ? "Deactivate" : "Activate";
                  return `
                    <tr>
                      <td class="px-4 py-3 font-medium text-neutral-900">${escapeHtml(u.fullName)}</td>
                      <td class="px-4 py-3 text-neutral-600">${escapeHtml(u.email)}</td>
                      <td class="px-4 py-3 text-neutral-700">${escapeHtml(u.role)}</td>
                      <td class="px-4 py-3">${_statusBadge(u.status)}</td>
                      <td class="px-4 py-3 text-right space-x-2">
                        ${
                          isPendingTeacher
                            ? `<button data-approve="${escapeHtml(u.userId)}" class="rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700">Approve</button>
                               <button data-reject="${escapeHtml(u.userId)}" class="rounded bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700">Reject</button>`
                            : `<button data-toggle="${escapeHtml(u.userId)}" data-next="${toggleStatus}" class="rounded border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50">${toggleLabel}</button>`
                        }
                      </td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      `;

      container.querySelectorAll("[data-approve]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          await approveTeacher(btn.dataset.approve, "APPROVE");
          showToast("Teacher approved.", "success");
          loadUsers();
        });
      });
      container.querySelectorAll("[data-reject]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          await approveTeacher(btn.dataset.reject, "REJECT");
          showToast("Teacher rejected.", "info");
          loadUsers();
        });
      });
      container.querySelectorAll("[data-toggle]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await updateUserStatus(btn.dataset.toggle, { status: btn.dataset.next });
            showToast("User status updated.", "success");
            loadUsers();
          } catch (err) {
            showToast(err.message || "Action failed.", "error");
          }
        });
      });
    } catch (err) {
      container.innerHTML = renderAlert(err.message || "Failed to load users.");
    }
  }

  document.getElementById("refresh-users-btn").addEventListener("click", loadUsers);
  loadUsers();
}

export async function renderAdminAuditLogsView(mainEl) {
  mainEl.innerHTML = renderLoading("Loading audit logs...");
  try {
    const data = await fetchAuditLogs("ALL", 50);
    const logs = data.logs || [];
    mainEl.innerHTML = `
      <div class="space-y-6">
        <div>
          <h1 class="text-xl font-semibold text-neutral-900">Audit Logs</h1>
          <p class="mt-1 text-sm text-neutral-600">Chronological record of security and administrative events.</p>
        </div>
        <div class="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
          ${
            logs.length === 0
              ? `<p class="p-8 text-center text-sm text-neutral-500">No audit records found.</p>`
              : `<table class="min-w-full divide-y divide-neutral-200 text-left text-sm">
                  <thead class="bg-neutral-50 text-xs font-medium uppercase text-neutral-500">
                    <tr>
                      <th class="px-4 py-3">Timestamp</th>
                      <th class="px-4 py-3">Category</th>
                      <th class="px-4 py-3">Action</th>
                      <th class="px-4 py-3">Actor</th>
                      <th class="px-4 py-3">Target</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-neutral-200">
                    ${logs
                      .map(
                        (l) => `
                      <tr>
                        <td class="px-4 py-3 text-xs text-neutral-500">${escapeHtml(l.createdAt)}</td>
                        <td class="px-4 py-3 text-neutral-700">${escapeHtml(l.entityType)}</td>
                        <td class="px-4 py-3 font-medium text-neutral-900">${escapeHtml(l.action)}</td>
                        <td class="px-4 py-3 text-neutral-600">${escapeHtml(l.actorId)}</td>
                        <td class="px-4 py-3 text-neutral-600">${escapeHtml(l.targetId)}</td>
                      </tr>
                    `
                      )
                      .join("")}
                  </tbody>
                </table>`
          }
        </div>
      </div>
    `;
  } catch (err) {
    mainEl.innerHTML = renderAlert(err.message || "Failed to load audit logs.");
  }
}
