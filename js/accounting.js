// Accounting section of the admin page: money in and out, company expenses and subscriptions.
// Data lives under /accounting in the Realtime Database (admin only, see database.rules.json).
import { ref, push, update, remove, onValue, serverTimestamp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-database.js";

const $ = (id) => document.getElementById(id);
const php = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

const CATEGORIES = {
  in: ["Customer subscription", "Camera / equipment sale", "Installation & setup", "Other income"],
  out: ["Software & subscriptions", "Hosting & cloud", "Equipment & hardware", "Salaries & contractors", "Marketing", "Rent & utilities", "Internet & phone", "Taxes & fees", "Other expense"],
};
const CYCLES = {
  weekly: { label: "Weekly", perMonth: 52 / 12 },
  monthly: { label: "Monthly", perMonth: 1 },
  quarterly: { label: "Every 3 months", perMonth: 1 / 3 },
  yearly: { label: "Yearly", perMonth: 1 / 12 },
};

const ICONS = {
  check: '<path d="m5 12 5 5 9-10"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
};

// ---------- Small helpers ----------
function el(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
const pad = (n) => String(n).padStart(2, "0");
function todayStr() {
  const n = new Date();
  return `${n.getFullYear()}-${pad(n.getMonth() + 1)}-${pad(n.getDate())}`;
}
function shiftDays(s, n) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function addCycle(s, cycle) {
  if (cycle === "weekly") return shiftDays(s, 7);
  const months = cycle === "yearly" ? 12 : cycle === "quarterly" ? 3 : 1;
  const [y, m, d] = s.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  const t = new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay)));
  return t.toISOString().slice(0, 10);
}
function niceDate(s) {
  return s ? new Date(s + "T00:00:00").toLocaleDateString("en-PH", { dateStyle: "medium" }) : "";
}
const money = (n) => php.format(n);
const toList = (val) => Object.entries(val || {}).map(([id, d]) => ({ id, ...d }));

function iconButton(label, icon, onClick, tone = "") {
  const hover = tone === "danger" ? "hover:border-red-300 hover:bg-red-50 hover:text-red-700" : tone === "good" ? "text-green-700 hover:border-green-300 hover:bg-green-50" : "hover:bg-paper";
  const b = el("button", "inline-flex h-10 w-10 items-center justify-center rounded-xl border border-ink/15 transition focus:outline-none focus-visible:ring-4 focus-visible:ring-ball/50 " + hover);
  b.type = "button";
  b.title = label;
  b.setAttribute("aria-label", label);
  // Static SVG markup only, never user data
  b.insertAdjacentHTML("beforeend", `<svg viewBox="0 0 24 24" class="h-5 w-5 shrink-0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[icon]}</svg>`);
  b.addEventListener("click", onClick);
  return b;
}

// ---------- Main ----------
export function initAccounting({ db, showToast, confirmAction }) {
  let tx = [];
  let subs = [];
  let editingTx = null;
  let editingSub = null;

  // ----- Live data -----
  const showError = (err) => {
    console.error(err);
    $("acError").textContent = err.code === "PERMISSION_DENIED"
      ? "The database refused to load accounting data. Publish the updated rules from js/database.rules.json, then refresh."
      : "Couldn’t load accounting data. Check your connection and refresh.";
    $("acError").classList.remove("hidden");
  };
  const stops = [
    onValue(ref(db, "accounting/transactions"), (snap) => {
      tx = toList(snap.val()).sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || 0) - (a.createdAt || 0));
      $("acError").classList.add("hidden");
      render();
    }, showError),
    onValue(ref(db, "accounting/subscriptions"), (snap) => {
      subs = toList(snap.val()).sort((a, b) => (a.nextDue || "").localeCompare(b.nextDue || ""));
      render();
    }, showError),
  ];

  // ----- Filters -----
  function inPeriod(d) {
    const p = $("acPeriod").value;
    const t = todayStr();
    if (p === "all") return true;
    if (p === "month") return d.slice(0, 7) === t.slice(0, 7);
    if (p === "year") return d.slice(0, 4) === t.slice(0, 4);
    return d >= shiftDays(t, -29) && d <= t;
  }
  function visibleTx() {
    const term = $("acSearch").value.trim().toLowerCase();
    const type = $("acType").value;
    const cat = $("acCat").value;
    return tx.filter((t) =>
      inPeriod(t.date || "") &&
      (!type || t.type === type) &&
      (!cat || t.category === cat) &&
      [t.party, t.note, t.category].some((v) => String(v || "").toLowerCase().includes(term))
    );
  }

  // ----- Rendering -----
  function render() {
    const inPeriodTx = tx.filter((t) => inPeriod(t.date || ""));
    const totalIn = inPeriodTx.filter((t) => t.type === "in").reduce((s, t) => s + (t.amount || 0), 0);
    const totalOut = inPeriodTx.filter((t) => t.type === "out").reduce((s, t) => s + (t.amount || 0), 0);
    const net = totalIn - totalOut;
    $("acIn").textContent = money(totalIn);
    $("acOut").textContent = money(totalOut);
    $("acNet").textContent = money(net);
    $("acNet").classList.toggle("text-ball", net >= 0);
    $("acNet").classList.toggle("text-red-400", net < 0);

    const monthly = (type) => subs.filter((s) => s.active !== false && s.type === type).reduce((sum, s) => sum + (s.amount || 0) * (CYCLES[s.cycle]?.perMonth || 1), 0);
    $("acSubCost").textContent = money(monthly("out"));
    $("acSubIncome").textContent = `Customers pay ${money(monthly("in"))} a month`;

    renderChart();
    renderTx();
    renderSubs();
  }

  function renderChart() {
    const now = new Date();
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({ key: `${d.getFullYear()}-${pad(d.getMonth() + 1)}`, label: d.toLocaleDateString("en-PH", { month: "short" }), in: 0, out: 0 });
    }
    for (const t of tx) {
      const m = months.find((x) => x.key === (t.date || "").slice(0, 7));
      if (m) m[t.type] += t.amount || 0;
    }
    const max = Math.max(1, ...months.flatMap((m) => [m.in, m.out]));
    const cols = months.map((m) => {
      const col = el("div", "flex min-w-0 flex-1 flex-col items-center gap-2");
      const bars = el("div", "flex h-36 w-full items-end justify-center gap-1.5");
      col.title = `${m.label}: in ${money(m.in)}, out ${money(m.out)}`;
      for (const [value, color] of [[m.in, "bg-ball"], [m.out, "bg-ink"]]) {
        const bar = el("span", `block w-4 max-w-[40%] flex-1 rounded-t-lg sm:w-6 ${color}`);
        bar.style.height = value > 0 ? Math.max(3, (value / max) * 100) + "%" : "2px";
        if (!value) bar.style.opacity = ".15";
        bars.append(bar);
      }
      col.append(bars, el("span", "text-base font-light text-ink/60", m.label));
      return col;
    });
    $("acChart").replaceChildren(...cols);
  }

  function renderTx() {
    const shown = visibleTx();
    $("acTxCount").textContent = shown.length;
    $("acTx").replaceChildren(...shown.map(txRow));
    $("acTxEmpty").textContent = tx.length ? "Nothing matches these filters." : "No transactions yet. Add the first one.";
    $("acTxEmpty").classList.toggle("hidden", shown.length > 0);
  }

  function txRow(t) {
    const isIn = t.type === "in";
    const row = el("li", "flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4");
    const date = el("span", "w-28 shrink-0 text-base font-light text-ink/50", niceDate(t.date));
    const info = el("div", "min-w-0 flex-1 basis-48");
    info.append(
      el("p", "break-words text-lg font-medium leading-tight", t.party || t.category),
      el("p", "break-words text-base font-light text-ink/60", [t.category, t.note].filter(Boolean).join(" · "))
    );
    const amount = el("span", "shrink-0 text-lg font-semibold tabular-nums " + (isIn ? "text-green-700" : "text-red-700"), (isIn ? "+" : "−") + money(t.amount || 0));
    const actions = el("div", "flex gap-2");
    actions.append(
      iconButton("Edit", "edit", () => openTx(t)),
      iconButton("Delete", "trash", () => deleteTx(t), "danger")
    );
    row.append(date, info, amount, actions);
    return row;
  }

  function renderSubs() {
    const today = todayStr();
    $("acSubCount").textContent = subs.length;
    $("acSubs").replaceChildren(...subs.map((s) => {
      const isIn = s.type === "in";
      const active = s.active !== false;
      const row = el("li", "flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4");
      const info = el("div", "min-w-0 flex-1 basis-56");
      const top = el("div", "flex min-w-0 flex-wrap items-center gap-2");
      top.append(el("p", "break-words text-lg font-medium leading-tight", s.name || "Untitled"));
      top.append(el("span", "shrink-0 rounded-full px-2.5 py-0.5 text-sm font-medium " + (isIn ? "bg-green-50 text-green-800" : "bg-ball/20 text-ink"), isIn ? "Customer pays" : "We pay"));
      if (!active) top.append(el("span", "shrink-0 rounded-full bg-ink/10 px-2.5 py-0.5 text-sm font-medium text-ink/70", "Paused"));
      else if (s.nextDue && s.nextDue <= today) top.append(el("span", "shrink-0 rounded-full bg-red-50 px-2.5 py-0.5 text-sm font-medium text-red-700", s.nextDue === today ? "Due today" : "Overdue"));
      info.append(top, el("p", "break-words text-base font-light text-ink/60", [s.category, s.note].filter(Boolean).join(" · ")));

      const price = el("div", "shrink-0 sm:text-right");
      price.append(
        el("p", "text-lg font-semibold tabular-nums", `${money(s.amount || 0)} · ${CYCLES[s.cycle]?.label || ""}`),
        el("p", "text-base font-light text-ink/55", active ? `Next ${isIn ? "payment" : "bill"}: ${niceDate(s.nextDue)}` : "Not billing")
      );

      const actions = el("div", "flex gap-2");
      if (active) actions.append(iconButton(isIn ? "Mark received" : "Mark paid", "check", () => markPaid(s), "good"));
      actions.append(
        iconButton(active ? "Pause" : "Resume", active ? "pause" : "play", () => toggleActive(s)),
        iconButton("Edit", "edit", () => openSub(s)),
        iconButton("Delete", "trash", () => deleteSub(s), "danger")
      );
      row.append(info, price, actions);
      return row;
    }));
    $("acSubEmpty").classList.toggle("hidden", subs.length > 0);
  }

  // ----- Category dropdowns -----
  function fillSelect(select, options, selected, first) {
    const items = first ? [new Option(first, "")] : [];
    items.push(...options.map((c) => new Option(c, c)));
    select.replaceChildren(...items);
    select.value = options.includes(selected) ? selected : first ? "" : options[0];
  }
  fillSelect($("acCat"), [...CATEGORIES.in, ...CATEGORIES.out], "", "All categories");

  const radioValue = (name) => document.querySelector(`input[name="${name}"]:checked`).value;
  function setRadio(name, value) {
    document.querySelector(`input[name="${name}"][value="${value}"]`).checked = true;
  }
  function syncTxType() {
    const type = radioValue("txType");
    fillSelect($("txCategory"), CATEGORIES[type], $("txCategory").value);
    $("txPartyLabel").textContent = type === "in" ? "Customer (optional)" : "Paid to (optional)";
    type === "in" ? $("txParty").setAttribute("list", "acCustomers") : $("txParty").removeAttribute("list");
  }
  function syncSubType() {
    const type = radioValue("subType");
    fillSelect($("subCategory"), CATEGORIES[type], $("subCategory").value);
    $("subNameLabel").textContent = type === "in" ? "Customer" : "Service or vendor";
    type === "in" ? $("subName").setAttribute("list", "acCustomers") : $("subName").removeAttribute("list");
  }
  document.querySelectorAll('input[name="txType"]').forEach((r) => r.addEventListener("change", syncTxType));
  document.querySelectorAll('input[name="subType"]').forEach((r) => r.addEventListener("change", syncSubType));

  // ----- Transactions: add, edit, delete -----
  function openTx(t = null) {
    editingTx = t;
    $("txTitle").textContent = t ? "Edit transaction" : "Add transaction";
    setRadio("txType", t?.type || "in");
    fillSelect($("txCategory"), CATEGORIES[t?.type || "in"], t?.category);
    $("txAmount").value = t ? t.amount : "";
    $("txDate").value = t?.date || todayStr();
    $("txParty").value = t?.party || "";
    $("txNote").value = t?.note || "";
    syncTxType();
    if (t) $("txCategory").value = t.category;
    $("txMsg").className = "hidden";
    $("txDialog").showModal();
  }

  $("txForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const amount = Math.round(Number($("txAmount").value) * 100) / 100;
    const data = {
      type: radioValue("txType"),
      amount,
      date: $("txDate").value,
      category: $("txCategory").value,
      party: $("txParty").value.trim(),
      note: $("txNote").value.trim(),
    };
    if (!(amount > 0) || !data.date) return formMessage("txMsg", "Enter an amount above zero and a date.");
    $("txSave").disabled = true;
    try {
      if (editingTx) await update(ref(db, "accounting/transactions/" + editingTx.id), data);
      else await update(ref(db, "accounting/transactions/" + push(ref(db, "accounting/transactions")).key), { ...data, createdAt: serverTimestamp() });
      $("txDialog").close();
      showToast(editingTx ? "Transaction updated." : "Transaction added.");
    } catch (err) {
      console.error(err);
      formMessage("txMsg", saveError(err));
    } finally {
      $("txSave").disabled = false;
    }
  });

  async function deleteTx(t) {
    const ok = await confirmAction({
      title: "Delete transaction?",
      body: `${t.type === "in" ? "+" : "−"}${money(t.amount || 0)} on ${niceDate(t.date)} will be removed from your records.`,
      confirm: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await remove(ref(db, "accounting/transactions/" + t.id));
      showToast("Transaction deleted.");
    } catch (err) {
      console.error(err);
      showToast(saveError(err), false);
    }
  }

  // ----- Subscriptions: add, edit, pause, mark paid, delete -----
  function openSub(s = null) {
    editingSub = s;
    $("subTitle").textContent = s ? "Edit subscription" : "Add subscription";
    setRadio("subType", s?.type || "out");
    fillSelect($("subCategory"), CATEGORIES[s?.type || "out"], s?.category);
    $("subName").value = s?.name || "";
    $("subAmount").value = s ? s.amount : "";
    $("subCycle").value = s?.cycle || "monthly";
    $("subNext").value = s?.nextDue || todayStr();
    $("subNote").value = s?.note || "";
    syncSubType();
    if (s) $("subCategory").value = s.category;
    $("subMsg").className = "hidden";
    $("subDialog").showModal();
  }

  $("subForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const amount = Math.round(Number($("subAmount").value) * 100) / 100;
    const data = {
      type: radioValue("subType"),
      name: $("subName").value.trim(),
      amount,
      cycle: $("subCycle").value,
      nextDue: $("subNext").value,
      category: $("subCategory").value,
      note: $("subNote").value.trim(),
      active: editingSub ? editingSub.active !== false : true,
    };
    if (!data.name || !(amount > 0) || !data.nextDue) return formMessage("subMsg", "Enter a name, an amount above zero and the next billing date.");
    $("subSave").disabled = true;
    try {
      if (editingSub) await update(ref(db, "accounting/subscriptions/" + editingSub.id), data);
      else await update(ref(db, "accounting/subscriptions/" + push(ref(db, "accounting/subscriptions")).key), { ...data, createdAt: serverTimestamp() });
      $("subDialog").close();
      showToast(editingSub ? "Subscription updated." : "Subscription added.");
    } catch (err) {
      console.error(err);
      formMessage("subMsg", saveError(err));
    } finally {
      $("subSave").disabled = false;
    }
  });

  // Records the payment as a transaction and moves the next billing date forward, in one save
  async function markPaid(s) {
    const isIn = s.type === "in";
    const ok = await confirmAction({
      title: isIn ? "Mark as received?" : "Mark as paid?",
      body: `${money(s.amount || 0)} ${isIn ? "from" : "to"} ${s.name} will be added to your transactions dated today. The next date moves to ${niceDate(addCycle(s.nextDue, s.cycle))}.`,
      confirm: isIn ? "Mark received" : "Mark paid",
    });
    if (!ok) return;
    try {
      const key = push(ref(db, "accounting/transactions")).key;
      await update(ref(db, "accounting"), {
        ["transactions/" + key]: { type: s.type, amount: s.amount, date: todayStr(), category: s.category, party: s.name, note: `${CYCLES[s.cycle]?.label} subscription`, subscriptionId: s.id, createdAt: serverTimestamp() },
        ["subscriptions/" + s.id + "/nextDue"]: addCycle(s.nextDue, s.cycle),
      });
      showToast(isIn ? "Payment recorded as money in." : "Payment recorded as money out.");
    } catch (err) {
      console.error(err);
      showToast(saveError(err), false);
    }
  }

  async function toggleActive(s) {
    try {
      await update(ref(db, "accounting/subscriptions/" + s.id), { active: s.active === false });
      showToast(s.active === false ? `${s.name} resumed.` : `${s.name} paused.`);
    } catch (err) {
      console.error(err);
      showToast(saveError(err), false);
    }
  }

  async function deleteSub(s) {
    const ok = await confirmAction({
      title: "Delete subscription?",
      body: `${s.name} will be removed. Payments you already recorded stay in your transactions.`,
      confirm: "Delete",
      danger: true,
    });
    if (!ok) return;
    try {
      await remove(ref(db, "accounting/subscriptions/" + s.id));
      showToast("Subscription deleted.");
    } catch (err) {
      console.error(err);
      showToast(saveError(err), false);
    }
  }

  // ----- Export -----
  function csvCell(v) {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stops spreadsheets running a cell as a formula
    return `"${s.replace(/"/g, '""')}"`;
  }
  $("acExport").addEventListener("click", () => {
    const rows = visibleTx();
    if (!rows.length) return showToast("There are no transactions to export.", false);
    const lines = [["Date", "Type", "Category", "Customer / paid to", "Note", "Amount (PHP)"].map(csvCell).join(",")];
    for (const t of rows) lines.push([t.date, t.type === "in" ? "Money in" : "Money out", t.category, t.party, t.note, (t.type === "in" ? "" : "-") + (t.amount || 0).toFixed(2)].map(csvCell).join(","));
    const url = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `dinkcam-accounting-${todayStr()}.csv` });
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  // ----- Shared bits -----
  function formMessage(id, text) {
    $(id).textContent = text;
    $(id).className = "rounded-xl bg-red-50 px-4 py-3 text-base text-red-700";
  }
  function saveError(err) {
    return err.code === "PERMISSION_DENIED" ? "The database refused the change. Publish the updated rules from js/database.rules.json." : "Couldn’t save. Check your connection and try again.";
  }

  // Tabs
  document.querySelectorAll("[data-actab]").forEach((btn) => btn.addEventListener("click", () => {
    document.querySelectorAll("[data-actab]").forEach((b) => b.setAttribute("aria-selected", String(b === btn)));
    document.querySelectorAll("[data-acpanel]").forEach((p) => (p.hidden = p.dataset.acpanel !== btn.dataset.actab));
  }));

  $("acAddTx").addEventListener("click", () => openTx());
  $("acAddSub").addEventListener("click", () => openSub());
  ["txCancel", "subCancel"].forEach((id) => $(id).addEventListener("click", () => $(id).closest("dialog").close()));
  ["acPeriod", "acType", "acCat"].forEach((id) => $(id).addEventListener("change", render));
  $("acSearch").addEventListener("input", renderTx);

  return {
    // Suggests existing customers when typing a customer name
    setCustomers(list) {
      $("acCustomers").replaceChildren(...list.map((c) => new Option(c.name || c.email || "")));
    },
    stop() { stops.forEach((s) => s()); },
  };
}