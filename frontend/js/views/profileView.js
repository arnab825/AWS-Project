/**
 * Profile & Settings view.
 */
import { requestAvatarUploadUrl, updateMyProfile } from "../api.js";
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
        <div class="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 pb-6">
          <div class="flex items-center gap-4">
            ${
              user.avatarUrl
                ? `<img id="prof-avatar-img" src="${escapeHtml(user.avatarUrl)}" alt="Profile picture" class="h-16 w-16 rounded-full border border-neutral-200 object-cover" />`
                : `<div id="prof-avatar-fallback" class="flex h-16 w-16 items-center justify-center rounded-full bg-blue-600 text-lg font-semibold text-white">${escapeHtml((user.fullName || "U").slice(0, 2).toUpperCase())}</div>`
            }
            <div>
              <p class="text-sm font-medium text-neutral-900">Profile Picture</p>
              <p class="text-xs text-neutral-500">JPEG, PNG, or WebP (max 2 MB)</p>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <label for="prof-avatar-input" class="cursor-pointer rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50">
              Upload photo
            </label>
            <input id="prof-avatar-input" type="file" accept="image/jpeg,image/png,image/webp" class="hidden" />
            ${
              user.avatarUrl
                ? `<button id="prof-avatar-remove" type="button" class="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50">Remove</button>`
                : ""
            }
          </div>
        </div>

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

  const avatarInput = document.getElementById("prof-avatar-input");
  if (avatarInput) {
    avatarInput.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        showToast("Image must be 2 MB or smaller.", "error");
        return;
      }
      const feedback = document.getElementById("profile-feedback");
      try {
        const { uploadUrl, avatarUrl } = await requestAvatarUploadUrl(file.type);
        const putResp = await fetch(uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type },
          body: file,
        });
        if (!putResp.ok) {
          throw new Error("Failed to upload image to S3.");
        }
        const cacheBustedUrl = `${avatarUrl}?v=${Date.now()}`;
        const updated = await updateMyProfile({ avatarUrl: cacheBustedUrl });
        setCurrentUser(updated);
        showToast("Profile picture updated.", "success");
        renderProfileView(mainEl);
      } catch (err) {
        feedback.classList.remove("hidden");
        feedback.innerHTML = renderAlert(err.message || "Avatar upload failed.");
      }
    });
  }

  const removeBtn = document.getElementById("prof-avatar-remove");
  if (removeBtn) {
    removeBtn.addEventListener("click", async () => {
      try {
        const updated = await updateMyProfile({ avatarUrl: "" });
        setCurrentUser(updated);
        showToast("Profile picture removed.", "success");
        renderProfileView(mainEl);
      } catch (err) {
        showToast(err.message || "Failed to remove picture.", "error");
      }
    });
  }
}
