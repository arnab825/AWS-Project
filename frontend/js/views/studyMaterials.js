import { escapeHtml } from "../ui.js";

const MATERIALS = [
  {
    subject: "Cloud Computing & AWS",
    type: "PDF Notes",
    title: "AWS Core Services & IAM Quick Reference",
    description: "Summary of EC2, S3, Lambda, DynamoDB, and IAM best practices.",
    actionLabel: "Open Notes",
  },
  {
    subject: "Cloud Computing & AWS",
    type: "Practice Questions",
    title: "Serverless Architecture Mock Set (25 Qs)",
    description: "Timed practice questions covering API Gateway, Lambda, and DynamoDB.",
    actionLabel: "Start Practice",
  },
  {
    subject: "Database Systems",
    type: "PDF Notes",
    title: "NoSQL & DynamoDB Data Modeling Guide",
    description: "Partition keys, sort keys, GSIs, and single-table design patterns.",
    actionLabel: "Open Notes",
  },
  {
    subject: "Web Development",
    type: "Resource",
    title: "REST API & Authentication Cheat Sheet",
    description: "HTTP status codes, JWT tokens, and CORS troubleshooting.",
    actionLabel: "View Resource",
  },
];

export function renderStudyMaterials(mainEl) {
  const subjects = ["All", ...new Set(MATERIALS.map((m) => m.subject))];

  const renderCards = (selectedSubject) => {
    const filtered =
      selectedSubject === "All"
        ? MATERIALS
        : MATERIALS.filter((m) => m.subject === selectedSubject);

    return filtered
      .map(
        (m) => `
      <div class="flex flex-col justify-between rounded-xl border border-neutral-200 bg-white p-6">
        <div>
          <div class="flex items-center justify-between gap-2">
            <span class="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-700">${escapeHtml(m.subject)}</span>
            <span class="text-xs font-medium text-neutral-500">${escapeHtml(m.type)}</span>
          </div>
          <h2 class="mt-3 text-base font-semibold text-neutral-900">${escapeHtml(m.title)}</h2>
          <p class="mt-1.5 text-sm text-neutral-600">${escapeHtml(m.description)}</p>
        </div>
        <div class="mt-5">
          <a href="#/student/exams" class="inline-flex items-center rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50">
            ${escapeHtml(m.actionLabel)}
          </a>
        </div>
      </div>
    `
      )
      .join("");
  };

  mainEl.innerHTML = `
    <div class="space-y-6">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 class="text-2xl font-semibold text-neutral-900">Study Materials</h1>
          <p class="mt-1 text-sm text-neutral-600">Browse notes, PDFs, and practice resources by subject.</p>
        </div>
        <select id="material-subject-filter" class="rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-sm text-neutral-700 focus:border-blue-500 focus:outline-none">
          ${subjects.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("")}
        </select>
      </div>

      <div id="materials-grid" class="grid grid-cols-1 gap-6 md:grid-cols-2">
        ${renderCards("All")}
      </div>
    </div>
  `;

  const filterEl = mainEl.querySelector("#material-subject-filter");
  const gridEl = mainEl.querySelector("#materials-grid");
  filterEl?.addEventListener("change", () => {
    if (gridEl) {
      gridEl.innerHTML = renderCards(filterEl.value);
    }
  });
}
