/**
 * ============================================================================
 * VSTEP UNIFIED ACCESS TRACKER (English with Miss Nguyet)
 * Ghi nhận Lịch sử truy cập chi tiết về Google Sheet Tổng & File Sheet riêng
 * của từng web: Họ tên, Lớp, Thời gian bắt đầu, Thời gian sử dụng thực tế,
 * Nội dung học, Kết quả (nếu có), Thiết bị.
 * - Chạy độc lập ở chế độ nền, không ảnh hưởng các bản theo dõi cũ.
 * - Tự động bỏ qua tài khoản Giáo viên (PTMN / GV).
 * ============================================================================
 */
(function () {
  'use strict';
  if (window.__VSTEP_ACCESS_TRACKER_LOADED__) return;
  window.__VSTEP_ACCESS_TRACKER_LOADED__ = true;

  var ENDPOINT_URL = 'https://script.google.com/macros/s/AKfycbyV8efK2p2EuHl24OVW3njDJfAl12OOsArvvxgXVX0du1aM1_EbmtkUrkac9d9uZLmL/exec';

  // Đọc cấu hình site từ thẻ <script data-site-id="..." data-site-name="...">
  var currentScript = document.currentScript;
  if (!currentScript) {
    var scripts = document.querySelectorAll('script[src*="vstep_access_tracker"]');
    currentScript = scripts.length ? scripts[scripts.length - 1] : null;
  }

  var SITE_ID = (currentScript && currentScript.getAttribute('data-site-id')) ||
    (location.pathname.split('/').filter(Boolean)[0] || 'vstep-web');
  var SITE_NAME = (currentScript && currentScript.getAttribute('data-site-name')) ||
    (document.title ? document.title.split('-')[0].trim() : SITE_ID);

  var SESSION_STORAGE_KEY = 'vstep_unified_access_v1_' + SITE_ID;
  var SESSION_IDLE_RESET_MS = 30 * 60 * 1000; // 30 phút không dùng -> tạo phiên mới
  var ACTIVE_IDLE_THRESHOLD_MS = 3 * 60 * 1000; // 3 phút không tương tác -> tạm dừng đếm giây
  var HEARTBEAT_INTERVAL_MS = 45 * 1000; // Gửi cập nhật mỗi 45 giây nếu có thay đổi

  var lastUserActivityAt = Date.now();
  var lastSentSignature = '';
  var lastSentDuration = -1;
  var lastSentAt = 0;
  var pendingFlushTimer = null;
  var sessionState = null;

  // ==========================================================================
  // 1. TIỆN ÍCH CHUNG
  // ==========================================================================

  function formatNowVN(dateObj) {
    var d = dateObj || new Date();
    try {
      var parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        hour12: false
      }).formatToParts(d);
      var map = {};
      parts.forEach(function (p) { map[p.type] = p.value; });
      return map.day + '/' + map.month + '/' + map.year + ' ' + map.hour + ':' + map.minute + ':' + map.second;
    } catch (_) {
      var pad = function (n) { return String(n).padStart(2, '0'); };
      return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' +
        pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    }
  }

  function cleanText(str, maxLen) {
    var s = String(str == null ? '' : str).replace(/\s+/g, ' ').trim();
    if (maxLen && s.length > maxLen) return s.slice(0, maxLen) + '...';
    return s;
  }

  function stripTones(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase()
      .trim();
  }

  function normalizeClassCode(raw) {
    return String(raw || '')
      .replace(/^(LỚP|LOP|CLASS)\s*/i, '')
      .replace(/\s+/g, '')
      .toUpperCase()
      .trim();
  }

  function isTeacherAccount(name, classCode) {
    var c = normalizeClassCode(classCode);
    if (c === 'GV') return true;
    var n = stripTones(name);
    if (!n) return false;
    if (/^(ptmn|gv|co nguyet|pham thi minh nguyet|giao vien|teacher|miss nguyet)$/.test(n)) return true;
    if (n.indexOf('ptmn') !== -1 || n.indexOf('co nguyet') !== -1 || n.indexOf('giao vien') !== -1 || n.indexOf('miss nguyet') !== -1) return true;
    return false;
  }

  function isPlaceholderName(name) {
    var n = stripTones(name);
    if (!n || n.length < 2) return true;
    var placeholders = [
      'hoc vien', 'hoc vien an danh', 'hoc vien vstep', 'meo cham chi',
      'nguyet pham', 'guest', 'anonymous', 'unknown', 'ten hoc vien', 'nhap ho va ten'
    ];
    return placeholders.indexOf(n) !== -1;
  }

  function getDeviceLabel() {
    var ua = navigator.userAgent || '';
    var browser = 'Browser';
    if (/Edg\//i.test(ua)) browser = 'Edge';
    else if (/CocCoc/i.test(ua)) browser = 'CocCoc';
    else if (/Chrome|CriOS/i.test(ua)) browser = 'Chrome';
    else if (/Firefox|FxiOS/i.test(ua)) browser = 'Firefox';
    else if (/Safari/i.test(ua)) browser = 'Safari';

    var os = 'Desktop';
    if (/iPad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) os = 'iPad';
    else if (/iPhone/i.test(ua)) os = 'iPhone';
    else if (/Android/i.test(ua)) os = 'Android';
    else if (/Mac/i.test(ua)) os = 'Mac';
    else if (/Win/i.test(ua)) os = 'Windows';

    return browser + ' - ' + os;
  }

  function safeStorageGet(store, key) {
    try { return store.getItem(key); } catch (_) { return null; }
  }

  function safeJsonParse(raw) {
    if (!raw || typeof raw !== 'string') return null;
    try { return JSON.parse(raw); } catch (_) { return null; }
  }

  function splitNameAndClass(rawName, rawClass) {
    var name = cleanText(rawName, 100);
    var cls = normalizeClassCode(rawClass);

    if (name && !cls) {
      // Dạng "Nguyễn Văn A - CB210" hoặc "Nguyễn Văn A (CB210)" hoặc "Nguyễn Văn A | CB210"
      var mDash = name.match(/^(.+?)\s*[-|–—]\s*((?:LỚP|LOP)?\s*[A-Z]{1,4}\d{2,4}|GV|B1|B2)\s*$/i);
      if (mDash) {
        name = cleanText(mDash[1], 100);
        cls = normalizeClassCode(mDash[2]);
      } else {
        var mParen = name.match(/^(.+?)\s*\(\s*((?:LỚP|LOP)?\s*[A-Z]{1,4}\d{2,4}|GV|B1|B2)\s*\)\s*$/i);
        if (mParen) {
          name = cleanText(mParen[1], 100);
          cls = normalizeClassCode(mParen[2]);
        }
      }
    } else if (name && cls) {
      // Xóa hậu tố "- CB210" nếu đã có class riêng
      var suffixRe = new RegExp('\\s*[-|–—(]\\s*' + cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\)?$', 'i');
      name = cleanText(name.replace(suffixRe, ''), 100);
    }

    return { name: name, classCode: cls };
  }

  // ==========================================================================
  // 2. TỰ ĐỘNG NHẬN DIỆN HỌ TÊN & LỚP HỌC VIÊN TRÊN MỌI TRANG WEB
  // ==========================================================================

  var cachedLoginInput = { name: '', classCode: '' };

  function detectStudentIdentity() {
    var name = '';
    var cls = '';

    // 1. VstepAuth API (Speaking Mock Tests, v.v.)
    try {
      if (window.VstepAuth && typeof window.VstepAuth.getStudentInfo === 'function') {
        var authInfo = window.VstepAuth.getStudentInfo();
        if (authInfo && authInfo.name) {
          name = authInfo.name;
          cls = authInfo.classCode || authInfo.className || '';
        }
      }
    } catch (_) {}

    // 2. Các key lưu dạng JSON profile trong sessionStorage & localStorage
    if (!name || !cls) {
      var jsonKeys = [
        'vstep_student_info',
        'vstep_b2_student_info',
        'letter_student_profile',
        'vstep_letters_b2_auth_v2',
        'vstep_b2_letter_auth_v1',
        'vstep_b2_auth',
        'studentInfo',
        'vstep_user_session',
        'vstep_sentence_active_session_v1',
        'miss_nguyet_sentence_prefs_v2'
      ];
      var stores = [sessionStorage, localStorage];
      for (var s = 0; s < stores.length && (!name || !cls); s++) {
        for (var i = 0; i < jsonKeys.length && (!name || !cls); i++) {
          var obj = safeJsonParse(safeStorageGet(stores[s], jsonKeys[i]));
          if (obj && typeof obj === 'object') {
            var nCand = obj.fullName || obj.name || obj.studentName || obj.lastLoginName || obj.displayName || '';
            var cCand = obj.className || obj.classCode || obj.studentClass || obj.lastLoginClass || obj.class || '';
            if (!name && nCand && !isPlaceholderName(nCand)) name = nCand;
            if (!cls && cCand) cls = cCand;
          }
        }
      }
    }

    // 3. Các key chuỗi lẻ (ưu tiên sessionStorage trước, sau đó localStorage)
    var nameKeys = [
      'unlocked_student_name',
      'vstep_student_name',
      'current_user_name',
      'vstep_b2_student_name',
      'vstep_sp2_name',
      'vstep_sp2_b2_name',
      'vstep_sp3_b2_name',
      'studentName',
      'student_name',
      'miss_nguyet_student_name'
    ];
    var classKeys = [
      'unlocked_student_class',
      'vstep_student_class',
      'current_user_class',
      'vstep_b2_student_class',
      'vstep_sp2_class',
      'vstep_sp2_b2_class',
      'vstep_sp3_b2_class',
      'studentClass',
      'student_class'
    ];
    var bothStores = [sessionStorage, localStorage];

    if (!name) {
      for (var sn = 0; sn < bothStores.length && !name; sn++) {
        for (var kn = 0; kn < nameKeys.length && !name; kn++) {
          var v = safeStorageGet(bothStores[sn], nameKeys[kn]);
          if (v && !isPlaceholderName(v)) name = v;
        }
      }
    }
    if (!cls) {
      for (var sc = 0; sc < bothStores.length && !cls; sc++) {
        for (var kc = 0; kc < classKeys.length && !cls; kc++) {
          var vc = safeStorageGet(bothStores[sc], classKeys[kc]);
          if (vc && cleanText(vc)) cls = vc;
        }
      }
    }

    // 4. Fallback từ form đăng nhập vừa nhập
    if (!name && cachedLoginInput.name) name = cachedLoginInput.name;
    if (!cls && cachedLoginInput.classCode) cls = cachedLoginInput.classCode;

    // 5. Fallback từ badge/tên học viên hiển thị trên giao diện (nếu không còn modal login mở)
    if (!name) {
      var badgeSelectors = [
        '#display-student-name', '#student-display-name', '#user-name-display',
        '#display-name', '#header-student-name', '.student-name-badge'
      ];
      for (var b = 0; b < badgeSelectors.length; b++) {
        var el = document.querySelector(badgeSelectors[b]);
        if (el && isVisible(el)) {
          var txt = cleanText(el.textContent, 80);
          if (txt && !isPlaceholderName(txt)) {
            name = txt;
            break;
          }
        }
      }
    }

    var parsed = splitNameAndClass(name, cls);
    if (!parsed.name || isPlaceholderName(parsed.name)) return null;
    if (isTeacherAccount(parsed.name, parsed.classCode)) return null;

    return parsed;
  }

  function captureLoginInputsFromDOM() {
    var nameInputs = [
      '#lock-student-name', '#vstep-input-name', '#student-name-input',
      '#student-name', '#login-name', '#input-student-name', '#auth-name', '#user-name'
    ];
    var classInputs = [
      '#lock-student-class', '#vstep-input-class', '#student-class-input',
      '#student-class', '#login-class', '#input-student-class', '#auth-class', '#user-class'
    ];
    for (var i = 0; i < nameInputs.length; i++) {
      var el = document.querySelector(nameInputs[i]);
      if (el && el.value && !isPlaceholderName(el.value)) {
        cachedLoginInput.name = el.value.trim();
        break;
      }
    }
    for (var j = 0; j < classInputs.length; j++) {
      var cel = document.querySelector(classInputs[j]);
      if (cel && cel.value && cel.value.trim()) {
        cachedLoginInput.classCode = cel.value.trim();
        break;
      }
    }
  }

  // ==========================================================================
  // 3. TỰ ĐỘNG NHẬN DIỆN NỘI DUNG HỌC & KẾT QUẢ (NẾU CÓ)
  // ==========================================================================

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.offsetParent === null) {
      var st = window.getComputedStyle(el);
      if (!st || st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return false;
    }
    return true;
  }

  function isGenericLabel(text) {
    var n = stripTones(text);
    if (!n || n.length < 2) return true;
    var ignored = [
      'trang chu', 'home', 'chao mung', 'dang nhap', 'nhap thong tin',
      'english with miss nguyet', 'miss nguyet', 'vstep', 'menu', 'bat dau',
      'chuan bi', 'huong dan', 'cai dat', 'lich su', 'thong ke', 'sao luu'
    ];
    for (var i = 0; i < ignored.length; i++) {
      if (n === ignored[i] || n.indexOf('nhap thong tin de bat dau') !== -1 || n.indexOf('chao mung ban den voi') !== -1) {
        return true;
      }
    }
    return false;
  }

  function detectCurrentContent() {
    var parts = [];

    // A. Nhận diện theo tên file trang con (VD: test05-index.html, Listening Test 02)
    try {
      var decodedPath = decodeURIComponent(location.pathname || '');
      var mTest = decodedPath.match(/test\s*0*(\d+)/i);
      if (mTest) {
        parts.push('Test ' + String(mTest[1]).padStart(2, '0'));
      }
    } catch (_) {}

    // B. Nhận diện mục đang active trên sidebar / tab / danh sách bài học
    var activeSelectors = [
      '.sidebar .active',
      '.nav-item.active',
      '.topic-item.active',
      '.lesson-item.active',
      '.test-item.active',
      '.practice-item.active',
      '.unit-item.active',
      '.menu-item.active',
      '.tab-btn.active',
      '.skill-tab.active',
      '.part-tab.active',
      '.timeline-step.active',
      '.step-btn.active',
      '[aria-current="page"]'
    ];

    var seenNorm = {};
    for (var i = 0; i < activeSelectors.length; i++) {
      var els = document.querySelectorAll(activeSelectors[i]);
      for (var k = 0; k < els.length; k++) {
        var el = els[k];
        if (!isVisible(el)) continue;
        // Bỏ qua nếu nằm trong modal đăng nhập
        if (el.closest && el.closest('#login-modal, #auth-modal, #welcome-modal, .lock-screen-overlay, .login-overlay')) continue;
        var txt = cleanText(el.innerText || el.textContent, 80);
        // Bỏ các số đếm nhỏ kiểu "0/15" ở cuối nếu quá nhiễu
        txt = txt.replace(/\s*\(\d+\/\d+\)\s*$/, '').trim();
        var norm = stripTones(txt);
        if (txt && txt.length >= 2 && !isGenericLabel(txt) && !seenNorm[norm]) {
          seenNorm[norm] = true;
          parts.push(txt);
          if (parts.length >= 3) break;
        }
      }
      if (parts.length >= 3) break;
    }

    // C. Nhận diện tiêu đề bài học / đề bài đang hiển thị chính
    var titleSelectors = [
      '#practice-title',
      '#topic-title',
      '#lesson-title',
      '#current-topic-title',
      '#test-title',
      '#exam-title',
      '#passage-title',
      '#part-title',
      '.topic-header h2',
      '.lesson-header h1',
      '.lesson-header h2',
      '.screen-view.active h2',
      '.main-content h1',
      '.main-content h2'
    ];

    for (var t = 0; t < titleSelectors.length; t++) {
      var tel = document.querySelector(titleSelectors[t]);
      if (!tel || !isVisible(tel)) continue;
      if (tel.closest && tel.closest('#login-modal, #auth-modal, #welcome-modal, .lock-screen-overlay, .login-overlay')) continue;
      var ttxt = cleanText(tel.innerText || tel.textContent, 90);
      var tnorm = stripTones(ttxt);
      if (ttxt && !isGenericLabel(ttxt) && !seenNorm[tnorm]) {
        // Không lặp nếu đã chứa trong parts
        var dup = parts.some(function (p) { return stripTones(p).indexOf(tnorm) !== -1 || tnorm.indexOf(stripTones(p)) !== -1; });
        if (!dup) {
          seenNorm[tnorm] = true;
          parts.push(ttxt);
        }
        break;
      }
    }

    if (parts.length === 0) return '';
    return parts.slice(0, 3).join(' - ');
  }

  function detectCurrentResult() {
    var findings = [];
    var seen = {};
    function addFinding(label) {
      var c = cleanText(label, 120);
      var n = stripTones(c);
      if (c && !seen[n]) {
        seen[n] = true;
        findings.push(c);
      }
    }

    // 0. VSTEP Full 4-Skills Mock Test (#result-screen.active)
    var mockResultScreen = document.getElementById('result-screen');
    if (mockResultScreen && mockResultScreen.classList.contains('active')) {
      var lVal = document.getElementById('score-listening-val');
      var lVstep = document.getElementById('score-listening-vstep');
      var rVal = document.getElementById('score-reading-val');
      var rVstep = document.getElementById('score-reading-vstep');
      var wWords = document.getElementById('score-writing-words');
      var sRecs = document.getElementById('score-speaking-recs');
      var summaryParts = [];
      if (lVal) summaryParts.push('Nghe: ' + cleanText(lVal.textContent) + '/35' + (lVstep ? ' (' + cleanText(lVstep.textContent) + ')' : ''));
      if (rVal) summaryParts.push('Đọc: ' + cleanText(rVal.textContent) + '/40' + (rVstep ? ' (' + cleanText(rVstep.textContent) + ')' : ''));
      if (wWords && parseInt(wWords.textContent, 10) > 0) summaryParts.push('Viết: ' + cleanText(wWords.textContent) + ' từ');
      if (sRecs && parseInt(sRecs.textContent, 10) > 0) summaryParts.push('Nói: ' + cleanText(sRecs.textContent) + '/3 file');
      if (summaryParts.length) {
        return summaryParts.join(' | ');
      }
    }

    // 1. Khung điểm số phổ biến (Listening / Reading / TOEIC / Grammar / Mock Tests / AI Grader)
    var scoreSelectors = [
      '#score-container',
      '#score-display',
      '#result-score',
      '#final-score',
      '#total-score',
      '#quiz-score',
      '#exam-score',
      '.score-value',
      '.result-score',
      '.final-score',
      '.band-score',
      '.sg-overall-band',
      '.sg-band-value',
      '.sg-score-val',
      '.vstep-ai-overall-score',
      '.ai-overall-score',
      '.ai-score-number',
      '#result-screen.active .result-summary',
      '#result-screen.active .score-card'
    ];

    for (var i = 0; i < scoreSelectors.length; i++) {
      var els = document.querySelectorAll(scoreSelectors[i]);
      for (var k = 0; k < els.length; k++) {
        var el = els[k];
        if (!isVisible(el)) continue;
        var txt = cleanText(el.innerText || el.textContent, 140);
        if (!txt) continue;
        // Chỉ lấy khi thực sự chứa số liệu điểm / phần trăm / phân số / band
        if (/(\d+(?:[.,]\d+)?\s*\/\s*\d+|\d+\s*%|band\s*[abc]\d|điểm|score|\b[0-9](?:[.,][05])?\b)/i.test(txt)) {
          addFinding(txt);
          if (findings.length >= 2) break;
        }
      }
      if (findings.length >= 2) break;
    }

    // 2. Đề thi Speaking Mock Test đã tới màn hình Review / Hoàn thành
    var reviewView = document.getElementById('view-review');
    if (reviewView && reviewView.classList.contains('active')) {
      var recCount = 0;
      for (var p = 1; p <= 3; p++) {
        var audioEl = document.getElementById('p' + p + '-audio');
        if (audioEl && audioEl.src && audioEl.src.indexOf('blob:') === 0) recCount++;
      }
      if (recCount > 0) {
        addFinding('Hoàn thành bài nói (' + recCount + '/3 phần có ghi âm)');
      } else {
        addFinding('Đã hoàn thành bài thi nói');
      }
    }

    // 3. Đếm số từ bài viết (Writing Practice / Essays / Letters / Mock Tests) nếu >= 30 từ
    var wordCountSelectors = ['#word-count', '#task1-word-count', '#task2-word-count', '.word-count-value', '.word-counter'];
    for (var w = 0; w < wordCountSelectors.length; w++) {
      var wel = document.querySelector(wordCountSelectors[w]);
      if (!wel || !isVisible(wel)) continue;
      var wtxt = cleanText(wel.innerText || wel.textContent, 40);
      var wm = wtxt.match(/(\d+)/);
      if (wm && parseInt(wm[1], 10) >= 30) {
        addFinding('Đã viết: ' + wm[1] + ' từ');
        break;
      }
    }

    return findings.slice(0, 3).join(' | ');
  }

  // ==========================================================================
  // 4. QUẢN LÝ PHIÊN HỌC & GỬI DỮ LIỆU VỀ GOOGLE SHEET
  // ==========================================================================

  function loadOrCreateSession(identity) {
    var now = Date.now();
    var saved = safeJsonParse(safeStorageGet(sessionStorage, SESSION_STORAGE_KEY));

    if (
      saved &&
      saved.sessionId &&
      saved.studentName === identity.name &&
      saved.classCode === (identity.classCode || '') &&
      (now - (saved.lastTickAt || 0)) < SESSION_IDLE_RESET_MS
    ) {
      sessionState = saved;
      sessionState.lastTickAt = now;
      return sessionState;
    }

    sessionState = {
      sessionId: SITE_ID.slice(0, 12) + '_' + now.toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      studentName: identity.name,
      classCode: identity.classCode || '',
      startTime: formatNowVN(new Date(now)),
      durationSec: 0,
      contentHistory: [],
      customContent: '',
      result: '',
      lastTickAt: now
    };
    persistSession();
    return sessionState;
  }

  function persistSession() {
    if (!sessionState) return;
    try {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessionState));
    } catch (_) {}
  }

  function recordContentItem(item) {
    if (!sessionState || !item) return false;
    var clean = cleanText(item, 100);
    if (!clean || isGenericLabel(clean)) return false;
    var norm = stripTones(clean);
    var exists = sessionState.contentHistory.some(function (x) {
      return stripTones(x) === norm;
    });
    if (!exists) {
      sessionState.contentHistory.push(clean);
      if (sessionState.contentHistory.length > 10) {
        sessionState.contentHistory = sessionState.contentHistory.slice(-10);
      }
      persistSession();
      return true;
    }
    return false;
  }

  function recordResultItem(resText) {
    if (!sessionState || !resText) return false;
    var clean = cleanText(resText, 300);
    if (!clean || clean === sessionState.result) return false;
    // Tránh ghi đè kết quả có điểm bằng dòng chỉ đếm từ
    if (sessionState.result && /\/\d+|điểm|band|%/i.test(sessionState.result) && !/\/\d+|điểm|band|%/i.test(clean)) {
      if (sessionState.result.indexOf(clean) === -1) {
        sessionState.result = cleanText(sessionState.result + ' | ' + clean, 500);
        persistSession();
        return true;
      }
      return false;
    }
    sessionState.result = clean;
    persistSession();
    return true;
  }

  function buildPayload() {
    if (!sessionState) return null;
    var contentStr = sessionState.customContent ||
      (sessionState.contentHistory.length ? sessionState.contentHistory.join(' → ') : 'Đang truy cập trang web');

    return {
      sessionId: sessionState.sessionId,
      studentName: sessionState.studentName,
      classCode: sessionState.classCode || 'Chưa rõ',
      siteId: SITE_ID,
      siteName: SITE_NAME,
      startTime: sessionState.startTime,
      durationSec: Math.max(0, Math.round(sessionState.durationSec || 0)),
      content: contentStr,
      result: sessionState.result || '',
      device: getDeviceLabel()
    };
  }

  function sendToSheet(force, useBeacon) {
    if (!sessionState) return;
    var payload = buildPayload();
    if (!payload || !payload.studentName) return;

    var sig = [
      payload.sessionId,
      payload.studentName,
      payload.classCode,
      payload.content,
      payload.result
    ].join('|');

    var durationDelta = payload.durationSec - lastSentDuration;
    if (!force && sig === lastSentSignature && durationDelta < 15) {
      return;
    }

    lastSentSignature = sig;
    lastSentDuration = payload.durationSec;
    lastSentAt = Date.now();

    var body = JSON.stringify(payload);
    try {
      if (useBeacon && navigator.sendBeacon) {
        var blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
        var sent = navigator.sendBeacon(ENDPOINT_URL, blob);
        if (sent) return;
      }
      fetch(ENDPOINT_URL, {
        method: 'POST',
        mode: 'no-cors',
        keepalive: true,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: body
      }).catch(function () {});
    } catch (_) {}
  }

  function scheduleFlush(delayMs) {
    if (pendingFlushTimer) clearTimeout(pendingFlushTimer);
    pendingFlushTimer = setTimeout(function () {
      pendingFlushTimer = null;
      sendToSheet(true, false);
    }, delayMs || 2500);
  }

  function isAnyMediaActive() {
    try {
      var audios = document.querySelectorAll('audio, video');
      for (var i = 0; i < audios.length; i++) {
        if (!audios[i].paused && !audios[i].ended) return true;
      }
    } catch (_) {}
    return false;
  }

  // ==========================================================================
  // 5. VÒNG LẶP THEO DÕI (TICK 1 GIÂY + QUÉT NỘI DUNG/KẾT QUẢ + FLUSH)
  // ==========================================================================

  var tickCount = 0;

  function onTick() {
    tickCount++;
    var identity = detectStudentIdentity();
    if (!identity) return;

    if (!sessionState || sessionState.studentName !== identity.name || sessionState.classCode !== (identity.classCode || '')) {
      loadOrCreateSession(identity);
      var initContent = detectCurrentContent();
      if (initContent) recordContentItem(initContent);
      var initRes = detectCurrentResult();
      if (initRes) recordResultItem(initRes);
      scheduleFlush(1800);
      return;
    }

    var now = Date.now();
    var isActiveTab = document.visibilityState === 'visible';
    var recentlyInteracted = (now - lastUserActivityAt) < ACTIVE_IDLE_THRESHOLD_MS;

    if (isActiveTab && (recentlyInteracted || isAnyMediaActive())) {
      sessionState.durationSec = (sessionState.durationSec || 0) + 1;
      sessionState.lastTickAt = now;
      if (tickCount % 5 === 0) persistSession();
    }

    // Quét nội dung học & kết quả mỗi 4 giây
    if (tickCount % 4 === 0 && isActiveTab) {
      var contentChanged = recordContentItem(detectCurrentContent());
      var resultChanged = recordResultItem(detectCurrentResult());
      if (resultChanged) {
        // Có điểm/kết quả mới -> đẩy lên Sheet sớm để không bị sót
        scheduleFlush(2000);
      } else if (contentChanged && (now - lastSentAt) > 12000) {
        scheduleFlush(3500);
      }
    }

    // Heartbeat định kỳ mỗi 45 giây
    if ((now - lastSentAt) >= HEARTBEAT_INTERVAL_MS) {
      sendToSheet(false, false);
    }
  }

  function markActivity() {
    lastUserActivityAt = Date.now();
  }

  ['pointerdown', 'keydown', 'scroll', 'touchstart', 'input', 'change'].forEach(function (evt) {
    window.addEventListener(evt, markActivity, { passive: true, capture: true });
  });

  // Bắt nhanh thông tin khi học viên bấm nút đăng nhập / nộp bài
  document.addEventListener('click', function () {
    markActivity();
    captureLoginInputsFromDOM();
    setTimeout(function () {
      var id = detectStudentIdentity();
      if (id && !sessionState) {
        loadOrCreateSession(id);
        recordContentItem(detectCurrentContent());
        scheduleFlush(1500);
      } else if (sessionState) {
        var cChanged = recordContentItem(detectCurrentContent());
        var rChanged = recordResultItem(detectCurrentResult());
        if (rChanged) scheduleFlush(1800);
        else if (cChanged && (Date.now() - lastSentAt) > 10000) scheduleFlush(3000);
      }
    }, 600);
  }, true);

  document.addEventListener('submit', function () {
    markActivity();
    captureLoginInputsFromDOM();
    setTimeout(onTick, 500);
  }, true);

  // Khi học viên chuyển tab / ẩn trang / đóng trình duyệt -> lưu ngay bằng sendBeacon
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      if (sessionState) {
        recordContentItem(detectCurrentContent());
        recordResultItem(detectCurrentResult());
        persistSession();
        sendToSheet(true, true);
      }
    } else {
      markActivity();
    }
  });

  window.addEventListener('pagehide', function () {
    if (sessionState) {
      recordContentItem(detectCurrentContent());
      recordResultItem(detectCurrentResult());
      persistSession();
      sendToSheet(true, true);
    }
  });

  // Khởi động vòng lặp 1 giây
  setInterval(onTick, 1000);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(onTick, 1200); });
  } else {
    setTimeout(onTick, 1200);
  }

  // API công khai cho các web cần ghi chủ động (tùy chọn)
  window.VstepAccessTracker = {
    setContent: function (text) {
      if (!sessionState) {
        var id = detectStudentIdentity();
        if (id) loadOrCreateSession(id);
      }
      if (sessionState && recordContentItem(text)) {
        scheduleFlush(2500);
      }
    },
    setResult: function (text) {
      if (!sessionState) {
        var id = detectStudentIdentity();
        if (id) loadOrCreateSession(id);
      }
      if (sessionState && recordResultItem(text)) {
        scheduleFlush(1500);
      }
    },
    flush: function () {
      sendToSheet(true, false);
    }
  };
})();
