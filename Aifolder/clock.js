
(() => {
  "use strict";

  // ---------- Constants & State ----------
  const RING_CIRCUMFERENCE = 2 * Math.PI * 168; // ~1055.58

  const WORLD_CITIES = [
    { id: "local", name: "Local Time", zone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    { id: "nyc", name: "New York", zone: "America/New_York" },
    { id: "lon", name: "London", zone: "Europe/London" },
    { id: "dxb", name: "Dubai", zone: "Asia/Dubai" },
    { id: "tok", name: "Tokyo", zone: "Asia/Tokyo" },
    { id: "syd", name: "Sydney", zone: "Australia/Sydney" },
  ];


const state = {
    mode: "clock", // 'clock' | 'stopwatch' | 'timer' | 'world'
    is24Hour: false,
    smoothSweep: true,
    soundEnabled: true,
    theme: "dark",
    selectedCityId: "local",

    // Stopwatch
    swRunning: false,
    swStartPerf: 0,
    swElapsed: 0,
    laps: [], // { num, split, total }

    // Timer
    timerTotalMs: 5 * 60 * 1000,
    timerRemainingMs: 5 * 60 * 1000,
    timerRunning: false,
    timerEndPerf: 0,
    timerAlarming: false,
  };

  // ---------- DOM References ----------
  const $ = (id) => document.getElementById(id);

  const el = {
    themeToggle: $("themeToggle"),
    themeLabel: $("themeLabel"),
    formatToggle: $("formatToggle"),
    sweepToggle: $("sweepToggle"),
    soundToggle: $("soundToggle"),

    tabButtons: document.querySelectorAll(".tab-btn"),
    panels: document.querySelectorAll(".panel-view"),

    dialTicks: $("dialTicks"),
    dialModeTag: $("dialModeTag"),
    dateDay: $("dateDay"),
    dateNum: $("dateNum"),
    hourHand: $("hourHand"),
    minuteHand: $("minuteHand"),
    secondHand: $("secondHand"),
    subdialHand: $("subdialHand"),
    subdialLabel: $("subdialLabel"),
    progressArc: $("progressArc"),
    watchBezel: document.querySelector(".watch-bezel"),
    pusherTop: $("pusherTop"),
    pusherBottom: $("pusherBottom"),

    // Clock
    clockTimezone: $("clockTimezone"),
    clockDigital: $("clockDigital"),
    clockAmPm: $("clockAmPm"),
    clockFullDate: $("clockFullDate"),
    dayOfYear: $("dayOfYear"),
    weekOfYear: $("weekOfYear"),
    utcOffset: $("utcOffset"),

    // Stopwatch
    swDisplay: $("swDisplay"),
    swStatus: $("swStatus"),
    swLapCount: $("swLapCount"),
    swStartBtn: $("swStartBtn"),
    swLapBtn: $("swLapBtn"),
    swResetBtn: $("swResetBtn"),
    lapsList: $("lapsList"),

    // Timer
    timerDisplay: $("timerDisplay"),
    timerStatus: $("timerStatus"),
    timerEndAt: $("timerEndAt"),
    timerInputs: $("timerInputs"),
    inputHours: $("inputHours"),
    inputMinutes: $("inputMinutes"),
    inputSeconds: $("inputSeconds"),
    timerStartBtn: $("timerStartBtn"),
    timerResetBtn: $("timerResetBtn"),
    presetBtns: document.querySelectorAll(".chip-btn"),

    // World
    worldList: $("worldList"),
  };

  // ---------- Web Audio Chime ----------
  let audioCtx = null;

  function playTone(freq = 880, duration = 0.08, type = "sine", gainVal = 0.06) {
    if (!state.soundEnabled) return;
    try {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return;
      if (!audioCtx) audioCtx = new AudioContextCtor();
      if (audioCtx.state === "suspended") audioCtx.resume();

      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch {
      // Ignore audio errors if blocked by browser policy
    }
  }

  function playAlarmChime() {
    if (!state.soundEnabled) return;
    [880, 1174.66, 1318.51].forEach((freq, idx) => {
      setTimeout(() => playTone(freq, 0.25, "triangle", 0.09), idx * 140);
    });
  }

  // ---------- Dial Construction ----------
  function buildDial() {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 60; i++) {
      const tick = document.createElement("div");
      tick.className = i % 5 === 0 ? "tick major" : "tick";
      tick.style.transform = `rotate(${i * 6}deg)`;
      frag.appendChild(tick);

      if (i % 5 === 0) {
        const hourNum = i === 0 ? 12 : i / 5;
        const angleRad = ((i * 6 - 90) * Math.PI) / 180;
        const radius = 128;
        const label = document.createElement("span");
        label.className = "tick-num";
        label.textContent = String(hourNum);
        label.style.left = `${158 + Math.cos(angleRad) * radius}px`;
        label.style.top = `${158 + Math.sin(angleRad) * radius}px`;
        frag.appendChild(label);
      }
    }
    el.dialTicks.appendChild(frag);
  }

  // ---------- Formatting Helpers ----------
  const pad2 = (n) => String(Math.floor(n)).padStart(2, "0");

  function formatStopwatch(ms) {
    const totalCs = Math.floor(ms / 10);
    const cs = totalCs % 100;
    const totalSec = Math.floor(totalCs / 100);
    const sec = totalSec % 60;
    const totalMin = Math.floor(totalSec / 60);
    const min = totalMin % 60;
    const hr = Math.floor(totalMin / 60);
    const prefix = hr > 0 ? `${pad2(hr)}:` : "";
    return { main: `${prefix}${pad2(min)}:${pad2(sec)}`, cs: pad2(cs) };
  }

  function formatTimer(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const hr = Math.floor(totalSec / 3600);
    const min = Math.floor((totalSec % 3600) / 60);
    const sec = totalSec % 60;
    return hr > 0 ? `${pad2(hr)}:${pad2(min)}:${pad2(sec)}` : `${pad2(min)}:${pad2(sec)}`;
  }

  function getTimePartsInZone(date, timeZone) {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour12: false,
      weekday: "short",
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(date);

    const map = {};
    for (const p of parts) {
      if (p.type !== "literal") map[p.type] = p.value;
    }

    const hour24 = Number(map.hour) % 24;
    return {
      hour24,
      minute: Number(map.minute),
      second: Number(map.second),
      weekday: map.weekday.toUpperCase(),
      day: map.day,
      month: map.month,
      year: map.year,
    };
  }

  function getDayAndWeekInfo(date) {
    const startOfYear = new Date(date.getFullYear(), 0, 1);
    const diffDays = Math.floor((date - startOfYear) / 86400000) + 1;

    // ISO-like week estimate
    const temp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = temp.getUTCDay() || 7;
    temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
    const week = Math.ceil(((temp - yearStart) / 86400000 + 1) / 7);

    const offsetMin = -date.getTimezoneOffset();
    const sign = offsetMin >= 0 ? "+" : "-";
    const absMin = Math.abs(offsetMin);
    const offsetStr = `UTC${sign}${pad2(Math.floor(absMin / 60))}:${pad2(absMin % 60)}`;

    return { dayOfYear: diffDays, week, offsetStr };
  }

  // ---------- Mode & Preferences ----------
  function setMode(mode) {
    state.mode = mode;
    el.tabButtons.forEach((btn) => {
      const active = btn.dataset.mode === mode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    el.panels.forEach((panel) => {
      panel.classList.toggle("active", panel.id === `panel-${mode}`);
    });

    const tags = {
      clock: "LOCAL TIME",
      stopwatch: "CHRONOGRAPH",
      timer: "COUNTDOWN",
      world: "WORLD TIME",
    };
    el.dialModeTag.textContent = tags[mode] || "CLOCKWATCH";

    if (mode !== "timer" && state.timerAlarming) {
      stopAlarmState();
    }
    playTone(660, 0.04, "sine", 0.03);
  }

  function loadPreferences() {
    try {
      const savedTheme = localStorage.getItem("cw_theme");
      if (savedTheme === "light" || savedTheme === "dark") {
        state.theme = savedTheme;
      }
      const saved24 = localStorage.getItem("cw_24h");
      if (saved24 !== null) state.is24Hour = saved24 === "true";

      const savedSweep = localStorage.getItem("cw_sweep");
      if (savedSweep !== null) state.smoothSweep = savedSweep === "true";
    } catch {
      // ignore storage access issues
    }
    applyPreferencesUI();
  }

  function applyPreferencesUI() {
    document.documentElement.setAttribute("data-theme", state.theme);
    el.themeLabel.textContent = state.theme === "dark" ? "Light" : "Dark";

    el.formatToggle.setAttribute("aria-pressed", String(state.is24Hour));
    el.formatToggle.querySelector(".btn-label").textContent = state.is24Hour ? "24H" : "12H";

    el.sweepToggle.setAttribute("aria-pressed", String(state.smoothSweep));
    el.sweepToggle.querySelector(".btn-label").textContent = state.smoothSweep ? "Sweep" : "Quartz";

    el.soundToggle.setAttribute("aria-pressed", String(state.soundEnabled));
    el.soundToggle.querySelector(".btn-label").textContent = state.soundEnabled ? "Sound: On" : "Sound: Off";
  }

  // ---------- Stopwatch Logic ----------
  function getStopwatchElapsed() {
    return state.swRunning ? state.swElapsed + (performance.now() - state.swStartPerf) : state.swElapsed;
  }

  function toggleStopwatch() {
    if (state.swRunning) {
      state.swElapsed = getStopwatchElapsed();
      state.swRunning = false;
      el.swStartBtn.textContent = "Resume";
      el.swStartBtn.classList.remove("running");
      el.swStatus.textContent = "PAUSED";
      el.swLapBtn.disabled = true;
      playTone(520, 0.06);
    } else {
      state.swStartPerf = performance.now();
      state.swRunning = true;
      el.swStartBtn.textContent = "Pause";
      el.swStartBtn.classList.add("running");
      el.swStatus.textContent = "RUNNING";
      el.swLapBtn.disabled = false;
      el.swResetBtn.disabled = false;
      playTone(780, 0.06);
    }
  }

  function recordLap() {
    if (!state.swRunning) return;
    const total = getStopwatchElapsed();
    const prevTotal = state.laps.length > 0 ? state.laps[0].total : 0;
    const split = total - prevTotal;

    state.laps.unshift({
      num: state.laps.length + 1,
      split,
      total,
    });

    el.swLapCount.textContent = `${state.laps.length} ${state.laps.length === 1 ? "LAP" : "LAPS"}`;
    renderLaps();
    playTone(980, 0.05);
  }

  function resetStopwatch() {
    state.swRunning = false;
    state.swElapsed = 0;
    state.laps = [];
    el.swStartBtn.textContent = "Start";
    el.swStartBtn.classList.remove("running");
    el.swStatus.textContent = "READY";
    el.swLapCount.textContent = "0 LAPS";
    el.swLapBtn.disabled = true;
    el.swResetBtn.disabled = true;
    el.swDisplay.innerHTML = '00:00.<span class="ms">00</span>';
    renderLaps();
    playTone(440, 0.06);
  }

  function renderLaps() {
    if (state.laps.length === 0) {
      el.lapsList.innerHTML = '<li class="laps-empty">Press Start, then Lap to record splits.</li>';
      return;
    }

    let fastestIdx = -1;
    let slowestIdx = -1;
    if (state.laps.length >= 2) {
      let minSplit = Infinity;
      let maxSplit = -Infinity;
      state.laps.forEach((lap, idx) => {
        if (lap.split < minSplit) {
          minSplit = lap.split;
          fastestIdx = idx;
        }
        if (lap.split > maxSplit) {
          maxSplit = lap.split;
          slowestIdx = idx;
        }
      });
    }

    el.lapsList.innerHTML = state.laps
      .map((lap, idx) => {
        const splitFmt = formatStopwatch(lap.split);
        const totalFmt = formatStopwatch(lap.total);
        const cls = idx === fastestIdx ? "fastest" : idx === slowestIdx ? "slowest" : "";
        return `
          <li class="lap-item ${cls}">
            <span>#${pad2(lap.num)}</span>
            <span>${splitFmt.main}.${splitFmt.cs}</span>
            <span>${totalFmt.main}.${totalFmt.cs}</span>
          </li>
        `;
      })
      .join("");
  }

  // ---------- Timer Logic ----------
  function syncTimerInputsToTotal() {
    const h = Math.min(23, Math.max(0, Number(el.inputHours.value) || 0));
    const m = Math.min(59, Math.max(0, Number(el.inputMinutes.value) || 0));
    const s = Math.min(59, Math.max(0, Number(el.inputSeconds.value) || 0));
    el.inputHours.value = h;
    el.inputMinutes.value = m;
    el.inputSeconds.value = s;

    const totalMs = (h * 3600 + m * 60 + s) * 1000;
    state.timerTotalMs = totalMs;
    state.timerRemainingMs = totalMs;
    el.timerDisplay.textContent = formatTimer(totalMs);
    el.presetBtns.forEach((b) => b.classList.toggle("active", Number(b.dataset.seconds) * 1000 === totalMs));
  }

  function applyTimerPreset(seconds) {
    if (state.timerRunning) return;
    stopAlarmState();
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    el.inputHours.value = h;
    el.inputMinutes.value = m;
    el.inputSeconds.value = s;
    syncTimerInputsToTotal();
    playTone(720, 0.04);
  }

  function stopAlarmState() {
    state.timerAlarming = false;
    el.watchBezel.classList.remove("alarm-ringing");
  }

  function toggleTimer() {
    stopAlarmState();

    if (state.timerRunning) {
      state.timerRemainingMs = Math.max(0, state.timerEndPerf - performance.now());
      state.timerRunning = false;
      el.timerStartBtn.textContent = "Resume";
      el.timerStartBtn.classList.remove("running");
      el.timerStatus.textContent = "PAUSED";
      el.timerEndAt.textContent = "";
      playTone(520, 0.06);
      return;
    }

    if (state.timerRemainingMs <= 0) {
      syncTimerInputsToTotal();
    }
    if (state.timerRemainingMs <= 0) return;

    state.timerEndPerf = performance.now() + state.timerRemainingMs;
    state.timerRunning = true;
    el.timerInputs.classList.add("locked");
    el.timerStartBtn.textContent = "Pause";
    el.timerStartBtn.classList.add("running");
    el.timerStatus.textContent = "RUNNING";

    const endDate = new Date(Date.now() + state.timerRemainingMs);
    el.timerEndAt.textContent = `Ends ${endDate.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      hour12: !state.is24Hour,
    })}`;
    playTone(780, 0.06);
  }

  function resetTimer() {
    stopAlarmState();
    state.timerRunning = false;
    el.timerInputs.classList.remove("locked");
    el.timerStartBtn.textContent = "Start";
    el.timerStartBtn.classList.remove("running");
    el.timerStatus.textContent = "STANDBY";
    el.timerEndAt.textContent = "";
    syncTimerInputsToTotal();
    playTone(440, 0.06);
  }

  // ---------- World Clock Rendering ----------
  function buildWorldList() {
    el.worldList.innerHTML = WORLD_CITIES.map(
      (c) => `
      <li class="world-item ${c.id === state.selectedCityId ? "selected" : ""}" data-city-id="${c.id}">
        <div>
          <div class="world-city">${c.name}</div>
          <div class="world-meta" id="wmeta-${c.id}">${c.zone}</div>
        </div>
        <div class="world-time" id="wtime-${c.id}">--:--</div>
      </li>
    `
    ).join("");

    el.worldList.querySelectorAll(".world-item").forEach((item) => {
      item.addEventListener("click", () => {
        state.selectedCityId = item.dataset.cityId;
        el.worldList.querySelectorAll(".world-item").forEach((li) => {
          li.classList.toggle("selected", li.dataset.cityId === state.selectedCityId);
        });
        playTone(700, 0.04);
      });
    });
  }

  function updateWorldList(now) {
    for (const city of WORLD_CITIES) {
      const parts = getTimePartsInZone(now, city.zone);
      const timeEl = $(`wtime-${city.id}`);
      const metaEl = $(`wmeta-${city.id}`);
      if (!timeEl || !metaEl) continue;

      if (state.is24Hour) {
        timeEl.textContent = `${pad2(parts.hour24)}:${pad2(parts.minute)}:${pad2(parts.second)}`;
      } else {
        const h12 = parts.hour24 % 12 || 12;
        const ampm = parts.hour24 >= 12 ? "PM" : "AM";
        timeEl.textContent = `${pad2(h12)}:${pad2(parts.minute)} ${ampm}`;
      }
      metaEl.textContent = `${parts.weekday}, ${parts.month} ${parts.day} · ${city.zone}`;
    }
  }

  // ---------- Main Animation Loop ----------
  function tick() {
    const now = new Date();
    const activeCity =
      state.mode === "world"
        ? WORLD_CITIES.find((c) => c.id === state.selectedCityId) || WORLD_CITIES[0]
        : WORLD_CITIES[0];

    const timeParts = getTimePartsInZone(now, activeCity.zone);

    // Date Window
    el.dateDay.textContent = timeParts.weekday;
    el.dateNum.textContent = timeParts.day;

    // Digital Clock Readout
    if (state.is24Hour) {
      el.clockDigital.textContent = `${pad2(timeParts.hour24)}:${pad2(timeParts.minute)}:${pad2(timeParts.second)}`;
      el.clockAmPm.classList.add("hidden");
    } else {
      const h12 = timeParts.hour24 % 12 || 12;
      el.clockDigital.textContent = `${pad2(h12)}:${pad2(timeParts.minute)}:${pad2(timeParts.second)}`;
      el.clockAmPm.classList.remove("hidden");
      el.clockAmPm.textContent = timeParts.hour24 >= 12 ? "PM" : "AM";
    }

    el.clockTimezone.textContent = activeCity.name.toUpperCase();
    el.clockFullDate.textContent = now.toLocaleDateString("en-US", {
      timeZone: activeCity.zone,
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    });

    const stats = getDayAndWeekInfo(now);
    el.dayOfYear.textContent = `${stats.dayOfYear}`;
    el.weekOfYear.textContent = `W${pad2(stats.week)}`;
    el.utcOffset.textContent = stats.offsetStr;

    // Stopwatch Update
    if (state.swRunning) {
      const elapsed = getStopwatchElapsed();
      const fmt = formatStopwatch(elapsed);
      el.swDisplay.innerHTML = `${fmt.main}.<span class="ms">${fmt.cs}</span>`;
    }

    // Timer Update
    if (state.timerRunning) {
      const rem = state.timerEndPerf - performance.now();
      if (rem <= 0) {
        state.timerRemainingMs = 0;
        state.timerRunning = false;
        state.timerAlarming = true;
        el.timerDisplay.textContent = "00:00";
        el.timerStatus.textContent = "TIME'S UP";
        el.timerEndAt.textContent = "";
        el.timerStartBtn.textContent = "Start";
        el.timerStartBtn.classList.remove("running");
        el.timerInputs.classList.remove("locked");
        el.watchBezel.classList.add("alarm-ringing");
        playAlarmChime();
      } else {
        state.timerRemainingMs = rem;
        el.timerDisplay.textContent = formatTimer(rem);
      }
    }

    // World Clock Update
    if (state.mode === "world") {
      updateWorldList(now);
    }

    // Analog Dial Hands & Progress Ring
    const ms = state.smoothSweep ? now.getMilliseconds() : 0;
    const secExact = timeParts.second + ms / 1000;
    const minExact = timeParts.minute + secExact / 60;
    const hrExact = (timeParts.hour24 % 12) + minExact / 60;

    if (state.mode === "stopwatch") {
      const elapsed = getStopwatchElapsed();
      const totalSec = elapsed / 1000;
      const totalMin = totalSec / 60;
      const csAngle = ((elapsed % 1000) / 1000) * 360;

      el.secondHand.style.transform = `rotate(${(totalSec % 60) * 6}deg)`;
      el.minuteHand.style.transform = `rotate(${(totalMin % 60) * 6}deg)`;
      el.hourHand.style.transform = `rotate(${((totalMin / 60) % 12) * 30}deg)`;
      el.subdialHand.style.transform = `rotate(${csAngle}deg)`;
      el.subdialLabel.textContent = "1/100";

      const ringRatio = (totalSec % 60) / 60;
      el.progressArc.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ringRatio));
    } else if (state.mode === "timer") {
      const ratio = state.timerTotalMs > 0 ? state.timerRemainingMs / state.timerTotalMs : 0;
      const remSec = state.timerRemainingMs / 1000;
      el.secondHand.style.transform = `rotate(${(remSec % 60) * 6}deg)`;
      el.minuteHand.style.transform = `rotate(${((remSec / 60) % 60) * 6}deg)`;
      el.hourHand.style.transform = `rotate(${((remSec / 3600) % 12) * 30}deg)`;
      el.subdialHand.style.transform = `rotate(${ratio * 360}deg)`;
      el.subdialLabel.textContent = "REM";
      el.progressArc.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ratio));
    } else {
      el.secondHand.style.transform = `rotate(${secExact * 6}deg)`;
      el.minuteHand.style.transform = `rotate(${minExact * 6}deg)`;
      el.hourHand.style.transform = `rotate(${hrExact * 30}deg)`;
      el.subdialHand.style.transform = `rotate(${secExact * 6}deg)`;
      el.subdialLabel.textContent = "60s";

      const secRatio = secExact / 60;
      el.progressArc.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - secRatio));
    }

    requestAnimationFrame(tick);
  }

  // ---------- Event Listeners ----------
  function bindEvents() {
    el.tabButtons.forEach((btn) => {
      btn.addEventListener("click", () => setMode(btn.dataset.mode));
    });

    el.themeToggle.addEventListener("click", () => {
      state.theme = state.theme === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("cw_theme", state.theme);
      } catch {}
      applyPreferencesUI();
      playTone(620, 0.04);
    });

    el.formatToggle.addEventListener("click", () => {
      state.is24Hour = !state.is24Hour;
      try {
        localStorage.setItem("cw_24h", String(state.is24Hour));
      } catch {}
      applyPreferencesUI();
      playTone(620, 0.04);
    });

    el.sweepToggle.addEventListener("click", () => {
      state.smoothSweep = !state.smoothSweep;
      try {
        localStorage.setItem("cw_sweep", String(state.smoothSweep));
      } catch {}
      applyPreferencesUI();
      playTone(620, 0.04);
    });

    el.soundToggle.addEventListener("click", () => {
      state.soundEnabled = !state.soundEnabled;
      applyPreferencesUI();
      if (state.soundEnabled) playTone(760, 0.05);
    });

    // Stopwatch
    el.swStartBtn.addEventListener("click", toggleStopwatch);
    el.swLapBtn.addEventListener("click", recordLap);
    el.swResetBtn.addEventListener("click", resetStopwatch);

    // Timer
    el.timerStartBtn.addEventListener("click", toggleTimer);
    el.timerResetBtn.addEventListener("click", resetTimer);
    el.presetBtns.forEach((btn) => {
      btn.addEventListener("click", () => applyTimerPreset(Number(btn.dataset.seconds)));
    });
    [el.inputHours, el.inputMinutes, el.inputSeconds].forEach((input) => {
      input.addEventListener("change", syncTimerInputsToTotal);
    });

    // Watch Case Physical Pushers
    el.pusherTop.addEventListener("click", () => {
      if (state.mode === "stopwatch") toggleStopwatch();
      else if (state.mode === "timer") toggleTimer();
      else setMode("stopwatch");
    });

    el.pusherBottom.addEventListener("click", () => {
      if (state.mode === "stopwatch") {
        if (state.swRunning) recordLap();
        else resetStopwatch();
      } else if (state.mode === "timer") {
        resetTimer();
      } else {
        setMode("timer");
      }
    });
  }

  // ---------- Init ----------
  function init() {
    buildDial();
    buildWorldList();
    loadPreferences();
    syncTimerInputsToTotal();
    bindEvents();
    requestAnimationFrame(tick);
  }

  init();
})();
