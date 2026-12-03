/**
 * Teacher Analytics & Examination Performance Reports view.
 */
import { downloadResultReport, fetchExamAnalytics, fetchExams } from "../api.js";
import { escapeHtml, renderAlert, renderLoading, showToast } from "../ui.js";

function _statCard(label, value) {
  return `
    <div class="rounded-xl border border-neutral-200 bg-white p-5">
      <p class="text-xs font-medium uppercase tracking-wider text-neutral-500">${escapeHtml(label)}</p>
      <p class="mt-2 text-2xl font-semibold text-neutral-900">${escapeHtml(value)}</p>
    </div>
  `;
}

export async function renderTeacherAnalyticsView(mainEl) {
  mainEl.innerHTML = renderLoading("Loading examinations...");
  try {
    const examData = await fetchExams();
    const exams = examData.exams || [];
    if (exams.length === 0) {
      mainEl.innerHTML = `<div class="rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500">Create and publish an examination first to view analytics.</div>`;
      return;
    }

    mainEl.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 class="text-xl font-semibold text-neutral-900">Examination Analytics & Reports</h1>
            <p class="mt-1 text-sm text-neutral-600">Score distribution, pass rates, question difficulty, and student submissions.</p>
          </div>
          <select id="analytics-exam-select" class="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm">
            ${exams.map((e) => `<option value="${escapeHtml(e.examId)}">${escapeHtml(e.title)}</option>`).join("")}
          </select>
        </div>

        <div id="analytics-content">${renderLoading("Loading analytics...")}</div>
      </div>
    `;

    const selectEl = document.getElementById("analytics-exam-select");
    async function loadExamStats(examId) {
      const box = document.getElementById("analytics-content");
      box.innerHTML = renderLoading("Calculating analytics...");
      try {
        const stats = await fetchExamAnalytics(examId);
        const dist = stats.scoreDistribution || {};
        const maxBucket = Math.max(1, ...Object.values(dist));
        const qStats = stats.questionStats || [];
        const results = stats.results || [];

        box.innerHTML = `
          <div class="space-y-6">
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
              ${_statCard("Submissions", stats.totalSubmissions)}
              ${_statCard("Average Score", stats.averageScore)}
              ${_statCard("Highest Score", stats.highestScore)}
              ${_statCard("Lowest Score", stats.lowestScore)}
              ${_statCard("Pass Rate", `${stats.passPercentage}%`)}
            </div>

            <div class="rounded-xl border border-neutral-200 bg-white p-6">
              <h2 class="text-sm font-semibold text-neutral-900">Score Distribution</h2>
              <div class="mt-4 space-y-3">
                ${Object.entries(dist)
                  .map(([bucket, count]) => {
                    const widthPct = Math.round((count / maxBucket) * 100);
                    return `
                    <div class="flex items-center gap-4 text-xs">
                      <span class="w-16 font-medium text-neutral-600">${escapeHtml(bucket)}</span>
                      <div class="h-3 flex-1 rounded-full bg-neutral-100">
                        <div class="h-3 rounded-full bg-blue-600" style="width: ${widthPct}%"></div>
                      </div>
                      <span class="w-8 text-right font-medium text-neutral-900">${escapeHtml(count)}</span>
                    </div>
                  `;
                  })
                  .join("")}
              </div>
            </div>

            <div class="rounded-xl border border-neutral-200 bg-white p-6">
              <h2 class="text-sm font-semibold text-neutral-900">Question-wise Correctness</h2>
              ${
                qStats.length === 0
                  ? `<p class="mt-3 text-sm text-neutral-500">No question data yet.</p>`
                  : `<div class="mt-4 overflow-x-auto">
                      <table class="min-w-full divide-y divide-neutral-200 text-left text-sm">
                        <thead class="bg-neutral-50 text-xs font-medium uppercase text-neutral-500">
                          <tr>
                            <th class="px-4 py-2.5">Question</th>
                            <th class="px-4 py-2.5">Difficulty</th>
                            <th class="px-4 py-2.5">Correct / Attempts</th>
                            <th class="px-4 py-2.5">Accuracy</th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-neutral-200">
                          ${qStats
                            .map(
                              (q) => `
                            <tr>
                              <td class="px-4 py-2.5 text-neutral-900">${escapeHtml(q.questionText)}</td>
                              <td class="px-4 py-2.5 text-neutral-600">${escapeHtml(q.difficulty)}</td>
                              <td class="px-4 py-2.5 text-neutral-600">${escapeHtml(q.correctCount)} / ${escapeHtml(q.attempts)}</td>
                              <td class="px-4 py-2.5 font-medium text-neutral-900">${escapeHtml(q.correctPercentage)}%</td>
                            </tr>
                          `
                            )
                            .join("")}
                        </tbody>
                      </table>
                    </div>`
              }
            </div>

            <div class="rounded-xl border border-neutral-200 bg-white p-6">
              <h2 class="text-sm font-semibold text-neutral-900">Student Submissions</h2>
              ${
                results.length === 0
                  ? `<p class="mt-3 text-sm text-neutral-500">No submissions recorded yet.</p>`
                  : `<div class="mt-4 overflow-x-auto">
                      <table class="min-w-full divide-y divide-neutral-200 text-left text-sm">
                        <thead class="bg-neutral-50 text-xs font-medium uppercase text-neutral-500">
                          <tr>
                            <th class="px-4 py-2.5">Student ID</th>
                            <th class="px-4 py-2.5">Score</th>
                            <th class="px-4 py-2.5">Percentage</th>
                            <th class="px-4 py-2.5">Status</th>
                            <th class="px-4 py-2.5 text-right">Report</th>
                          </tr>
                        </thead>
                        <tbody class="divide-y divide-neutral-200">
                          ${results
                            .map(
                              (r) => `
                            <tr>
                              <td class="px-4 py-2.5 text-neutral-900">${escapeHtml(r.studentId)}</td>
                              <td class="px-4 py-2.5">${escapeHtml(r.obtainedMarks)} / ${escapeHtml(r.totalMarks)}</td>
                              <td class="px-4 py-2.5">${escapeHtml(r.percentage)}%</td>
                              <td class="px-4 py-2.5">${escapeHtml(r.resultStatus)}</td>
                              <td class="px-4 py-2.5 text-right">
                                <button data-dl-sub="${escapeHtml(r.resultId)}" class="text-xs font-medium text-blue-600 hover:text-blue-700">Download CSV</button>
                              </td>
                            </tr>
                          `
                            )
                            .join("")}
                        </tbody>
                      </table>
                    </div>`
              }
            </div>
          </div>
        `;

        box.querySelectorAll("[data-dl-sub]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            try {
              await downloadResultReport(btn.dataset.dlSub);
            } catch (err) {
              showToast(err.message || "Download failed.", "error");
            }
          });
        });
      } catch (err) {
        box.innerHTML = renderAlert(err.message || "Failed to load exam analytics.");
      }
    }

    selectEl.addEventListener("change", () => loadExamStats(selectEl.value));
    loadExamStats(selectEl.value);
  } catch (err) {
    mainEl.innerHTML = renderAlert(err.message || "Failed to load analytics.");
  }
}
