/**
 * Teacher Examination & MCQ Question Bank management views.
 */
import {
  createExam,
  createQuestion,
  deleteExam,
  deleteQuestion,
  fetchExam,
  fetchExamQuestions,
  fetchExams,
  updateExam,
} from "../api.js";
import {
  escapeHtml,
  renderAlert,
  renderLoading,
  setButtonLoading,
  showToast,
} from "../ui.js";

function _examStatusBadge(status) {
  const map = {
    PUBLISHED: "bg-emerald-50 text-emerald-700",
    DRAFT: "bg-amber-50 text-amber-800",
    CLOSED: "bg-neutral-100 text-neutral-600",
  };
  return `<span class="inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${map[status] || "bg-neutral-100 text-neutral-700"}">${escapeHtml(status)}</span>`;
}

export async function renderTeacherExamsView(mainEl, navigate) {
  mainEl.innerHTML = `
    <div class="space-y-6">
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 class="text-xl font-semibold text-neutral-900">Examinations</h1>
          <p class="mt-1 text-sm text-neutral-600">Create, schedule, publish, and manage your MCQ examinations.</p>
        </div>
        <button id="toggle-create-exam" type="button"
          class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
          + Create Examination
        </button>
      </div>

      <div id="create-exam-panel" class="hidden rounded-xl border border-neutral-200 bg-white p-6">
        <h2 class="mb-4 text-base font-semibold text-neutral-900">New Examination</h2>
        <div id="create-exam-feedback" class="mb-4 hidden"></div>
        <form id="create-exam-form" class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div class="sm:col-span-2">
            <label class="block text-sm font-medium text-neutral-700">Title</label>
            <input id="ex-title" type="text" required placeholder="e.g., Cloud Computing Mid-Term"
              class="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
          </div>
          <div class="sm:col-span-2">
            <label class="block text-sm font-medium text-neutral-700">Description</label>
            <input id="ex-desc" type="text" placeholder="Short course/topic summary"
              class="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
          </div>
          <div class="sm:col-span-2">
            <label class="block text-sm font-medium text-neutral-700">Instructions</label>
            <textarea id="ex-inst" rows="2" placeholder="Rules shown to students before starting"
              class="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"></textarea>
          </div>
          <div>
            <label class="block text-sm font-medium text-neutral-700">Duration (minutes)</label>
            <input id="ex-dur" type="number" min="1" value="30" required
              class="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-sm font-medium text-neutral-700">Total Marks</label>
            <input id="ex-total" type="number" min="1" step="0.5" value="20" required
              class="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-sm font-medium text-neutral-700">Passing Marks</label>
            <input id="ex-pass" type="number" min="0" step="0.5" value="8" required
              class="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
          </div>
          <div class="flex items-center gap-6 pt-6">
            <label class="flex items-center gap-2 text-sm text-neutral-700">
              <input id="ex-neg" type="checkbox" class="rounded border-neutral-300" />
              Negative Marking
            </label>
            <label class="flex items-center gap-2 text-sm text-neutral-700">
              <input id="ex-rand" type="checkbox" checked class="rounded border-neutral-300" />
              Randomize Order
            </label>
          </div>
          <div>
            <label class="block text-sm font-medium text-neutral-700">Start Time (UTC / ISO)</label>
            <input id="ex-start" type="datetime-local" required
              class="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-sm font-medium text-neutral-700">End Time (UTC / ISO)</label>
            <input id="ex-end" type="datetime-local" required
              class="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
          </div>
          <div class="sm:col-span-2 flex justify-end gap-3 pt-2">
            <button id="cancel-create-exam" type="button"
              class="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50">
              Cancel
            </button>
            <button id="submit-create-exam" type="submit"
              class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
              Save Draft
            </button>
          </div>
        </form>
      </div>

      <div id="teacher-exams-list">${renderLoading("Loading examinations...")}</div>
    </div>
  `;

  const panel = document.getElementById("create-exam-panel");
  document.getElementById("toggle-create-exam").addEventListener("click", () => {
    panel.classList.toggle("hidden");
  });
  document.getElementById("cancel-create-exam").addEventListener("click", () => {
    panel.classList.add("hidden");
  });

  async function loadExams() {
    const listEl = document.getElementById("teacher-exams-list");
    listEl.innerHTML = renderLoading("Loading examinations...");
    try {
      const data = await fetchExams();
      const exams = data.exams || [];
      if (exams.length === 0) {
        listEl.innerHTML = `<div class="rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500">No examinations created yet. Click "+ Create Examination" to begin.</div>`;
        return;
      }

      listEl.innerHTML = `
        <div class="grid grid-cols-1 gap-4">
          ${exams
            .map(
              (ex) => `
            <div class="rounded-xl border border-neutral-200 bg-white p-5">
              <div class="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div class="flex items-center gap-2.5">
                    <h3 class="text-base font-semibold text-neutral-900">${escapeHtml(ex.title)}</h3>
                    ${_examStatusBadge(ex.status)}
                  </div>
                  <p class="mt-1 text-sm text-neutral-600">${escapeHtml(ex.description || "No description")}</p>
                  <p class="mt-2 text-xs text-neutral-500">
                    Duration: ${escapeHtml(ex.duration)} min · Marks: ${escapeHtml(ex.totalMarks)} (Pass: ${escapeHtml(ex.passingMarks)}) ·
                    Negative Marking: ${ex.negativeMarking ? "Yes" : "No"}
                  </p>
                </div>
                <div class="flex flex-wrap gap-2">
                  <button data-questions="${escapeHtml(ex.examId)}"
                    class="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50">
                    Questions
                  </button>
                  <button data-toggle-pub="${escapeHtml(ex.examId)}" data-status="${escapeHtml(ex.status)}"
                    class="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700">
                    ${ex.status === "PUBLISHED" ? "Unpublish" : "Publish"}
                  </button>
                  <button data-del-exam="${escapeHtml(ex.examId)}"
                    class="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100">
                    Delete
                  </button>
                </div>
              </div>
            </div>
          `
            )
            .join("")}
        </div>
      `;

      listEl.querySelectorAll("[data-questions]").forEach((btn) => {
        btn.addEventListener("click", () => {
          navigate(`#/teacher/questions?examId=${encodeURIComponent(btn.dataset.questions)}`);
        });
      });

      listEl.querySelectorAll("[data-toggle-pub]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const nextStatus = btn.dataset.status === "PUBLISHED" ? "DRAFT" : "PUBLISHED";
          try {
            await updateExam(btn.dataset.togglePub, { status: nextStatus });
            showToast(`Examination ${nextStatus.toLowerCase()}.`, "success");
            loadExams();
          } catch (err) {
            showToast(err.message || "Unable to update status.", "error");
          }
        });
      });

      listEl.querySelectorAll("[data-del-exam]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          try {
            await deleteExam(btn.dataset.delExam);
            showToast("Examination deleted.", "info");
            loadExams();
          } catch (err) {
            showToast(err.message || "Unable to delete examination.", "error");
          }
        });
      });
    } catch (err) {
      listEl.innerHTML = renderAlert(err.message || "Failed to load examinations.");
    }
  }

  document.getElementById("create-exam-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("submit-create-exam");
    const fb = document.getElementById("create-exam-feedback");
    setButtonLoading(btn, true, "Saving...");
    try {
      const startIso = new Date(document.getElementById("ex-start").value).toISOString();
      const endIso = new Date(document.getElementById("ex-end").value).toISOString();
      await createExam({
        title: document.getElementById("ex-title").value,
        description: document.getElementById("ex-desc").value,
        instructions: document.getElementById("ex-inst").value,
        duration: Number(document.getElementById("ex-dur").value),
        totalMarks: Number(document.getElementById("ex-total").value),
        passingMarks: Number(document.getElementById("ex-pass").value),
        negativeMarking: document.getElementById("ex-neg").checked,
        randomizeQuestions: document.getElementById("ex-rand").checked,
        startTime: startIso,
        endTime: endIso,
      });
      fb.classList.add("hidden");
      panel.classList.add("hidden");
      e.target.reset();
      showToast("Examination created in DRAFT status.", "success");
      loadExams();
    } catch (err) {
      fb.classList.remove("hidden");
      fb.innerHTML = renderAlert(err.message || "Failed to create examination.");
    } finally {
      setButtonLoading(btn, false);
    }
  });

  loadExams();
}

export async function renderTeacherQuestionsView(mainEl, examId, navigate) {
  if (!examId) {
    mainEl.innerHTML = renderAlert("Missing examId parameter.");
    return;
  }

  mainEl.innerHTML = renderLoading("Loading question bank...");
  try {
    const [exam, qData] = await Promise.all([fetchExam(examId), fetchExamQuestions(examId)]);
    const questions = qData.questions || [];

    mainEl.innerHTML = `
      <div class="space-y-6">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div>
            <a href="#/teacher/exams" class="text-xs font-medium text-blue-600 hover:text-blue-700">&larr; Back to Examinations</a>
            <h1 class="mt-1 text-xl font-semibold text-neutral-900">Questions: ${escapeHtml(exam.title)}</h1>
            <p class="text-sm text-neutral-600">${questions.length} question(s) configured.</p>
          </div>
        </div>

        <div class="rounded-xl border border-neutral-200 bg-white p-6">
          <h2 class="mb-4 text-base font-semibold text-neutral-900">Add MCQ Question</h2>
          <div id="q-feedback" class="mb-4 hidden"></div>
          <form id="add-question-form" class="space-y-4">
            <div>
              <label class="block text-sm font-medium text-neutral-700">Question Text</label>
              <textarea id="q-text" rows="2" required
                class="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"></textarea>
            </div>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label class="block text-xs font-medium text-neutral-600">Option A</label>
                <input id="opt-a" type="text" required class="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-medium text-neutral-600">Option B</label>
                <input id="opt-b" type="text" required class="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-medium text-neutral-600">Option C</label>
                <input id="opt-c" type="text" required class="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label class="block text-xs font-medium text-neutral-600">Option D</label>
                <input id="opt-d" type="text" required class="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
              </div>
            </div>
            <div class="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <div>
                <label class="block text-sm font-medium text-neutral-700">Correct Answer</label>
                <select id="q-correct" class="mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm">
                  <option value="a">Option A</option>
                  <option value="b">Option B</option>
                  <option value="c">Option C</option>
                  <option value="d">Option D</option>
                </select>
              </div>
              <div>
                <label class="block text-sm font-medium text-neutral-700">Marks</label>
                <input id="q-marks" type="number" min="0.25" step="0.25" value="1" required
                  class="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label class="block text-sm font-medium text-neutral-700">Negative Marks</label>
                <input id="q-neg" type="number" min="0" step="0.25" value="0" required
                  class="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
              </div>
              <div>
                <label class="block text-sm font-medium text-neutral-700">Difficulty</label>
                <select id="q-diff" class="mt-1 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm">
                  <option value="EASY">Easy</option>
                  <option value="MEDIUM" selected>Medium</option>
                  <option value="HARD">Hard</option>
                </select>
              </div>
            </div>
            <div>
              <label class="block text-sm font-medium text-neutral-700">Explanation (shown after evaluation)</label>
              <input id="q-exp" type="text" placeholder="Optional explanation for the correct answer"
                class="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
            </div>
            <button id="q-submit" type="submit"
              class="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">
              Add Question
            </button>
          </form>
        </div>

        <div class="space-y-3">
          ${
            questions.length === 0
              ? `<div class="rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500">No questions added yet.</div>`
              : questions
                  .map(
                    (q, idx) => `
                  <div class="rounded-xl border border-neutral-200 bg-white p-5">
                    <div class="flex items-start justify-between gap-4">
                      <div>
                        <p class="text-sm font-semibold text-neutral-900">Q${idx + 1}. ${escapeHtml(q.questionText)}</p>
                        <ul class="mt-2 space-y-1 text-sm text-neutral-700">
                          ${(q.options || [])
                            .map(
                              (opt) => `
                            <li class="${opt.id === q.correctAnswer ? "font-semibold text-emerald-700" : ""}">
                              ${escapeHtml(opt.id.toUpperCase())}. ${escapeHtml(opt.text)}
                              ${opt.id === q.correctAnswer ? " (Correct)" : ""}
                            </li>
                          `
                            )
                            .join("")}
                        </ul>
                        <p class="mt-2 text-xs text-neutral-500">
                          Marks: ${escapeHtml(q.marks)} · Negative: ${escapeHtml(q.negativeMarks)} · ${escapeHtml(q.difficulty)}
                        </p>
                      </div>
                      <button data-del-q="${escapeHtml(q.questionId)}"
                        class="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100">
                        Delete
                      </button>
                    </div>
                  </div>
                `
                  )
                  .join("")
          }
        </div>
      </div>
    `;

    document.getElementById("add-question-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = document.getElementById("q-submit");
      setButtonLoading(btn, true, "Adding...");
      try {
        await createQuestion(examId, {
          questionText: document.getElementById("q-text").value,
          options: [
            { id: "a", text: document.getElementById("opt-a").value },
            { id: "b", text: document.getElementById("opt-b").value },
            { id: "c", text: document.getElementById("opt-c").value },
            { id: "d", text: document.getElementById("opt-d").value },
          ],
          correctAnswer: document.getElementById("q-correct").value,
          marks: Number(document.getElementById("q-marks").value),
          negativeMarks: Number(document.getElementById("q-neg").value),
          difficulty: document.getElementById("q-diff").value,
          explanation: document.getElementById("q-exp").value,
        });
        showToast("Question added.", "success");
        renderTeacherQuestionsView(mainEl, examId, navigate);
      } catch (err) {
        const fb = document.getElementById("q-feedback");
        fb.classList.remove("hidden");
        fb.innerHTML = renderAlert(err.message || "Failed to add question.");
      } finally {
        setButtonLoading(btn, false);
      }
    });

    mainEl.querySelectorAll("[data-del-q]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await deleteQuestion(btn.dataset.delQ, examId);
          showToast("Question deleted.", "info");
          renderTeacherQuestionsView(mainEl, examId, navigate);
        } catch (err) {
          showToast(err.message || "Failed to delete question.", "error");
        }
      });
    });
  } catch (err) {
    mainEl.innerHTML = renderAlert(err.message || "Failed to load question bank.");
  }
}
