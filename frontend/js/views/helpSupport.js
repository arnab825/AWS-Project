import { showToast } from "../ui.js";

const FAQS = [
  {
    q: "What happens if I lose internet connection during an exam?",
    a: "Your answers are saved periodically. Reconnect and return to Available Exams to resume if the exam window is still open.",
  },
  {
    q: "When will my exam results be published?",
    a: "Results appear under My Results as soon as your instructor completes evaluation.",
  },
  {
    q: "Can I retake a completed examination?",
    a: "Graded examinations allow one attempt unless your instructor enables multiple attempts.",
  },
];

export function renderHelpSupport(mainEl) {
  mainEl.innerHTML = `
    <div class="space-y-6">
      <div>
        <h1 class="text-2xl font-semibold text-neutral-900">Help & Support</h1>
        <p class="mt-1 text-base text-neutral-600">Find answers to common questions or send a query to support.</p>
      </div>

      <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div class="rounded-xl border border-neutral-200 bg-white p-8">
          <h2 class="text-base font-semibold text-neutral-900">Frequently Asked Questions</h2>
          <div class="mt-4 divide-y divide-neutral-200">
            ${FAQS.map(
              (item) => `
              <details class="group py-4">
                <summary class="flex cursor-pointer list-none items-center justify-between text-base font-medium text-neutral-800">
                  <span>${item.q}</span>
                  <span class="text-neutral-400 transition-transform group-open:rotate-180">▾</span>
                </summary>
                <p class="mt-2.5 text-sm text-neutral-600">${item.a}</p>
              </details>
            `
            ).join("")}
          </div>
        </div>

        <div class="rounded-xl border border-neutral-200 bg-white p-8">
          <h2 class="text-base font-semibold text-neutral-900">Contact Support</h2>
          <div class="mt-4 space-y-2 text-sm text-neutral-600">
            <p><span class="font-medium text-neutral-800">Email:</span> support@exampulse.edu</p>
            <p><span class="font-medium text-neutral-800">Hours:</span> Mon–Fri, 9:00 AM – 6:00 PM</p>
          </div>

          <form id="support-query-form" class="mt-6 space-y-4">
            <div>
              <label class="block text-sm font-medium text-neutral-700">Subject</label>
              <input id="support-subject" type="text" required placeholder="e.g., Exam access issue"
                class="mt-1.5 w-full rounded-lg border border-neutral-300 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none" />
            </div>
            <div>
              <label class="block text-sm font-medium text-neutral-700">Message</label>
              <textarea id="support-message" rows="4" required placeholder="Describe your issue..."
                class="mt-1.5 w-full rounded-lg border border-neutral-300 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none"></textarea>
            </div>
            <button type="submit" class="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700">
              Send Query
            </button>
          </form>
        </div>
      </div>
    </div>
  `;

  const form = mainEl.querySelector("#support-query-form");
  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    form.reset();
    showToast("Your query has been submitted. Support will reply shortly.", "success");
  });
}
