/**
 * Authentication UI views: Login, Register, Email Verification, Forgot & Reset Password.
 */
import { fetchMyProfile } from "../api.js";
import {
  confirmRegistration,
  forgotPassword,
  loginUser,
  registerUser,
  resendConfirmationCode,
  resetPassword,
} from "../auth.js";
import { isAwsConfigured } from "../config.js";
import {
  escapeHtml,
  refreshIcons,
  renderAlert,
  setButtonLoading,
  showToast,
} from "../ui.js";

function _passwordFieldHtml({ id, autocomplete, placeholder = "", minlength = "" }) {
  const minAttr = minlength ? `minlength="${minlength}"` : "";
  const placeholderAttr = placeholder ? `placeholder="${placeholder}"` : "";
  return `
    <div style="position: relative; margin-top: 0.375rem;">
      <input id="${id}" type="password" required ${minAttr} autocomplete="${autocomplete}"
        ${placeholderAttr}
        style="padding-right: 2.5rem;"
        class="block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20" />
      <button type="button" data-toggle-password="${id}" aria-label="Show password"
        style="position: absolute; top: 50%; right: 0.75rem; transform: translateY(-50%); background: transparent; border: 0; padding: 0; display: inline-flex; align-items: center; cursor: pointer;"
        class="text-neutral-400 hover:text-neutral-600 focus:outline-none">
        <i data-lucide="eye" class="h-4 w-4"></i>
      </button>
    </div>
  `;
}

function _bindPasswordToggles() {
  document.querySelectorAll("[data-toggle-password]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = document.getElementById(btn.dataset.togglePassword);
      if (!input) return;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
      btn.innerHTML = `<i data-lucide="${show ? "eye-off" : "eye"}" class="h-4 w-4"></i>`;
      refreshIcons();
    });
  });
}

function _authCardShell({ title, subtitle, bodyHtml }) {
  const configBanner = !isAwsConfigured()
    ? renderAlert(
        "AWS Cognito & API Gateway are not configured yet. Update frontend/js/config.js after deploying infrastructure (Phase 7).",
        "warning"
      )
    : "";

  return `
    <div class="flex min-h-screen flex-col justify-center bg-neutral-50 px-4 py-12 sm:px-6 lg:px-8">
      <div class="mx-auto w-full max-w-md">
        <div class="mb-6 flex items-center justify-center gap-2.5">
          <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white">
            <i data-lucide="graduation-cap" class="h-5 w-5"></i>
          </div>
          <span class="text-xl font-semibold tracking-tight text-neutral-900">ExamPulse</span>
        </div>

        <div class="rounded-xl border border-neutral-200 bg-white p-6 shadow-xs sm:p-8">
          <div class="mb-6">
            <h1 class="text-xl font-semibold text-neutral-900">${escapeHtml(title)}</h1>
            <p class="mt-1 text-sm text-neutral-600">${escapeHtml(subtitle)}</p>
          </div>

          ${configBanner ? `<div class="mb-5">${configBanner}</div>` : ""}
          <div id="auth-feedback" class="mb-4 hidden"></div>
          ${bodyHtml}
        </div>
      </div>
    </div>
  `;
}

function _showFeedback(message, type = "error") {
  const box = document.getElementById("auth-feedback");
  if (!box) return;
  box.classList.remove("hidden");
  box.innerHTML = renderAlert(message, type);
}

export function renderLoginView(container, navigate) {
  container.innerHTML = _authCardShell({
    title: "Sign in to your account",
    subtitle: "Access your examinations, results, and academic dashboard.",
    bodyHtml: `
      <form id="login-form" class="space-y-4">
        <div>
          <label for="login-email" class="block text-sm font-medium text-neutral-700">Email address</label>
          <input id="login-email" type="email" required autocomplete="email"
            placeholder="you@institution.edu"
            class="mt-1.5 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20" />
        </div>
        <div>
          <div class="flex items-center justify-between">
            <label for="login-password" class="block text-sm font-medium text-neutral-700">Password</label>
            <a href="#/forgot-password" class="text-xs font-medium text-blue-600 hover:text-blue-700">Forgot password?</a>
          </div>
          ${_passwordFieldHtml({ id: "login-password", autocomplete: "current-password", placeholder: "Enter your password" })}
        </div>
        <button id="login-submit" type="submit"
          class="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/40 disabled:opacity-60">
          Sign in
        </button>
      </form>
      <p class="mt-6 text-center text-sm text-neutral-600">
        Don't have an account?
        <a href="#/register" class="font-medium text-blue-600 hover:text-blue-700">Create account</a>
      </p>
      <p class="mt-2 text-center text-xs text-neutral-500">
        <a href="#/admin/login" class="font-medium text-neutral-600 hover:text-blue-600">Administrator Sign In</a>
      </p>
    `,
  });
  refreshIcons();
  _bindPasswordToggles();

  const form = document.getElementById("login-form");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("login-submit");
    setButtonLoading(btn, true, "Signing in...");
    try {
      const email = document.getElementById("login-email").value;
      const password = document.getElementById("login-password").value;
      await loginUser({ email, password }, fetchMyProfile);
      showToast("Signed in successfully.", "success");
      navigate("#/dashboard");
    } catch (err) {
      _showFeedback(err.message || "Unable to sign in.");
    } finally {
      setButtonLoading(btn, false);
    }
  });
}

export function renderAdminLoginView(container, navigate) {
  container.innerHTML = _authCardShell({
    title: "Administrator Sign In",
    subtitle: "Sign in with an Admin account to manage users and approve teachers.",
    bodyHtml: `
      <form id="admin-login-form" class="space-y-4">
        <div>
          <label for="admin-email" class="block text-sm font-medium text-neutral-700">Admin email address</label>
          <input id="admin-email" type="email" required autocomplete="email"
            placeholder="admin@institution.edu"
            class="mt-1.5 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20" />
        </div>
        <div>
          <label for="admin-password" class="block text-sm font-medium text-neutral-700">Password</label>
          ${_passwordFieldHtml({ id: "admin-password", autocomplete: "current-password", placeholder: "Enter admin password" })}
        </div>
        <button id="admin-login-submit" type="submit"
          class="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/40 disabled:opacity-60">
          Sign in as Administrator
        </button>
      </form>
      <p class="mt-6 text-center text-sm text-neutral-600">
        <a href="#/login" class="font-medium text-blue-600 hover:text-blue-700">Back to standard sign in</a>
      </p>
    `,
  });
  refreshIcons();
  _bindPasswordToggles();

  const form = document.getElementById("admin-login-form");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("admin-login-submit");
    setButtonLoading(btn, true, "Verifying admin...");
    try {
      const email = document.getElementById("admin-email").value;
      const password = document.getElementById("admin-password").value;
      const user = await loginUser({ email, password }, fetchMyProfile);
      if (user?.role !== "ADMIN") {
        const { clearSession } = await import("../auth.js");
        clearSession();
        throw new Error("Access denied: This account does not have Administrator privileges.");
      }
      showToast("Signed in as Administrator.", "success");
      navigate("#/admin/users");
    } catch (err) {
      _showFeedback(err.message || "Unable to sign in.");
    } finally {
      setButtonLoading(btn, false);
    }
  });
}

export function renderRegisterView(container, navigate) {
  container.innerHTML = _authCardShell({
    title: "Create an account",
    subtitle: "Register as a Student or Faculty / Teacher.",
    bodyHtml: `
      <form id="register-form" class="space-y-4">
        <div>
          <label for="reg-name" class="block text-sm font-medium text-neutral-700">Full name</label>
          <input id="reg-name" type="text" required autocomplete="name"
            placeholder="Dr. Aarav Sharma"
            class="mt-1.5 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20" />
        </div>
        <div>
          <label for="reg-email" class="block text-sm font-medium text-neutral-700">Institutional email</label>
          <input id="reg-email" type="email" required autocomplete="email"
            placeholder="you@institution.edu"
            class="mt-1.5 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20" />
        </div>
        <div>
          <label for="reg-role" class="block text-sm font-medium text-neutral-700">Account type</label>
          <select id="reg-role"
            class="mt-1.5 block w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20">
            <option value="STUDENT">Student</option>
            <option value="TEACHER">Teacher / Faculty (Requires Admin Approval)</option>
          </select>
        </div>
        <div>
          <label for="reg-password" class="block text-sm font-medium text-neutral-700">Password</label>
          ${_passwordFieldHtml({ id: "reg-password", autocomplete: "new-password", placeholder: "Minimum 8 characters", minlength: "8" })}
        </div>
        <button id="reg-submit" type="submit"
          class="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/40 disabled:opacity-60">
          Create account
        </button>
      </form>
      <p class="mt-6 text-center text-sm text-neutral-600">
        Already registered?
        <a href="#/login" class="font-medium text-blue-600 hover:text-blue-700">Sign in</a>
      </p>
    `,
  });
  refreshIcons();
  _bindPasswordToggles();

  document.getElementById("register-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("reg-submit");
    setButtonLoading(btn, true, "Creating account...");
    try {
      const fullName = document.getElementById("reg-name").value;
      const email = document.getElementById("reg-email").value;
      const role = document.getElementById("reg-role").value;
      const password = document.getElementById("reg-password").value;

      await registerUser({ fullName, email, password, role });
      showToast("Verification code sent to your email.", "success");
      navigate(`#/verify?email=${encodeURIComponent(email.trim().toLowerCase())}`);
    } catch (err) {
      _showFeedback(err.message || "Registration failed.");
    } finally {
      setButtonLoading(btn, false);
    }
  });
}

export function renderVerifyView(container, navigate, prefillEmail = "") {
  container.innerHTML = _authCardShell({
    title: "Verify your email",
    subtitle: "Enter the 6-digit verification code sent to your email address.",
    bodyHtml: `
      <form id="verify-form" class="space-y-4">
        <div>
          <label for="ver-email" class="block text-sm font-medium text-neutral-700">Email address</label>
          <input id="ver-email" type="email" required value="${escapeHtml(prefillEmail)}"
            class="mt-1.5 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20" />
        </div>
        <div>
          <label for="ver-code" class="block text-sm font-medium text-neutral-700">Verification code</label>
          <input id="ver-code" type="text" required inputmode="numeric" placeholder="123456"
            class="mt-1.5 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20" />
        </div>
        <button id="ver-submit" type="submit"
          class="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60">
          Verify email
        </button>
      </form>
      <div class="mt-4 flex items-center justify-between text-sm">
        <button id="resend-code-btn" type="button" class="font-medium text-blue-600 hover:text-blue-700">
          Resend code
        </button>
        <a href="#/login" class="text-neutral-600 hover:text-neutral-900">Back to sign in</a>
      </div>
    `,
  });
  refreshIcons();

  document.getElementById("verify-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("ver-submit");
    setButtonLoading(btn, true, "Verifying...");
    try {
      const email = document.getElementById("ver-email").value;
      const code = document.getElementById("ver-code").value;
      await confirmRegistration({ email, code });
      showToast("Email verified. You can now sign in.", "success");
      navigate("#/login");
    } catch (err) {
      _showFeedback(err.message || "Verification failed.");
    } finally {
      setButtonLoading(btn, false);
    }
  });

  document.getElementById("resend-code-btn").addEventListener("click", async () => {
    const email = document.getElementById("ver-email").value;
    if (!email) {
      _showFeedback("Enter your email address first.");
      return;
    }
    try {
      await resendConfirmationCode(email);
      _showFeedback("A new verification code has been sent.", "success");
    } catch (err) {
      _showFeedback(err.message || "Could not resend code.");
    }
  });
}

export function renderForgotPasswordView(container, navigate) {
  container.innerHTML = _authCardShell({
    title: "Forgot your password?",
    subtitle: "We'll send a password reset code to your registered email.",
    bodyHtml: `
      <form id="forgot-form" class="space-y-4">
        <div>
          <label for="forgot-email" class="block text-sm font-medium text-neutral-700">Email address</label>
          <input id="forgot-email" type="email" required
            class="mt-1.5 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20" />
        </div>
        <button id="forgot-submit" type="submit"
          class="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60">
          Send reset code
        </button>
      </form>
      <p class="mt-6 text-center text-sm text-neutral-600">
        <a href="#/login" class="font-medium text-blue-600 hover:text-blue-700">Back to sign in</a>
      </p>
    `,
  });
  refreshIcons();

  document.getElementById("forgot-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("forgot-submit");
    setButtonLoading(btn, true, "Sending...");
    try {
      const email = document.getElementById("forgot-email").value;
      await forgotPassword(email);
      showToast("Reset code sent to your email.", "success");
      navigate(`#/reset-password?email=${encodeURIComponent(email.trim().toLowerCase())}`);
    } catch (err) {
      _showFeedback(err.message || "Unable to initiate password reset.");
    } finally {
      setButtonLoading(btn, false);
    }
  });
}

export function renderResetPasswordView(container, navigate, prefillEmail = "") {
  container.innerHTML = _authCardShell({
    title: "Reset password",
    subtitle: "Enter your verification code and choose a new password.",
    bodyHtml: `
      <form id="reset-form" class="space-y-4">
        <div>
          <label for="reset-email" class="block text-sm font-medium text-neutral-700">Email address</label>
          <input id="reset-email" type="email" required value="${escapeHtml(prefillEmail)}"
            class="mt-1.5 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20" />
        </div>
        <div>
          <label for="reset-code" class="block text-sm font-medium text-neutral-700">Verification code</label>
          <input id="reset-code" type="text" required inputmode="numeric"
            class="mt-1.5 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20" />
        </div>
        <div>
          <label for="reset-password" class="block text-sm font-medium text-neutral-700">New password</label>
          ${_passwordFieldHtml({ id: "reset-password", autocomplete: "new-password", minlength: "8" })}
        </div>
        <button id="reset-submit" type="submit"
          class="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60">
          Update password
        </button>
      </form>
    `,
  });
  refreshIcons();
  _bindPasswordToggles();

  document.getElementById("reset-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = document.getElementById("reset-submit");
    setButtonLoading(btn, true, "Updating...");
    try {
      const email = document.getElementById("reset-email").value;
      const code = document.getElementById("reset-code").value;
      const newPassword = document.getElementById("reset-password").value;
      await resetPassword({ email, code, newPassword });
      showToast("Password reset successful. Please sign in.", "success");
      navigate("#/login");
    } catch (err) {
      _showFeedback(err.message || "Unable to reset password.");
    } finally {
      setButtonLoading(btn, false);
    }
  });
}
