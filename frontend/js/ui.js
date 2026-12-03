/**
 * Reusable DOM, XSS-safe escaping, loading, and notification helpers.
 */

const _ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/[&<>"']/g, (ch) => _ESCAPE_MAP[ch]);
}

export function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    window.lucide.createIcons();
  }
}

export function showToast(message, type = "info") {
  const container = document.getElementById("toast-container");
  if (!container) return;

  const styles = {
    success: "border-emerald-200 bg-emerald-50 text-emerald-900",
    error: "border-red-200 bg-red-50 text-red-900",
    info: "border-blue-200 bg-blue-50 text-blue-900",
    warning: "border-amber-200 bg-amber-50 text-amber-900",
  };

  const el = document.createElement("div");
  el.className = `pointer-events-auto flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm shadow-sm ${styles[type] || styles.info}`;
  el.setAttribute("role", "status");

  const span = document.createElement("span");
  span.textContent = message;

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "text-xs font-medium opacity-70 hover:opacity-100";
  closeBtn.textContent = "Dismiss";
  closeBtn.addEventListener("click", () => el.remove());

  el.append(span, closeBtn);
  container.appendChild(el);

  setTimeout(() => {
    if (el.isConnected) el.remove();
  }, 5000);
}

export function renderAlert(message, type = "error") {
  const styles = {
    error: "border-red-200 bg-red-50 text-red-800",
    success: "border-emerald-200 bg-emerald-50 text-emerald-800",
    warning: "border-amber-200 bg-amber-50 text-amber-800",
    info: "border-blue-200 bg-blue-50 text-blue-800",
  };
  return `
    <div class="rounded-lg border px-4 py-3 text-sm ${styles[type] || styles.info}" role="alert">
      ${escapeHtml(message)}
    </div>
  `;
}

export function renderLoading(label = "Loading...") {
  return `
    <div class="flex items-center justify-center gap-2 py-12 text-sm text-neutral-500">
      <span class="h-4 w-4 animate-spin rounded-full border-2 border-neutral-300 border-t-blue-600"></span>
      <span>${escapeHtml(label)}</span>
    </div>
  `;
}

export function setButtonLoading(button, isLoading, loadingText = "Please wait...") {
  if (!button) return;
  if (isLoading) {
    button.dataset.originalText = button.textContent;
    button.disabled = true;
    button.textContent = loadingText;
  } else {
    button.disabled = false;
    if (button.dataset.originalText) {
      button.textContent = button.dataset.originalText;
    }
  }
}
