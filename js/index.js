import { auth } from "./firebase.js";
import { blockIfDisabled, wasJustDisabled } from "./account-guard.js";
import {
  signInWithEmailAndPassword,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";

// Where to send people after a successful sign in
const ADMIN_UID = "LeYDlvnFctNyCvNcIk1natyBMh93";
const ADMIN_URL = "admin.html";
const USER_URL = "dashboard.html";
const redirectFor = (user) => (user.uid === ADMIN_UID ? ADMIN_URL : USER_URL);
// Who people should contact when their account is disabled (change this!)
const SUPPORT_EMAIL = "support@dinkcam.com";

const $ = (id) => document.getElementById(id);
const form = $("loginForm");
const emailEl = $("email");
const passwordEl = $("password");
const emailError = $("emailError");
const passwordError = $("passwordError");
const formError = $("formError");
const submitBtn = $("submitBtn");
const submitLabel = $("submitLabel");
const spinner = $("spinner");

// ---------- Footer year ----------
const year = new Date().getFullYear();
$("year").textContent = year;
$("yearMobile").textContent = year;

// ---------- Show / hide password ----------
const toggle = $("togglePassword");
toggle.addEventListener("click", () => {
  const show = passwordEl.type === "password";
  passwordEl.type = show ? "text" : "password";
  toggle.setAttribute("aria-pressed", String(show));
  toggle.setAttribute("aria-label", show ? "Hide password" : "Show password");
  $("eyeOpen").classList.toggle("hidden", show);
  $("eyeClosed").classList.toggle("hidden", !show);
});

// ---------- Rally replay ----------
const playhead = $("playhead");
const trailAnim = $("trailAnim");
const ballMotion = $("ballMotion");

function playReplay() {
  playhead.classList.remove("playing");
  void playhead.offsetWidth; // restart the CSS animation
  playhead.classList.add("playing");
  try { trailAnim.beginElement(); ballMotion.beginElement(); } catch (_) {}
}
$("replayBtn").addEventListener("click", playReplay);
playReplay();

// ---------- Helpers ----------
function setFieldError(input, el, message) {
  el.textContent = message || "";
  el.classList.toggle("hidden", !message);
  input.setAttribute("aria-invalid", message ? "true" : "false");
  input.classList.toggle("border-red-400", !!message);
}

function showFormError(message) {
  formError.textContent = message;
  formError.classList.remove("hidden");
  formError.classList.remove("shake");
  void formError.offsetWidth;
  formError.classList.add("shake");
}

function clearErrors() {
  formError.classList.add("hidden");
  setFieldError(emailEl, emailError, "");
  setFieldError(passwordEl, passwordError, "");
}

function setLoading(loading) {
  submitBtn.disabled = loading;
  spinner.classList.toggle("hidden", !loading);
  submitLabel.textContent = loading ? "Signing in…" : "Sign in";
}

function friendlyError(code) {
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "That email and password don’t match. Please try again.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/user-disabled":
      return "This account has been disabled. Contact support for help.";
    case "auth/too-many-requests":
      return "Too many attempts. Wait a few minutes or reset your password.";
    case "auth/network-request-failed":
      return "Network error. Check your connection and try again.";
    default:
      return "We couldn’t sign you in. Please try again.";
  }
}

// ---------- Validation ----------
emailEl.addEventListener("input", () => setFieldError(emailEl, emailError, ""));
passwordEl.addEventListener("input", () => setFieldError(passwordEl, passwordError, ""));

function validate() {
  let ok = true;
  const email = emailEl.value.trim();
  if (!email) {
    setFieldError(emailEl, emailError, "Enter your email address.");
    ok = false;
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    setFieldError(emailEl, emailError, "Enter a valid email address.");
    ok = false;
  }
  if (!passwordEl.value) {
    setFieldError(passwordEl, passwordError, "Enter your password.");
    ok = false;
  }
  return ok;
}

// ---------- Disabled-account modal ----------
const modal = $("disabledModal");
let lastFocus = null;

function openDisabledModal() {
  const attempted = emailEl.value.trim();
  const subject = "Disabled DinkCam account";
  const body = `Hi DinkCam support,\n\nMy account${attempted ? " (" + attempted + ")" : ""} has been disabled and I can't sign in. Can you help me?\n\nThanks!`;
  const mailto = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  $("modalEmail").href = mailto;
  const link = $("supportEmailText");
  link.textContent = SUPPORT_EMAIL;
  link.href = `mailto:${SUPPORT_EMAIL}`;

  lastFocus = document.activeElement;
  modal.classList.add("show");
  modal.setAttribute("aria-hidden", "false");
  setTimeout(() => $("modalEmail").focus(), 50);
}

function closeDisabledModal() {
  modal.classList.remove("show");
  modal.setAttribute("aria-hidden", "true");
  if (lastFocus) lastFocus.focus();
}

$("modalCancel").addEventListener("click", closeDisabledModal);
$("modalEmail").addEventListener("click", () => setTimeout(closeDisabledModal, 150));
modal.addEventListener("click", (e) => { if (e.target === modal) closeDisabledModal(); });
document.addEventListener("keydown", (e) => {
  if (!modal.classList.contains("show")) return;
  if (e.key === "Escape") return closeDisabledModal();
  if (e.key === "Tab") { // keep focus inside the modal
    const items = [$("supportEmailText"), $("modalCancel"), $("modalEmail")];
    const i = items.indexOf(document.activeElement);
    e.preventDefault();
    items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus();
  }
});

// ---------- Success loading screen (fade in, ~2s, fade out, then redirect) ----------
function showSuccessScreen() {
  const overlay = $("successOverlay");
  overlay.setAttribute("aria-hidden", "false");
  overlay.classList.add("show");
  return new Promise((resolve) => setTimeout(resolve, 2000));
}

// ---------- Sign in ----------
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearErrors();
  if (!validate()) {
    (emailError.classList.contains("hidden") ? passwordEl : emailEl).focus();
    return;
  }

  setLoading(true);
  try {
    // "Keep me signed in" = survive browser restarts; otherwise just this tab session
    await setPersistence(
      auth,
      $("remember").checked ? browserLocalPersistence : browserSessionPersistence
    );
    const { user } = await signInWithEmailAndPassword(auth, emailEl.value.trim(), passwordEl.value);
    // Backup check: the database flag, in case the login itself wasn't disabled
    if (user.uid !== ADMIN_UID && (await blockIfDisabled(user))) {
      wasJustDisabled(); // already handled here, clear the flag
      openDisabledModal();
      setLoading(false);
      return;
    }
    submitLabel.textContent = "Signed in!";
    await showSuccessScreen();
    window.location.href = redirectFor(user);
  } catch (err) {
    console.error(err);
    if (err.code === "auth/user-disabled") openDisabledModal();
    else showFormError(friendlyError(err.code));
    setLoading(false);
    passwordEl.select();
  }
});

// Sent back here by dashboard.js because the account is disabled
if (wasJustDisabled()) openDisabledModal();

// If they're already signed in, skip the form
onAuthStateChanged(auth, (user) => {
  if (user && !submitBtn.disabled) window.location.href = redirectFor(user);
});