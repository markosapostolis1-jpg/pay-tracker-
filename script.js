const STORAGE_KEY = "pay-tracker-data";
const DAY_JOB_DATES = [5, 20];
const TIMELINE_WINDOW_DAYS = 45;
const STAT_WINDOW_DAYS = 30;

function loadData() {
  const fallback = { dayJob: { amount: 0, enabled: false }, subscriptions: [], secondJobPayments: [] };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      dayJob: { amount: Number(parsed.dayJob?.amount) || 0, enabled: !!parsed.dayJob?.enabled },
      subscriptions: Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [],
      secondJobPayments: Array.isArray(parsed.secondJobPayments) ? parsed.secondJobPayments : [],
    };
  } catch {
    return fallback;
  }
}

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

let data = loadData();

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function startOfDay(d) {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

function addDays(d, days) {
  const c = new Date(d);
  c.setDate(c.getDate() + days);
  return c;
}

function fmtMoney(n) {
  return "$" + Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtDateShort(d) {
  return { day: d.getDate(), month: d.toLocaleDateString(undefined, { month: "short" }) };
}

function nextMonthlyOccurrence(day, from) {
  let candidate = new Date(from.getFullYear(), from.getMonth(), day);
  if (candidate < from) candidate = new Date(from.getFullYear(), from.getMonth() + 1, day);
  return candidate;
}

function nextWeeklyOccurrence(weekday, from) {
  const currentWeekday = (from.getDay() + 6) % 7;
  const diff = (weekday - currentWeekday + 7) % 7;
  return addDays(from, diff);
}

function nextYearlyOccurrence(month, day, from) {
  let candidate = new Date(from.getFullYear(), month - 1, day);
  if (candidate < from) candidate = new Date(from.getFullYear() + 1, month - 1, day);
  return candidate;
}

function incrementByFrequency(date, frequency) {
  const c = new Date(date);
  if (frequency === "weekly") c.setDate(c.getDate() + 7);
  else if (frequency === "monthly") c.setMonth(c.getMonth() + 1);
  else if (frequency === "yearly") c.setFullYear(c.getFullYear() + 1);
  return c;
}

function occurrencesInWindow(firstNext, frequency, windowEnd) {
  const results = [];
  let current = firstNext;
  while (current <= windowEnd) {
    results.push(new Date(current));
    current = incrementByFrequency(current, frequency);
  }
  return results;
}

function buildTimeline() {
  const today = startOfDay(new Date());
  const windowEnd = addDays(today, TIMELINE_WINDOW_DAYS);
  const items = [];

  if (data.dayJob.enabled && data.dayJob.amount > 0) {
    for (const day of DAY_JOB_DATES) {
      const first = nextMonthlyOccurrence(day, today);
      for (const date of occurrencesInWindow(first, "monthly", windowEnd)) {
        items.push({ date, type: "income", label: "Day job payday", sub: `Paid on the ${day}${ordinalSuffix(day)}`, amount: data.dayJob.amount });
      }
    }
  }

  for (const sub of data.subscriptions) {
    let first;
    if (sub.frequency === "monthly") first = nextMonthlyOccurrence(sub.day, today);
    else if (sub.frequency === "weekly") first = nextWeeklyOccurrence(sub.day, today);
    else first = nextYearlyOccurrence(sub.month, sub.day, today);

    for (const date of occurrencesInWindow(first, sub.frequency, windowEnd)) {
      items.push({ date, type: "expense", label: sub.name, sub: frequencyLabel(sub), amount: sub.amount });
    }
  }

  items.sort((a, b) => a.date - b.date);
  return items;
}

function ordinalSuffix(n) {
  if (n >= 11 && n <= 13) return "th";
  switch (n % 10) {
    case 1: return "st";
    case 2: return "nd";
    case 3: return "rd";
    default: return "th";
  }
}

const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function frequencyLabel(sub) {
  if (sub.frequency === "monthly") return `Monthly, day ${sub.day}`;
  if (sub.frequency === "weekly") return `Weekly, ${WEEKDAY_NAMES[sub.day]}`;
  return `Yearly, ${MONTH_NAMES[sub.month - 1]} ${sub.day}`;
}

function renderStats(timeline) {
  const today = startOfDay(new Date());
  const statEnd = addDays(today, STAT_WINDOW_DAYS);

  const income = timeline
    .filter((i) => i.type === "income" && i.date <= statEnd)
    .reduce((sum, i) => sum + i.amount, 0);
  const expense = timeline
    .filter((i) => i.type === "expense" && i.date <= statEnd)
    .reduce((sum, i) => sum + i.amount, 0);

  document.getElementById("stat-income").textContent = fmtMoney(income);
  document.getElementById("stat-expense").textContent = fmtMoney(expense);
}

function renderTimeline() {
  const timeline = buildTimeline();
  renderStats(timeline);

  const list = document.getElementById("timeline-list");
  list.innerHTML = "";

  if (timeline.length === 0) {
    const li = document.createElement("li");
    li.className = "empty-hint";
    li.textContent = "Nothing coming up. Enable your day job payday or add a bill.";
    list.appendChild(li);
    return;
  }

  for (const item of timeline) {
    const li = document.createElement("li");
    li.className = `timeline-item ${item.type}`;
    const { day, month } = fmtDateShort(item.date);
    li.innerHTML = `
      <div class="timeline-date"><div class="day">${day}</div><div class="month">${month}</div></div>
      <div class="timeline-info">
        <div class="timeline-label">${escapeHtml(item.label)}</div>
        <div class="timeline-sub">${escapeHtml(item.sub)}</div>
      </div>
      <div class="timeline-amount">${item.type === "income" ? "+" : "-"}${fmtMoney(item.amount)}</div>
    `;
    list.appendChild(li);
  }
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

function renderSecondJob() {
  const list = document.getElementById("secondjob-list");
  list.innerHTML = "";

  const sorted = [...data.secondJobPayments].sort((a, b) => new Date(b.date) - new Date(a.date));

  if (sorted.length === 0) {
    const li = document.createElement("li");
    li.className = "empty-hint";
    li.textContent = "No payments logged yet. Add one after your next shift.";
    list.appendChild(li);
  } else {
    for (const payment of sorted) {
      const li = document.createElement("li");
      li.className = "entry-item";
      const dateStr = new Date(payment.date + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
      li.innerHTML = `
        <div class="entry-main">
          <div class="entry-title">${dateStr}</div>
          ${payment.note ? `<div class="entry-sub">${escapeHtml(payment.note)}</div>` : ""}
        </div>
        <div class="entry-amount">+${fmtMoney(payment.amount)}</div>
        <button class="entry-delete" title="Delete">×</button>
      `;
      li.querySelector(".entry-delete").addEventListener("click", () => {
        data.secondJobPayments = data.secondJobPayments.filter((p) => p.id !== payment.id);
        saveData();
        renderSecondJob();
      });
      list.appendChild(li);
    }
  }

  const now = new Date();
  const monthTotal = data.secondJobPayments
    .filter((p) => {
      const d = new Date(p.date + "T00:00:00");
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    })
    .reduce((sum, p) => sum + p.amount, 0);
  const allTimeTotal = data.secondJobPayments.reduce((sum, p) => sum + p.amount, 0);

  document.getElementById("stat-secondjob-month").textContent = fmtMoney(monthTotal);
  document.getElementById("stat-secondjob-total").textContent = fmtMoney(allTimeTotal);
}

function renderBills() {
  const list = document.getElementById("bill-list");
  list.innerHTML = "";

  if (data.subscriptions.length === 0) {
    const li = document.createElement("li");
    li.className = "empty-hint";
    li.textContent = "No bills yet. Add a subscription or recurring payment.";
    list.appendChild(li);
    return;
  }

  const today = startOfDay(new Date());
  for (const sub of data.subscriptions) {
    let next;
    if (sub.frequency === "monthly") next = nextMonthlyOccurrence(sub.day, today);
    else if (sub.frequency === "weekly") next = nextWeeklyOccurrence(sub.day, today);
    else next = nextYearlyOccurrence(sub.month, sub.day, today);

    const li = document.createElement("li");
    li.className = "entry-item expense";
    li.innerHTML = `
      <div class="entry-main">
        <div class="entry-title">${escapeHtml(sub.name)}</div>
        <div class="entry-sub">${frequencyLabel(sub)} · next ${next.toLocaleDateString(undefined, { month: "short", day: "numeric" })}</div>
      </div>
      <div class="entry-amount">-${fmtMoney(sub.amount)}</div>
      <button class="entry-delete" title="Delete">×</button>
    `;
    li.querySelector(".entry-delete").addEventListener("click", () => {
      data.subscriptions = data.subscriptions.filter((s) => s.id !== sub.id);
      saveData();
      renderBills();
      renderTimeline();
    });
    list.appendChild(li);
  }
}

function renderAll() {
  renderTimeline();
  renderSecondJob();
  renderBills();
}

// Day job settings
const dayJobAmountInput = document.getElementById("dayjob-amount");
const dayJobEnabledInput = document.getElementById("dayjob-enabled");
dayJobAmountInput.value = data.dayJob.amount || "";
dayJobEnabledInput.checked = data.dayJob.enabled;

dayJobAmountInput.addEventListener("input", () => {
  data.dayJob.amount = Number(dayJobAmountInput.value) || 0;
  saveData();
  renderTimeline();
});
dayJobEnabledInput.addEventListener("change", () => {
  data.dayJob.enabled = dayJobEnabledInput.checked;
  saveData();
  renderTimeline();
});

// Second job form
const secondJobForm = document.getElementById("secondjob-form");
document.getElementById("secondjob-date").valueAsDate = new Date();

secondJobForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const amount = Number(document.getElementById("secondjob-amount").value);
  const date = document.getElementById("secondjob-date").value;
  const note = document.getElementById("secondjob-note").value.trim();
  if (!amount || !date) return;

  data.secondJobPayments.push({ id: uid(), amount, date, note });
  saveData();
  renderSecondJob();

  secondJobForm.reset();
  document.getElementById("secondjob-date").valueAsDate = new Date();
});

// Bill form
const billForm = document.getElementById("bill-form");
const billFrequency = document.getElementById("bill-frequency");
const billDay = document.getElementById("bill-day");
const billWeekday = document.getElementById("bill-weekday");
const billMonth = document.getElementById("bill-month");

function updateBillFormFields() {
  const freq = billFrequency.value;
  billDay.hidden = freq === "weekly";
  billWeekday.hidden = freq !== "weekly";
  billMonth.hidden = freq !== "yearly";
  billDay.placeholder = "Day of month";
}

billFrequency.addEventListener("change", updateBillFormFields);
updateBillFormFields();

billForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const name = document.getElementById("bill-name").value.trim();
  const amount = Number(document.getElementById("bill-amount").value);
  const frequency = billFrequency.value;
  if (!name || !amount) return;

  const sub = { id: uid(), name, amount, frequency };
  if (frequency === "monthly") {
    sub.day = Math.min(31, Math.max(1, Number(billDay.value) || 1));
  } else if (frequency === "weekly") {
    sub.day = Number(billWeekday.value);
  } else {
    sub.month = Number(billMonth.value);
    sub.day = Math.min(31, Math.max(1, Number(billDay.value) || 1));
  }

  data.subscriptions.push(sub);
  saveData();
  renderBills();
  renderTimeline();

  billForm.reset();
  updateBillFormFields();
});

// Tab navigation
for (const btn of document.querySelectorAll(".nav-btn")) {
  btn.addEventListener("click", () => {
    for (const b of document.querySelectorAll(".nav-btn")) b.classList.remove("active");
    for (const t of document.querySelectorAll(".tab")) t.classList.remove("active");
    btn.classList.add("active");
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add("active");
  });
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}

renderAll();
