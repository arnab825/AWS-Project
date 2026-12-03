/**
 * Student Examination Browser, Distraction-Free Exam Runner, and Results Views.
 */
import {
  downloadResultReport,
  fetchAttempt,
  fetchExams,
  fetchResult,
  fetchResults,
  saveAttemptAnswers,
  startAttempt,
  submitAttempt,
} from "../api.js";
import { escapeHtml, renderAlert, renderLoading, showToast } from "../ui.js";

function _formatSeconds(totalSecs) {
  const s = Math.max(0, Math.floor(totalSecs));
  const mins = String(Math.floor(s / 60)).padStart(2, "0");
  const secs = String(s % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

export async function renderStudentExamsView(mainEl, navigate) {
  mainEl.innerHTML = renderLoading("Loading available examinations...");
  try {
    const data = await fetchExams();
    const exams = data.exams || [];

    mainEl.innerHTML = `
      <div class="space-y-6">
        <div>
          <h1 class="text-xl font-semibold text-neutral-900">Available Examinations</h1>
          <p class="mt-1 text-sm text-neutral-600">Review instructions carefully before starting a timed examination.</p>
        </div>

        ${
          exams.length === 0
            ? `<div class="rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500">No published examinations are currently available.</div>`
            : `<div class="grid grid-cols-1 gap-4">
                ${exams
                  .map(
                    (ex) => `
                  <div class="rounded-xl border border-neutral-200 bg-white p-6">
                    <div class="flex flex-wrap items-start justify-between gap-4">
                      <div class="max-w-2xl">
                        <h2 class="text-base font-semibold text-neutral-900">${escapeHtml(ex.title)}</h2>
                        <p class="mt-1 text-sm text-neutral-600">${escapeHtml(ex.description || "")}</p>
                        ${
                          ex.instructions
                            ? `<div class="mt-3 rounded-lg bg-neutral-50 p-3 text-xs text-neutral-700">
                                 <span class="font-semibold">Instructions:</span> ${escapeHtml(ex.instructions)}
                               </div>`
                            : ""
                        }
                        <p class="mt-3 text-xs text-neutral-500">
                          Duration: ${escapeHtml(ex.duration)} min · Total Marks: ${escapeHtml(ex.totalMarks)} ·
                          Passing Marks: ${escapeHtml(ex.passingMarks)} · Negative Marking: ${ex.negativeMarking ? "Yes" : "No"}
                        </p>
                      </div>
                      <button data-start-exam="${escapeHtml(ex.examId)}"
                        class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
                        Start Examination
                      </button>
                    </div>
                  </div>
                `
                  )
                  .join("")}
              </div>`
        }
      </div>
    `;

    mainEl.querySelectorAll("[data-start-exam]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        btn.textContent = "Starting...";
        try {
          const attempt = await startAttempt(btn.dataset.startExam);
          navigate(`#/exam/attempt?attemptId=${encodeURIComponent(attempt.attemptId)}`);
        } catch (err) {
          showToast(err.message || "Could not start examination.", "error");
          btn.disabled = false;
          btn.textContent = "Start Examination";
        }
      });
    });
  } catch (err) {
    mainEl.innerHTML = renderAlert(err.message || "Failed to load examinations.");
  }
}

export async function renderExamRunnerView(container, attemptId, navigate) {
  if (!attemptId) {
    container.innerHTML = `<div class="p-8">${renderAlert("Missing attemptId.")}</div>`;
    return;
  }

  container.innerHTML = renderLoading("Loading examination session...");
  try {
    const attempt = await fetchAttempt(attemptId);
    if (attempt.status === "SUBMITTED" || attempt.status === "EVALUATED") {
      showToast("This attempt has already been submitted.", "info");
      navigate("#/student/results");
      return;
    }

    const questions = attempt.questions || [];
    const answers = { ...(attempt.answers || {}) };
    const markedSet = new Set(attempt.markedForReview || []);
    let currentIndex = 0;
    let remaining = attempt.remainingSeconds ?? 0;
    let isSubmitting = false;

    const persistNow = async () => {
      try {
        await saveAttemptAnswers(attemptId, answers, Array.from(markedSet));
      } catch {
        // Non-blocking auto-save; final submit enforces server state.
      }
    };

    const doSubmit = async (isAuto = false) => {
      if (isSubmitting) return;
      isSubmitting = true;
      clearInterval(timerId);
      try {
        const res = await submitAttempt(attemptId, answers);
        showToast(
          isAuto ? "Time expired. Examination auto-submitted." : "Examination submitted!",
          "success"
        );
        const resultId = res?.result?.resultId;
        navigate(resultId ? `#/results?resultId=${encodeURIComponent(resultId)}` : "#/student/results");
      } catch (err) {
        isSubmitting = false;
        showToast(err.message || "Submission failed.", "error");
      }
    };

    const renderRunner = () => {
      const q = questions[currentIndex];
      if (!q) return;

      const answeredCount = Object.keys(answers).length;
      const markedCount = markedSet.size;

      container.innerHTML = `
        <div class="min-h-screen bg-neutral-50 flex flex-col">
          <header class="sticky top-0 z-20 flex items-center justify-between border-b border-neutral-200 bg-white px-6 py-3">
            <div>
              <h1 class="text-base font-semibold text-neutral-900">${escapeHtml(attempt.examTitle || "Examination")}</h1>
              <p class="text-xs text-neutral-500">Question ${currentIndex + 1} of ${questions.length}</p>
            </div>
            <div class="flex items-center gap-4">
              <div id="exam-timer" class="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-1.5 font-mono text-sm font-semibold ${remaining <= 60 ? "text-red-600 border-red-200 bg-red-50" : "text-neutral-900"}">
                ${_formatSeconds(remaining)}
              </div>
              <button id="submit-exam-btn" type="button"
                class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
                Submit Examination
              </button>
            </div>
          </header>

          <div class="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-6 p-6 lg:grid-cols-4">
            <section class="lg:col-span-3 rounded-xl border border-neutral-200 bg-white p-6 flex flex-col justify-between">
              <div>
                <div class="flex items-center justify-between border-b border-neutral-100 pb-4">
                  <span class="text-xs font-medium uppercase tracking-wider text-neutral-500">
                    Question ${currentIndex + 1} · ${escapeHtml(q.marks)} Mark(s)
                  </span>
                  <button id="mark-review-btn" type="button"
                    class="rounded-lg border px-3 py-1 text-xs font-medium ${markedSet.has(q.questionId) ? "border-amber-300 bg-amber-50 text-amber-800" : "border-neutral-300 text-neutral-700 hover:bg-neutral-50"}">
                    ${markedSet.has(q.questionId) ? "Marked for Review" : "Mark for Review"}
                  </button>
                </div>

                <p class="mt-5 text-base font-medium leading-relaxed text-neutral-900">${escapeHtml(q.questionText)}</p>

                <div class="mt-6 space-y-3">
                  ${(q.options || [])
                    .map((opt) => {
                      const checked = answers[q.questionId] === opt.id;
                      return `
                        <label class="flex cursor-pointer items-center gap-3 rounded-lg border p-3.5 text-sm transition ${checked ? "border-blue-600 bg-blue-50/50 text-neutral-900" : "border-neutral-200 hover:bg-neutral-50 text-neutral-700"}">
                          <input type="radio" name="mcq-opt" value="${escapeHtml(opt.id)}" ${checked ? "checked" : ""}
                            class="h-4 w-4 text-blue-600" />
                          <span>${escapeHtml(opt.text)}</span>
                        </label>
                      `;
                    })
                    .join("")}
                </div>
              </div>

              <div class="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-4">
                <button id="clear-ans-btn" type="button"
                  class="rounded-lg border border-neutral-300 px-3 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50">
                  Clear Selection
                </button>
                <div class="flex gap-2">
                  <button id="prev-q-btn" type="button" ${currentIndex === 0 ? "disabled" : ""}
                    class="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-40">
                    Previous
                  </button>
                  <button id="next-q-btn" type="button" ${currentIndex === questions.length - 1 ? "disabled" : ""}
                    class="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-40">
                    Next
                  </button>
                </div>
              </div>
            </section>

            <aside class="rounded-xl border border-neutral-200 bg-white p-5 h-fit">
              <h2 class="text-sm font-semibold text-neutral-900">Question Palette</h2>
              <p class="mt-1 text-xs text-neutral-500">
                Answered: ${answeredCount} · Review: ${markedCount} · Remaining: ${questions.length - answeredCount}
              </p>
              <div class="mt-4 grid grid-cols-5 gap-2">
                ${questions
                  .map((item, idx) => {
                    const isCurrent = idx === currentIndex;
                    const isAnswered = Boolean(answers[item.questionId]);
                    const isMarked = markedSet.has(item.questionId);
                    let cls = "border-neutral-200 bg-white text-neutral-700";
                    if (isMarked) cls = "border-amber-300 bg-amber-50 text-amber-800";
                    else if (isAnswered) cls = "border-emerald-300 bg-emerald-50 text-emerald-800";
                    if (isCurrent) cls += " ring-2 ring-blue-600";
                    return `<button data-q-idx="${idx}" type="button" class="h-9 rounded-lg border text-xs font-medium ${cls}">${idx + 1}</button>`;
                  })
                  .join("")}
              </div>
            </aside>
          </div>
        </div>
      `;

      container.querySelectorAll('input[name="mcq-opt"]').forEach((radio) => {
        radio.addEventListener("change", async (e) => {
          answers[q.questionId] = e.target.value;
          renderRunner();
          await persistNow();
        });
      });

      document.getElementById("clear-ans-btn").addEventListener("click", async () => {
        delete answers[q.questionId];
        renderRunner();
        await persistNow();
      });

      document.getElementById("mark-review-btn").addEventListener("click", async () => {
        if (markedSet.has(q.questionId)) markedSet.delete(q.questionId);
        else markedSet.add(q.questionId);
        renderRunner();
        await persistNow();
      });

      document.getElementById("prev-q-btn").addEventListener("click", () => {
        if (currentIndex > 0) {
          currentIndex -= 1;
          renderRunner();
        }
      });

      document.getElementById("next-q-btn").addEventListener("click", () => {
        if (currentIndex < questions.length - 1) {
          currentIndex += 1;
          renderRunner();
        }
      });

      container.querySelectorAll("[data-q-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          currentIndex = Number(btn.dataset.qIdx);
          renderRunner();
        });
      });

      document.getElementById("submit-exam-btn").addEventListener("click", () => {
        doSubmit(false);
      });
    };

    const timerId = setInterval(() => {
      remaining -= 1;
      const timerEl = document.getElementById("exam-timer");
      if (timerEl) timerEl.textContent = _formatSeconds(remaining);
      if (remaining <= 0) {
        doSubmit(true);
      }
    }, 1000);

    renderRunner();
  } catch (err) {
    container.innerHTML = `<div class="p-8">${renderAlert(err.message || "Failed to load exam attempt.")}</div>`;
  }
}

export async function renderStudentResultsView(mainEl, navigate) {
  mainEl.innerHTML = renderLoading("Loading results...");
  try {
    const data = await fetchResults();
    const results = data.results || [];

    mainEl.innerHTML = `
      <div class="space-y-6">
        <div>
          <h1 class="text-xl font-semibold text-neutral-900">My Results</h1>
          <p class="mt-1 text-sm text-neutral-600">View your evaluated examination scores and download reports.</p>
        </div>

        ${
          results.length === 0
            ? `<div class="rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500">No evaluated results yet.</div>`
            : `<div class="overflow-x-auto rounded-xl border border-neutral-200 bg-white">
                <table class="min-w-full divide-y divide-neutral-200 text-left text-sm">
                  <thead class="bg-neutral-50 text-xs font-medium uppercase text-neutral-500">
                    <tr>
                      <th class="px-4 py-3">Examination</th>
                      <th class="px-4 py-3">Score</th>
                      <th class="px-4 py-3">Percentage</th>
                      <th class="px-4 py-3">Status</th>
                      <th class="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-neutral-200">
                    ${results
                      .map(
                        (r) => `
                      <tr>
                        <td class="px-4 py-3 font-medium text-neutral-900">${escapeHtml(r.examTitle || r.examId)}</td>
                        <td class="px-4 py-3">${escapeHtml(r.obtainedMarks)} / ${escapeHtml(r.totalMarks)}</td>
                        <td class="px-4 py-3">${escapeHtml(r.percentage)}%</td>
                        <td class="px-4 py-3">
                          <span class="inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${r.resultStatus === "PASS" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}">
                            ${escapeHtml(r.resultStatus)}
                          </span>
                        </td>
                        <td class="px-4 py-3 text-right space-x-2">
                          <button data-view-res="${escapeHtml(r.resultId)}" class="text-xs font-medium text-blue-600 hover:text-blue-700">Details</button>
                          <button data-dl-res="${escapeHtml(r.resultId)}" class="text-xs font-medium text-neutral-700 hover:text-neutral-900">CSV</button>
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
    `;

    mainEl.querySelectorAll("[data-view-res]").forEach((btn) => {
      btn.addEventListener("click", () => {
        navigate(`#/results?resultId=${encodeURIComponent(btn.dataset.viewRes)}`);
      });
    });

    mainEl.querySelectorAll("[data-dl-res]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await downloadResultReport(btn.dataset.dlRes);
        } catch (err) {
          showToast(err.message || "Download failed.", "error");
        }
      });
    });
  } catch (err) {
    mainEl.innerHTML = renderAlert(err.message || "Failed to load results.");
  }
}

export async function renderResultDetailView(mainEl, resultId) {
  if (!resultId) {
    mainEl.innerHTML = renderAlert("Missing resultId.");
    return;
  }

  mainEl.innerHTML = renderLoading("Loading result details...");
  try {
    const r = await fetchResult(resultId);
    mainEl.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <a href="#/student/results" class="text-xs font-medium text-blue-600 hover:text-blue-700">&larr; Back to Results</a>
            <h1 class="mt-1 text-xl font-semibold text-neutral-900">${escapeHtml(r.examTitle || "Result Details")}</h1>
          </div>
          <button id="dl-detail-csv" type="button"
            class="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
            Download CSV Report
          </button>
        </div>

        <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div class="rounded-xl border border-neutral-200 bg-white p-4">
            <p class="text-xs text-neutral-500">Score</p>
            <p class="mt-1 text-lg font-semibold">${escapeHtml(r.obtainedMarks)} / ${escapeHtml(r.totalMarks)}</p>
          </div>
          <div class="rounded-xl border border-neutral-200 bg-white p-4">
            <p class="text-xs text-neutral-500">Percentage</p>
            <p class="mt-1 text-lg font-semibold">${escapeHtml(r.percentage)}%</p>
          </div>
          <div class="rounded-xl border border-neutral-200 bg-white p-4">
            <p class="text-xs text-neutral-500">Status</p>
            <p class="mt-1 text-lg font-semibold">${escapeHtml(r.resultStatus)}</p>
          </div>
          <div class="rounded-xl border border-neutral-200 bg-white p-4">
            <p class="text-xs text-neutral-500">Breakdown</p>
            <p class="mt-1 text-sm font-medium">${escapeHtml(r.correctCount)}C / ${escapeHtml(r.incorrectCount)}W / ${escapeHtml(r.unansweredCount)}U</p>
          </div>
        </div>

        <div class="space-y-3">
          ${(r.questionBreakdown || [])
            .map(
              (item, idx) => `
            <div class="rounded-xl border border-neutral-200 bg-white p-5">
              <div class="flex items-start justify-between gap-4">
                <p class="text-sm font-semibold text-neutral-900">Q${idx + 1}. ${escapeHtml(item.questionText)}</p>
                <span class="text-xs font-medium ${item.outcome === "CORRECT" ? "text-emerald-700" : item.outcome === "INCORRECT" ? "text-red-700" : "text-neutral-500"}">
                  ${escapeHtml(item.outcome)} (${escapeHtml(item.marksAwarded)})
                </span>
              </div>
              <p class="mt-2 text-xs text-neutral-600">
                Your Answer: <span class="font-medium">${escapeHtml(item.selectedOption || "Unanswered")}</span> ·
                Correct Answer: <span class="font-medium text-emerald-700">${escapeHtml(item.correctAnswer)}</span>
              </p>
              ${item.explanation ? `<p class="mt-2 text-xs text-neutral-500">Explanation: ${escapeHtml(item.explanation)}</p>` : ""}
            </div>
          `
            )
            .join("")}
        </div>
      </div>
    `;

    document.getElementById("dl-detail-csv").addEventListener("click", () => {
      downloadResultReport(resultId);
    });
  } catch (err) {
    mainEl.innerHTML = renderAlert(err.message || "Failed to load result.");
  }
}
