/**
 * Role-specific dashboards for Student and Teacher / Faculty roles.
 */
import { fetchExams, fetchResults, fetchTeacherAnalytics } from "../api.js";
import { getSession } from "../auth.js";
import { escapeHtml, renderAlert, renderLoading } from "../ui.js";

function _metricCard(label, value, hint = "") {
  return `
    <div class="rounded-xl border border-neutral-200 bg-white p-5">
      <p class="text-xs font-medium uppercase tracking-wider text-neutral-500">${escapeHtml(label)}</p>
      <p class="mt-2 text-2xl font-semibold text-neutral-900">${escapeHtml(value)}</p>
      ${hint ? `<p class="mt-1 text-xs text-neutral-500">${escapeHtml(hint)}</p>` : ""}
    </div>
  `;
}

export async function renderStudentDashboard(mainEl) {
  const { user } = getSession();
  mainEl.innerHTML = renderLoading("Loading student dashboard...");
  try {
    const [examData, resData] = await Promise.all([fetchExams(), fetchResults()]);
    const exams = examData.exams || [];
    const results = resData.results || [];
    const nowIso = new Date().toISOString();
    const upcoming = exams.filter((e) => e.startTime > nowIso).length;
    const available = exams.filter((e) => e.startTime <= nowIso && e.endTime >= nowIso).length;

    mainEl.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 class="text-xl font-semibold text-neutral-900">Student Dashboard</h1>
            <p class="mt-1 text-sm text-neutral-600">Welcome back, ${escapeHtml(user.fullName)}.</p>
          </div>
          <a href="#/student/exams" class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
            Browse Examinations
          </a>
        </div>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          ${_metricCard("Total Examinations", exams.length, "Published")}
          ${_metricCard("Upcoming", upcoming, "Scheduled")}
          ${_metricCard("Available Now", available, "Open for attempt")}
          ${_metricCard("Completed", results.length, "Evaluated attempts")}
        </div>

        <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div class="rounded-xl border border-neutral-200 bg-white p-6">
            <h2 class="text-sm font-semibold text-neutral-900">Recent Results</h2>
            ${
              results.length === 0
                ? `<p class="mt-4 text-sm text-neutral-500">No examination results yet.</p>`
                : `<ul class="mt-3 divide-y divide-neutral-200 text-sm">
                    ${results
                      .slice(0, 5)
                      .map(
                        (r) => `
                      <li class="flex items-center justify-between py-2.5">
                        <a href="#/results?resultId=${encodeURIComponent(r.resultId)}" class="font-medium text-blue-600 hover:text-blue-700">${escapeHtml(r.examTitle || r.examId)}</a>
                        <span class="text-xs text-neutral-600">${escapeHtml(r.obtainedMarks)}/${escapeHtml(r.totalMarks)} (${escapeHtml(r.resultStatus)})</span>
                      </li>
                    `
                      )
                      .join("")}
                  </ul>`
            }
          </div>
          <div class="rounded-xl border border-neutral-200 bg-white p-6">
            <h2 class="text-sm font-semibold text-neutral-900">Examination History</h2>
            <p class="mt-4 text-sm text-neutral-500">
              ${results.length === 0 ? "Your past attempts will appear here." : `You have completed ${results.length} examination(s). View full details in My Results.`}
            </p>
          </div>
        </div>
      </div>
    `;
  } catch (err) {
    mainEl.innerHTML = renderAlert(err.message || "Failed to load student dashboard.");
  }
}

export async function renderTeacherDashboard(mainEl) {
  const { user } = getSession();
  const isApproved = user.status === "ACTIVE";
  if (!isApproved) {
    mainEl.innerHTML = `
      <div class="space-y-6">
        <h1 class="text-xl font-semibold text-neutral-900">Teacher Dashboard</h1>
        <div class="rounded-xl border border-neutral-200 bg-white p-6">
          <p class="text-sm text-neutral-600">Examination management will unlock once an Administrator approves your account.</p>
        </div>
      </div>
    `;
    return;
  }

  mainEl.innerHTML = renderLoading("Loading teacher dashboard...");
  try {
    const [data, analytics] = await Promise.all([fetchExams(), fetchTeacherAnalytics()]);
    const exams = data.exams || [];
    const published = analytics.publishedExams ?? exams.filter((e) => e.status === "PUBLISHED").length;
    const draft = analytics.draftExams ?? exams.filter((e) => e.status === "DRAFT").length;

    mainEl.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 class="text-xl font-semibold text-neutral-900">Teacher Dashboard</h1>
            <p class="mt-1 text-sm text-neutral-600">Manage your examinations, question banks, and student performance.</p>
          </div>
          <a href="#/teacher/exams" class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
            Manage Examinations
          </a>
        </div>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          ${_metricCard("Total Examinations", exams.length)}
          ${_metricCard("Published Examinations", published)}
          ${_metricCard("Draft Examinations", draft)}
          ${_metricCard("Total Enrolled Students", analytics.totalEnrolledStudents ?? 0)}
          ${_metricCard("Completed Attempts", analytics.completedAttempts ?? 0)}
          ${_metricCard("Average Score", `${analytics.averagePercentage ?? 0}%`)}
        </div>

        <div class="rounded-xl border border-neutral-200 bg-white p-6">
          <h2 class="text-sm font-semibold text-neutral-900">Recent Examinations</h2>
          ${
            exams.length === 0
              ? `<p class="mt-3 text-sm text-neutral-500">No examinations created yet.</p>`
              : `<ul class="mt-3 divide-y divide-neutral-200 text-sm">
                  ${exams
                    .slice(0, 5)
                    .map(
                      (ex) => `
                    <li class="flex items-center justify-between py-2.5">
                      <span class="font-medium text-neutral-900">${escapeHtml(ex.title)}</span>
                      <span class="text-xs text-neutral-500">${escapeHtml(ex.status)} · ${escapeHtml(ex.duration)} min</span>
                    </li>
                  `
                    )
                    .join("")}
                </ul>`
          }
        </div>
      </div>
    `;
  } catch (err) {
    mainEl.innerHTML = renderAlert(err.message || "Failed to load teacher dashboard.");
  }
}

export function renderModulePendingView(mainEl, title, phaseNote) {
  mainEl.innerHTML = `
    <div class="rounded-xl border border-neutral-200 bg-white p-8">
      <h1 class="text-lg font-semibold text-neutral-900">${escapeHtml(title)}</h1>
      <p class="mt-2 text-sm text-neutral-600">${escapeHtml(phaseNote)}</p>
    </div>
  `;
}
