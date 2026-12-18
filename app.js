const STORAGE_KEY = "qnet_offline_v1";

function pad2(n) {
  return String(n).padStart(2, "0");
}

function toISO(dateObj) {
  return `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}-${pad2(dateObj.getDate())}`;
}

function todayISO() {
  return toISO(new Date());
}

function daysDiff(isoDate) {
  const now = new Date(todayISO() + "T00:00:00");
  const target = new Date(isoDate + "T00:00:00");
  return Math.round((target - now) / (1000 * 60 * 60 * 24));
}

function todayTurkishDayName() {
  const names = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
  return names[new Date().getDay()];
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        dailyGoalMinutes: Number(p.dailyGoalMinutes) || 90,
        darkMode: Boolean(p.darkMode),
        sessions: Array.isArray(p.sessions) ? p.sessions : [],
        tasks: Array.isArray(p.tasks) ? p.tasks : [],
        schedule: Array.isArray(p.schedule) ? p.schedule : []
      };
    }
  } catch (e) {}
  return {
    dailyGoalMinutes: 90,
    darkMode: false,
    sessions: [],
    tasks: [],
    schedule: []
  };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2000);
}

function playBeep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.value = 880;
    osc.connect(ctx.destination);
    osc.start();
    setTimeout(() => {
      osc.stop();
      ctx.close();
    }, 300);
  } catch (e) {}
}

let state = loadState();
let currentFilter = "all";
let currentTaskFilter = "all";
let summaryRange = "1";
let schedView = "all";
let selectedDateFilter = null;

const nowDate = new Date();
let calYear = nowDate.getFullYear();
let calMonth = nowDate.getMonth();

let timerTotalSec = 45 * 60;
let timerLeftSec = 45 * 60;
let timerInterval = null;

function applyTheme() {
  document.body.classList.toggle("dark", state.darkMode);
  document.getElementById("themeToggleBtn").textContent = state.darkMode ? "Açık Mod" : "Koyu Mod";
}

function formatTime(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function updateTimerUI() {
  document.getElementById("timerDisplay").textContent = formatTime(timerLeftSec);
  document.getElementById("startPauseBtn").textContent = timerInterval ? "Duraklat" : "Başlat";
}

function completeTimerAndLog() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  const lesson = document.getElementById("timerLesson").value.trim() || "Genel Ders";
  const topic = document.getElementById("timerTopic").value.trim() || "Odak Oturumu";
  const elapsedMin = Math.round((timerTotalSec - timerLeftSec) / 60);
  const mins = Math.max(1, elapsedMin || Math.round(timerTotalSec / 60));

  state.sessions.unshift({
    id: "s-" + Date.now(),
    lesson,
    topic,
    minutes: mins,
    date: todayISO(),
    status: "completed"
  });
  saveState();
  playBeep();
  timerLeftSec = timerTotalSec;
  updateTimerUI();
  renderAll();
  showToast(`Qnet: ${mins} dk kaydedildi (${lesson})`);
}

function renderWeeklySparkline() {
  const barsEl = document.getElementById("weeklySparkline");
  const labelsEl = document.getElementById("weeklySparkLabels");
  const dayShorts = ["Pzt", "Sal", "Çrş", "Prş", "Cum", "Cmt", "Paz"];

  const dayTotals = Array(7).fill(0);
  const dayDates = [];

  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    dayDates.push(toISO(d));
  }

  state.sessions.forEach(s => {
    if (s.status !== "completed") return;
    const idx = dayDates.indexOf(s.date);
    if (idx !== -1) {
      dayTotals[idx] += Number(s.minutes) || 0;
    }
  });

  const maxVal = Math.max(state.dailyGoalMinutes || 90, ...dayTotals, 1);

  barsEl.innerHTML = dayTotals.map(val => {
    const h = Math.max(8, Math.round((val / maxVal) * 86));
    return `
      <div class="spark-col">
        <span class="spark-val">${val > 0 ? val + "dk" : ""}</span>
        <div class="spark-bar" style="height: ${h}px;"></div>
      </div>
    `;
  }).join("");

  labelsEl.innerHTML = dayDates.map(iso => {
    const dt = new Date(iso + "T00:00:00");
    const label = dayShorts[(dt.getDay() + 6) % 7];
    return `<span>${label}</span>`;
  }).join("");

  const openTasks = state.tasks.filter(t => !t.done).length;
  document.getElementById("upcomingBadge").textContent = `${openTasks} bekleyen etkinlik`;
}

function renderTodayLessons() {
  const container = document.getElementById("todayLessonsStrip");
  const todayName = todayTurkishDayName();
  const items = state.schedule.filter(s => s.day === todayName);

  if (!items.length) {
    container.innerHTML = `<div class="empty" style="width:100%;">Bugün (${todayName}) için ders bloğu eklenmemiş.</div>`;
    return;
  }

  container.innerHTML = items.map(item => `
    <div class="today-lesson-card" style="background: ${item.color || "#2563eb"};">
      <div>${item.lesson}</div>
      <small>${item.time}${item.room ? " • " + item.room : ""}</small>
    </div>
  `).join("");
}

function renderSchedule() {
  const allDays = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
  const days = schedView === "weekday" ? allDays.slice(0, 5) : allDays;
  const board = document.getElementById("weeklyScheduleBoard");

  board.innerHTML = days.map(day => {
    const items = state.schedule.filter(s => s.day === day);
    const body = items.length
      ? items.map(item => `
          <div class="color-block" style="background: ${item.color || "#2563eb"};">
            <div>
              <div class="color-block-title">${item.lesson}</div>
              <div class="color-block-meta">${item.time}</div>
              ${item.room ? `<div class="color-block-meta">${item.room}</div>` : ""}
            </div>
            <button type="button" class="del-mini" data-del-sched="${item.id}">×</button>
          </div>
        `).join("")
      : `<div class="item-meta">Ders yok</div>`;

    return `
      <div class="day-col">
        <div class="day-title">${day}</div>
        ${body}
      </div>
    `;
  }).join("");

  renderTodayLessons();
}

function renderCalendar() {
  const monthNames = [
    "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
    "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"
  ];
  document.getElementById("calMonthLabel").textContent = `${monthNames[calMonth]} ${calYear}`;

  const grid = document.getElementById("calendarGrid");
  const firstDay = new Date(calYear, calMonth, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const today = todayISO();

  let html = "";
  for (let i = 0; i < startOffset; i++) {
    html += `<div class="cal-day empty-cell"></div>`;
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${calYear}-${pad2(calMonth + 1)}-${pad2(day)}`;
    const dayTasks = state.tasks.filter(t => t.dueDate === iso);
    const daySessions = state.sessions.filter(s => s.date === iso);

    const hasExam = dayTasks.some(t => t.type === "Sınav");
    const hasHw = dayTasks.some(t => t.type !== "Sınav");
    const hasSess = daySessions.length > 0;

    const classes = ["cal-day"];
    if (iso === today) classes.push("is-today");
    if (iso === selectedDateFilter) classes.push("is-selected");

    const dots = [
      hasExam ? `<span class="cal-dot exam"></span>` : "",
      hasHw ? `<span class="cal-dot hw"></span>` : "",
      hasSess ? `<span class="cal-dot session"></span>` : ""
    ].join("");

    html += `
      <button type="button" class="${classes.join(" ")}" data-cal-date="${iso}">
        <span>${day}</span>
        <span class="cal-dots">${dots}</span>
      </button>
    `;
  }

  grid.innerHTML = html;
  document.getElementById("selectedDateLabel").textContent = selectedDateFilter
    ? `Seçili gün: ${selectedDateFilter}`
    : "Seçili gün: Tümü";
}

function renderTasks() {
  const listEl = document.getElementById("taskList");
  const filtered = state.tasks
    .filter(t => {
      if (selectedDateFilter && t.dueDate !== selectedDateFilter) return false;
      if (currentTaskFilter === "open") return !t.done;
      if (currentTaskFilter === "done") return t.done;
      return true;
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  if (!filtered.length) {
    listEl.innerHTML = `<div class="empty">Bu görünümde ödev, sınav veya görev yok.</div>`;
    return;
  }

  listEl.innerHTML = filtered.map(t => {
    const kindKey = (t.type || "görev").toLowerCase();
    return `
      <div class="item ${t.done ? "done" : ""}">
        <div>
          <div class="item-title">
            <span class="badge-kind ${kindKey}">${t.type}</span>
            ${t.lesson} — ${t.title}
          </div>
          <div class="item-meta">Tarih: ${t.dueDate}</div>
        </div>
        <div class="row">
          <button type="button" class="small ${t.done ? "" : "success"}" data-toggle-task="${t.id}">
            ${t.done ? "Geri Al" : "Tamamla"}
          </button>
          <button type="button" class="small danger" data-del-task="${t.id}">Sil</button>
        </div>
      </div>
    `;
  }).join("");
}

function renderSubjectSummary() {
  const container = document.getElementById("subjectSummaryList");
  const map = {};

  state.sessions.forEach(s => {
    const diff = daysDiff(s.date);
    const inRange =
      summaryRange === "all" ||
      (summaryRange === "1" && diff === 0) ||
      (summaryRange === "7" && diff <= 0 && diff > -7) ||
      (summaryRange === "30" && diff <= 0 && diff > -30);

    if (!inRange) return;

    const key = (s.lesson || "Genel Ders").trim();
    if (!map[key]) map[key] = { lesson: key, completed: 0, planned: 0 };
    if (s.status === "completed") map[key].completed += Number(s.minutes) || 0;
    else map[key].planned += Number(s.minutes) || 0;
  });

  const items = Object.values(map).sort((a, b) => (b.completed + b.planned) - (a.completed + a.planned));
  if (!items.length) {
    container.innerHTML = `<div class="empty">Bu dönem için ders özeti verisi yok.</div>`;
    return;
  }

  container.innerHTML = items.map(item => {
    const total = item.completed + item.planned;
    const pct = total > 0 ? Math.round((item.completed / total) * 100) : 0;
    const barColor = pct >= 80 ? "var(--success)" : "var(--accent)";
    return `
      <div class="item" style="display: grid; gap: 6px;">
        <div class="row between" style="width: 100%;">
          <div class="item-title">${item.lesson}</div>
          <div class="item-meta">Tamamlanan: <strong>${item.completed} dk</strong> / Toplam: ${total} dk (%${pct})</div>
        </div>
        <div class="progress-bar" style="margin-top: 0; width: 100%;">
          <div class="progress-fill" style="width: ${pct}%; background: ${barColor};"></div>
        </div>
      </div>
    `;
  }).join("");
}

function renderAll() {
  document.getElementById("todayHeading").textContent = `Bugün: ${todayTurkishDayName()} (${todayISO()})`;

  const goal1 = state.dailyGoalMinutes || 90;
  const goal7 = goal1 * 7;
  const goal30 = goal1 * 30;

  let sum1 = 0, sum7 = 0, sum30 = 0;
  state.sessions.forEach(s => {
    if (s.status !== "completed") return;
    const diff = daysDiff(s.date);
    if (diff === 0) sum1 += Number(s.minutes);
    if (diff <= 0 && diff > -7) sum7 += Number(s.minutes);
    if (diff <= 0 && diff > -30) sum30 += Number(s.minutes);
  });

  const pct1 = Math.min(100, Math.round((sum1 / goal1) * 100));
  const pct7 = Math.min(100, Math.round((sum7 / goal7) * 100));
  const pct30 = Math.min(100, Math.round((sum30 / goal30) * 100));

  document.getElementById("stat1d").textContent = `${sum1} dk`;
  document.getElementById("goal1dText").textContent = `Hedef: ${goal1} dk`;
  document.getElementById("pct1dLabel").textContent = `%${pct1}`;
  document.getElementById("bar1d").style.width = `${pct1}%`;

  document.getElementById("stat7d").textContent = `${sum7} dk`;
  document.getElementById("goal7dText").textContent = `Hedef: ${goal7} dk`;
  document.getElementById("pct7dLabel").textContent = `%${pct7}`;
  document.getElementById("bar7d").style.width = `${pct7}%`;

  document.getElementById("stat30d").textContent = `${sum30} dk`;
  document.getElementById("goal30dText").textContent = `Hedef: ${goal30} dk`;
  document.getElementById("pct30dLabel").textContent = `%${pct30}`;
  document.getElementById("bar30d").style.width = `${pct30}%`;

  document.getElementById("dailyGoalInput").value = goal1;

  const listEl = document.getElementById("sessionList");
  const filtered = state.sessions
    .filter(s => {
      if (selectedDateFilter && s.date !== selectedDateFilter) return false;
      const diff = daysDiff(s.date);
      if (currentFilter === "today") return diff === 0;
      if (currentFilter === "future") return diff > 0;
      if (currentFilter === "past") return diff < 0;
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  if (!filtered.length) {
    listEl.innerHTML = `<div class="empty">Bu görünümde henüz çalışma kaydı yok.</div>`;
  } else {
    listEl.innerHTML = filtered.map(s => {
      const isDone = s.status === "completed";
      return `
        <div class="item ${isDone ? "done" : ""}">
          <div>
            <div class="item-title">${s.lesson} — ${s.topic}</div>
            <div class="item-meta">${s.date} • ${s.minutes} dk • ${isDone ? "Tamamlandı" : "Planlandı"}</div>
          </div>
          <div class="row">
            <button class="small ${isDone ? "" : "success"}" type="button" data-toggle="${s.id}">
              ${isDone ? "Geri Al" : "Tamamla"}
            </button>
            <button class="small danger" type="button" data-delete="${s.id}">Sil</button>
          </div>
        </div>
      `;
    }).join("");
  }

  renderWeeklySparkline();
  renderSchedule();
  renderCalendar();
  renderTasks();
  renderSubjectSummary();
}

document.getElementById("dateInput").value = todayISO();
document.getElementById("taskDateInput").value = todayISO();

document.getElementById("themeToggleBtn").addEventListener("click", () => {
  state.darkMode = !state.darkMode;
  saveState();
  applyTheme();
});

document.querySelectorAll(".pill[data-jump]").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".pill[data-jump]").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    const target = document.getElementById(btn.dataset.jump);
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
  });
});

document.querySelectorAll("[data-sched-view]").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("[data-sched-view]").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    schedView = btn.dataset.schedView;
    renderSchedule();
  });
});

document.getElementById("scheduleForm").addEventListener("submit", e => {
  e.preventDefault();
  state.schedule.push({
    id: "sch-" + Date.now(),
    day: document.getElementById("dayInput").value,
    lesson: document.getElementById("schedLessonInput").value.trim(),
    time: document.getElementById("schedTimeInput").value.trim(),
    room: document.getElementById("schedRoomInput").value.trim(),
    color: document.getElementById("schedColorInput").value
  });
  saveState();
  e.target.reset();
  renderSchedule();
  showToast("Ders programına eklendi");
});

document.getElementById("weeklyScheduleBoard").addEventListener("click", e => {
  const delId = e.target.dataset.delSched;
  if (!delId) return;
  state.schedule = state.schedule.filter(item => item.id !== delId);
  saveState();
  renderSchedule();
  showToast("Ders silindi");
});

document.getElementById("prevMonthBtn").addEventListener("click", () => {
  calMonth--;
  if (calMonth < 0) {
    calMonth = 11;
    calYear--;
  }
  renderCalendar();
});

document.getElementById("nextMonthBtn").addEventListener("click", () => {
  calMonth++;
  if (calMonth > 11) {
    calMonth = 0;
    calYear++;
  }
  renderCalendar();
});

document.getElementById("calendarGrid").addEventListener("click", e => {
  const cell = e.target.closest("[data-cal-date]");
  if (!cell) return;
  const iso = cell.dataset.calDate;
  selectedDateFilter = selectedDateFilter === iso ? null : iso;
  renderCalendar();
  renderTasks();
  renderAll();
});

document.getElementById("clearDateFilterBtn").addEventListener("click", () => {
  selectedDateFilter = null;
  renderCalendar();
  renderTasks();
  renderAll();
});

document.getElementById("taskForm").addEventListener("submit", e => {
  e.preventDefault();
  state.tasks.unshift({
    id: "t-" + Date.now(),
    type: document.getElementById("taskTypeInput").value,
    lesson: document.getElementById("taskLessonInput").value.trim(),
    title: document.getElementById("taskTitleInput").value.trim(),
    dueDate: document.getElementById("taskDateInput").value,
    done: false
  });
  saveState();
  e.target.reset();
  document.getElementById("taskDateInput").value = todayISO();
  renderCalendar();
  renderTasks();
  renderWeeklySparkline();
  showToast("Ajandaya eklendi");
});

document.getElementById("taskList").addEventListener("click", e => {
  const toggleId = e.target.dataset.toggleTask;
  const delId = e.target.dataset.delTask;
  if (toggleId) {
    const t = state.tasks.find(item => item.id === toggleId);
    if (t) {
      t.done = !t.done;
      saveState();
      renderTasks();
      renderWeeklySparkline();
    }
  } else if (delId) {
    state.tasks = state.tasks.filter(item => item.id !== delId);
    saveState();
    renderCalendar();
    renderTasks();
    renderWeeklySparkline();
    showToast("Kayıt silindi");
  }
});

document.querySelectorAll("[data-task-filter]").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("[data-task-filter]").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentTaskFilter = btn.dataset.taskFilter;
    renderTasks();
  });
});

document.querySelectorAll("[data-preset]").forEach(btn => {
  btn.addEventListener("click", () => {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
    const m = Number(btn.dataset.preset);
    timerTotalSec = m * 60;
    timerLeftSec = timerTotalSec;
    document.getElementById("customMin").value = m;
    updateTimerUI();
  });
});

document.getElementById("setCustomBtn").addEventListener("click", () => {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  const m = Math.max(1, Math.min(240, Number(document.getElementById("customMin").value) || 45));
  timerTotalSec = m * 60;
  timerLeftSec = timerTotalSec;
  updateTimerUI();
});

document.getElementById("startPauseBtn").addEventListener("click", () => {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  } else {
    timerInterval = setInterval(() => {
      timerLeftSec--;
      if (timerLeftSec <= 0) {
        timerLeftSec = 0;
        completeTimerAndLog();
      } else {
        updateTimerUI();
      }
    }, 1000);
  }
  updateTimerUI();
});

document.getElementById("resetTimerBtn").addEventListener("click", () => {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  timerLeftSec = timerTotalSec;
  updateTimerUI();
});

document.getElementById("finishTimerBtn").addEventListener("click", completeTimerAndLog);

document.getElementById("saveGoalBtn").addEventListener("click", () => {
  const val = Math.max(10, Math.min(720, Number(document.getElementById("dailyGoalInput").value) || 90));
  state.dailyGoalMinutes = val;
  saveState();
  renderAll();
  showToast(`Günlük hedef ${val} dk`);
});

document.getElementById("addForm").addEventListener("submit", e => {
  e.preventDefault();
  state.sessions.unshift({
    id: "s-" + Date.now(),
    lesson: document.getElementById("lessonInput").value.trim(),
    topic: document.getElementById("topicInput").value.trim(),
    minutes: Number(document.getElementById("minutesInput").value),
    date: document.getElementById("dateInput").value,
    status: document.getElementById("statusInput").value
  });
  saveState();
  e.target.reset();
  document.getElementById("minutesInput").value = 45;
  document.getElementById("dateInput").value = todayISO();
  renderAll();
  showToast("Oturum eklendi");
});

document.getElementById("sessionList").addEventListener("click", e => {
  const toggleId = e.target.dataset.toggle;
  const deleteId = e.target.dataset.delete;
  if (toggleId) {
    const item = state.sessions.find(s => s.id === toggleId);
    if (item) {
      item.status = item.status === "completed" ? "planned" : "completed";
      saveState();
      renderAll();
    }
  } else if (deleteId) {
    state.sessions = state.sessions.filter(s => s.id !== deleteId);
    saveState();
    renderAll();
    showToast("Oturum silindi");
  }
});

document.querySelectorAll("[data-filter]").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll("[data-filter]").forEach(t => t.classList.remove("active"));
    tab.classList.add("active");
    currentFilter = tab.dataset.filter;
    renderAll();
  });
});

document.querySelectorAll("[data-summary-range]").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("[data-summary-range]").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    summaryRange = btn.dataset.summaryRange;
    renderSubjectSummary();
  });
});

document.getElementById("exportBtn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `qnet-yedek-${todayISO()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast("Qnet JSON yedeği indirildi");
});

document.getElementById("importBtn").addEventListener("click", () => {
  document.getElementById("importFile").click();
});

document.getElementById("importFile").addEventListener("change", e => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const p = JSON.parse(reader.result);
      if (Array.isArray(p.sessions)) {
        state = {
          dailyGoalMinutes: Number(p.dailyGoalMinutes) || 90,
          darkMode: Boolean(p.darkMode),
          sessions: p.sessions,
          tasks: Array.isArray(p.tasks) ? p.tasks : [],
          schedule: Array.isArray(p.schedule) ? p.schedule : []
        };
        saveState();
        applyTheme();
        renderAll();
        showToast("Qnet yedeği geri yüklendi");
      }
    } catch (err) {
      showToast("Geçersiz JSON dosyası");
    }
  };
  reader.readAsText(file);
  e.target.value = "";
});

applyTheme();
updateTimerUI();
renderAll();
