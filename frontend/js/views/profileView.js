/**
 * Profile & Settings view.
 */
import { updateMyProfile } from "../api.js";
import { getSession, setCurrentUser } from "../auth.js";
import { escapeHtml, renderAlert, setButtonLoading, showToast } from "../ui.js";

export function renderProfileView(mainEl) {
  const { user } = getSession();
  if (!user) return;

  mainEl.innerHTML = `
    <div class="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 class="text-xl font-semibold text-neutral-900">Profile & Settings</h1>
        <p class="mt-1 text-sm text-neutral-600">Manage your personal details. Role and approval status are controlled by administrators.</p>
      </div>

      <div id="profile-feedback" class="hidden"></div>

      <div class="rounded-xl border border-neutral-200 bg-white p-6">
        <div class="mb-6 grid grid-cols-1 gap-4 border-b border-neutral-200 pb-6 sm:grid-cols-3">
          <div>
            <p class="text-xs font-medium uppercase tracking-wider text-neutral-500">Email</p>
            <p class="mt-1 text-sm font-medium text-neutral-900">${escapeHtml(user.email)}</p>
          </div>
          <div>
            <p class="text-xs font-medium uppercase tracking-wider text-neutral-500">Role</p>
            <span class="mt-1 inline-flex rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">${escapeHtml(user.role)}</span>
          </div>
          <div>
            <p class="text-xs font-medium uppercase tracking-wider text-neutral-500">Status</p>
            <span class="mt-1 inline-flex rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-medium text-neutral-800">${escapeHtml(user.status)}</span>
          </div>
        </div>

        <form id="profile-form" class="space-y-4">
          <div>
            <label for="prof-name" class="block text-sm font-medium text-neutral-700">Full name</label>
            <input id="prof-name" type="text" required value="${escapeHtml(user.fullName)}"
              class="mt-1.5 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20" />
          </div>
          <div>
            <label for="prof-dept" class="block text-sm font-medium text-neutral-700">Department</label>
            <input id="prof-dept" type="text" value="${escapeHtml(user.department || "")}"
              placeholder="e.g., Master of Computer Applications (MCA)"
              class="mt-1.5 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20" />
          </div>
          <div class="pt-2">
            <button id="prof-submit" type="submit"
              class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60">
              Save changes
            </button>
          </div>
        </form>
      </div>
    </div>
  `;

  document.getElementById("profile-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("prof-submit");
    const feedback = document.getElementById("profile-feedback");
    setButtonLoading(btn, true, "Saving...");
    try {
      const updated = await updateMyProfile({
        fullName: document.getElementById("prof-name").value,
        department: document.getElementById("prof-dept").value,
      });
      setCurrentUser(updated);
      feedback.classList.add("hidden");
      showToast("Profile updated.", "success");
    } catch (err) {
      feedback.classList.remove("hidden");
      feedback.innerHTML = renderAlert(err.message || "Update failed.");
    } finally {
      setButtonLoading(btn, false);
    }
  });
}
