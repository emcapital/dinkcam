import { app, auth, db } from "./firebase.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth,
  setPersistence,
  inMemoryPersistence,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  deleteUser,
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { ref, set, update, onValue, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js";
import { initAccounting } from "./accounting.js";

const ADMIN_UID = "LeYDlvnFctNyCvNcIk1natyBMh93";
// Every new customer account starts with this password
const DEFAULT_PASSWORD = "123456";
const $ = (id) => document.getElementById(id);

// A second Firebase app just for creating accounts. Creating a user signs that
// user in, so doing it on the main app would kick the admin out.
const creatorAuth = getAuth(initializeApp(app.options, "account-creator"));

let customers = [];
let stopListening = null;
let accounting = null;

// ---------- Admin gate ----------
onAuthStateChanged(auth, (user) => {
  if (!user || user.uid !== ADMIN_UID) {
    if (stopListening) stopListening();
    if (accounting) accounting.stop();
    window.location.replace(user ? "dashboard.html" : "index.html");
    return;
  }
  $("adminEmail").textContent = user.email;
  document.body.style.visibility = "visible";
  if (!stopListening) listenForCustomers();
  if (!accounting) {
    accounting = initAccounting({ db, showToast, confirmAction });
    accounting.setCustomers(customers);
  }
});

// ---------- Log out (with confirmation) ----------
$("signOutBtn").addEventListener("click", () => {
  closeMenu();
  $("logoutDialog").returnValue = "";
  $("logoutDialog").showModal();
});
$("logoutDialog").addEventListener("close", () => {
  if ($("logoutDialog").returnValue === "logout") signOut(auth);
});

// ---------- Sidebar menu and page switching ----------
const TITLES = { overview: "Overview", customers: "Customers", accounting: "Accounting", create: "Create account" };

function subtitle(key) {
  if (key === "overview") {
    return new Date().toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric" });
  }
  if (key === "customers") return "Search and review every customer";
  if (key === "accounting") return "Money in, money out, expenses and subscriptions";
  return "Add a new customer to DinkCam";
}

function showView() {
  const key = TITLES[location.hash.slice(1)] ? location.hash.slice(1) : "overview";
  document.querySelectorAll("[data-view]").forEach((v) => (v.hidden = v.dataset.view !== key));
  document.querySelectorAll("[data-nav]").forEach((link, i) => {
    if (link.dataset.nav !== key) return link.removeAttribute("aria-current");
    link.setAttribute("aria-current", "page");
    // 48px link height + 4px gap
    $("indicator").style.transform = `translateY(${i * 52}px)`;
  });
  $("pageTitle").textContent = TITLES[key];
  $("pageSub").textContent = subtitle(key);
  closeMenu();
  window.scrollTo(0, 0);
}

function setMenu(open) {
  document.body.classList.toggle("menu-open", open);
  $("menuBtn").setAttribute("aria-expanded", String(open));
}
function closeMenu() { setMenu(false); }

$("menuBtn").addEventListener("click", () => setMenu(true));
$("scrim").addEventListener("click", closeMenu);
document.querySelectorAll("[data-nav]").forEach((link) => link.addEventListener("click", closeMenu));
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });
window.addEventListener("hashchange", showView);
showView();

// ---------- Overview numbers ----------
function countTo(node, target) {
  const from = Number(node.textContent) || 0;
  const start = performance.now();
  cancelAnimationFrame(node.frame);
  const step = (now) => {
    const t = Math.min(Math.max((now - start) / 800, 0), 1);
    node.textContent = Math.round(from + (target - from) * (1 - Math.pow(1 - t, 3)));
    if (t < 1) node.frame = requestAnimationFrame(step);
  };
  node.frame = requestAnimationFrame(step);
}

function renderOverview() {
  const now = new Date();
  const thisMonth = customers.filter((c) => {
    const d = new Date(c.createdAt || 0);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  });
  countTo($("statTotal"), customers.length);
  countTo($("statMonth"), thisMonth.length);
  countTo($("statPhone"), customers.filter((c) => c.phone).length);
  $("recent").replaceChildren(...customers.slice(0, 5).map((c, i) => customerRow(c, i, false)));
  $("recentEmpty").textContent = "No customers yet. Create the first account.";
  $("recentEmpty").classList.toggle("hidden", customers.length > 0);
}

// ---------- Fetch customers (updates live) ----------
function listenForCustomers() {
  stopListening = onValue(
    ref(db, "customers"),
    (snapshot) => {
      customers = Object.entries(snapshot.val() || {})
        .map(([uid, data]) => ({ uid, ...data }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      $("listError").classList.add("hidden");
      $("total").textContent = customers.length;
      renderList();
      renderOverview();
      if (accounting) accounting.setCustomers(customers);
    },
    (err) => {
      console.error(err);
      $("listStatus").classList.add("hidden");
      $("recentEmpty").textContent = "Couldn’t load customers.";
      $("listError").textContent = "Couldn’t load customers. Check your Realtime Database rules, then refresh.";
      $("listError").classList.remove("hidden");
    }
  );
}

// textContent (never innerHTML) so customer data can't inject code into the page
function el(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatDate(c) {
  return c.createdAt ? new Date(c.createdAt).toLocaleDateString("en-PH", { dateStyle: "medium" }) : "";
}

function avatar(c) {
  return el("span", "grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ball/20 text-lg font-semibold uppercase", String(c.name || "?").charAt(0));
}

// ---------- Row actions (reset password, disable account) ----------
let toastTimer;
function showToast(text, ok = true) {
  const t = $("toast");
  t.textContent = text;
  t.classList.toggle("bg-ink", ok);
  t.classList.toggle("bg-red-700", !ok);
  t.classList.remove("opacity-0", "translate-y-3");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add("opacity-0", "translate-y-3"), 4500);
}

function confirmAction({ title, body, confirm, danger }) {
  const d = $("actionDialog");
  $("actionTitle").textContent = title;
  $("actionBody").textContent = body;
  $("actionConfirm").textContent = confirm;
  $("actionConfirm").className = "min-h-12 rounded-xl px-2 text-base font-medium text-white " + (danger ? "bg-red-600 hover:bg-red-700" : "bg-ink hover:bg-black");
  d.returnValue = "";
  return new Promise((resolve) => {
    d.addEventListener("close", () => resolve(d.returnValue === "confirm"), { once: true });
    d.showModal();
  });
}

async function resetPassword(c) {
  if (!c.email) return showToast("This customer has no email on file.", false);
  const ok = await confirmAction({
    title: "Reset password?",
    body: `We’ll email ${c.email} a link to choose a new password.`,
    confirm: "Send email",
  });
  if (!ok) return;
  try {
    await sendPasswordResetEmail(auth, c.email);
    showToast(`Reset email sent to ${c.email}.`);
  } catch (err) {
    console.error(err);
    showToast(err.code === "auth/network-request-failed" ? "Network error. Check your connection and try again." : "Couldn’t send the reset email. Please try again.", false);
  }
}

// Disables or enables the login in Firebase Authentication (see api/set-disabled.js)
async function setLoginDisabled(uid, disabled) {
  const res = await fetch("/api/set-disabled", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${await auth.currentUser.getIdToken()}` },
    body: JSON.stringify({ uid, disabled }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err = new Error(body.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
}

async function toggleDisabled(c) {
  const disabling = !c.disabled;
  const ok = await confirmAction({
    title: disabling ? "Disable account?" : "Enable account?",
    body: disabling ? `${c.name || c.email} won’t be able to use DinkCam until you enable the account again.` : `${c.name || c.email} will be able to use DinkCam again.`,
    confirm: disabling ? "Disable" : "Enable",
    danger: disabling,
  });
  if (!ok) return;
  try {
    await setLoginDisabled(c.uid, disabling);
    // null removes the field when the account is enabled again
    await update(ref(db, "customers/" + c.uid), { disabled: disabling ? true : null, disabledAt: disabling ? serverTimestamp() : null });
    showToast(disabling ? `${c.name || c.email} is disabled.` : `${c.name || c.email} is enabled.`);
  } catch (err) {
    console.error(err);
    let msg = "Couldn’t update the account. Please try again.";
    if (err.code === "PERMISSION_DENIED") msg = "The database refused the change. Check your Realtime Database rules.";
    else if (err.status === 404 || err.status === 405) msg = "The /api/set-disabled endpoint isn’t running here (Live Server can’t run it). Open your Vercel URL or use `vercel dev`.";
    else if (err.status === 403) msg = "Not allowed: sign in as the admin account.";
    else if (err.status) msg = `Server error: ${err.message}`;
    showToast(msg, false);
  }
}

const ICONS = {
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
  unlock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>',
};

// Icon-only on tablet and desktop, icon and label on phones
function actionButton(label, icon, danger, onClick, good = false) {
  const b = el("button", "inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-ink/15 px-3 text-base font-medium transition focus:outline-none focus-visible:ring-4 focus-visible:ring-ball/50 md:w-10 md:px-0 " + (danger ? "hover:border-red-300 hover:bg-red-50 hover:text-red-700" : good ? "text-green-700 hover:border-green-300 hover:bg-green-50" : "hover:bg-paper"));
  b.type = "button";
  b.title = label;
  b.setAttribute("aria-label", label);
  // Static SVG markup only, never customer data
  b.insertAdjacentHTML("beforeend", `<svg viewBox="0 0 24 24" class="h-5 w-5 shrink-0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[icon]}</svg>`);
  b.append(el("span", "md:hidden", label));
  b.addEventListener("click", onClick);
  return b;
}

// wide = true: table row on tablet and desktop. wide = false: compact row for the overview.
function customerRow(c, index, wide) {
  const row = el("li", wide ? "cols px-5 py-4" : "flex items-center gap-4 px-5 py-4");
  row.style.setProperty("--i", Math.min(index, 8));
  const badge = () => el("span", "shrink-0 rounded-full bg-red-50 px-2.5 py-0.5 text-sm font-medium text-red-700", "Disabled");

  if (!wide) {
    row.append(avatar(c));
    const info = el("div", "min-w-0 flex-1");
    const top = el("div", "flex min-w-0 items-center gap-2");
    top.append(el("p", "truncate text-lg font-medium leading-tight", c.name || "No name"));
    if (c.disabled) top.append(badge());
    info.append(top, el("p", "truncate text-base font-light text-ink/60", c.email || c.phone || ""));
    row.append(info, el("span", "hidden shrink-0 text-base font-light text-ink/50 sm:block", formatDate(c)));
    return row;
  }

  // Customer
  const who = el("div", "flex min-w-0 items-center gap-3");
  const av = avatar(c);
  const name = el("p", "truncate text-lg font-medium leading-tight", c.name || "No name");
  who.append(av, name);
  if (c.disabled) who.append(badge());

  // Contact
  const contact = el("div", "mt-2 min-w-0 md:mt-0");
  contact.append(
    el("p", "truncate text-base", c.email || "No email"),
    el("p", "truncate text-base font-light text-ink/60", c.phone || "No phone number")
  );

  // Address
  const address = el("p", "mt-1 min-w-0 truncate text-base font-light text-ink/70 md:mt-0", c.address || "No address");

  // Joined
  const joined = el("p", "mt-1 text-base font-light text-ink/50 md:mt-0", formatDate(c));

  // Actions
  const actions = el("div", "mt-3 flex flex-wrap gap-2 md:mt-0 md:justify-end");
  actions.append(
    actionButton("Reset password", "key", false, () => resetPassword(c)),
    c.disabled
      ? actionButton("Enable account", "unlock", false, () => toggleDisabled(c), true)
      : actionButton("Disable account", "ban", true, () => toggleDisabled(c))
  );

  row.append(who, contact, address, joined, actions);
  return row;
}

function renderList() {
  const term = $("search").value.trim().toLowerCase();
  const shown = customers.filter((c) =>
    [c.name, c.email, c.phone, c.address].some((v) => String(v || "").toLowerCase().includes(term))
  );

  $("list").replaceChildren(...shown.map((c, i) => customerRow(c, i, true)));

  $("listStatus").textContent = customers.length ? "No customers match your search." : "No customers yet. Create the first account.";
  $("listStatus").classList.toggle("hidden", shown.length > 0);
}

$("search").addEventListener("input", renderList);

// ---------- Create a customer account ----------
function showMessage(text, ok) {
  const box = $("formMessage");
  box.textContent = text;
  box.className = "rounded-xl px-4 py-3 text-base " + (ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-700");
}

function friendlyError(err) {
  switch (err.code) {
    case "auth/email-already-in-use": return "That email already has an account.";
    case "auth/invalid-email": return "Please enter a valid email address.";
    case "auth/weak-password": return "Password must be at least 6 characters.";
    case "auth/network-request-failed": return "Network error. Check your connection and try again.";
    case "PERMISSION_DENIED": return "The database refused the save. Check your Realtime Database rules.";
    default: return "Couldn’t create the account. Please try again.";
  }
}

$("createForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const value = (id) => $(id).value.trim();
  const firstName = value("firstName");
  const lastName = value("lastName");
  const address = value("address");
  const phone = value("phone");
  const email = value("newEmail");
  const name = `${firstName} ${lastName}`;

  if (!firstName || !lastName || !address || !phone || !email) return showMessage("Please fill in all fields.", false);

  $("createBtn").disabled = true;
  $("createBtn").textContent = "Creating…";
  $("formMessage").className = "hidden";

  try {
    await setPersistence(creatorAuth, inMemoryPersistence);
    const { user } = await createUserWithEmailAndPassword(creatorAuth, email, DEFAULT_PASSWORD);
    try {
      // Saved by the admin's connection. The password is never stored in the database.
      await set(ref(db, "customers/" + user.uid), { firstName, lastName, name, address, phone, email, createdAt: serverTimestamp() });
    } catch (saveError) {
      // Undo the login so the same email can be tried again
      await deleteUser(user).catch(console.error);
      throw saveError;
    }
    form.reset();
    showMessage(`Account created for ${name}. Password: ${DEFAULT_PASSWORD}`, true);
  } catch (err) {
    console.error(err);
    showMessage(friendlyError(err), false);
  } finally {
    await signOut(creatorAuth).catch(() => {});
    $("createBtn").disabled = false;
    $("createBtn").textContent = "Create account";
  }
});