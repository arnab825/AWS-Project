/**
 * Notices & Announcements view (Teacher/Admin publish, all roles read).
 */
import {
  createNotice,
  deleteNotice,
  fetchNotices,
  requestNoticePdfUploadUrl,
} from "../api.js";
import { getSession } from "../auth.js";
import {
  escapeHtml,
  refreshIcons,
  renderAlert,
  renderLoading,
  setButtonLoading,
  showToast,
} from "../ui.js";

export async function renderNoticesView(mainEl) {
  const { user } = getSession();
  if (!user) return;

  const canPublish =
    user.role === "ADMIN" || (user.role === "TEACHER" && user.status === "ACTIVE");

  mainEl.innerHTML = renderLoading("Loading notices...");
  try {
    const data = await fetchNotices();
    const notices = data.notices || [];

    mainEl.innerHTML = `
      <div class="mx-auto max-w-4xl space-y-6">
        <div>
          <h1 class="text-xl font-semibold text-neutral-900">Notices & Announcements</h1>
          <p class="mt-1 text-sm text-neutral-600">Official examination schedules, circulars, and faculty announcements.</p>
        </div>

        ${
          canPublish
            ? `
          <div class="rounded-xl border border-neutral-200 bg-white p-6">
            <h2 class="text-base font-semibold text-neutral-900">Publish a Notice</h2>
            <div id="notice-feedback" class="mt-3 hidden"></div>
            <form id="notice-form" class="mt-4 space-y-4">
              <div>
                <label for="notice-title" class="block text-sm font-medium text-neutral-700">Title</label>
                <input id="notice-title" type="text" required maxlength="200"
                  placeholder="e.g., Mid-Term Examination Schedule"
                  class="mt-1.5 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20" />
              </div>
              <div>
                <label for="notice-message" class="block text-sm font-medium text-neutral-700">Message</label>
                <textarea id="notice-message" rows="3" maxlength="4000"
                  placeholder="Write your announcement details here..."
                  class="mt-1.5 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"></textarea>
              </div>
              <div>
                <label for="notice-pdf" class="block text-sm font-medium text-neutral-700">Attach PDF (optional, max 5 MB)</label>
                <input id="notice-pdf" type="file" accept="application/pdf"
                  class="mt-1.5 block w-full text-xs text-neutral-600 file:mr-3 file:rounded-lg file:border file:border-neutral-300 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-neutral-700 hover:file:bg-neutral-50" />
              </div>
              <div>
                <button id="notice-submit" type="submit"
                  class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60">
                  Publish Notice
                </button>
              </div>
            </form>
          </div>
        `
            : ""
        }

        <div class="space-y-4">
          ${
            notices.length === 0
              ? `<div class="rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500">No notices published yet.</div>`
              : notices
                  .map((n) => {
                    const canDelete =
                      user.role === "ADMIN" || n.authorId === user.userId;
                    return `
                  <div class="rounded-xl border border-neutral-200 bg-white p-6">
                    <div class="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 class="text-base font-semibold text-neutral-900">${escapeHtml(n.title)}</h3>
                        <p class="mt-0.5 text-xs text-neutral-500">
                          Posted by ${escapeHtml(n.authorName)} (${escapeHtml(n.authorRole)}) · ${escapeHtml(new Date(n.createdAt).toLocaleString())}
                        </p>
                      </div>
                      ${
                        canDelete
                          ? `<button data-delete-notice="${escapeHtml(n.noticeId)}" type="button"
                              class="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50">
                              Delete
                            </button>`
                          : ""
                      }
                    </div>
                    ${
                      n.message
                        ? `<p class="mt-3 whitespace-pre-line text-sm text-neutral-700">${escapeHtml(n.message)}</p>`
                        : ""
                    }
                    ${
                      n.pdfUrl
                        ? `<div class="mt-4">
                            <a href="${escapeHtml(n.pdfUrl)}" target="_blank" rel="noopener noreferrer"
                              class="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100">
                              <i data-lucide="file-text" class="h-4 w-4"></i>
                              <span>View / Download PDF</span>
                            </a>
                          </div>`
                        : ""
                    }
                  </div>
                `;
                  })
                  .join("")
          }
        </div>
      </div>
    `;
    refreshIcons();

    const form = document.getElementById("notice-form");
    if (form) {
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const btn = document.getElementById("notice-submit");
        const feedback = document.getElementById("notice-feedback");
        const title = document.getElementById("notice-title").value.trim();
        const message = document.getElementById("notice-message").value.trim();
        const pdfFile = document.getElementById("notice-pdf").files?.[0];

        if (pdfFile && pdfFile.size > 5 * 1024 * 1024) {
          showToast("PDF must be 5 MB or smaller.", "error");
          return;
        }

        setButtonLoading(btn, true, "Publishing...");
        try {
          let pdfUrl = "";
          if (pdfFile) {
            const { uploadUrl, pdfUrl: url } = await requestNoticePdfUploadUrl();
            const putResp = await fetch(uploadUrl, {
              method: "PUT",
              headers: { "Content-Type": "application/pdf" },
              body: pdfFile,
            });
            if (!putResp.ok) {
              throw new Error("Failed to upload PDF to S3.");
            }
            pdfUrl = url;
          }

          await createNotice({ title, message, pdfUrl });
          showToast("Notice published.", "success");
          renderNoticesView(mainEl);
        } catch (err) {
          feedback.classList.remove("hidden");
          feedback.innerHTML = renderAlert(err.message || "Failed to publish notice.");
        } finally {
          setButtonLoading(btn, false);
        }
      });
    }

    mainEl.querySelectorAll("[data-delete-notice]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.deleteNotice;
        try {
          await deleteNotice(id);
          showToast("Notice deleted.", "success");
          renderNoticesView(mainEl);
        } catch (err) {
          showToast(err.message || "Failed to delete notice.", "error");
        }
      });
    });
  } catch (err) {
    mainEl.innerHTML = renderAlert(err.message || "Failed to load notices.");
  }
}
