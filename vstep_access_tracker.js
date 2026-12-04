/**
 * ============================================================================
 * VSTEP UNIFIED ACCESS TRACKER v1.1 (English with Miss Nguyet)
 * Ghi nhận Lịch sử truy cập chi tiết về Google Sheet Tổng & File Sheet riêng
 * của từng web: Họ tên, Lớp, Thời gian bắt đầu, Thời gian sử dụng thực tế,
 * Nội dung học, Kết quả (nếu có), Thiết bị.
 * - Tách biệt key lưu trữ theo từng trang web (chống lẫn localStorage giữa
 *   các trang dùng chung tên miền github.io).
 * - Chặn tuyệt đối tài khoản Giáo viên (PTMN / GV) & không ghi khi màn hình
 *   đăng nhập còn đang mở.
 * ============================================================================
 */
(function () {
  'use strict';
  if (window.__VSTEP_ACCESS_TRACKER_LOADED__) return;
  window.__VSTEP_ACCESS_TRACKER_LOADED__ = true;

  var ENDPOINT_URL = 'https://script.google.com/macros/s/AKfycbyV8efK2p2EuHl24OVW3njDJfAl12OOsArvvxgXVX0du1aM1_EbmtkUrkac9d9uZLmL/exec';

  var currentScript = document.currentScript;
  if (!currentScript) {
    var scripts = document.querySelectorAll('script[src*="vstep_access_tracker"]');
    currentScript = scripts.length ? scripts[scripts.length - 1] : null;
  }

  var SITE_ID = (currentScript && currentScript.getAttribute('data-site-id')) ||
    (location.pathname.split('/').filter(Boolean)[0] || 'vstep-web');
  var SITE_NAME = (currentScript && currentScript.getAttribute('data-site-name')) ||
    (document.title ? document.title.split('-')[0].trim() : SITE_ID);

  var SESSION_STORAGE_KEY = 'vstep_unified_access_v2_' + SITE_ID;
  var TEACHER_FLAG_KEY = 'vstep_unified_teacher_flag_' + SITE_ID;
  var TAB_LOGIN_CACHE_KEY = 'vstep_unified_login_cache_' + SITE_ID;
  var SESSION_IDLE_RESET_MS = 30 * 60 * 1000;
  var ACTIVE_IDLE_THRESHOLD_MS = 3 * 60 * 1000;
  var HEARTBEAT_INTERVAL_MS = 45 * 1000;

  var lastUserActivityAt = Date.now();
  var lastSentSignature = '';
  var lastSentDuration = -1;
  var lastSentAt = 0;
  var pendingFlushTimer = null;
  var sessionState = null;

  // Bản đồ key localStorage riêng của TỪNG trang web (tránh đọc nhầm key của web khác trên cùng domain github.io)
  var SITE_LOCAL_KEYS = {
    'vstepmocktests': ['pair:vstep_student_name|vstep_student_class'],
    'vstepspeakingmocktests': ['pair:vstep_student_name|vstep_student_class'],
    'vstepwritingmocktests': ['pair:vstep_student_name|vstep_student_class'],
    'vstepreadingmocktests': ['pair:vstep_student_name|vstep_student_class'],
    'vsteplisteningmocktests': ['pair:vstep_student_name|vstep_student_class', 'json:vstep_user_session'],
    'vstepwritingpractice-b1': [], // dùng sessionStorage current_user_name/class
    'vstepwritingpractice-b2': [], // dùng sessionStorage current_user_name/class
    'vstepwritingtask1practice': ['json:letter_student_profile'],
    'vstepwritingtask1practice-b1': ['json:letter_student_profile'],
    'vstepwritingtask1practice-b2': ['json:letter_student_profile'],
    'vstepwritingtask2b1': ['json:vstep_student_info'],
    'vstepwritingtask2b2': ['json:vstep_b2_student_info', 'pair:vstep_b2_student_name|vstep_b2_student_class'],
    'vstepwritingtask1b1': ['pair:vstep_student_name|vstep_student_class'],
    'vstepwritingtask1b2': ['json:vstep_b2_student_info', 'pair:vstep_student_name|vstep_student_class'],
    'vstepspeakingpart1b1': [],
    'speakingpart2b1': ['pair:vstep_sp2_name|vstep_sp2_class'],
    'speakingpart3b1': ['pair:vstep_student_name|vstep_student_class'],
    'vstepspeakingpart1b2': [],
    'speakingpart2b2': ['pair:vstep_sp2_b2_name|vstep_sp2_b2_class'],
    'speakingpart3b2': ['pair:vstep_sp3_b2_name|vstep_sp3_b2_class'],
    'vstepreadingskills': ['pair:vstep_student_name|vstep_student_class'],
    'vstepbasicwriting': ['pair:studentName|studentClass', 'json:studentInfo'],
    'gettingtoknoweachother': [],
    'listeningpartpractice': [],
    'vsteplistening': ['pair:vstep_student_name|vstep_student_class'],
    'luyennghechongdiec': ['pair:vstep_student_name|vstep_student_class'],
    'luyennghetangcuong': ['pair:vstep_student_name|vstep_student_class'],
    'sentencewritingpractice': ['json:miss_nguyet_sentence_prefs_v2'],
    'pronunciation': ['pair:miss_nguyet_student_name|']
  };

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
    if (c === 'GV' || c === 'TEACHER' || c === 'ADMIN' || c === 'PTMN') return true;
    var n = stripTones(name);
    if (!n) return false;
    if (/^(ptmn|gv|co nguyet|pham thi minh nguyet|giao vien|teacher|miss nguyet|ms nguyet|admin)$/.test(n)) return true;
    if (
      n.indexOf('ptmn') !== -1 ||
      n.indexOf('co nguyet') !== -1 ||
      n.indexOf('miss nguyet') !== -1 ||
      n.indexOf('ms nguyet') !== -1 ||
      n.indexOf('giao vien') !== -1 ||
      n.indexOf('teacher') !== -1
    ) return true;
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

  function safeStorageSet(store, key, val) {
    try { store.setItem(key, val); } catch (_) {}
  }

  function safeStorageRemove(store, key) {
    try { store.removeItem(key); } catch (_) {}
  }

  function safeJsonParse(raw) {
    if (!raw || typeof raw !== 'string') return null;
    try { return JSON.parse(raw); } catch (_) { return null; }
  }

  function splitNameAndClass(rawName, rawClass) {
    var name = cleanText(rawName, 100);
    var cls = normalizeClassCode(rawClass);

    if (name && !cls) {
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
      var suffixRe = new RegExp('\\s*[-|–—(]\\s*' + cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\)?$', 'i');
      name = cleanText(name.replace(suffixRe, ''), 100);
    }

    return { name: name, classCode: cls };
  }

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    var st = window.getComputedStyle(el);
    if (!st || st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false;
    var rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    if (rect && rect.width === 0 && rect.height === 0) return false;
    return true;
  }

  // Kiểm tra xem màn hình / hộp thoại đăng nhập có đang che màn hình không
  function isLoginModalCurrentlyOpen() {
    var modalSelectors = [
      '#lock-screen.active',
      '#vstep-login-overlay',
      '#login-overlay',
      '#login-modal',
      '#auth-modal',
      '#welcome-modal',
      '#student-modal',
      '#studentModalOverlay.active',
      '#studentModalOverlay.show',
      '.lock-screen-overlay',
      '.vstep-auth-overlay',
      '#login-screen'
    ];
    for (var i = 0; i < modalSelectors.length; i++) {
      var el = document.querySelector(modalSelectors[i]);
      if (el && isVisible(el)) {
        // Phải thực sự chứa ô input đăng nhập bên trong mới coi là modal đăng nhập đang mở
        if (el.querySelector('input[type="text"], input[type="password"]')) {
          return true;
        }
      }
    }
    return false;
  }

  // ==========================================================================
  // 2. NHẬN DIỆN HỌ TÊN & LỚP THEO TỪNG SITE (CHỐNG LẪN LOCALSTORAGE & CHẶN GV)
  // ==========================================================================

  var cachedLoginInput = safeJsonParse(safeStorageGet(sessionStorage, TAB_LOGIN_CACHE_KEY)) || { name: '', classCode: '' };

  function markTeacherSession(isTeacher) {
    if (isTeacher) {
      safeStorageSet(sessionStorage, TEACHER_FLAG_KEY, '1');
      sessionState = null;
    } else {
      safeStorageRemove(sessionStorage, TEACHER_FLAG_KEY);
    }
  }

  function isMarkedTeacherSession() {
    return safeStorageGet(sessionStorage, TEACHER_FLAG_KEY) === '1';
  }

  function readSpecFromStore(store, spec) {
    if (spec.indexOf('json:') === 0) {
      var obj = safeJsonParse(safeStorageGet(store, spec.slice(5)));
      if (obj && typeof obj === 'object') {
        var n = obj.fullName || obj.name || obj.studentName || obj.lastLoginName || obj.displayName || '';
        var c = obj.className || obj.classCode || obj.studentClass || obj.lastLoginClass || obj.class || '';
        if (n || c) return splitNameAndClass(n, c);
      }
      return null;
    }
    if (spec.indexOf('pair:') === 0) {
      var parts = spec.slice(5).split('|');
      var nVal = parts[0] ? safeStorageGet(store, parts[0]) : '';
      var cVal = parts[1] ? safeStorageGet(store, parts[1]) : '';
      if (nVal || cVal) return splitNameAndClass(nVal, cVal);
      return null;
    }
    return null;
  }

  function captureLoginInputsFromDOM() {
    var nameInputs = [
      '#lock-student-name', '#vstep-input-name', '#student-name-input', '#modalStudentNameInput',
      '#student-name', '#login-name', '#input-student-name', '#auth-name', '#user-name',
      '#nameInput', '#studentName', '#inputName',
      'input[placeholder*="họ và tên" i]', 'input[placeholder*="ho va ten" i]'
    ];
    var classInputs = [
      '#lock-student-class', '#vstep-input-class', '#student-class-input', '#modalStudentClassInput',
      '#student-class', '#login-class', '#input-student-class', '#auth-class', '#user-class',
      '#classInput', '#studentClass', '#inputClass',
      'input[placeholder*="mã lớp" i]', 'input[placeholder*="ma lop" i]', 'input[placeholder*="lớp học" i]'
    ];

    var foundName = '';
    var foundClass = '';

    for (var i = 0; i < nameInputs.length; i++) {
      var el = document.querySelector(nameInputs[i]);
      if (el && typeof el.value === 'string' && el.value.trim()) {
        foundName = el.value.trim();
        break;
      }
    }
    for (var j = 0; j < classInputs.length; j++) {
      var cel = document.querySelector(classInputs[j]);
      if (cel && typeof cel.value === 'string' && cel.value.trim()) {
        foundClass = cel.value.trim();
        break;
      }
    }

    if (foundName || foundClass) {
      if (isTeacherAccount(foundName, foundClass)) {
        cachedLoginInput = { name: foundName, classCode: foundClass };
        safeStorageSet(sessionStorage, TAB_LOGIN_CACHE_KEY, JSON.stringify(cachedLoginInput));
        markTeacherSession(true);
        return;
      }
      if (foundName && !isPlaceholderName(foundName)) {
        cachedLoginInput = { name: foundName, classCode: foundClass };
        safeStorageSet(sessionStorage, TAB_LOGIN_CACHE_KEY, JSON.stringify(cachedLoginInput));
        markTeacherSession(false);
      }
    }
  }

  function detectStudentIdentity() {
    // 0. Nếu trang đang bật chế độ giáo viên hoặc tab này đã đăng nhập bằng PTMN / GV -> DỪNG NGAY!
    if (document.body && document.body.classList.contains('teacher-mode')) {
      markTeacherSession(true);
      return null;
    }
    if (isMarkedTeacherSession()) {
      return null;
    }

    // Không ghi dữ liệu khi modal đăng nhập vẫn đang mở che màn hình
    if (isLoginModalCurrentlyOpen()) {
      return null;
    }

    // 1. Kiểm tra VstepAuth API trước tiên (Speaking Mock Tests, v.v.)
    try {
      if (window.VstepAuth && typeof window.VstepAuth.getStudentInfo === 'function') {
        var authInfo = window.VstepAuth.getStudentInfo();
        if (authInfo && (authInfo.name || authInfo.classCode)) {
          if (
            (typeof window.VstepAuth.isTeacher === 'function' && window.VstepAuth.isTeacher(authInfo.name, authInfo.classCode)) ||
            isTeacherAccount(authInfo.name, authInfo.classCode)
          ) {
            markTeacherSession(true);
            return null;
          }
          var authParsed = splitNameAndClass(authInfo.name, authInfo.classCode || authInfo.className || '');
          if (authParsed.name && !isPlaceholderName(authParsed.name)) {
            return authParsed;
          }
        }
      }
    } catch (_) {}

    // 2. Kiểm tra thông tin vừa đăng nhập trực tiếp trên tab hiện tại
    if (cachedLoginInput && (cachedLoginInput.name || cachedLoginInput.classCode)) {
      if (isTeacherAccount(cachedLoginInput.name, cachedLoginInput.classCode)) {
        markTeacherSession(true);
        return null;
      }
      var cachedParsed = splitNameAndClass(cachedLoginInput.name, cachedLoginInput.classCode);
      if (cachedParsed.name && !isPlaceholderName(cachedParsed.name)) {
        return cachedParsed;
      }
    }

    // 3. Kiểm tra sessionStorage (chỉ thuộc riêng tab hiện tại — ưu tiên tuyệt đối trước localStorage!)
    var sessionSpecs = [
      'pair:unlocked_student_name|unlocked_student_class',
      'pair:current_user_name|current_user_class',
      'pair:vstep_student_name|vstep_student_class',
      'pair:vstep_b2_student_name|vstep_b2_student_class',
      'pair:studentName|studentClass',
      'json:vstep_sentence_active_session_v1',
      'json:vstep_user_session',
      'json:vstep_letters_b2_auth_v2',
      'json:vstep_b2_letter_auth_v1',
      'json:vstep_b2_auth'
    ];
    for (var ss = 0; ss < sessionSpecs.length; ss++) {
      var sCand = readSpecFromStore(sessionStorage, sessionSpecs[ss]);
      if (!sCand) continue;
      if (isTeacherAccount(sCand.name, sCand.classCode)) {
        markTeacherSession(true);
        return null;
      }
      if (sCand.name && !isPlaceholderName(sCand.name)) {
        return sCand;
      }
    }

    // 4. Kiểm tra badge tên học viên đang hiển thị thực tế trên giao diện trang hiện tại
    var badgeSelectors = [
      '#display-student-name', '#student-display-name', '#user-name-display',
      '#display-name', '#header-student-name', '.student-name-badge', '#profile-name-display'
    ];
    for (var b = 0; b < badgeSelectors.length; b++) {
      var el = document.querySelector(badgeSelectors[b]);
      if (el && isVisible(el)) {
        var btxt = cleanText(el.textContent, 80);
        if (isTeacherAccount(btxt, '')) {
          markTeacherSession(true);
          return null;
        }
        var bParsed = splitNameAndClass(btxt, '');
        if (bParsed.name && !isPlaceholderName(bParsed.name)) {
          return bParsed;
        }
      }
    }

    // 5. CHỈ đọc đúng key localStorage thuộc riêng SITE_ID hiện tại (KHÔNG đọc key của web khác!)
    var localSpecs = Object.prototype.hasOwnProperty.call(SITE_LOCAL_KEYS, SITE_ID)
      ? SITE_LOCAL_KEYS[SITE_ID]
      : ['pair:vstep_student_name|vstep_student_class'];

    for (var ls = 0; ls < localSpecs.length; ls++) {
      var lCand = readSpecFromStore(localStorage, localSpecs[ls]);
      if (!lCand) continue;
      if (isTeacherAccount(lCand.name, lCand.classCode)) {
        markTeacherSession(true);
        return null;
      }
      if (lCand.name && !isPlaceholderName(lCand.name)) {
        return lCand;
      }
    }

    return null;
  }

  // ==========================================================================
  // 3. TỰ ĐỘNG NHẬN DIỆN NỘI DUNG HỌC & KẾT QUẢ (NẾU CÓ)
  // ==========================================================================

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

    try {
      var decodedPath = decodeURIComponent(location.pathname || '');
      var mTest = decodedPath.match(/test\s*0*(\d+)/i);
      if (mTest) {
        parts.push('Test ' + String(mTest[1]).padStart(2, '0'));
      }
    } catch (_) {}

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
        if (el.closest && el.closest('#login-modal, #auth-modal, #welcome-modal, .lock-screen-overlay, .login-overlay')) continue;
        var txt = cleanText(el.innerText || el.textContent, 80);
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
        if (/(\d+(?:[.,]\d+)?\s*\/\s*\d+|\d+\s*%|band\s*[abc]\d|điểm|score|\b[0-9](?:[.,][05])?\b)/i.test(txt)) {
          addFinding(txt);
          if (findings.length >= 2) break;
        }
      }
      if (findings.length >= 2) break;
    }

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
    safeStorageSet(sessionStorage, SESSION_STORAGE_KEY, JSON.stringify(sessionState));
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
    if (!sessionState || isMarkedTeacherSession()) return null;
    if (isTeacherAccount(sessionState.studentName, sessionState.classCode)) return null;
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
    if (!sessionState || isMarkedTeacherSession()) return;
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

    if (tickCount % 4 === 0 && isActiveTab) {
      var contentChanged = recordContentItem(detectCurrentContent());
      var resultChanged = recordResultItem(detectCurrentResult());
      if (resultChanged) {
        scheduleFlush(2000);
      } else if (contentChanged && (now - lastSentAt) > 12000) {
        scheduleFlush(3500);
      }
    }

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

  // Bắt nhanh thông tin khi học viên/giáo viên nhập & bấm đăng nhập / nộp bài
  document.addEventListener('input', function () {
    captureLoginInputsFromDOM();
  }, true);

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

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      if (sessionState && !isMarkedTeacherSession()) {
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
    if (sessionState && !isMarkedTeacherSession()) {
      recordContentItem(detectCurrentContent());
      recordResultItem(detectCurrentResult());
      persistSession();
      sendToSheet(true, true);
    }
  });

  setInterval(onTick, 1000);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(onTick, 1200); });
  } else {
    setTimeout(onTick, 1200);
  }

  window.VstepAccessTracker = {
    setContent: function (text) {
      if (isMarkedTeacherSession()) return;
      if (!sessionState) {
        var id = detectStudentIdentity();
        if (id) loadOrCreateSession(id);
      }
      if (sessionState && recordContentItem(text)) {
        scheduleFlush(2500);
      }
    },
    setResult: function (text) {
      if (isMarkedTeacherSession()) return;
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
