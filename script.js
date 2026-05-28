'use strict';

/* ====== Storage ====== */
const DB_NAME = 'mood_tracker';
const STORE_NAME = 'entries';
let db = null;

function openDB() {
  return new Promise((resolve, reject) => {
    if (db) return resolve(db);
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE_NAME, { keyPath: 'date' });
      store.createIndex('date', 'date', { unique: true });
    };
    req.onsuccess = () => { db = req.result; resolve(db); };
    req.onerror = () => reject(req.error);
  });
}

async function getEntry(date) {
  await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(date);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => resolve(null);
  });
}

async function getAllEntries() {
  await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve([]);
  });
}

async function saveEntry(date, mood, note) {
  await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put({ date, mood, note, updatedAt: new Date().toISOString() });
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function deleteEntry(date) {
  await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(date);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

/* ====== Mood Labels / Emojis ====== */
const MOOD_MAP = {
  1: { emoji: '😣', label: 'とても悪い' },
  2: { emoji: '😟', label: '悪い' },
  3: { emoji: '😐', label: '普通' },
  4: { emoji: '🙂', label: '良い' },
  5: { emoji: '😄', label: 'とても良い' },
};

/* ====== Chart ====== */
let chartCanvas, ctx;
let chartMode = 'week';
let chartAnimFrame = null;

function initChart() {
  chartCanvas = document.getElementById('moodChart');
  ctx = chartCanvas.getContext('2d');
  setupChartCanvas();
}

function setupChartCanvas() {
  const rect = chartCanvas.parentElement.getBoundingClientRect();
  const w = Math.min(rect.width - 4, 600);
  const dpr = window.devicePixelRatio || 1;
  chartCanvas.width = w * dpr;
  chartCanvas.height = 280 * dpr;
  chartCanvas.style.width = w + 'px';
  chartCanvas.style.height = '280px';
  ctx.scale(dpr, dpr);
  chartCanvas._width = w;
}

async function drawChart() {
  if (chartAnimFrame) cancelAnimationFrame(chartAnimFrame);
  chartAnimFrame = requestAnimationFrame(async () => {
    const entries = await getAllEntries();
    const w = chartCanvas._width || 600;
    const h = 280;

    ctx.clearRect(0, 0, w, h);

    // Get recent entries
    const days = chartMode === 'week' ? 7 : 30;
    const now = new Date();
    const data = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dateStr = toDateStr(d);
      const entry = entries.find(e => e.date === dateStr);
      data.push({ date: dateStr, mood: entry ? entry.mood : null, display: entry ? formatShortDate(d) : formatShortDate(d) });
    }

    const padding = { top: 16, bottom: 28, left: 28, right: 12 };
    const chartW = w - padding.left - padding.right;
    const chartH = h - padding.top - padding.bottom;
    const stepX = chartW / (days - 1 || 1);

    // Grid lines
    ctx.strokeStyle = '#e8e0f0';
    ctx.lineWidth = 1;
    for (let v = 1; v <= 5; v++) {
      const y = padding.top + chartH - ((v - 1) / 4) * chartH;
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(w - padding.right, y);
      ctx.stroke();
      ctx.fillStyle = '#9ca3af';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(v, padding.left - 6, y + 4);
    }

    // Draw line
    const points = data.map((d, i) => ({
      x: padding.left + i * stepX,
      y: d.mood ? padding.top + chartH - ((d.mood - 1) / 4) * chartH : null,
    }));

    // Fill area
    ctx.beginPath();
    let started = false;
    for (const p of points) {
      if (p.y !== null) {
        if (!started) { ctx.moveTo(p.x, p.y); started = true; }
        else ctx.lineTo(p.x, p.y);
      }
    }
    if (started) {
      ctx.lineTo(points[points.length - 1].x, padding.top + chartH);
      ctx.lineTo(points[0].x, padding.top + chartH);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, padding.top, 0, padding.top + chartH);
      grad.addColorStop(0, 'rgba(124, 58, 237, 0.25)');
      grad.addColorStop(1, 'rgba(124, 58, 237, 0.02)');
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // Draw line segments
    ctx.strokeStyle = '#7c3aed';
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    started = false;
    for (const p of points) {
      if (p.y !== null) {
        if (!started) { ctx.moveTo(p.x, p.y); started = true; }
        else ctx.lineTo(p.x, p.y);
      }
    }
    ctx.stroke();

    // Draw dots
    for (const p of points) {
      if (p.y !== null) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#7c3aed';
        ctx.fill();
        ctx.strokeStyle = 'white';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    // X-axis labels (show every few)
    ctx.fillStyle = '#9ca3af';
    ctx.font = '9px sans-serif';
    ctx.textAlign = 'center';
    const labelEvery = chartMode === 'week' ? 1 : Math.max(1, Math.floor(days / 8));
    data.forEach((d, i) => {
      if (i % labelEvery === 0 || i === data.length - 1) {
        ctx.fillText(d.display, points[i].x, h - 4);
      }
    });
  });
}

/* ====== UI State ====== */
let selectedMood = null;
let currentDate = null;

function toDateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatShortDate(d) {
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function formatFullDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  const days = ['日', '月', '火', '水', '木', '金', '土'];
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日(${days[d.getDay()]})`;
}

const dateInput = {
  _date: new Date(),
  get today() { return this._date; },
  setToday(d) { this._date = d; },
};

/* ====== Entry UI ====== */
async function loadToday() {
  dateInput.setToday(new Date());
  const dateStr = toDateStr(dateInput.today);
  currentDate = dateStr;
  const entry = await getEntry(dateStr);
  const status = document.getElementById('todayStatus');
  const saveBtn = document.getElementById('saveBtn');

  // Reset mood selection visual
  document.querySelectorAll('.mood-btn').forEach(btn => btn.classList.remove('selected'));

  if (entry) {
    selectedMood = entry.mood;
    const btn = document.querySelector(`.mood-btn[data-value="${entry.mood}"]`);
    if (btn) btn.classList.add('selected');
    document.getElementById('noteInput').value = entry.note || '';
    status.textContent = `✅ 記録済み — ${MOOD_MAP[entry.mood].emoji} ${MOOD_MAP[entry.mood].label}`;
    status.className = 'status-text saved';
    saveBtn.textContent = '更新する';
    saveBtn.disabled = false;
  } else {
    selectedMood = null;
    document.getElementById('noteInput').value = '';
    status.textContent = '気分を選んで記録しましょう';
    status.className = 'status-text';
    saveBtn.textContent = '記録する';
    saveBtn.disabled = true;
  }
}

function handleMoodSelect(value) {
  selectedMood = value;
  document.querySelectorAll('.mood-btn').forEach(btn => {
    const isSelected = parseInt(btn.dataset.value) === value;
    btn.classList.toggle('selected', isSelected);
    btn.setAttribute('aria-checked', isSelected.toString());
  });
  document.getElementById('saveBtn').disabled = false;
}

async function handleSave() {
  if (!selectedMood) return;
  const note = document.getElementById('noteInput').value.trim();
  await saveEntry(currentDate, selectedMood, note);
  const status = document.getElementById('todayStatus');
  status.textContent = `✅ 保存完了！ ${MOOD_MAP[selectedMood].emoji} ${MOOD_MAP[selectedMood].label}`;
  status.className = 'status-text saved';
  document.getElementById('saveBtn').textContent = '更新する';
  await loadEntries();
  drawChart();
}

async function handleEdit(dateStr) {
  const entry = await getEntry(dateStr);
  if (!entry) return;
  selectedMood = entry.mood;
  currentDate = dateStr;
  document.querySelectorAll('.mood-btn').forEach(btn => {
    btn.classList.toggle('selected', parseInt(btn.dataset.value) === entry.mood);
  });
  document.getElementById('noteInput').value = entry.note || '';
  document.getElementById('saveBtn').disabled = false;
  document.getElementById('saveBtn').textContent = '更新する';
  document.getElementById('todayStatus').textContent = `✏️ ${formatFullDate(dateStr)} を編集中`;
  document.getElementById('todayStatus').className = 'status-text';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function handleDelete(dateStr) {
  const overlay = document.getElementById('deleteModal');
  overlay.classList.add('show');
  overlay.dataset.targetDate = dateStr;
}

function confirmDelete() {
  const overlay = document.getElementById('deleteModal');
  const dateStr = overlay.dataset.targetDate;
  deleteEntry(dateStr).then(() => {
    overlay.classList.remove('show');
    loadToday();
    loadEntries();
    drawChart();
  });
}

async function loadEntries() {
  const entries = await getAllEntries();
  const list = document.getElementById('entriesList');
  if (entries.length === 0) {
    list.innerHTML = '<div class="empty-state"><div class="empty-icon">📝</div><p>まだ記録がありません<br>今日の気分を記録しましょう</p></div>';
    return;
  }
  entries.sort((a, b) => b.date.localeCompare(a.date));
  list.innerHTML = entries.map(e => {
    const m = MOOD_MAP[e.mood] || { emoji: '❓', label: '不明' };
    const note = e.note ? `<p class="entry-note">${escapeHtml(e.note)}</p>` : '';
    return `
      <div class="entry-item">
        <div class="entry-emoji">${m.emoji}</div>
        <div class="entry-body">
          <div class="entry-date">${formatFullDate(e.date)} · ${m.label}</div>
          ${note}
        </div>
        <div class="entry-actions">
          <button onclick="handleEdit('${e.date}')" title="編集">✏️</button>
          <button onclick="handleDelete('${e.date}')" title="削除">🗑️</button>
        </div>
      </div>
    `;
  }).join('');
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

/* ====== Export ====== */
async function handleExport() {
  const entries = await getAllEntries();
  if (entries.length === 0) {
    alert('エクスポートできるデータがありません。');
    return;
  }
  const exportType = confirm('OK → CSV をダウンロード\nキャンセル → JSON をダウンロード');
  if (exportType) {
    // CSV
    const headers = 'date,mood,note\n';
    const rows = entries.sort((a, b) => a.date.localeCompare(b.date))
      .map(e => `${e.date},${e.mood},"${(e.note || '').replace(/"/g, '""')}"`).join('\n');
    downloadBlob(headers + rows, 'mood-tracker-export.csv', 'text/csv;charset=utf-8;');
  } else {
    // JSON
    const data = JSON.stringify(entries.sort((a, b) => a.date.localeCompare(b.date)), null, 2);
    downloadBlob(data, 'mood-tracker-export.json', 'application/json;charset=utf-8;');
  }
}

function downloadBlob(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/* ====== View Toggle ====== */
let viewMode = 'all'; // 'all' | 'chart'

function toggleView() {
  const chart = document.getElementById('chartSection');
  const entries = document.getElementById('entriesSection');
  if (viewMode === 'all') {
    viewMode = 'chart';
    entries.style.display = 'none';
    document.getElementById('viewToggle').textContent = '📋';
  } else {
    viewMode = 'all';
    entries.style.display = '';
    document.getElementById('viewToggle').textContent = '📊';
  }
}

/* ====== Service Worker 登録 ====== */
function registerSW() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/service-worker.js').catch(err => {
        console.warn('Service Worker registration failed:', err);
      });
    });
  }
}

/* ====== Init ====== */
document.addEventListener('DOMContentLoaded', async () => {
  initChart();
  registerSW();

  // Mood buttons
  document.querySelectorAll('.mood-btn').forEach(btn => {
    btn.addEventListener('click', () => handleMoodSelect(parseInt(btn.dataset.value)));
  });

  // Save
  document.getElementById('saveBtn').addEventListener('click', handleSave);

  // Chart mode toggle
  document.querySelectorAll('.chart-mode').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.chart-mode').forEach(b => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      chartMode = btn.dataset.mode;
      drawChart();
    });
  });

  // Export
  document.getElementById('exportBtn').addEventListener('click', handleExport);

  // View toggle
  document.getElementById('viewToggle').addEventListener('click', toggleView);

  // Delete modal
  document.getElementById('cancelDelete').addEventListener('click', () => {
    document.getElementById('deleteModal').classList.remove('show');
  });
  document.getElementById('confirmDelete').addEventListener('click', confirmDelete);
  document.getElementById('deleteModal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) e.target.classList.remove('show');
  });

  // ESCキーでモーダルを閉じる
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.getElementById('deleteModal').classList.remove('show');
    }
  });

  await loadToday();
  await loadEntries();
  drawChart();
});