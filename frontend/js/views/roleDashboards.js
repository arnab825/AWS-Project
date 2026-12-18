/**
 * Role-specific dashboards for Student and Teacher / Faculty roles.
 */
import { fetchExams, fetchResults, fetchTeacherAnalytics } from "../api.js";
import { getSession } from "../auth.js";
import { escapeHtml, renderAlert, renderLoading } from "../ui.js";

const _METRIC_THEMES = {
  blue: { border: "border-t-blue-500", badge: "bg-blue-50 text-blue-600" },
  amber: { border: "border-t-amber-500", badge: "bg-amber-50 text-amber-600" },
  green: { border: "border-t-emerald-500", badge: "bg-emerald-50 text-emerald-600" },
  purple: { border: "border-t-purple-500", badge: "bg-purple-50 text-purple-600" },
};

function _metricCard(label, value, hint = "", accent = "blue", iconSvg = "", href = "") {
  const theme = _METRIC_THEMES[accent] || _METRIC_THEMES.blue;
  const tag = href ? "a" : "div";
  const linkAttrs = href
    ? `href="${href}" class="block rounded-xl border border-neutral-200 border-t-4 ${theme.border} bg-white p-5 transition hover:border-neutral-300 hover:shadow-sm"`
    : `class="rounded-xl border border-neutral-200 border-t-4 ${theme.border} bg-white p-5"`;

  return `
    <${tag} ${linkAttrs}>
      <div class="flex items-center justify-between gap-2">
        <p class="text-xs font-medium uppercase tracking-wider text-neutral-500">${escapeHtml(label)}</p>
        ${
          iconSvg
            ? `<span class="inline-flex h-7 w-7 items-center justify-center rounded-lg ${theme.badge}">${iconSvg}</span>`
            : ""
        }
      </div>
      <p class="mt-2 text-2xl font-semibold text-neutral-900">${escapeHtml(value)}</p>
      ${hint ? `<p class="mt-1 text-xs text-neutral-500">${escapeHtml(hint)}</p>` : ""}
    </${tag}>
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
    const openExam = exams.find((e) => e.startTime <= nowIso && e.endTime >= nowIso) || null;
    const nextExam =
      exams
        .filter((e) => e.startTime > nowIso)
        .sort((a, b) => a.startTime.localeCompare(b.startTime))[0] || null;
    const onboardingDismissed = localStorage.getItem("exampulse_onboarding_dismissed") === "1";
    const showOnboarding = results.length === 0 && !onboardingDismissed;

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

        ${
          showOnboarding
            ? `<div id="onboarding-banner" class="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-blue-200 bg-blue-50 px-5 py-4">
                <div class="flex items-start gap-3">
                  <svg class="mt-0.5 h-5 w-5 shrink-0 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
                  </svg>
                  <div>
                    <p class="text-sm font-semibold text-blue-900">Getting Started with ExamPulse</p>
                    <p class="mt-0.5 text-xs text-blue-800">
                      Browse available examinations, start an attempt when the window is open, and track your evaluated scores in My Results.
                    </p>
                  </div>
                </div>
                <div class="flex items-center gap-2">
                  <a href="#/student/exams" class="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700">
                    Find an Exam
                  </a>
                  <button id="dismiss-onboarding-btn" type="button" class="rounded-lg p-1.5 text-blue-700 hover:bg-blue-100" aria-label="Dismiss getting started">
                    <svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>`
            : ""
        }

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          ${_metricCard(
            "Total Examinations",
            exams.length,
            "Published",
            "blue",
            `<svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75"><path stroke-linecap="round" stroke-linejoin="round" d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25" /></svg>`
          )}
          ${_metricCard(
            "Upcoming",
            upcoming,
            "Scheduled",
            "amber",
            `<svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75"><path stroke-linecap="round" stroke-linejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>`,
            "#/student/exams?filter=upcoming"
          )}
          ${_metricCard(
            "Available Now",
            available,
            "Open for attempt",
            "green",
            `<svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75"><path stroke-linecap="round" stroke-linejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 010 1.971l-11.54 6.347a1.125 1.125 0 01-1.667-.985V5.653z" /></svg>`,
            "#/student/exams?filter=available"
          )}
          ${_metricCard(
            "Completed",
            results.length,
            "Evaluated attempts",
            "purple",
            `<svg class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>`
          )}
        </div>

        <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
          ${
            openExam
              ? `<div class="lg:col-span-2 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-5">
                  <div>
                    <span class="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                      Open Now
                    </span>
                    <h2 class="mt-2 text-base font-semibold text-neutral-900">${escapeHtml(openExam.title || openExam.examId)}</h2>
                    <p class="mt-0.5 text-xs text-neutral-600">
                      Closes ${new Date(openExam.endTime).toLocaleString()}
                    </p>
                  </div>
                  <a href="#/student/exams" class="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
                    Start / Resume Attempt
                  </a>
                </div>`
              : nextExam
              ? `<div class="lg:col-span-2 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50/70 p-5">
                  <div>
                    <span class="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                      Up Next
                    </span>
                    <h2 class="mt-2 text-base font-semibold text-neutral-900">${escapeHtml(nextExam.title || nextExam.examId)}</h2>
                    <p class="mt-0.5 text-xs text-neutral-600">
                      Starts ${new Date(nextExam.startTime).toLocaleString()}
                    </p>
                  </div>
                  <div class="text-right">
                    <p class="text-xs font-medium uppercase tracking-wider text-amber-800">Starts in</p>
                    <p id="next-exam-countdown" data-start="${escapeHtml(nextExam.startTime)}" class="mt-0.5 font-mono text-lg font-semibold text-amber-900">--:--:--</p>
                  </div>
                </div>`
              : ""
          }
          <div class="rounded-xl border border-neutral-200 bg-white p-6">
            <h2 class="text-sm font-semibold text-neutral-900">Recent Results</h2>
            ${
              results.length === 0
                ? `<div class="mt-4 flex flex-col items-center justify-center rounded-lg border border-dashed border-neutral-200 px-4 py-8 text-center">
                    <svg class="h-8 w-8 text-neutral-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25z" />
                    </svg>
                    <p class="mt-3 text-sm font-medium text-neutral-700">No examination results yet</p>
                    <p class="mt-1 text-xs text-neutral-500">Complete an exam to see your scores and feedback here.</p>
                    <a href="#/exams" class="mt-4 inline-flex items-center rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700">
                      Browse Available Exams
                    </a>
                  </div>`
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
            ${
              results.length === 0
                ? `<div class="mt-4 flex flex-col items-center justify-center rounded-lg border border-dashed border-neutral-200 px-4 py-8 text-center">
                    <svg class="h-8 w-8 text-neutral-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.5">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <p class="mt-3 text-sm font-medium text-neutral-700">No past attempts yet</p>
                    <p class="mt-1 text-xs text-neutral-500">Your completed and evaluated attempts will appear here.</p>
                    <a href="#/exams" class="mt-4 inline-flex items-center rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50">
                      View Available Exams
                    </a>
                  </div>`
                : `<p class="mt-4 text-sm text-neutral-500">
                    You have completed ${results.length} examination(s). View full details in <a href="#/results" class="font-medium text-blue-600 hover:text-blue-700">My Results</a>.
                  </p>`
            }
          </div>
        </div>
      </div>
    `;
    const dismissBtn = mainEl.querySelector("#dismiss-onboarding-btn");
    if (dismissBtn) {
      dismissBtn.addEventListener("click", () => {
        localStorage.setItem("exampulse_onboarding_dismissed", "1");
        mainEl.querySelector("#onboarding-banner")?.remove();
      });
    }

    const countdownEl = mainEl.querySelector("#next-exam-countdown");
    if (countdownEl) {
      const targetMs = new Date(countdownEl.dataset.start).getTime();
      let timerId = null;
      const updateCountdown = () => {
        if (!document.body.contains(countdownEl)) {
          if (timerId) clearInterval(timerId);
          return;
        }
        const diff = Math.max(0, targetMs - Date.now());
        if (diff === 0) {
          countdownEl.textContent = "Starting now";
          if (timerId) clearInterval(timerId);
          return;
        }
        const hrs = Math.floor(diff / 3600000);
        const mins = Math.floor((diff % 3600000) / 60000);
        const secs = Math.floor((diff % 60000) / 1000);
        countdownEl.textContent = `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
      };
      updateCountdown();
      timerId = setInterval(updateCountdown, 1000);
    }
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

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <a href="#/teacher/exams" class="flex items-center gap-3 rounded-xl border border-neutral-200 bg-white p-4 transition hover:border-blue-600">
            <div class="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <i data-lucide="plus-circle" class="h-5 w-5"></i>
            </div>
            <div>
              <p class="text-sm font-semibold text-neutral-900">Create New Exam</p>
              <p class="text-xs text-neutral-500">Schedule & configure MCQ tests</p>
            </div>
          </a>
          <a href="#/teacher/analytics" class="flex items-center gap-3 rounded-xl border border-neutral-200 bg-white p-4 transition hover:border-blue-600">
            <div class="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <i data-lucide="bar-chart-3" class="h-5 w-5"></i>
            </div>
            <div>
              <p class="text-sm font-semibold text-neutral-900">Exam Analytics</p>
              <p class="text-xs text-neutral-500">Pass rates & score distribution</p>
            </div>
          </a>
          <a href="#/profile" class="flex items-center gap-3 rounded-xl border border-neutral-200 bg-white p-4 transition hover:border-blue-600">
            <div class="flex h-10 w-10 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <i data-lucide="user-cog" class="h-5 w-5"></i>
            </div>
            <div>
              <p class="text-sm font-semibold text-neutral-900">Profile & Settings</p>
              <p class="text-xs text-neutral-500">Update department & avatar</p>
            </div>
          </a>
        </div>

        <div class="rounded-xl border border-neutral-200 bg-white p-6">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-semibold text-neutral-900">Recent Examinations</h2>
            <a href="#/teacher/exams" class="text-xs font-medium text-blue-600 hover:underline">View all</a>
          </div>
          ${
            exams.length === 0
              ? `<p class="mt-3 text-sm text-neutral-500">No examinations created yet.</p>`
              : `<ul class="mt-3 divide-y divide-neutral-200 text-sm">
                  ${exams
                    .slice(0, 5)
                    .map(
                      (ex) => `
                    <li class="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div>
                        <p class="font-medium text-neutral-900">${escapeHtml(ex.title)}</p>
                        <p class="text-xs text-neutral-500">${escapeHtml(ex.duration)} min · ${escapeHtml(ex.totalMarks)} marks</p>
                      </div>
                      <div class="flex items-center gap-3">
                        <span class="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-medium text-neutral-700">${escapeHtml(ex.status)}</span>
                        <a href="#/teacher/questions?examId=${encodeURIComponent(ex.examId)}" class="text-xs font-medium text-blue-600 hover:underline">Questions</a>
                      </div>
                    </li>
                  `
                    )
                    .join("")}
                </ul>`
          }
        </div>
      </div>
    `;
    const dismissBtn = mainEl.querySelector("#dismiss-onboarding-btn");
    if (dismissBtn) {
      dismissBtn.addEventListener("click", () => {
        localStorage.setItem("exampulse_onboarding_dismissed", "1");
        mainEl.querySelector("#onboarding-banner")?.remove();
      });
    }

    const countdownEl = mainEl.querySelector("#next-exam-countdown");
    if (countdownEl) {
      const targetMs = new Date(countdownEl.dataset.start).getTime();
      let timerId = null;
      const updateCountdown = () => {
        if (!document.body.contains(countdownEl)) {
          if (timerId) clearInterval(timerId);
          return;
        }
        const diff = Math.max(0, targetMs - Date.now());
        if (diff === 0) {
          countdownEl.textContent = "Starting now";
          if (timerId) clearInterval(timerId);
          return;
        }
        const hrs = Math.floor(diff / 3600000);
        const mins = Math.floor((diff % 3600000) / 60000);
        const secs = Math.floor((diff % 60000) / 1000);
        countdownEl.textContent = `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
      };
      updateCountdown();
      timerId = setInterval(updateCountdown, 1000);
    }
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
