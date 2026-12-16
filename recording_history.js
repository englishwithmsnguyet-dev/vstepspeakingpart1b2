/* Auto-save student Speaking recordings in IndexedDB for playback across reloads. */
(function () {
  'use strict';
  if (typeof window === 'undefined' || window.__VSTEP_REC_HISTORY_LOADED__) return;
  window.__VSTEP_REC_HISTORY_LOADED__ = true;

  var DB_NAME = 'vstep_student_recordings_v1';
  var STORE_NAME = 'recordings';
  var DB_VERSION = 1;
  // shortcut: cap at 100 clips per site to avoid silent quota exhaustion; upgrade to user-configurable quota UI if students exceed 100 clips.
  var MAX_PER_SITE = 100;
  var SITE_KEY = detectSiteKey();

  var dbPromise = null;
  var activeObjectUrls = [];

  function detectSiteKey() {
    var t = (document.title || '').toUpperCase();
    var p = (location.pathname || '').toLowerCase();
    var part = /PART\s*0?3|part3/.test(t + ' ' + p) ? 'part3'
      : /PART\s*0?2|part2/.test(t + ' ' + p) ? 'part2' : 'part1';
    var level = /B2\s*LEVEL|b2level/.test(t + ' ' + p) ? 'b2' : 'b1';
    return 'speaking_' + part + '_' + level;
  }

  function cleanText(s, maxLen) {
    var out = String(s || '').replace(/\s+/g, ' ').trim();
    return maxLen && out.length > maxLen ? out.slice(0, maxLen - 1).trim() + '…' : out;
  }

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDuration(sec) {
    var s = Math.max(0, Math.round(Number(sec) || 0));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  function formatBytes(bytes) {
    var b = Number(bytes) || 0;
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return Math.round(b / 1024) + ' KB';
    return (b / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function formatDateTime(ts) {
    var d = new Date(ts);
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function isVisible(el) {
    if (!el) return false;
    var style = window.getComputedStyle ? window.getComputedStyle(el) : null;
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
    return el.offsetParent !== null || (style && style.position === 'fixed');
  }

  function detectRecordingTitle() {
    // 1. Part 1 Full Exam Modal
    var examModal = document.getElementById('full-exam-modal');
    if (examModal && isVisible(examModal)) {
      var mTitle = examModal.querySelector('#full-exam-topic-title, #full-exam-title, h2, h3');
      if (mTitle && cleanText(mTitle.textContent)) {
        return 'Thi thử: ' + cleanText(mTitle.textContent, 85);
      }
      return 'Thi thử Speaking Part 1';
    }

    // 2. Part 2 Exam Prompt
    var p2Prompt = document.getElementById('exam-prompt-content');
    if (p2Prompt && isVisible(p2Prompt) && cleanText(p2Prompt.textContent)) {
      return 'Part 2: ' + cleanText(p2Prompt.textContent, 85);
    }

    // 3. Part 3 Simulation Topic Select
    var p3Sel = document.getElementById('sim-topic-select');
    if (p3Sel && isVisible(p3Sel) && p3Sel.selectedOptions && p3Sel.selectedOptions[0]) {
      return 'Part 3: ' + cleanText(p3Sel.selectedOptions[0].textContent, 85);
    }

    // 4. Part 1 Practice Topic Select
    var p1Sel = document.getElementById('practice-topic-select');
    if (p1Sel && isVisible(p1Sel) && p1Sel.selectedOptions && p1Sel.selectedOptions[0]) {
      return cleanText(p1Sel.selectedOptions[0].textContent.replace(/^🎯\s*/, ''), 85);
    }

    // 5. Active tab heading / formula card title
    var activePane = document.querySelector('.tab-pane.active, .tab-pane:not(.hidden)');
    if (activePane) {
      var cardTitle = activePane.querySelector('.f-title, h2, h3');
      if (cardTitle && cleanText(cardTitle.textContent)) {
        return cleanText(cardTitle.textContent, 85);
      }
    }

    var topTitle = document.getElementById('top-title');
    if (topTitle && cleanText(topTitle.textContent)) {
      return cleanText(topTitle.textContent, 85);
    }
    return 'Bài ghi âm Speaking';
  }

  function detectStudentName() {
    var el = document.getElementById('display-name');
    var name = el ? cleanText(el.textContent, 40) : '';
    return name && name !== 'Khách' ? name : '';
  }

  function makeDownloadName(rec) {
    var ext = (rec.mimeType || '').indexOf('mp4') !== -1 ? 'm4a' : 'webm';
    var slug = cleanText(rec.title || 'speaking', 40)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'speaking';
    var d = new Date(rec.createdAt || Date.now());
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    var stamp = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '_' + pad(d.getHours()) + pad(d.getMinutes());
    return 'VSTEP_' + slug + '_' + stamp + '.' + ext;
  }

  // --- IndexedDB helpers ---
  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          var store = db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true });
          store.createIndex('siteKey', 'siteKey', { unique: false });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };
      req.onsuccess = function (e) { resolve(e.target.result); };
      req.onerror = function (e) { reject(e.target.error || new Error('DB open failed')); };
    });
    return dbPromise;
  }

  function listRecordings() {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readonly');
        var idx = tx.objectStore(STORE_NAME).index('siteKey');
        var req = idx.getAll(IDBKeyRange.only(SITE_KEY));
        req.onsuccess = function () {
          var rows = (req.result || []).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
          resolve(rows);
        };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function saveRecording(record) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readwrite');
        var store = tx.objectStore(STORE_NAME);
        var req = store.add(record);
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error); };
      });
    }).then(function (newId) {
      return pruneOldRecordings().catch(function () {}).then(function () { return newId; });
    });
  }

  function pruneOldRecordings() {
    return listRecordings().then(function (rows) {
      if (rows.length <= MAX_PER_SITE) return;
      var toDelete = rows.slice(MAX_PER_SITE);
      return openDb().then(function (db) {
        return new Promise(function (resolve) {
          var tx = db.transaction(STORE_NAME, 'readwrite');
          var store = tx.objectStore(STORE_NAME);
          toDelete.forEach(function (r) { store.delete(r.id); });
          tx.oncomplete = resolve;
          tx.onerror = resolve;
        });
      });
    });
  }

  function deleteRecording(id) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE_NAME, 'readwrite');
        var req = tx.objectStore(STORE_NAME).delete(id);
        req.onsuccess = function () { resolve(); };
        req.onerror = function () { reject(req.error); };
      });
    });
  }

  function clearSiteRecordings() {
    return listRecordings().then(function (rows) {
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE_NAME, 'readwrite');
          var store = tx.objectStore(STORE_NAME);
          rows.forEach(function (r) { store.delete(r.id); });
          tx.oncomplete = resolve;
          tx.onerror = function () { reject(tx.error); };
        });
      });
    });
  }

  // --- Non-invasive MediaRecorder auto-capture ---
  function installMediaRecorderHook() {
    if (!window.MediaRecorder || !window.MediaRecorder.prototype) return;
    if (window.MediaRecorder.prototype.__vstepRecHistInstalled__) return;
    window.MediaRecorder.prototype.__vstepRecHistInstalled__ = true;

    var origStart = window.MediaRecorder.prototype.start;
    window.MediaRecorder.prototype.start = function () {
      try {
        if (!this.__vstepRecHistTracked__) {
          this.__vstepRecHistTracked__ = true;
          var rec = this;
          var chunks = [];
          var startedAt = Date.now();
          var capturedTitle = detectRecordingTitle();

          rec.addEventListener('start', function () {
            chunks = [];
            startedAt = Date.now();
            capturedTitle = detectRecordingTitle();
          });
          rec.addEventListener('dataavailable', function (e) {
            if (e && e.data && e.data.size > 0) chunks.push(e.data);
          });
          rec.addEventListener('stop', function () {
            if (!chunks.length) return;
            var mime = rec.mimeType || (chunks[0] && chunks[0].type) || 'audio/webm';
            var blob = new Blob(chunks, { type: mime });
            chunks = [];
            if (blob.size < 200) return;

            var durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
            saveRecording({
              siteKey: SITE_KEY,
              title: capturedTitle || detectRecordingTitle(),
              student: detectStudentName(),
              mimeType: mime,
              size: blob.size,
              durationSec: durationSec,
              createdAt: Date.now(),
              blob: blob
            }).then(function () {
              refreshBadgeCount();
              showSavedToast(durationSec);
            }).catch(function () {
              // Storage unavailable (e.g. private browsing) — keep recording flow unaffected.
            });
          });
        }
      } catch (_) {}
      return origStart.apply(this, arguments);
    };
  }

  // --- UI: Scoped styles, button, toast & modal ---
  function injectStyles() {
    if (document.getElementById('vstep-rec-hist-style')) return;
    var style = document.createElement('style');
    style.id = 'vstep-rec-hist-style';
    style.textContent = [
      '.vstep-rec-btn{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border-radius:10px;border:1.5px solid rgba(239,68,68,.35);background:rgba(239,68,68,.08);color:#dc2626;font-weight:700;font-size:.86rem;cursor:pointer;white-space:nowrap;transition:all .2s ease;height:38px;}',
      '.vstep-rec-btn:hover{background:rgba(239,68,68,.16);transform:translateY(-1px);}',
      'body.dark-theme .vstep-rec-btn{background:rgba(239,68,68,.18);color:#fca5a5;border-color:rgba(248,113,113,.45);}',
      '.vstep-rec-badge{background:#dc2626;color:#fff;font-size:.74rem;font-weight:800;padding:1px 7px;border-radius:999px;min-width:20px;text-align:center;}',
      '@media(max-width:640px){.vstep-rec-btn .vstep-rec-label{display:none;}.vstep-rec-btn{padding:6px 9px;}}',
      '.vstep-rec-modal-backdrop{position:fixed;inset:0;background:rgba(15,23,42,.58);backdrop-filter:blur(4px);z-index:10050;display:none;align-items:center;justify-content:center;padding:16px;}',
      '.vstep-rec-modal-backdrop.open{display:flex;}',
      '.vstep-rec-modal{background:var(--bg-card,#fff);color:var(--text-main,#0f172a);border:1px solid var(--border,#e2e8f0);border-radius:18px;width:100%;max-width:680px;max-height:86vh;display:flex;flex-direction:column;box-shadow:0 24px 60px rgba(0,0,0,.25);overflow:hidden;}',
      '.vstep-rec-modal-head{padding:16px 20px;border-bottom:1px solid var(--border,#e2e8f0);display:flex;align-items:center;justify-content:space-between;gap:12px;}',
      '.vstep-rec-modal-head h3{margin:0;font-size:1.1rem;font-weight:800;display:flex;align-items:center;gap:8px;}',
      '.vstep-rec-modal-body{padding:16px 20px;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:12px;}',
      '.vstep-rec-item{border:1px solid var(--border,#e2e8f0);border-radius:14px;padding:12px 14px;background:var(--bg-body,#f8fafc);display:flex;flex-direction:column;gap:8px;}',
      '.vstep-rec-item-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;}',
      '.vstep-rec-item-title{font-weight:700;font-size:.95rem;line-height:1.35;}',
      '.vstep-rec-item-meta{font-size:.8rem;color:var(--text-muted,#64748b);display:flex;flex-wrap:wrap;gap:10px;}',
      '.vstep-rec-item audio{width:100%;height:38px;outline:none;}',
      '.vstep-rec-actions{display:flex;gap:8px;flex-shrink:0;}',
      '.vstep-rec-act-btn{border:1px solid var(--border,#cbd5e1);background:var(--bg-card,#fff);color:var(--text-main,#334155);border-radius:8px;padding:5px 10px;font-size:.8rem;font-weight:700;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;gap:5px;}',
      '.vstep-rec-act-btn:hover{border-color:#3b82f6;color:#2563eb;}',
      '.vstep-rec-act-btn.danger:hover{border-color:#ef4444;color:#dc2626;}',
      '.vstep-rec-empty{text-align:center;padding:36px 16px;color:var(--text-muted,#64748b);line-height:1.6;}',
      '.vstep-rec-toast{position:fixed;bottom:20px;right:20px;z-index:10060;background:#0f172a;color:#fff;padding:10px 16px;border-radius:12px;font-size:.88rem;font-weight:600;box-shadow:0 10px 25px rgba(0,0,0,.25);opacity:0;transform:translateY(10px);transition:all .25s ease;pointer-events:none;max-width:340px;}',
      '.vstep-rec-toast.show{opacity:1;transform:translateY(0);}'
    ].join('');
    document.head.appendChild(style);
  }

  function showSavedToast(durationSec) {
    var toast = document.getElementById('vstep-rec-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'vstep-rec-toast';
      toast.className = 'vstep-rec-toast';
      document.body.appendChild(toast);
    }
    toast.textContent = '💾 Đã tự động lưu bài ghi âm (' + formatDuration(durationSec) + ') vào "Ghi âm của tôi"';
    toast.classList.add('show');
    clearTimeout(toast.__timer);
    toast.__timer = setTimeout(function () { toast.classList.remove('show'); }, 3000);
  }

  function revokeActiveUrls() {
    activeObjectUrls.forEach(function (u) {
      try { URL.revokeObjectURL(u); } catch (_) {}
    });
    activeObjectUrls = [];
  }

  function refreshBadgeCount() {
    listRecordings().then(function (rows) {
      var badge = document.getElementById('vstep-rec-badge-count');
      if (badge) badge.textContent = String(rows.length);
    }).catch(function () {});
  }

  function renderModalList() {
    var body = document.getElementById('vstep-rec-modal-body');
    var clearBtn = document.getElementById('vstep-rec-clear-all');
    if (!body) return;
    revokeActiveUrls();

    listRecordings().then(function (rows) {
      var badge = document.getElementById('vstep-rec-badge-count');
      if (badge) badge.textContent = String(rows.length);
      if (clearBtn) clearBtn.style.display = rows.length ? 'inline-flex' : 'none';

      if (!rows.length) {
        body.innerHTML = '<div class="vstep-rec-empty"><div style="font-size:2rem;margin-bottom:8px;">🎙️</div><div><strong>Chưa có bài ghi âm nào được lưu trên thiết bị này.</strong></div><div>Mỗi khi bạn bấm ghi âm và dừng lại, bài nói sẽ tự động lưu tại đây để bạn nghe lại bất kỳ lúc nào (kể cả khi tắt trình duyệt mở lại).</div></div>';
        return;
      }

      body.innerHTML = '';
      rows.forEach(function (rec) {
        var url = URL.createObjectURL(rec.blob);
        activeObjectUrls.push(url);

        var card = document.createElement('div');
        card.className = 'vstep-rec-item';

        var top = document.createElement('div');
        top.className = 'vstep-rec-item-top';

        var info = document.createElement('div');
        info.innerHTML = '<div class="vstep-rec-item-title">' + escHtml(rec.title || 'Bài ghi âm Speaking') + '</div>' +
          '<div class="vstep-rec-item-meta">' +
          '<span>🕒 ' + escHtml(formatDateTime(rec.createdAt)) + '</span>' +
          '<span>⏱️ ' + escHtml(formatDuration(rec.durationSec)) + '</span>' +
          '<span>📦 ' + escHtml(formatBytes(rec.size || (rec.blob && rec.blob.size))) + '</span>' +
          (rec.student ? '<span>👤 ' + escHtml(rec.student) + '</span>' : '') +
          '</div>';

        var actions = document.createElement('div');
        actions.className = 'vstep-rec-actions';

        var dl = document.createElement('a');
        dl.className = 'vstep-rec-act-btn';
        dl.href = url;
        dl.download = makeDownloadName(rec);
        dl.innerHTML = '<i class="fa-solid fa-download"></i> Tải về';

        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'vstep-rec-act-btn danger';
        del.innerHTML = '<i class="fa-solid fa-trash"></i> Xóa';
        del.onclick = function () {
          deleteRecording(rec.id).then(renderModalList).catch(function () {});
        };

        actions.appendChild(dl);
        actions.appendChild(del);
        top.appendChild(info);
        top.appendChild(actions);

        var audio = document.createElement('audio');
        audio.controls = true;
        audio.preload = 'metadata';
        audio.src = url;

        card.appendChild(top);
        card.appendChild(audio);
        body.appendChild(card);
      });
    }).catch(function () {
      body.innerHTML = '<div class="vstep-rec-empty">⚠️ Trình duyệt hiện tại đang chặn lưu trữ cục bộ (chế độ Ẩn danh). Vui lòng mở bằng cửa sổ thường để tự động lưu bài ghi âm.</div>';
    });
  }

  function openHistoryModal() {
    var modal = document.getElementById('vstep-rec-history-modal');
    if (!modal) return;
    modal.classList.add('open');
    renderModalList();
  }

  function closeHistoryModal() {
    var modal = document.getElementById('vstep-rec-history-modal');
    if (modal) modal.classList.remove('open');
    revokeActiveUrls();
  }

  function mountUI() {
    injectStyles();

    if (!document.getElementById('vstep-rec-open-btn')) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'vstep-rec-open-btn';
      btn.className = 'vstep-rec-btn';
      btn.title = 'Xem và nghe lại các bài ghi âm đã lưu tự động trên thiết bị này';
      btn.innerHTML = '<i class="fa-solid fa-microphone"></i><span class="vstep-rec-label">Ghi âm của tôi</span><span class="vstep-rec-badge" id="vstep-rec-badge-count">0</span>';
      btn.onclick = openHistoryModal;

      var themeBtn = document.getElementById('theme-toggle');
      if (themeBtn && themeBtn.parentNode) {
        themeBtn.parentNode.insertBefore(btn, themeBtn);
      } else {
        btn.style.position = 'fixed';
        btn.style.bottom = '18px';
        btn.style.left = '18px';
        btn.style.zIndex = '9990';
        document.body.appendChild(btn);
      }
    }

    if (!document.getElementById('vstep-rec-history-modal')) {
      var backdrop = document.createElement('div');
      backdrop.id = 'vstep-rec-history-modal';
      backdrop.className = 'vstep-rec-modal-backdrop';
      backdrop.innerHTML =
        '<div class="vstep-rec-modal" role="dialog" aria-modal="true" aria-label="Lịch sử bài ghi âm">' +
        '  <div class="vstep-rec-modal-head">' +
        '    <h3><i class="fa-solid fa-microphone-lines" style="color:#dc2626;"></i> Bài Ghi Âm Đã Lưu</h3>' +
        '    <div style="display:flex;gap:8px;align-items:center;">' +
        '      <button type="button" id="vstep-rec-clear-all" class="vstep-rec-act-btn danger" style="display:none;"><i class="fa-solid fa-trash-can"></i> Xóa tất cả</button>' +
        '      <button type="button" id="vstep-rec-close-btn" class="vstep-rec-act-btn" aria-label="Đóng">✕</button>' +
        '    </div>' +
        '  </div>' +
        '  <div class="vstep-rec-modal-body" id="vstep-rec-modal-body"></div>' +
        '</div>';

      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) closeHistoryModal();
      });
      document.body.appendChild(backdrop);

      document.getElementById('vstep-rec-close-btn').onclick = closeHistoryModal;
      document.getElementById('vstep-rec-clear-all').onclick = function () {
        if (window.confirm('Xóa toàn bộ bài ghi âm đã lưu của phần này trên thiết bị?')) {
          clearSiteRecordings().then(renderModalList).catch(function () {});
        }
      };
    }

    refreshBadgeCount();
  }

  installMediaRecorderHook();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountUI);
  } else {
    mountUI();
  }

  // Expose minimal debug/test API
  window.VstepRecordingHistory = {
    open: openHistoryModal,
    close: closeHistoryModal,
    list: listRecordings,
    _helpers: {
      formatDuration: formatDuration,
      formatBytes: formatBytes,
      escHtml: escHtml,
      makeDownloadName: makeDownloadName
    }
  };
})();
