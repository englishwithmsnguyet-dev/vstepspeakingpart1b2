/**
 * ============================================================================
 * VSTEP UNIFIED ACCESS, WORK CAPTURE & TEACHER MANAGER v2.0
 * Giáo viên: Miss Nguyệt (English with Miss Nguyet)
 * ============================================================================
 * 1. LỊCH SỬ TRUY CẬP CHI TIẾT (Học viên):
 *    - Ghi nhận Họ tên, Lớp, Thời gian bắt đầu, Thời gian dùng thực tế,
 *      Nội dung học, Kết quả, Thiết bị -> Google Sheet Tổng + File riêng từng web.
 *    - Cô lập localStorage theo từng SITE_ID (không bao giờ lẫn tên giữa 29 web).
 *    - Chặn tuyệt đối tài khoản Giáo viên (PTMN / GV).
 *
 * 2. TỰ ĐỘNG LƯU BÀI LÀM CHI TIẾT THEO KỸ NĂNG (v2.0):
 *    - SPEAKING : Tự động tải bản ghi âm (blob:) lên Google Drive & lưu link.
 *    - WRITING  : Tự động lưu toàn văn bài viết (Task 1 / Task 2 / Essay / Letter / Câu) + Điểm.
 *    - LISTENING: Tự động lưu kết quả trắc nghiệm & bài nghe chép chính tả (Dictation).
 *    - READING  : Tự động lưu điểm bài đọc, phân tích từng Passage & kết quả.
 *
 * 3. MỤC "👩‍🏫 QUẢN LÝ HỌC VIÊN" NGAY TRONG TỪNG WEB (CHỈ HIỆN CHO GIÁO VIÊN):
 *    - Khi đăng nhập PTMN / GV trên bất kỳ web nào -> hiện nút "👩‍🏫 Quản Lý Học Viên"
 *      để xem truy cập cụ thể, nghe lại bản ghi âm Speaking, đọc bài viết Writing,
 *      xem điểm Listening/Reading và mở ngay báo cáo Google Sheet của web đó.
 * ============================================================================
 */
(function () {
  'use strict';
  if (window.__VSTEP_ACCESS_TRACKER_LOADED__) return;
  window.__VSTEP_ACCESS_TRACKER_LOADED__ = true;

  var ENDPOINT_URL = 'https://script.google.com/macros/s/AKfycbyV8efK2p2EuHl24OVW3njDJfAl12OOsArvvxgXVX0du1aM1_EbmtkUrkac9d9uZLmL/exec';
  var TEACHER_API_KEY = 'PTMN_VSTEP_2026';
  var PORTAL_HOME_URL = 'https://englishwithmsnguyet-dev.github.io/elearning-profile/';
  var PORTAL_SSO_KEY = 'vstep_elearning_sso_v1';

  // Supabase Realtime LIVE Classroom Monitor (Presence + Broadcast)
  var SUPABASE_URL = 'https://xznlqsjwumhtidiwwddc.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_2ZXHrGz7ubg2iV_hv7R2LQ_fenYyBCZ';
  var LIVE_CHANNEL_NAME = 'vstep-miss-nguyet-live-v1';
  var SUPABASE_CDN_URLS = [
    'https://englishwithmsnguyet-dev.github.io/elearning-profile/supabase.min.js',
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js',
    'https://unpkg.com/@supabase/supabase-js@2/dist/umd/supabase.min.js'
  ];

  // Phân quyền trình độ theo từng trang web (B1 / B2 / TOEIC tách biệt tuyệt đối; riêng pronunciation mở cho cả 3 khóa)
  var SITE_LEVEL_MAP = {
    'vstepspeakingpart1b1': 'B1',
    'speakingpart2b1': 'B1',
    'speakingpart3b1': 'B1',
    'vstepwritingtask1b1': 'B1',
    'vstepwritingtask1practice-b1': 'B1',
    'vstepwritingtask2b1': 'B1',
    'vstepwritingpractice-b1': 'B1',

    'vstepspeakingpart1b2': 'B2',
    'speakingpart2b2': 'B2',
    'speakingpart3b2': 'B2',
    'vstepwritingtask1b2': 'B2',
    'vstepwritingtask1practice-b2': 'B2',
    'writingtask1practice-b2nangcao': 'B2',
    'vstepwritingtask2b2': 'B2',
    'vstepwritingpractice-b2': 'B2',

    'toeiclistening': 'TOEIC',
    'toeicreadingpart5': 'TOEIC',
    'toeicwriting': 'TOEIC',
    'toeicplacementtest': 'TOEIC',

    'pronunciation': 'ALL'
  };

  var currentScript = document.currentScript;
  if (!currentScript) {
    var scripts = document.querySelectorAll('script[src*="vstep_access_tracker"]');
    currentScript = scripts.length ? scripts[scripts.length - 1] : null;
  }

  var SITE_ID = (currentScript && currentScript.getAttribute('data-site-id')) ||
    (location.pathname.split('/').filter(Boolean)[0] || 'vstep-web');
  var SITE_NAME = (currentScript && currentScript.getAttribute('data-site-name')) ||
    (document.title ? document.title.split('-')[0].trim() : SITE_ID);

  // Tách riêng hoàn toàn nếu 2 web dùng chung codebase nhưng khác đường dẫn GitHub Pages
  var _pathSlug = (location.pathname.split('/').filter(Boolean)[0] || '').toLowerCase();
  if (_pathSlug === 'writingtask1practice-b2nangcao') {
    SITE_ID = 'writingtask1practice-b2nangcao';
    SITE_NAME = 'VIET THU B2 NANG CAO';
  }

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

  // Chống gửi trùng bài làm / bản ghi âm
  var uploadedAudioBlobUrls = {};
  var sentSubmissionHashes = {};
  var teacherUiMounted = false;

  // Bản đồ key localStorage riêng của TỪNG trang web
  var SITE_LOCAL_KEYS = {
    'vstepmocktests': ['pair:vstep_student_name|vstep_student_class'],
    'vstepspeakingmocktests': ['pair:vstep_student_name|vstep_student_class'],
    'vstepwritingmocktests': ['pair:vstep_student_name|vstep_student_class'],
    'vstepreadingmocktests': ['pair:vstep_student_name|vstep_student_class'],
    'vsteplisteningmocktests': ['pair:vstep_student_name|vstep_student_class', 'json:vstep_user_session'],
    'vstepwritingpractice-b1': [],
    'vstepwritingpractice-b2': [],
    'vstepwritingtask1practice': ['json:letter_student_profile'],
    'vstepwritingtask1practice-b1': ['json:letter_student_profile'],
    'vstepwritingtask1practice-b2': ['json:letter_student_profile'],
    'writingtask1practice-b2nangcao': ['json:letter_student_profile'],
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

  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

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

  function countWords(text) {
    var s = String(text || '').trim();
    if (!s) return 0;
    return s.split(/\s+/).filter(Boolean).length;
  }

  function simpleHash(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) {
      h = ((h << 5) + h) + str.charCodeAt(i);
      h = h & h;
    }
    return String(h >>> 0);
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

  function inferSiteSkill() {
    var s = stripTones(SITE_ID + ' ' + SITE_NAME);
    if (s.indexOf('speak') !== -1 || s.indexOf('pronun') !== -1) return 'SPEAKING';
    if (s.indexOf('writ') !== -1 || s.indexOf('luan') !== -1 || s.indexOf('thu') !== -1 || s.indexOf('cau') !== -1) return 'WRITING';
    if (s.indexOf('listen') !== -1 || s.indexOf('nghe') !== -1 || s.indexOf('toeic') !== -1) return 'LISTENING';
    if (s.indexOf('read') !== -1) return 'READING';
    return 'VSTEP';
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
    if (!st || st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0 || st.pointerEvents === 'none') return false;
    var rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
    if (rect && rect.width === 0 && rect.height === 0) return false;
    return true;
  }

  function isLoginModalCurrentlyOpen() {
    var modalSelectors = [
      '#access-gateway',
      '#loginOverlay',
      '#vstep-level-lock-overlay',
      '#lock-screen.active',
      '#vstep-login-overlay.active',
      '#login-overlay',
      '.login-overlay',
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
        if (el.querySelector('input[type="text"], input[type="password"]')) {
          return true;
        }
      }
    }
    return false;
  }

  // ==========================================================================
  // 2. NHẬN DIỆN HỌC VIÊN & GIÁO VIÊN (CÔ LẬP THEO SITE_ID)
  // ==========================================================================

  var cachedLoginInput = safeJsonParse(safeStorageGet(sessionStorage, TAB_LOGIN_CACHE_KEY)) || { name: '', classCode: '' };

  function markTeacherSession(isTeacher) {
    if (isTeacher) {
      safeStorageSet(sessionStorage, TEACHER_FLAG_KEY, '1');
      sessionState = null;
      teardownLiveRealtime();
      mountTeacherManagerButton();
    } else {
      safeStorageRemove(sessionStorage, TEACHER_FLAG_KEY);
      unmountTeacherManagerButton();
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

  var LOGIN_NAME_SELECTORS = [
    '#gateway-name', '#lock-student-name', '#vstep-input-name', '#vstep-auth-name',
    '#login-student-name', '#student-name-input', '#modalStudentNameInput',
    '#loginNameInput', '#loginFullName', '#inputFullName', '#studentNameInput',
    '#student-name', '#login-name', '#input-student-name', '#auth-name', '#user-name',
    '#nameInput', '#studentName', '#inputName', '#fullName',
    'input[placeholder*="họ và tên" i]', 'input[placeholder*="ho va ten" i]',
    'input[placeholder*="họ tên" i]', 'input[placeholder*="ho ten" i]'
  ];
  var LOGIN_CLASS_SELECTORS = [
    '#gateway-class', '#lock-student-class', '#vstep-input-class', '#vstep-auth-class',
    '#login-student-class', '#student-class-input', '#modalStudentClassInput',
    '#loginClassInput', '#loginClass', '#inputStudentClass', '#studentClassInput',
    '#student-class', '#login-class', '#input-student-class', '#auth-class', '#user-class',
    '#classInput', '#studentClass', '#inputClass', '#classCode',
    'input[placeholder*="mã lớp" i]', 'input[placeholder*="ma lop" i]',
    'input[placeholder*="lớp học" i]', 'input[placeholder*="lop hoc" i]'
  ];

  function captureLoginInputsFromDOM() {
    var nameInputs = LOGIN_NAME_SELECTORS;
    var classInputs = LOGIN_CLASS_SELECTORS;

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
    if (document.body && document.body.classList.contains('teacher-mode')) {
      markTeacherSession(true);
      return null;
    }
    if (isMarkedTeacherSession()) {
      mountTeacherManagerButton();
      return null;
    }

    if (isLoginModalCurrentlyOpen()) {
      return null;
    }

    // 1. VstepAuth API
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
          if (authParsed.name && !isPlaceholderName(authParsed.name)) return authParsed;
        }
      }
    } catch (_) {}

    // 1.5. Thông tin đăng nhập SSO từ E-Learning Profile
    var ssoInfo = readPortalSSO();
    if (ssoInfo && !ssoInfo.isTeacher && ssoInfo.studentName && !isTeacherAccount(ssoInfo.studentName, ssoInfo.classCode)) {
      var ssoParsed = splitNameAndClass(ssoInfo.studentName, ssoInfo.classCode || '');
      if (ssoParsed.name && !isPlaceholderName(ssoParsed.name)) return ssoParsed;
    }

    // 2. Thông tin vừa đăng nhập trực tiếp trên tab hiện tại
    if (cachedLoginInput && (cachedLoginInput.name || cachedLoginInput.classCode)) {
      if (isTeacherAccount(cachedLoginInput.name, cachedLoginInput.classCode)) {
        markTeacherSession(true);
        return null;
      }
      var cachedParsed = splitNameAndClass(cachedLoginInput.name, cachedLoginInput.classCode);
      if (cachedParsed.name && !isPlaceholderName(cachedParsed.name)) return cachedParsed;
    }

    // 3. sessionStorage riêng của tab hiện tại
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
      if (sCand.name && !isPlaceholderName(sCand.name)) return sCand;
    }

    // 4. Badge hiển thị tên trên giao diện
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
        if (bParsed.name && !isPlaceholderName(bParsed.name)) return bParsed;
      }
    }

    // 5. CHỈ đọc key localStorage của riêng SITE_ID hiện tại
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
      if (lCand.name && !isPlaceholderName(lCand.name)) return lCand;
    }

    return null;
  }

  // ==========================================================================
  // 3. NHẬN DIỆN NỘI DUNG HỌC & KẾT QUẢ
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
      if (mTest) parts.push('Test ' + String(mTest[1]).padStart(2, '0'));
    } catch (_) {}

    var activeSelectors = [
      '.step-tab.active', '.sidebar .active', '.nav-item.active', '.topic-item.active', '.lesson-item.active',
      '.test-item.active', '.practice-item.active', '.unit-item.active', '.menu-item.active',
      '.tab-btn.active', '.skill-tab.active', '.part-tab.active', '.timeline-step.active',
      '.step-btn.active', '[aria-current="page"]'
    ];
    var seenNorm = {};
    for (var i = 0; i < activeSelectors.length; i++) {
      var els = document.querySelectorAll(activeSelectors[i]);
      for (var k = 0; k < els.length; k++) {
        var el = els[k];
        if (!isVisible(el)) continue;
        if (el.closest && el.closest('#vsm-teacher-modal, #login-modal, #auth-modal, #welcome-modal, .lock-screen-overlay, .login-overlay')) continue;
        var txt = cleanText(el.innerText || el.textContent, 80).replace(/\s*\(\d+\/\d+\)\s*$/, '').trim();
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
      '#workspace-topic-title', '#workspace-step-status-tag', '#page-header-title',
      '#practice-title', '#topic-title', '#lesson-title', '#current-topic-title',
      '#test-title', '#exam-title', '#passage-title', '#part-title',
      '.topic-header h2', '.lesson-header h1', '.lesson-header h2',
      '.screen-view.active h2', '.main-content h1', '.main-content h2'
    ];
    for (var t = 0; t < titleSelectors.length; t++) {
      var tel = document.querySelector(titleSelectors[t]);
      if (!tel || !isVisible(tel)) continue;
      if (tel.closest && tel.closest('#vsm-teacher-modal, #login-modal, #auth-modal, #welcome-modal, .lock-screen-overlay, .login-overlay')) continue;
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

    return parts.length ? parts.slice(0, 3).join(' - ') : '';
  }

  function detectCurrentResult() {
    var findings = [];
    var seen = {};
    function addFinding(label) {
      var c = cleanText(label, 140);
      var n = stripTones(c);
      if (c && !seen[n]) {
        seen[n] = true;
        findings.push(c);
      }
    }

    // 0. VSTEP Full 4-Skills Mock Test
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
      if (summaryParts.length) return summaryParts.join(' | ');
    }

    // 0B. TOEIC Placement Test (#result-modal.active)
    var toeicModal = document.getElementById('result-modal');
    var resTotalEl = document.getElementById('res-total');
    if (toeicModal && toeicModal.classList.contains('active') && resTotalEl && isVisible(toeicModal)) {
      var lCor = document.getElementById('res-l-correct');
      var lScr = document.getElementById('res-l-score');
      var rCor = document.getElementById('res-r-correct');
      var rScr = document.getElementById('res-r-score');
      var tVal = cleanText(resTotalEl.textContent, 20);
      var lValTxt = lScr ? cleanText(lScr.textContent, 20) : '';
      var rValTxt = rScr ? cleanText(rScr.textContent, 20) : '';
      var lCorTxt = lCor ? cleanText(lCor.textContent, 20) : '';
      var rCorTxt = rCor ? cleanText(rCor.textContent, 20) : '';
      var tParts = [];
      if (isVisible(resTotalEl) && tVal) tParts.push('Tổng: ' + (/\/990\b/.test(tVal) ? tVal : (tVal + '/990')));
      if (lScr && isVisible(lScr) && lValTxt) tParts.push('L: ' + lValTxt + (lCorTxt ? ' (' + lCorTxt + ')' : ''));
      if (rScr && isVisible(rScr) && rValTxt) tParts.push('R: ' + rValTxt + (rCorTxt ? ' (' + rCorTxt + ')' : ''));
      if (tParts.length) return tParts.join(' | ');
    }

    // 0C. TOEIC Listening (#result-modal + #modal-score / #modal-total)
    var mScoreEl = document.getElementById('modal-score');
    var mTotalEl = document.getElementById('modal-total');
    if (mScoreEl && mTotalEl && isVisible(mScoreEl)) {
      var ms = cleanText(mScoreEl.textContent, 15);
      var mt = cleanText(mTotalEl.textContent, 15).replace(/^\//, '');
      if (ms !== '' && mt && parseInt(mt, 10) > 0) {
        addFinding('Điểm: ' + ms + '/' + mt);
      }
    }

    // 0D. TOEIC Reading Part 5 (#summaryScore / #summaryTotal)
    var sumScoreEl = document.getElementById('summaryScore');
    var sumTotalEl = document.getElementById('summaryTotal');
    if (sumScoreEl && sumTotalEl && isVisible(sumScoreEl)) {
      var ss = cleanText(sumScoreEl.textContent, 15);
      var st = cleanText(sumTotalEl.textContent, 15);
      if (ss !== '' && st && parseInt(st, 10) > 0) {
        addFinding('Điểm Part 5: ' + ss + '/' + st);
      }
    }

    // 1. Reading Mock Tests chi tiết
    var rScore = document.getElementById('results-score-num');
    var rCorrect = document.getElementById('results-correct-count');
    var rBand = document.getElementById('results-band-tag');
    if (rScore && isVisible(rScore)) {
      var rParts = ['Điểm Reading: ' + cleanText(rScore.textContent)];
      if (rCorrect && isVisible(rCorrect)) rParts.push(cleanText(rCorrect.textContent));
      if (rBand && isVisible(rBand)) rParts.push(cleanText(rBand.textContent));
      addFinding(rParts.join(' | '));
    }

    // 2. Các khung điểm số phổ biến
    var scoreSelectors = [
      '#score-container', '#score-display', '#score-display-10', '#estimated-score',
      '#result-score', '#final-score', '#total-score', '#quiz-score', '#exam-score',
      '#cbt-review-score-text', '#feedbackScorePill', '#exercise-result-modal',
      '.score-value', '.result-score', '.final-score',
      '.band-score', '.sg-overall-band', '.sg-band-value', '.sg-score-val',
      '.vstep-ai-overall-score', '.ai-overall-score', '.ai-score-number'
    ];
    for (var i = 0; i < scoreSelectors.length; i++) {
      var els = document.querySelectorAll(scoreSelectors[i]);
      for (var k = 0; k < els.length; k++) {
        var el = els[k];
        if (!isVisible(el)) continue;
        if (el.closest && el.closest('#vsm-teacher-modal')) continue;
        var txt = cleanText(el.innerText || el.textContent, 140);
        if (!txt) continue;
        if (/(\d+(?:[.,]\d+)?\s*\/\s*\d+|\d+\s*%|band\s*[abc]\d|điểm|score|\b[0-9](?:[.,][05])?\b)/i.test(txt)) {
          addFinding(txt);
          if (findings.length >= 2) break;
        }
      }
      if (findings.length >= 2) break;
    }

    // 3. Speaking Mock Test review screen
    var reviewView = document.getElementById('view-review');
    if (reviewView && reviewView.classList.contains('active')) {
      var recCount = 0;
      for (var p = 1; p <= 3; p++) {
        var audioEl = document.getElementById('p' + p + '-audio');
        if (audioEl && audioEl.src && audioEl.src.indexOf('blob:') === 0) recCount++;
      }
      addFinding(recCount > 0 ? ('Hoàn thành bài nói (' + recCount + '/3 phần có ghi âm)') : 'Đã hoàn thành bài thi nói');
    }

    // 4. Đếm số từ bài viết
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
  // 4. TỰ ĐỘNG BẮT & LƯU BÀI LÀM CHI TIẾT (SPEAKING / WRITING / LISTENING / READING)
  // ==========================================================================

  function isDemoStudentSession() {
    if (sessionState && String(sessionState.classCode || '').toUpperCase() === 'DEMO') return true;
    var sso = readPortalSSO();
    return !!(sso && !sso.isTeacher && (sso.isDemo || String(sso.classCode || '').toUpperCase() === 'DEMO'));
  }

  function sendSubmissionPayload(subData, useBeacon) {
    if (!sessionState || isMarkedTeacherSession() || isDemoStudentSession()) return;
    if (!sessionState.studentName || isTeacherAccount(sessionState.studentName, sessionState.classCode)) return;

    var payload = {
      action: 'submission',
      submissionId: subData.submissionId,
      studentName: sessionState.studentName,
      classCode: sessionState.classCode || 'Chưa rõ',
      siteId: SITE_ID,
      siteName: SITE_NAME,
      skillType: subData.skillType || inferSiteSkill(),
      topic: cleanText(subData.topic || detectCurrentContent() || SITE_NAME, 280),
      result: cleanText(subData.result || detectCurrentResult() || '', 380),
      workText: String(subData.workText || '').trim(),
      audioBase64: subData.audioBase64 || '',
      audioMime: subData.audioMime || '',
      audioLabel: subData.audioLabel || ''
    };

    var body = JSON.stringify(payload);
    try {
      if (useBeacon && navigator.sendBeacon && body.length < 60000) {
        var blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
        if (navigator.sendBeacon(ENDPOINT_URL, blob)) return;
      }
      fetch(ENDPOINT_URL, {
        method: 'POST',
        mode: 'no-cors',
        keepalive: body.length < 60000,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: body
      }).catch(function () {});
    } catch (_) {}
  }

  // 4A. SPEAKING: Tự động bắt mọi bản ghi âm <audio src="blob:..."> & lưu Google Drive
  function scanAndUploadSpeakingAudios() {
    if (!sessionState || isMarkedTeacherSession()) return;
    var audios = document.querySelectorAll('audio');
    for (var i = 0; i < audios.length; i++) {
      var el = audios[i];
      if (!el.src || el.src.indexOf('blob:') !== 0) continue;
      if (el.closest && el.closest('#vsm-teacher-modal')) continue;
      var blobUrl = el.src;
      if (uploadedAudioBlobUrls[blobUrl]) continue;
      uploadedAudioBlobUrls[blobUrl] = 'pending';

      (function (audioEl, url, idx) {
        setTimeout(function () {
          fetch(url)
            .then(function (r) { return r.blob(); })
            .then(function (blob) {
              // Bỏ qua file rỗng hoặc quá lớn (> 6.5MB để tránh quá tải base64)
              if (!blob || blob.size < 1200 || blob.size > 6.5 * 1024 * 1024) {
                uploadedAudioBlobUrls[url] = 'skipped';
                return;
              }
              var reader = new FileReader();
              reader.onloadend = function () {
                var dataUrl = String(reader.result || '');
                var commaIdx = dataUrl.indexOf(',');
                if (commaIdx === -1) return;
                var b64 = dataUrl.slice(commaIdx + 1);
                var label = 'Ghi âm';
                if (/p1|part1/i.test(audioEl.id)) label = 'Part 01';
                else if (/p2|part2/i.test(audioEl.id)) label = 'Part 02';
                else if (/p3|part3/i.test(audioEl.id)) label = 'Part 03';
                else label = 'Ghi âm ' + (idx + 1);

                var testPrefix = detectCurrentContent() || SITE_NAME;
                var subId = 'spk_' + sessionState.sessionId + '_' + simpleHash(testPrefix);
                uploadedAudioBlobUrls[url] = 'done';

                sendSubmissionPayload({
                  submissionId: subId,
                  skillType: 'SPEAKING',
                  topic: testPrefix,
                  result: detectCurrentResult() || ('Đã ghi âm ' + label),
                  workText: 'Học viên đã thực hiện thu âm ' + label + ' (' + Math.round(blob.size / 1024) + ' KB)',
                  audioBase64: b64,
                  audioMime: blob.type || 'audio/mp4',
                  audioLabel: label
                }, false);
              };
              reader.readAsDataURL(blob);
            })
            .catch(function () {
              uploadedAudioBlobUrls[url] = 'error';
            });
        }, 900);
      })(el, blobUrl, i);
    }
  }

  // 4B. WRITING: Tự động bắt toàn văn bài viết (Task 1 / Task 2 / Essay / Letter / Câu)
  function captureWritingWork(useBeacon) {
    if (!sessionState || isMarkedTeacherSession()) return;
    var ignoredIds = ['teacher-feedback', 'backup-code-textarea', 'import-textarea', 'p3-own-idea-input'];
    var textareas = document.querySelectorAll('textarea');
    var collected = [];
    var totalWords = 0;

    for (var i = 0; i < textareas.length; i++) {
      var ta = textareas[i];
      if (ta.closest && ta.closest('#vsm-teacher-modal, #login-modal, #auth-modal, .lock-screen-overlay')) continue;
      if (ta.id && ignoredIds.indexOf(ta.id) !== -1) continue;
      if (/backup|import|export|json|feedback|note/i.test(ta.id || '')) continue;
      var val = String(ta.value || '').trim();
      var wc = countWords(val);
      var minWordThreshold = (SITE_ID === 'sentencewritingpractice' || SITE_ID === 'vstepbasicwriting') ? 3 : 20;
      if (wc < minWordThreshold) continue;
      // Tránh bắt nhầm JSON sao lưu
      if (val.charAt(0) === '{' && val.charAt(val.length - 1) === '}') continue;

      var label = 'Bài viết';
      if (/task1|letter/i.test(ta.id || '')) label = 'TASK 1 (THƯ)';
      else if (/task2|essay/i.test(ta.id || '')) label = 'TASK 2 (LUẬN)';
      else if (/dt-sent|dict/i.test(ta.id || '')) label = 'NGHE CHÉP CHÍNH TẢ';
      collected.push('[' + label + ' - ' + wc + ' từ]\n' + val);
      totalWords += wc;
    }

    var minTotalWords = (SITE_ID === 'sentencewritingpractice' || SITE_ID === 'vstepbasicwriting') ? 3 : 25;
    if (!collected.length || totalWords < minTotalWords) return;

    var combinedText = collected.join('\n\n────────────────────────\n\n');
    var res = detectCurrentResult();
    var topic = detectCurrentContent() || SITE_NAME;
    var isDictation = /NGHE CHÉP CHÍNH TẢ/.test(combinedText);
    var sig = simpleHash(topic + '|' + combinedText + '|' + res);
    if (sentSubmissionHashes[sig]) return;
    sentSubmissionHashes[sig] = true;

    var subId = (isDictation ? 'dict_' : 'wrt_') + sessionState.sessionId + '_' + simpleHash(topic);
    sendSubmissionPayload({
      submissionId: subId,
      skillType: isDictation ? 'LISTENING - CHÉP CHÍNH TẢ' : 'WRITING',
      topic: topic,
      result: res || ('Đã viết ' + totalWords + ' từ'),
      workText: combinedText
    }, useBeacon);
  }

  // 4C. LISTENING (Trắc nghiệm & Chép chính tả), READING & TOEIC PLACEMENT TEST
  function captureQuizAndDictationResult(useBeacon) {
    if (!sessionState || isMarkedTeacherSession()) return;
    var skill = inferSiteSkill();
    var isToeicQuiz = (SITE_ID === 'toeicplacementtest' || SITE_ID === 'toeiclistening' || SITE_ID === 'toeicreadingpart5');
    if (skill !== 'LISTENING' && skill !== 'READING' && SITE_ID !== 'vstepmocktests' && !isToeicQuiz) return;

    var res = detectCurrentResult();
    if (!res) return;

    // Tránh gửi khi chỉ có số 0/0 chưa làm bài
    if (/^\s*0\s*\/\s*\d+\s*$/.test(res)) return;

    var details = [];
    // Reading breakdown từng passage (READING MOCK TESTS)
    var breakdownEl = document.getElementById('results-passage-breakdown');
    if (breakdownEl && isVisible(breakdownEl)) {
      details.push('Chi tiết từng phần:\n' + cleanText(breakdownEl.innerText, 800));
    }

    // Dictation blanks (nếu học viên đang làm bài điền khuyết / chép chính tả)
    var dictInputs = document.querySelectorAll('.dt-blank-input, .dictation-input, input[data-blank-index], #dt-sent-textarea');
    var dictFilled = [];
    for (var d = 0; d < dictInputs.length; d++) {
      var v = cleanText(dictInputs[d].value, 150);
      if (v) dictFilled.push(v);
    }
    var isDictationMode = dictFilled.length > 0;
    if (isDictationMode) {
      details.push('Nội dung học viên đã chép (' + dictFilled.length + ' mục):\n' + dictFilled.slice(0, 40).join(' | '));
    }

    // Tóm tắt đáp án đã chọn nếu có (trắc nghiệm)
    var checkedRadios = document.querySelectorAll('input[type="radio"]:checked');
    if (checkedRadios.length >= 3 && !isDictationMode) {
      var ansList = [];
      for (var r = 0; r < Math.min(checkedRadios.length, 45); r++) {
        var nm = checkedRadios[r].name || ('Q' + (r + 1));
        ansList.push(nm + ':' + checkedRadios[r].value);
      }
      details.push('Đáp án đã chọn (' + checkedRadios.length + ' câu): ' + ansList.join(', '));
    }

    var topic = detectCurrentContent() || SITE_NAME;
    var workDetail = details.join('\n\n') || ('Kết quả đạt được: ' + res);
    var sig = simpleHash('quiz|' + topic + '|' + res + '|' + workDetail.slice(0, 120));
    if (sentSubmissionHashes[sig]) return;
    sentSubmissionHashes[sig] = true;

    var subSkill = isDictationMode
      ? 'LISTENING - CHÉP CHÍNH TẢ'
      : (skill === 'LISTENING' ? 'LISTENING - TRẮC NGHIỆM' : skill);

    var subId = 'res_' + sessionState.sessionId + '_' + simpleHash(topic + '|' + subSkill);
    sendSubmissionPayload({
      submissionId: subId,
      skillType: subSkill,
      topic: topic,
      result: res,
      workText: workDetail
    }, useBeacon);
  }

  // ==========================================================================
  // 5. QUẢN LÝ PHIÊN HỌC & GỬI DỮ LIỆU TRUY CẬP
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
    var exists = sessionState.contentHistory.some(function (x) { return stripTones(x) === norm; });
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

  function buildAccessPayload() {
    if (!sessionState || isMarkedTeacherSession()) return null;
    if (isTeacherAccount(sessionState.studentName, sessionState.classCode)) return null;
    var contentStr = sessionState.customContent ||
      (sessionState.contentHistory.length ? sessionState.contentHistory.join(' → ') : 'Đang truy cập trang web');

    return {
      action: 'access',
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
    if (!sessionState || isMarkedTeacherSession() || isDemoStudentSession()) return;
    var payload = buildAccessPayload();
    if (!payload || !payload.studentName) return;

    var sig = [payload.sessionId, payload.studentName, payload.classCode, payload.content, payload.result].join('|');
    var durationDelta = payload.durationSec - lastSentDuration;
    if (!force && sig === lastSentSignature && durationDelta < 15) return;

    lastSentSignature = sig;
    lastSentDuration = payload.durationSec;
    lastSentAt = Date.now();

    var body = JSON.stringify(payload);
    try {
      if (useBeacon && navigator.sendBeacon) {
        var blob = new Blob([body], { type: 'text/plain;charset=utf-8' });
        if (navigator.sendBeacon(ENDPOINT_URL, blob)) return;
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
  // 6. MỤC "👩‍🏫 QUẢN LÝ HỌC VIÊN" NGAY TRONG TỪNG WEB (CHỈ DÀNH CHO GIÁO VIÊN)
  // ==========================================================================

  var tmState = {
    days: 7,
    classCode: 'ALL',
    search: '',
    activeTab: 'students', // 'students' | 'submissions' | 'live'
    loading: false,
    data: null,
    liveShowAllSites: false
  };

  function injectTeacherManagerStyles() {
    if (document.getElementById('vsm-teacher-styles')) return;
    var style = document.createElement('style');
    style.id = 'vsm-teacher-styles';
    style.textContent = [
      '#vsm-teacher-dock{position:fixed;left:14px;bottom:56px;z-index:2147483500;display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;}',
      '#vsm-live-toggle-btn{display:inline-flex;align-items:center;gap:7px;padding:9px 14px;border-radius:999px;border:1.5px solid rgba(255,255,255,0.28);background:linear-gradient(135deg,#be123c,#e11d48);color:#fff;font-family:inherit;font-size:12.5px;font-weight:800;cursor:pointer;box-shadow:0 8px 22px rgba(225,29,72,0.38);transition:transform .18s,box-shadow .18s,background .18s;}',
      '#vsm-live-toggle-btn:hover{transform:translateY(-2px);box-shadow:0 12px 26px rgba(225,29,72,0.48);}',
      '#vsm-live-toggle-btn.is-on{background:linear-gradient(135deg,#059669,#10b981);box-shadow:0 8px 24px rgba(16,185,129,0.45);}',
      '.vsm-live-dot{width:8px;height:8px;border-radius:50%;background:#fff;display:inline-block;flex-shrink:0;}',
      '#vsm-live-toggle-btn.is-on .vsm-live-dot{animation:vsmPulseDot 1.3s infinite;}',
      '@keyframes vsmPulseDot{0%{box-shadow:0 0 0 0 rgba(255,255,255,0.85);}70%{box-shadow:0 0 0 8px rgba(255,255,255,0);}100%{box-shadow:0 0 0 0 rgba(255,255,255,0);}}',
      '#vsm-fab-btn{display:inline-flex;align-items:center;gap:7px;padding:9px 14px;border-radius:999px;border:1px solid rgba(255,255,255,0.24);background:linear-gradient(135deg,#4338ca,#6d28d9);color:#fff;font-family:inherit;font-size:12.5px;font-weight:700;cursor:pointer;box-shadow:0 8px 22px rgba(67,56,202,0.34);transition:transform .18s,box-shadow .18s;}',
      '#vsm-fab-btn:hover{transform:translateY(-2px);box-shadow:0 12px 26px rgba(67,56,202,0.46);}',
      '#vsm-live-drawer{position:fixed;top:0;right:0;width:460px;max-width:100vw;height:100vh;z-index:2147483600;background:#f8fafc;border-left:1.5px solid #cbd5e1;box-shadow:-16px 0 48px rgba(15,23,42,0.28);display:none;flex-direction:column;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a;}',
      '#vsm-live-drawer.open{display:flex;}',
      '#vsm-live-drawer.expanded{width:100vw;border-left:none;}',
      '.vsm-ld-head{padding:14px 16px;background:linear-gradient(135deg,#1e1b4b,#312e81 60%,#4c1d95);color:#fff;display:flex;flex-direction:column;gap:10px;flex-shrink:0;}',
      '.vsm-ld-head-top{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}',
      '.vsm-ld-title{display:flex;align-items:center;gap:8px;font-size:15px;font-weight:800;}',
      '.vsm-ld-pill{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;font-size:11px;font-weight:800;background:#e11d48;color:#fff;letter-spacing:.04em;}',
      '.vsm-ld-conn{font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:999px;background:rgba(16,185,129,0.22);color:#a7f3d0;border:1px solid rgba(52,211,153,0.45);}',
      '.vsm-ld-conn.err{background:rgba(244,63,94,0.25);color:#fecdd3;border-color:rgba(251,113,133,0.6);}',
      '.vsm-ld-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.vsm-ld-btn{border:none;border-radius:8px;padding:6px 10px;font-size:12px;font-weight:700;cursor:pointer;background:rgba(255,255,255,0.16);color:#fff;display:inline-flex;align-items:center;gap:5px;}',
      '.vsm-ld-btn:hover{background:rgba(255,255,255,0.26);}',
      '.vsm-ld-btn.off{background:#e11d48;color:#fff;}',
      '.vsm-ld-btn.off:hover{background:#be123c;}',
      '.vsm-ld-scope{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.vsm-ld-scope-btn{border:1px solid rgba(255,255,255,0.24);background:rgba(255,255,255,0.1);color:rgba(255,255,255,0.9);border-radius:999px;padding:4px 10px;font-size:11.5px;font-weight:700;cursor:pointer;}',
      '.vsm-ld-scope-btn.active{background:#ffffff;color:#312e81;border-color:#ffffff;}',
      '.vsm-ld-subbar{padding:10px 14px;background:#fff;border-bottom:1px solid #e2e8f0;display:flex;flex-direction:column;gap:8px;flex-shrink:0;}',
      '.vsm-ld-kpis{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;font-weight:700;color:#334155;}',
      '.vsm-ld-kpi{padding:3px 9px;border-radius:999px;background:#f1f5f9;}',
      '.vsm-ld-kpi.green{background:#ecfdf5;color:#047857;}',
      '.vsm-ld-kpi.indigo{background:#eef2ff;color:#3730a3;}',
      '.vsm-ld-kpi.rose{background:#fff1f2;color:#be123c;}',
      '.vsm-ld-filters{display:flex;gap:6px;flex-wrap:wrap;}',
      '.vsm-ld-filters select,.vsm-ld-filters input{height:32px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12.5px;background:#fff;color:#0f172a;outline:none;}',
      '.vsm-ld-filters input{flex:1;min-width:130px;}',
      '#vsm-live-audio-bar{display:none;padding:10px 14px;background:linear-gradient(135deg,#f5f3ff,#eef2ff);border-bottom:1.5px solid #c4b5fd;flex-shrink:0;}',
      '#vsm-live-audio-bar.open{display:block;}',
      '.vsm-ld-body{flex:1;overflow-y:auto;padding:12px 14px;}',
      '#vsm-live-drawer.expanded .vsm-ld-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(390px,1fr));gap:14px;align-items:start;}',
      '.vsm-rec-banner{margin-top:8px;padding:10px 12px;border-radius:10px;background:linear-gradient(135deg,#fff1f2,#ffe4e6);border:1.5px solid #fb7185;color:#9f1239;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;}',
      '.vsm-eq-bars{display:inline-flex;align-items:flex-end;gap:3px;height:18px;margin-right:6px;}',
      '.vsm-eq-bars span{width:3px;background:#e11d48;border-radius:2px;display:inline-block;animation:vsmEq .8s ease-in-out infinite alternate;}',
      '.vsm-eq-bars span:nth-child(1){height:7px;animation-delay:0s;}',
      '.vsm-eq-bars span:nth-child(2){height:16px;animation-delay:.18s;}',
      '.vsm-eq-bars span:nth-child(3){height:11px;animation-delay:.32s;}',
      '.vsm-eq-bars span:nth-child(4){height:18px;animation-delay:.12s;}',
      '.vsm-eq-bars span:nth-child(5){height:9px;animation-delay:.28s;}',
      '@keyframes vsmEq{0%{transform:scaleY(0.35);}100%{transform:scaleY(1);}}',
      '.vsm-rec-ready{margin-top:8px;padding:9px 12px;border-radius:10px;background:#f5f3ff;border:1px solid #c4b5fd;color:#5b21b6;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:12.5px;}',
      '.vsm-play-live-btn{border:none;border-radius:8px;padding:5px 11px;background:#7c3aed;color:#fff;font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:5px;}',
      '.vsm-play-live-btn:hover{background:#6d28d9;}',
      '.vsm-inline-live-box{margin-top:12px;border-radius:12px;border:1.5px solid #c7d2fe;background:linear-gradient(180deg,#f8fafc,#eef2ff 140%);padding:11px 14px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:13px;color:#0f172a;box-shadow:0 3px 10px rgba(79,70,229,0.08);}',
      '.vsm-il-ans{display:flex;align-items:flex-start;gap:8px;flex-wrap:wrap;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:9px;padding:8px 11px;margin-bottom:8px;color:#065f46;}',
      '.vsm-il-ans-tag{display:inline-flex;align-items:center;gap:4px;background:#059669;color:#fff;font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;flex-shrink:0;margin-top:1px;}',
      '.vsm-il-ans-list{flex:1;font-weight:700;font-size:13.5px;line-height:1.5;color:#064e3b;}',
      '.vsm-il-ans-alt{display:block;font-weight:600;font-size:12.5px;color:#047857;margin-top:2px;}',
      '.vsm-il-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;font-weight:800;color:#4338ca;text-transform:uppercase;letter-spacing:.03em;margin-bottom:6px;}',
      '.vsm-il-rows{display:flex;flex-direction:column;gap:6px;}',
      '.vsm-il-row{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;background:#ffffff;border:1.5px solid #e2e8f0;border-radius:9px;padding:8px 11px;flex-wrap:wrap;}',
      '.vsm-il-row.typing{border-color:#10b981;background:#f0fdf4;box-shadow:0 0 0 2px rgba(16,185,129,0.14);}',
      '.vsm-il-row.correct{border-color:#34d399;background:#ecfdf5;}',
      '.vsm-il-row.wrong{border-color:#fda4af;background:#fff1f2;}',
      '.vsm-il-who{display:inline-flex;align-items:center;gap:6px;font-weight:800;color:#0f172a;font-size:12.5px;white-space:nowrap;}',
      '.vsm-il-val{flex:1;min-width:180px;font-size:13.5px;font-weight:600;color:#1e293b;word-break:break-word;line-height:1.45;}',
      '.vsm-il-empty{font-size:12px;color:#64748b;font-style:italic;}',
      '.vsm-stage-ta-hidden{display:none!important;}',
      '#vsm-live-stage-bar{flex-shrink:0;margin-bottom:10px;border-radius:12px;border:1.5px solid #c7d2fe;background:linear-gradient(135deg,#eef2ff,#f8fafc);padding:10px 12px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a;display:flex;flex-direction:column;gap:8px;box-shadow:0 4px 14px rgba(79,70,229,0.09);}',
      '.vsm-sb-top{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}',
      '.vsm-sb-brand{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:800;color:#312e81;letter-spacing:.02em;}',
      '.vsm-sb-pill-live{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;background:#e11d48;color:#fff;font-size:11px;font-weight:800;}',
      '.vsm-sb-controls{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.vsm-sb-btn{border:1px solid #cbd5e1;background:#ffffff;color:#334155;border-radius:8px;padding:5px 10px;font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:5px;transition:all .14s ease;}',
      '.vsm-sb-btn:hover{border-color:#818cf8;color:#312e81;background:#eef2ff;}',
      '.vsm-sb-btn.active{background:#4f46e5;color:#ffffff;border-color:#4f46e5;box-shadow:0 3px 10px rgba(79,70,229,0.28);}',
      '.vsm-sb-btn.anon-on{background:#0f172a;color:#fef08a;border-color:#0f172a;}',
      '.vsm-sb-students{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.vsm-sb-st{border:1.5px solid #cbd5e1;background:#ffffff;color:#0f172a;border-radius:999px;padding:4px 11px;font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px;transition:all .14s ease;}',
      '.vsm-sb-st:hover{border-color:#6366f1;background:#f5f3ff;}',
      '.vsm-sb-st.active{background:linear-gradient(135deg,#4338ca,#6366f1);color:#ffffff;border-color:#4338ca;box-shadow:0 4px 12px rgba(79,70,229,0.3);}',
      '.vsm-sb-st.typing{border-color:#10b981;}',
      '.vsm-sb-st.away{border-color:#fb7185;}',
      '.vsm-sb-st .wc{font-size:11px;opacity:.85;font-weight:800;}',
      '#vsm-live-stage-canvas{width:100%;min-height:260px;flex:1;display:flex;flex-direction:column;border-radius:14px;border:2px solid #818cf8;background:#ffffff;overflow:hidden;box-shadow:0 8px 26px rgba(79,70,229,0.1);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;}',
      '#vsm-live-stage-canvas.typing{border-color:#10b981;box-shadow:0 0 0 3px rgba(16,185,129,0.14),0 8px 26px rgba(16,185,129,0.12);}',
      '#vsm-live-stage-canvas.away{border-color:#fb7185;}',
      '.vsm-sc-head{padding:10px 14px;background:linear-gradient(135deg,#f8fafc,#eef2ff);border-bottom:1px solid #e2e8f0;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}',
      '.vsm-sc-who{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13.5px;font-weight:800;color:#0f172a;}',
      '.vsm-sc-tools{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.vsm-sc-paper{flex:1;padding:18px 22px;background:#fffefb;color:#0f172a;font-family:Georgia,"Times New Roman",serif;line-height:1.78;white-space:pre-wrap;word-break:break-word;overflow-y:auto;min-height:290px;max-height:560px;}',
      '.vsm-sc-empty{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:36px 20px;color:#475569;gap:8px;min-height:280px;background:#f8fafc;}',
      '.vsm-sc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px;padding:12px;background:#f1f5f9;max-height:600px;overflow-y:auto;flex:1;align-content:start;}',
      '.vsm-sc-gcard{background:#ffffff;border:1.5px solid #cbd5e1;border-radius:12px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 2px 8px rgba(15,23,42,0.05);}',
      '.vsm-sc-gcard.typing{border-color:#10b981;box-shadow:0 0 0 2px rgba(16,185,129,0.16);}',
      '.vsm-sc-gcard.away{border-color:#fb7185;}',
      '.vsm-sc-ghead{padding:8px 11px;background:#f8fafc;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;font-size:12.5px;}',
      '.vsm-sc-gbody{padding:11px 13px;font-family:Georgia,"Times New Roman",serif;font-size:14px;line-height:1.65;color:#0f172a;white-space:pre-wrap;word-break:break-word;min-height:150px;max-height:250px;overflow-y:auto;background:#fffefb;}',
      '.vsm-blue-line{display:block;color:#1d4ed8!important;background:#eff6ff;border-left:3.5px solid #2563eb;padding:3px 10px;margin:4px 0;border-radius:0 8px 8px 0;font-weight:700;}',
      '.vsm-blue-span{color:#1d4ed8!important;background:#dbeafe;padding:0 4px;border-radius:4px;font-weight:700;}',
      '.vsm-del-span{color:#94a3b8;text-decoration:line-through;font-size:0.94em;margin-right:2px;}',
      '.vsm-hl{padding:1px 4px;border-radius:5px;box-decoration-break:clone;-webkit-box-decoration-break:clone;position:relative;color:#0f172a;}',
      '.vsm-hl-yellow{background:#fef08a;border-bottom:2px solid #eab308;}',
      '.vsm-hl-red{background:#fecdd3;border-bottom:2px solid #f43f5e;color:#881337;}',
      '.vsm-hl-green{background:#bbf7d0;border-bottom:2px solid #10b981;color:#064e3b;}',
      '.vsm-hl-blue{background:#bfdbfe;border-bottom:2px solid #3b82f6;color:#1e3a8a;}',
      '.vsm-hl-note{display:inline-block;margin-left:5px;padding:1px 6px;border-radius:999px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:11px;font-weight:800;background:rgba(15,23,42,0.86);color:#ffffff;vertical-align:middle;user-select:none;}',
      '.vsm-hl-del{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;margin-left:4px;border:none;border-radius:999px;background:rgba(15,23,42,0.22);color:#0f172a;font-size:11px;font-weight:900;cursor:pointer;vertical-align:middle;line-height:1;padding:0;user-select:none;}',
      '.vsm-hl-del:hover{background:#e11d48;color:#ffffff;}',
      '.vsm-hl-toolbar{padding:7px 14px;background:#ffffff;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;}',
      '.vsm-hl-swatch{border:1.5px solid #cbd5e1;background:#ffffff;color:#334155;border-radius:999px;padding:3px 10px;font-size:11.8px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:5px;transition:all .14s ease;}',
      '.vsm-hl-swatch:hover{transform:translateY(-1px);box-shadow:0 2px 6px rgba(15,23,42,0.1);}',
      '.vsm-hl-swatch.active{box-shadow:0 0 0 2.5px #4f46e5;border-color:#4f46e5;}',
      '.vsm-hl-swatch.sw-yellow{background:#fef9c3;border-color:#eab308;color:#854d0e;}',
      '.vsm-hl-swatch.sw-red{background:#ffe4e6;border-color:#f43f5e;color:#9f1239;}',
      '.vsm-hl-swatch.sw-green{background:#dcfce7;border-color:#10b981;color:#065f46;}',
      '.vsm-hl-swatch.sw-blue{background:#dbeafe;border-color:#3b82f6;color:#1e40af;}',
      '.vsm-sc-paper.hl-brush-on{cursor:text;box-shadow:inset 0 3px 0 #eab308;}',
      '.vsm-sc-paper.hl-brush-red{box-shadow:inset 0 3px 0 #f43f5e;}',
      '.vsm-sc-paper.hl-brush-green{box-shadow:inset 0 3px 0 #10b981;}',
      '.vsm-sc-paper.hl-brush-blue{box-shadow:inset 0 3px 0 #3b82f6;}',
      '#vsm-hl-popover{position:fixed;z-index:2147483620;display:none;flex-direction:column;gap:7px;padding:9px 11px;border-radius:12px;background:#0f172a;color:#ffffff;box-shadow:0 14px 36px rgba(15,23,42,0.38);border:1px solid rgba(255,255,255,0.18);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;min-width:250px;max-width:330px;}',
      '#vsm-hl-popover.open{display:flex;}',
      '.vsm-hl-pop-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.vsm-hl-pop-btn{border:none;border-radius:8px;padding:5px 9px;font-size:12px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:4px;}',
      '.vsm-hl-pop-note{width:100%;height:30px;padding:0 9px;border-radius:7px;border:1px solid rgba(255,255,255,0.22);background:rgba(255,255,255,0.12);color:#ffffff;font-size:12px;outline:none;box-sizing:border-box;}',
      '.vsm-hl-pop-note::placeholder{color:rgba(255,255,255,0.62);}',
      '#vsm-stage-coach-bar{flex-shrink:0;margin-bottom:10px;border-radius:12px;border:1.5px solid #bfdbfe;background:linear-gradient(135deg,#eff6ff,#f8fafc);padding:9px 12px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a;display:none;flex-direction:column;gap:8px;box-shadow:0 3px 12px rgba(37,99,235,0.08);}',
      '#vsm-stage-coach-bar.open{display:flex;}',
      '.vsm-cb-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.vsm-cb-chip{border:1px solid #bfdbfe;background:#ffffff;color:#1e40af;border-radius:999px;padding:4px 10px;font-size:11.8px;font-weight:700;cursor:pointer;transition:all .14s ease;}',
      '.vsm-cb-chip:hover{background:#2563eb;color:#ffffff;border-color:#2563eb;}',
      '.vsm-cb-chip.praise{border-color:#a7f3d0;color:#047857;background:#ecfdf5;}',
      '.vsm-cb-chip.praise:hover{background:#059669;color:#ffffff;border-color:#059669;}',
      '.vsm-cb-chip.warn{border-color:#fecdd3;color:#be123c;background:#fff1f2;}',
      '.vsm-cb-chip.warn:hover{background:#e11d48;color:#ffffff;border-color:#e11d48;}',
      '.vsm-cb-input{flex:1;min-width:190px;height:33px;padding:0 11px;border:1.5px solid #93c5fd;border-radius:9px;font-size:12.5px;background:#ffffff;color:#0f172a;outline:none;}',
      '.vsm-cb-input:focus{border-color:#2563eb;box-shadow:0 0 0 3px rgba(37,99,235,0.14);}',
      '.vsm-cb-send{border:none;border-radius:9px;padding:6px 12px;font-size:12px;font-weight:800;cursor:pointer;background:#2563eb;color:#ffffff;display:inline-flex;align-items:center;gap:5px;}',
      '.vsm-cb-send:hover{background:#1d4ed8;}',
      '.vsm-cb-send.all{background:#0f172a;}',
      '.vsm-cb-send.all:hover{background:#1e293b;}',
      '.vsm-cb-status{font-size:11.5px;font-weight:700;color:#059669;margin-left:auto;}',
      '.vsm-sc-edit-wrap{display:flex;flex-direction:column;gap:10px;padding:14px 16px;background:#f8fafc;flex:1;}',
      '.vsm-sc-edit-ta{width:100%;min-height:220px;padding:14px 16px;border:2px solid #2563eb;border-radius:10px;background:#ffffff;color:#1e3a8a;font-family:Georgia,"Times New Roman",serif;font-size:15.5px;line-height:1.72;outline:none;resize:vertical;box-sizing:border-box;}',
      '.vsm-sc-edit-preview{padding:12px 15px;border-radius:10px;border:1.5px dashed #93c5fd;background:#ffffff;font-family:Georgia,"Times New Roman",serif;font-size:14.5px;line-height:1.7;white-space:pre-wrap;word-break:break-word;max-height:200px;overflow-y:auto;color:#0f172a;}',
      '.vsm-sc-edit-actions{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}',
      '.vsm-sb-btn.blue{background:#2563eb;color:#ffffff;border-color:#2563eb;}',
      '.vsm-sb-btn.blue:hover{background:#1d4ed8;color:#ffffff;}',
      '.vsm-sb-btn.amber{background:#f59e0b;color:#ffffff;border-color:#f59e0b;}',
      '.vsm-sb-btn.amber:hover{background:#d97706;color:#ffffff;}',
      '.vsm-sb-btn.green{background:#059669;color:#ffffff;border-color:#059669;}',
      '.vsm-sb-btn.green:hover{background:#047857;color:#ffffff;}',
      '#vsm-inline-mini-bar{position:fixed;top:12px;right:14px;z-index:2147483550;display:none;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 12px;border-radius:12px;background:rgba(30,27,75,0.95);color:#fff;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:12px;font-weight:700;box-shadow:0 10px 28px rgba(15,23,42,0.34);border:1px solid rgba(255,255,255,0.2);backdrop-filter:blur(8px);}',
      '#vsm-inline-mini-bar.open{display:inline-flex;}',
      '#vsm-teacher-modal{position:fixed;inset:0;z-index:2147483630;background:rgba(15,23,42,0.62);backdrop-filter:blur(6px);display:none;align-items:center;justify-content:center;padding:16px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a;}',
      '#vsm-teacher-modal.open{display:flex;}',
      '.vsm-dialog{width:100%;max-width:1120px;max-height:90vh;background:#ffffff;border-radius:18px;box-shadow:0 24px 60px rgba(15,23,42,0.32);display:flex;flex-direction:column;overflow:hidden;}',
      '.vsm-head{padding:16px 22px;background:linear-gradient(135deg,#1e3a8a,#4f46e5);color:#fff;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;}',
      '.vsm-head h2{margin:0;font-size:17px;font-weight:800;letter-spacing:.02em;color:#fff;text-transform:uppercase;}',
      '.vsm-head-sub{font-size:12px;opacity:.88;margin-top:3px;}',
      '.vsm-head-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}',
      '.vsm-btn{border:none;border-radius:8px;padding:7px 12px;font-size:12.5px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px;text-decoration:none;transition:opacity .15s;}',
      '.vsm-btn:hover{opacity:.9;}',
      '.vsm-btn-light{background:rgba(255,255,255,0.18);color:#fff;}',
      '.vsm-btn-green{background:#10b981;color:#fff;}',
      '.vsm-btn-close{background:rgba(255,255,255,0.2);color:#fff;width:32px;height:32px;justify-content:center;padding:0;font-size:16px;}',
      '.vsm-body{padding:18px 22px;overflow-y:auto;flex:1;background:#f8fafc;}',
      '.vsm-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:14px;}',
      '.vsm-kpi{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;}',
      '.vsm-kpi small{display:block;font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:4px;}',
      '.vsm-kpi strong{font-size:20px;font-weight:800;color:#0f172a;}',
      '.vsm-toolbar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;margin-bottom:14px;}',
      '.vsm-filters{display:flex;flex-wrap:wrap;gap:8px;align-items:center;flex:1;}',
      '.vsm-filters select,.vsm-filters input{height:35px;padding:0 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;background:#fff;color:#0f172a;outline:none;}',
      '.vsm-filters input{min-width:190px;flex:1;max-width:280px;}',
      '.vsm-tabs{display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap;}',
      '.vsm-tab{padding:8px 16px;border-radius:10px;border:1px solid #cbd5e1;background:#fff;color:#334155;font-size:13px;font-weight:700;cursor:pointer;}',
      '.vsm-tab.active{background:#4f46e5;color:#fff;border-color:#4f46e5;}',
      '.vsm-card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;}',
      '.vsm-table-wrap{overflow-x:auto;}',
      '.vsm-table{width:100%;border-collapse:collapse;font-size:13px;}',
      '.vsm-table th{background:#f1f5f9;color:#334155;font-size:11.5px;font-weight:800;text-transform:uppercase;padding:10px 12px;text-align:left;border-bottom:1px solid #e2e8f0;white-space:nowrap;}',
      '.vsm-table td{padding:10px 12px;border-bottom:1px solid #e2e8f0;vertical-align:top;color:#0f172a;}',
      '.vsm-table tr:hover td{background:#f8fafc;}',
      '.vsm-badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap;}',
      '.vsm-badge-cls{background:#e0e7ff;color:#3730a3;}',
      '.vsm-badge-good{background:#d1fae5;color:#065f46;}',
      '.vsm-badge-low{background:#fef3c7;color:#92400e;}',
      '.vsm-badge-none{background:#fee2e2;color:#991b1b;}',
      '.vsm-sub-card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin-bottom:12px;}',
      '.vsm-sub-top{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:8px;}',
      '.vsm-sub-work{background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;font-size:13px;line-height:1.6;white-space:pre-wrap;max-height:220px;overflow-y:auto;color:#1e293b;margin-top:8px;}',
      '.vsm-audio-box{margin-top:10px;display:flex;flex-direction:column;gap:8px;}',
      '.vsm-audio-row{background:#f5f3ff;border:1px solid #ddd6fe;border-radius:10px;padding:10px 12px;}',
      '.vsm-audio-iframe{width:100%;height:68px;border:none;border-radius:8px;margin-top:6px;background:#fff;}',
      '.vsm-fab-live{display:none;align-items:center;gap:4px;background:#10b981;color:#fff;font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;margin-left:2px;}',
      '.vsm-tab-live{border-color:#fda4af;color:#be123c;}',
      '.vsm-tab-live.active{background:#e11d48;color:#fff;border-color:#e11d48;}',
      '.vsm-live-cnt{display:none;margin-left:5px;padding:1px 7px;border-radius:999px;background:#10b981;color:#fff;font-size:11px;font-weight:800;}',
      '.vsm-live-bar{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:10px 14px;margin-bottom:12px;font-size:12.5px;}',
      '.vsm-live-card{background:#fff;border:1.5px solid #cbd5e1;border-radius:14px;padding:14px 16px;margin-bottom:12px;transition:border-color .15s;}',
      '.vsm-live-card.typing{border-color:#10b981;box-shadow:0 0 0 3px rgba(16,185,129,0.12);}',
      '.vsm-live-card.away{border-color:#fb7185;background:#fff8f9;}',
      '.vsm-live-paper{background:#fffdf9;border:1px solid #cbd5e1;border-radius:10px;padding:12px 14px;margin-top:8px;font-family:Georgia,serif;font-size:14.5px;line-height:1.68;color:#0f172a;white-space:pre-wrap;word-break:break-word;max-height:280px;overflow-y:auto;}',
      '.vsm-live-caret{display:inline-block;width:2px;height:1.1em;background:#10b981;margin-left:2px;vertical-align:text-bottom;animation:vsmBlink .85s infinite;}',
      '@keyframes vsmBlink{0%,49%{opacity:1;}50%,100%{opacity:0;}}',
      '@media(max-width:768px){.vsm-kpis{grid-template-columns:repeat(2,1fr);}}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function mountTeacherManagerButton() {
    if (teacherUiMounted) return;
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', mountTeacherManagerButton, { once: true });
      return;
    }
    teacherUiMounted = true;
    injectTeacherManagerStyles();

    var dock = document.createElement('div');
    dock.id = 'vsm-teacher-dock';

    var liveToggle = document.createElement('button');
    liveToggle.id = 'vsm-live-toggle-btn';
    liveToggle.type = 'button';
    liveToggle.innerHTML = '<span class="vsm-live-dot"></span><span id="vsm-live-toggle-label">Mode LIVE: TẮT</span><span id="vsm-fab-live-badge" class="vsm-fab-live"></span>';
    liveToggle.title = 'Bật/Tắt chế độ xem học viên đang gõ & ghi âm trực tiếp trên trang ' + SITE_NAME;
    liveToggle.addEventListener('click', function () {
      if (!tcSiteLive.liveActive) {
        toggleTeacherSiteLiveDrawer(true);
      } else if (!tcSiteLive.drawerOpen) {
        // Đang bật Mode LIVE dạng xem trực tiếp toàn trang -> bấm lại mở bảng bên
        tcSiteLive.drawerOpen = true;
        var dr = document.getElementById('vsm-live-drawer');
        if (dr) dr.classList.add('open');
        var mb = document.getElementById('vsm-inline-mini-bar');
        if (mb) mb.classList.remove('open');
        renderTeacherSiteLiveDrawer();
      } else {
        toggleTeacherSiteLiveDrawer(false);
      }
    });
    dock.appendChild(liveToggle);

    // Thanh nổi gọn góc trên phải khi cô thu gọn bảng bên để xem full-width đáp án + học viên ngay dưới từng câu
    var miniBar = document.createElement('div');
    miniBar.id = 'vsm-inline-mini-bar';
    miniBar.innerHTML =
      '<span class="vsm-ld-pill"><span class="vsm-live-dot"></span> LIVE</span>' +
      '<span id="vsm-mini-online-txt">0 online</span>' +
      '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" id="vsm-mini-show-ans" checked> Đáp án</label>' +
      '<button type="button" class="vsm-ld-btn" id="vsm-mini-open-drawer">◧ Mở bảng bên</button>' +
      '<button type="button" class="vsm-ld-btn off" id="vsm-mini-off-live">⏹ Tắt LIVE</button>';
    document.body.appendChild(miniBar);
    miniBar.querySelector('#vsm-mini-show-ans').addEventListener('change', function (e) {
      tcSiteLive.showAnswers = !!e.target.checked;
      var dAns = document.getElementById('vsm-ld-show-ans');
      if (dAns) dAns.checked = tcSiteLive.showAnswers;
      syncInlineQuestionLiveBoxes();
    });
    miniBar.querySelector('#vsm-mini-open-drawer').addEventListener('click', function () {
      tcSiteLive.drawerOpen = true;
      var dr = document.getElementById('vsm-live-drawer');
      if (dr) dr.classList.add('open');
      miniBar.classList.remove('open');
      renderTeacherSiteLiveDrawer();
    });
    miniBar.querySelector('#vsm-mini-off-live').addEventListener('click', function () {
      toggleTeacherSiteLiveDrawer(false);
    });

    var fab = document.createElement('button');
    fab.id = 'vsm-fab-btn';
    fab.type = 'button';
    fab.innerHTML = '<span>👩‍🏫</span><span>Quản Lý</span>';
    fab.title = 'Mở bảng Quản Lý Học Viên & Lịch sử Google Sheet của trang ' + SITE_NAME + ' (Chỉ dành cho Giáo viên)';
    fab.addEventListener('click', openTeacherManagerModal);
    dock.appendChild(fab);
    document.body.appendChild(dock);

    // Slide-over / Fullscreen LIVE Drawer ngay trên trang web này
    var drawer = document.createElement('aside');
    drawer.id = 'vsm-live-drawer';
    drawer.innerHTML =
      '<div class="vsm-ld-head">' +
        '<div class="vsm-ld-head-top">' +
          '<div class="vsm-ld-title">' +
            '<span class="vsm-ld-pill"><span class="vsm-live-dot"></span> LIVE</span>' +
            '<span>' + escHtml(SITE_NAME) + '</span>' +
          '</div>' +
          '<div class="vsm-ld-actions">' +
            '<span id="vsm-ld-conn" class="vsm-ld-conn">Đang kết nối...</span>' +
            '<button type="button" class="vsm-ld-btn" id="vsm-ld-hide-drawer-btn" title="Ẩn bảng bên để xem full màn hình bài tập kèm đáp án & học viên ngay dưới từng câu">🙈 Ẩn bảng bên</button>' +
            '<button type="button" class="vsm-ld-btn" id="vsm-ld-expand-btn" title="Mở rộng toàn màn hình dạng lưới lớp học">⛶ Toàn màn hình</button>' +
            '<button type="button" class="vsm-ld-btn" id="vsm-ld-ping-btn" title="Yêu cầu học viên đồng bộ ngay">⚡</button>' +
            '<button type="button" class="vsm-ld-btn off" id="vsm-ld-off-btn">⏹ Tắt LIVE</button>' +
          '</div>' +
        '</div>' +
        '<div class="vsm-ld-scope">' +
          '<button type="button" class="vsm-ld-scope-btn active" id="vsm-ld-scope-site">📍 Chỉ trang này (<span id="vsm-ld-cnt-site">0</span>)</button>' +
          '<button type="button" class="vsm-ld-scope-btn" id="vsm-ld-scope-all">🌐 Tất cả 29 web (<span id="vsm-ld-cnt-all">0</span>)</button>' +
          '<label style="display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:700;margin-left:auto;cursor:pointer;"><input type="checkbox" id="vsm-ld-show-ans" checked> Hiện đáp án</label>' +
          '<label style="display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:700;cursor:pointer;"><input type="checkbox" id="vsm-ld-inline-mode" checked> Hiện dưới từng câu</label>' +
        '</div>' +
      '</div>' +
      '<div class="vsm-ld-subbar">' +
        '<div class="vsm-ld-kpis" id="vsm-ld-kpis"></div>' +
        '<div class="vsm-ld-filters">' +
          '<select id="vsm-ld-class-filter"><option value="ALL">Tất cả lớp</option></select>' +
          '<input type="text" id="vsm-ld-search" placeholder="Tìm nhanh học viên..." />' +
        '</div>' +
      '</div>' +
      '<div id="vsm-live-audio-bar">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">' +
          '<strong id="vsm-live-audio-title" style="font-size:12.5px;color:#5b21b6;">🎙️ Đang phát bản ghi âm</strong>' +
          '<button type="button" id="vsm-live-audio-close" style="border:none;background:rgba(91,33,182,0.12);color:#5b21b6;border-radius:6px;padding:2px 8px;font-size:11.5px;font-weight:800;cursor:pointer;">Đóng ✕</button>' +
        '</div>' +
        '<audio id="vsm-live-audio-player" controls style="width:100%;height:36px;"></audio>' +
      '</div>' +
      '<div class="vsm-ld-body"><div class="vsm-ld-grid" id="vsm-ld-list"></div></div>';
    document.body.appendChild(drawer);

    drawer.querySelector('#vsm-ld-off-btn').addEventListener('click', function () {
      toggleTeacherSiteLiveDrawer(false);
    });
    drawer.querySelector('#vsm-ld-hide-drawer-btn').addEventListener('click', function () {
      tcSiteLive.drawerOpen = false;
      drawer.classList.remove('open');
      var mb = document.getElementById('vsm-inline-mini-bar');
      if (mb && tcSiteLive.liveActive) mb.classList.add('open');
      syncInlineQuestionLiveBoxes();
    });
    drawer.querySelector('#vsm-ld-show-ans').addEventListener('change', function (e) {
      tcSiteLive.showAnswers = !!e.target.checked;
      var mAns = document.getElementById('vsm-mini-show-ans');
      if (mAns) mAns.checked = tcSiteLive.showAnswers;
      syncInlineQuestionLiveBoxes();
    });
    drawer.querySelector('#vsm-ld-inline-mode').addEventListener('change', function (e) {
      tcSiteLive.inlineEnabled = !!e.target.checked;
      if (!tcSiteLive.inlineEnabled) clearInlineQuestionLiveBoxes();
      else syncInlineQuestionLiveBoxes();
    });
    drawer.querySelector('#vsm-ld-expand-btn').addEventListener('click', function () {
      tcSiteLive.drawerExpanded = !tcSiteLive.drawerExpanded;
      drawer.classList.toggle('expanded', tcSiteLive.drawerExpanded);
      drawer.querySelector('#vsm-ld-expand-btn').textContent = tcSiteLive.drawerExpanded ? '◧ Thu gọn bên phải' : '⛶ Toàn màn hình';
    });
    drawer.querySelector('#vsm-ld-ping-btn').addEventListener('click', requestTeacherSiteLiveSnapshot);
    drawer.querySelector('#vsm-ld-scope-site').addEventListener('click', function () {
      tmState.liveShowAllSites = false;
      drawer.querySelector('#vsm-ld-scope-site').classList.add('active');
      drawer.querySelector('#vsm-ld-scope-all').classList.remove('active');
      renderTeacherSiteLiveDrawer();
    });
    drawer.querySelector('#vsm-ld-scope-all').addEventListener('click', function () {
      tmState.liveShowAllSites = true;
      drawer.querySelector('#vsm-ld-scope-all').classList.add('active');
      drawer.querySelector('#vsm-ld-scope-site').classList.remove('active');
      renderTeacherSiteLiveDrawer();
    });
    drawer.querySelector('#vsm-ld-class-filter').addEventListener('change', function (e) {
      tcSiteLive.drawerClass = e.target.value || 'ALL';
      renderTeacherSiteLiveDrawer();
    });
    drawer.querySelector('#vsm-ld-search').addEventListener('input', function (e) {
      tcSiteLive.drawerSearch = e.target.value || '';
      renderTeacherSiteLiveDrawer();
    });
    drawer.querySelector('#vsm-live-audio-close').addEventListener('click', function () {
      var bar = document.getElementById('vsm-live-audio-bar');
      var player = document.getElementById('vsm-live-audio-player');
      if (player) { try { player.pause(); } catch (_) {} }
      if (bar) bar.classList.remove('open');
    });

    var modal = document.createElement('div');
    modal.id = 'vsm-teacher-modal';
    modal.innerHTML =
      '<div class="vsm-dialog">' +
        '<div class="vsm-head">' +
          '<div>' +
            '<h2>👩‍🏫 QUẢN LÝ HỌC VIÊN — ' + escHtml(SITE_NAME) + '</h2>' +
            '<div class="vsm-head-sub" id="vsm-head-sub">Xem lịch sử truy cập, bài làm, kết quả và bản ghi âm ngay trên trang web này</div>' +
          '</div>' +
          '<div class="vsm-head-actions">' +
            '<button type="button" class="vsm-btn vsm-btn-green" id="vsm-export-excel-btn">📥 Xuất Excel</button>' +
            '<a class="vsm-btn vsm-btn-light" id="vsm-open-site-sheet" href="#" target="_blank" rel="noopener noreferrer" style="display:none;">📊 Sheet web này</a>' +
            '<a class="vsm-btn vsm-btn-light" id="vsm-open-master-sheet" href="#" target="_blank" rel="noopener noreferrer" style="display:none;">📑 Sheet Tổng</a>' +
            '<button type="button" class="vsm-btn vsm-btn-light" id="vsm-refresh-btn">🔄 Làm mới</button>' +
            '<button type="button" class="vsm-btn vsm-btn-close" id="vsm-close-btn">✕</button>' +
          '</div>' +
        '</div>' +
        '<div class="vsm-body">' +
          '<div class="vsm-kpis">' +
            '<div class="vsm-kpi"><small>Đã vào web này</small><strong id="vsm-k-active">—</strong></div>' +
            '<div class="vsm-kpi"><small>Tổng thời gian</small><strong id="vsm-k-time" style="color:#4f46e5;">—</strong></div>' +
            '<div class="vsm-kpi"><small>Bài làm / Ghi âm</small><strong id="vsm-k-subs" style="color:#059669;">—</strong></div>' +
            '<div class="vsm-kpi"><small>Chưa vào web này</small><strong id="vsm-k-none" style="color:#dc2626;">—</strong></div>' +
          '</div>' +
          '<div class="vsm-toolbar">' +
            '<div class="vsm-filters">' +
              '<select id="vsm-filter-class"><option value="ALL">Tất cả các lớp</option></select>' +
              '<select id="vsm-filter-days">' +
                '<option value="7" selected>7 ngày qua (Tuần qua)</option>' +
                '<option value="14">14 ngày qua</option>' +
                '<option value="30">30 ngày qua</option>' +
                '<option value="1">Hôm nay</option>' +
                '<option value="0">Tất cả thời gian</option>' +
              '</select>' +
              '<input type="text" id="vsm-search-input" placeholder="Tìm họ tên học viên / nội dung...">' +
            '</div>' +
          '</div>' +
          '<div class="vsm-tabs">' +
            '<button type="button" class="vsm-tab active" data-vsm-tab="students">👥 Truy cập theo Học viên</button>' +
            '<button type="button" class="vsm-tab" data-vsm-tab="submissions">📝 Bài làm, Kết quả &amp; Ghi âm</button>' +
            '<button type="button" class="vsm-tab vsm-tab-live" data-vsm-tab="live">🔴 Đang học LIVE <span id="vsm-live-tab-count" class="vsm-live-cnt">0</span></button>' +
          '</div>' +
          '<div id="vsm-content-area"></div>' +
        '</div>' +
      '</div>';

    document.body.appendChild(modal);

    modal.querySelector('#vsm-close-btn').addEventListener('click', function () {
      modal.classList.remove('open');
      setTeacherSiteLiveWatching(isTeacherLiveViewingAny());
    });
    modal.addEventListener('click', function (e) {
      if (e.target === modal) {
        modal.classList.remove('open');
        setTeacherSiteLiveWatching(isTeacherLiveViewingAny());
      }
    });
    modal.querySelector('#vsm-refresh-btn').addEventListener('click', function () {
      if (tmState.activeTab === 'live') {
        requestTeacherSiteLiveSnapshot();
      } else {
        fetchSiteManageData();
      }
    });
    modal.querySelector('#vsm-export-excel-btn').addEventListener('click', exportTeacherManagerToExcel);

    modal.querySelector('#vsm-filter-days').addEventListener('change', function (e) {
      tmState.days = parseInt(e.target.value, 10);
      if (isNaN(tmState.days)) tmState.days = 7;
      fetchSiteManageData();
    });
    modal.querySelector('#vsm-filter-class').addEventListener('change', function (e) {
      tmState.classCode = e.target.value || 'ALL';
      renderTeacherManagerContent();
    });
    modal.querySelector('#vsm-search-input').addEventListener('input', function (e) {
      tmState.search = e.target.value || '';
      renderTeacherManagerContent();
    });
    modal.querySelectorAll('[data-vsm-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        tmState.activeTab = btn.getAttribute('data-vsm-tab');
        modal.querySelectorAll('[data-vsm-tab]').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        setTeacherSiteLiveWatching(isTeacherLiveViewingAny());
        renderTeacherManagerContent();
      });
    });

    startTeacherSiteLiveMonitor();
  }

  function unmountTeacherManagerButton() {
    if (!teacherUiMounted) return;
    teacherUiMounted = false;
    stopTeacherSiteLiveMonitor();
    var dock = document.getElementById('vsm-teacher-dock');
    var drawer = document.getElementById('vsm-live-drawer');
    var miniBar = document.getElementById('vsm-inline-mini-bar');
    var modal = document.getElementById('vsm-teacher-modal');
    clearInlineQuestionLiveBoxes();
    if (dock && dock.parentNode) dock.parentNode.removeChild(dock);
    if (drawer && drawer.parentNode) drawer.parentNode.removeChild(drawer);
    if (miniBar && miniBar.parentNode) miniBar.parentNode.removeChild(miniBar);
    if (modal && modal.parentNode) modal.parentNode.removeChild(modal);
  }

  function openTeacherManagerModal() {
    var modal = document.getElementById('vsm-teacher-modal');
    if (!modal) return;
    modal.classList.add('open');
    startTeacherSiteLiveMonitor();
    // Nếu đang có học viên học LIVE ngay trên web này -> ưu tiên mở luôn tab LIVE để cô xem tức thì
    if (getTeacherSiteLiveCount() > 0 && tmState.activeTab !== 'live') {
      tmState.activeTab = 'live';
      modal.querySelectorAll('[data-vsm-tab]').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-vsm-tab') === 'live');
      });
    }
    setTeacherSiteLiveWatching(tmState.activeTab === 'live');
    if (tmState.activeTab === 'live') {
      renderTeacherSiteLiveTab();
    }
    fetchSiteManageData();
  }

  function fetchViaJsonp(url) {
    return new Promise(function (resolve, reject) {
      var cbName = '__vsmCb_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
      var sc = document.createElement('script');
      var done = false;
      function cleanup() {
        try { delete window[cbName]; } catch (_) { window[cbName] = undefined; }
        if (sc.parentNode) sc.parentNode.removeChild(sc);
      }
      var timer = setTimeout(function () {
        if (!done) { done = true; cleanup(); reject(new Error('Hết thời gian tải dữ liệu Google Sheet.')); }
      }, 20000);
      window[cbName] = function (d) {
        if (!done) { done = true; clearTimeout(timer); cleanup(); resolve(d); }
      };
      sc.onerror = function () {
        if (!done) { done = true; clearTimeout(timer); cleanup(); reject(new Error('Lỗi kết nối tới Google Sheet.')); }
      };
      sc.src = url + '&callback=' + encodeURIComponent(cbName);
      document.head.appendChild(sc);
    });
  }

  function fetchSiteManageData() {
    var area = document.getElementById('vsm-content-area');
    if (area && tmState.activeTab !== 'live') {
      area.innerHTML = '<div class="vsm-sub-card" style="text-align:center;color:#475569;padding:28px;">⏳ Đang tải dữ liệu truy cập &amp; bài làm của trang <strong>' + escHtml(SITE_NAME) + '</strong>...</div>';
    }

    var url = ENDPOINT_URL +
      '?action=site_manage' +
      '&siteId=' + encodeURIComponent(SITE_ID) +
      '&siteName=' + encodeURIComponent(SITE_NAME) +
      '&days=' + encodeURIComponent(tmState.days) +
      '&classCode=ALL' +
      '&key=' + encodeURIComponent(TEACHER_API_KEY) +
      '&_t=' + Date.now();

    fetch(url, { method: 'GET', redirect: 'follow' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(function () { return fetchViaJsonp(url); })
      .then(function (payload) {
        if (!payload || !payload.ok || !Array.isArray(payload.students)) {
          if (area) {
            area.innerHTML = '<div class="vsm-sub-card" style="border-color:#f59e0b;background:#fffbeb;color:#92400e;">' +
              '<strong>⚠️ Google Apps Script chưa cập nhật bản v3.0.</strong><br>' +
              'Cô hãy dán mã <code>GOOGLE_SHEET_ACCESS_LOGGER.gs</code> bản <strong>v3.0</strong> vào Apps Script và chọn <em>Triển khai → Quản lý các bản triển khai → Chỉnh sửa → Phiên bản mới → Triển khai</em> để kích hoạt mục Quản lý Học viên &amp; Lưu bài làm/ghi âm nhé!</div>';
          }
          return;
        }
        tmState.data = payload;

        // Cập nhật link mở Sheet riêng & Sheet Tổng
        var siteSheetBtn = document.getElementById('vsm-open-site-sheet');
        if (siteSheetBtn) {
          if (payload.siteSheetUrl) { siteSheetBtn.href = payload.siteSheetUrl; siteSheetBtn.style.display = 'inline-flex'; }
          else siteSheetBtn.style.display = 'none';
        }
        var masterSheetBtn = document.getElementById('vsm-open-master-sheet');
        if (masterSheetBtn && payload.masterSheetUrl) {
          masterSheetBtn.href = payload.masterSheetUrl;
          masterSheetBtn.style.display = 'inline-flex';
        }

        var subEl = document.getElementById('vsm-head-sub');
        if (subEl) subEl.textContent = 'Cập nhật lúc: ' + (payload.generatedAt || '') + ' · Dữ liệu đồng bộ trực tiếp từ Google Sheet';

        // Điền dropdown lớp
        var clsSel = document.getElementById('vsm-filter-class');
        if (clsSel) {
          var prev = tmState.classCode;
          var opts = ['<option value="ALL">Tất cả các lớp</option>'];
          (payload.classes || []).forEach(function (c) {
            opts.push('<option value="' + escHtml(c) + '">Lớp ' + escHtml(c) + '</option>');
          });
          clsSel.innerHTML = opts.join('');
          clsSel.value = (prev !== 'ALL' && (payload.classes || []).indexOf(prev) !== -1) ? prev : 'ALL';
          tmState.classCode = clsSel.value;
        }

        renderTeacherManagerContent();
      })
      .catch(function (err) {
        if (area) area.innerHTML = '<div class="vsm-sub-card" style="color:#b91c1c;background:#fef2f2;">⚠️ Lỗi tải dữ liệu: ' + escHtml(err && err.message ? err.message : err) + '</div>';
      });
  }

  function renderTeacherManagerContent() {
    if (tmState.activeTab === 'live') {
      renderTeacherSiteLiveTab();
      return;
    }
    if (!tmState.data) return;
    var q = stripTones(tmState.search);
    var classStudents = (tmState.data.students || []).filter(function (st) {
      return tmState.classCode === 'ALL' || st.classCode === tmState.classCode;
    });
    var filteredStudents = classStudents.filter(function (st) {
      if (!q) return true;
      return stripTones(st.studentName + ' ' + st.classCode + ' ' + st.latestContent + ' ' + st.latestResult).indexOf(q) !== -1;
    });

    var filteredSubs = (tmState.data.submissions || []).filter(function (sb) {
      if (tmState.classCode !== 'ALL' && sb.classCode !== tmState.classCode) return false;
      if (!q) return true;
      return stripTones(sb.studentName + ' ' + sb.classCode + ' ' + sb.topic + ' ' + sb.result + ' ' + sb.workText).indexOf(q) !== -1;
    });

    // Cập nhật KPI
    var activeCount = classStudents.filter(function (s) { return s.sessions > 0; }).length;
    var totalMins = Math.round(classStudents.reduce(function (a, s) { return a + (Number(s.totalMinutes) || 0); }, 0) * 10) / 10;
    var setT = function (id, txt) { var e = document.getElementById(id); if (e) e.textContent = txt; };
    setT('vsm-k-active', activeCount + ' / ' + classStudents.length);
    setT('vsm-k-time', totalMins >= 60 ? (Math.floor(totalMins / 60) + 'g ' + Math.round(totalMins % 60) + 'p') : (totalMins + ' phút'));
    setT('vsm-k-subs', filteredSubs.length + ' bài');
    setT('vsm-k-none', (classStudents.length - activeCount) + ' bạn');

    var area = document.getElementById('vsm-content-area');
    if (!area) return;

    if (tmState.activeTab === 'students') {
      if (!filteredStudents.length) {
        area.innerHTML = '<div class="vsm-sub-card" style="text-align:center;color:#64748b;">Không có học viên nào khớp bộ lọc.</div>';
        return;
      }
      var rowsHtml = filteredStudents.map(function (st) {
        var bCls = st.status === 'good' ? 'vsm-badge-good' : (st.status === 'low' ? 'vsm-badge-low' : 'vsm-badge-none');
        return '<tr>' +
          '<td><strong>' + escHtml(st.studentName) + '</strong><br><span class="vsm-badge vsm-badge-cls">' + escHtml(st.classCode) + '</span></td>' +
          '<td style="white-space:nowrap;"><strong>' + st.sessions + ' buổi</strong><br><span style="font-size:11.5px;color:#64748b;">' + st.activeDays + ' ngày</span></td>' +
          '<td style="white-space:nowrap;"><strong>' + escHtml(st.totalTimeText) + '</strong></td>' +
          '<td style="white-space:nowrap;"><strong>' + (st.submissionCount || 0) + ' bài</strong></td>' +
          '<td style="max-width:290px;">' + (st.latestResult ? '<div style="color:#059669;font-weight:700;margin-bottom:2px;">' + escHtml(st.latestResult) + '</div>' : '') + '<span style="font-size:12px;color:#475569;">' + escHtml(st.latestContent || '—') + '</span></td>' +
          '<td style="white-space:nowrap;font-size:12px;color:#64748b;">' + escHtml(st.latestSeen) + '</td>' +
          '<td><span class="vsm-badge ' + bCls + '">' + escHtml(st.statusLabel) + '</span></td>' +
        '</tr>';
      }).join('');

      area.innerHTML =
        '<div class="vsm-card"><div class="vsm-table-wrap"><table class="vsm-table">' +
          '<thead><tr><th>Học viên</th><th>Số buổi</th><th>Thời gian</th><th>Bài nộp</th><th>Nội dung &amp; Kết quả gần nhất</th><th>Truy cập cuối</th><th>Đánh giá</th></tr></thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
        '</table></div></div>';
    } else {
      if (!filteredSubs.length) {
        area.innerHTML = '<div class="vsm-sub-card" style="text-align:center;color:#64748b;padding:28px;">Chưa có bài làm / kết quả / bản ghi âm nào được nộp trên trang <strong>' + escHtml(SITE_NAME) + '</strong> trong khoảng thời gian đã chọn.</div>';
        return;
      }

      area.innerHTML = filteredSubs.map(function (sb) {
        var audioHtml = '';
        if (sb.audioLinks && sb.audioLinks.length) {
          audioHtml = '<div class="vsm-audio-box">' + sb.audioLinks.map(function (al) {
            return '<div class="vsm-audio-row">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
                '<strong style="color:#5b21b6;font-size:13px;">🎙️ ' + escHtml(al.label) + '</strong>' +
                '<div style="display:flex;gap:8px;">' +
                  '<a class="vsm-btn vsm-btn-green" style="padding:4px 10px;font-size:11.5px;" href="' + escHtml(al.viewUrl) + '" target="_blank" rel="noopener noreferrer">Mở Google Drive</a>' +
                  '<a class="vsm-btn" style="padding:4px 10px;font-size:11.5px;background:#4f46e5;color:#fff;" href="' + escHtml(al.downloadUrl) + '" target="_blank" rel="noopener noreferrer">Tải về</a>' +
                '</div>' +
              '</div>' +
              '<iframe class="vsm-audio-iframe" src="' + escHtml(al.previewUrl) + '" allow="autoplay"></iframe>' +
            '</div>';
          }).join('') + '</div>';
        }

        var workHtml = sb.workText
          ? '<div class="vsm-sub-work">' + escHtml(sb.workText) + '</div>'
          : '';

        return '<div class="vsm-sub-card">' +
          '<div class="vsm-sub-top">' +
            '<div>' +
              '<strong style="font-size:14.5px;color:#0f172a;">' + escHtml(sb.studentName) + '</strong> ' +
              '<span class="vsm-badge vsm-badge-cls">' + escHtml(sb.classCode) + '</span> ' +
              '<span class="vsm-badge" style="background:#f1f5f9;color:#334155;">' + escHtml(sb.skillType) + '</span>' +
              '<div style="font-size:12.5px;color:#475569;margin-top:4px;">📌 <strong>Đề / Bài:</strong> ' + escHtml(sb.topic) + '</div>' +
            '</div>' +
            '<div style="text-align:right;">' +
              '<div style="font-size:12px;color:#64748b;">🕒 ' + escHtml(sb.time) + '</div>' +
              (sb.result ? '<div style="margin-top:4px;font-size:13px;font-weight:800;color:#059669;">🎯 ' + escHtml(sb.result) + '</div>' : '') +
            '</div>' +
          '</div>' +
          workHtml +
          audioHtml +
        '</div>';
      }).join('');
    }
  }

  function exportTeacherManagerToExcel() {
    if (!tmState.data) return;
    var q = stripTones(tmState.search);
    var clsTag = tmState.classCode === 'ALL' ? 'TatCaLop' : tmState.classCode;
    var todayTag = new Date().toISOString().slice(0, 10);
    var safeSite = SITE_ID.replace(/[^a-zA-Z0-9_-]/g, '');

    var title = '';
    var headers = [];
    var rows = [];
    var rowColors = [];
    var filename = '';

    if (tmState.activeTab === 'students') {
      var list = (tmState.data.students || []).filter(function (st) {
        if (tmState.classCode !== 'ALL' && st.classCode !== tmState.classCode) return false;
        if (!q) return true;
        return stripTones(st.studentName + ' ' + st.classCode + ' ' + st.latestContent + ' ' + st.latestResult).indexOf(q) !== -1;
      });
      title = 'BÁO CÁO TRUY CẬP - ' + SITE_NAME + ' (' + clsTag + ')';
      headers = ['STT', 'Lớp', 'Họ và tên học viên', 'Số buổi', 'Số ngày học', 'Tổng phút', 'Thời gian học', 'Số bài nộp', 'Nội dung gần nhất', 'Kết quả gần nhất', 'Truy cập cuối', 'Đánh giá'];
      list.forEach(function (st, idx) {
        rows.push([idx + 1, st.classCode, st.studentName, st.sessions, st.activeDays, st.totalMinutes, st.totalTimeText, st.submissionCount || 0, st.latestContent || '', st.latestResult || '', st.latestSeen, st.statusLabel]);
        rowColors.push(st.status === 'good' ? '#ecfdf5' : (st.status === 'low' ? '#fffbeb' : '#fef2f2'));
      });
      filename = 'TruyCap_' + safeSite + '_' + clsTag + '_' + todayTag + '.xls';
    } else {
      var subs = (tmState.data.submissions || []).filter(function (sb) {
        if (tmState.classCode !== 'ALL' && sb.classCode !== tmState.classCode) return false;
        if (!q) return true;
        return stripTones(sb.studentName + ' ' + sb.classCode + ' ' + sb.topic + ' ' + sb.result + ' ' + sb.workText).indexOf(q) !== -1;
      });
      title = 'DANH SÁCH BÀI LÀM & KẾT QUẢ - ' + SITE_NAME + ' (' + clsTag + ')';
      headers = ['STT', 'Thời gian nộp', 'Lớp', 'Họ và tên học viên', 'Kỹ năng', 'Đề bài / Nội dung', 'Kết quả / Điểm số', 'Chi tiết bài làm', 'Link Bản ghi âm (Drive)'];
      subs.forEach(function (sb, idx) {
        rows.push([idx + 1, sb.time, sb.classCode, sb.studentName, sb.skillType, sb.topic, sb.result || '', sb.workText || '', sb.audioRaw || '']);
        rowColors.push('#ffffff');
      });
      filename = 'BaiLam_' + safeSite + '_' + clsTag + '_' + todayTag + '.xls';
    }

    var thead = '<tr>' + headers.map(function (h) {
      return '<th style="background:#1e3a8a;color:#ffffff;font-weight:bold;padding:8px 10px;border:1px solid #cbd5e1;text-align:left;">' + escHtml(h) + '</th>';
    }).join('') + '</tr>';

    var tbody = rows.map(function (r, idx) {
      var bg = rowColors[idx] || '#ffffff';
      return '<tr>' + r.map(function (cell) {
        return '<td style="background:' + bg + ';color:#0f172a;padding:7px 10px;border:1px solid #cbd5e1;vertical-align:top;mso-number-format:\'\\@\';">' + escHtml(cell) + '</td>';
      }).join('') + '</tr>';
    }).join('');

    var html = '<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="UTF-8"><style>table{border-collapse:collapse;font-family:Arial,sans-serif;font-size:11pt;}</style></head><body><table><tr><td colspan="' + headers.length + '" style="font-size:13pt;font-weight:bold;padding:10px;background:#e0e7ff;color:#1e3a8a;border:1px solid #cbd5e1;">' + escHtml(title) + '</td></tr>' + thead + tbody + '</table></body></html>';

    var blob = new Blob(['\ufeff' + html], { type: 'application/vnd.ms-excel;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, 300);
  }

  // Đồng bộ ngược 1 lần lịch sử bài làm cũ còn lưu trên trình duyệt của học viên
  // CHỈ đọc đúng key lịch sử thuộc riêng SITE_ID hiện tại (tuyệt đối không lẫn bài Luận sang trang Thư / Kỹ năng khác)
  function backfillLocalHistoryOnce() {
    if (!sessionState || isMarkedTeacherSession() || isDemoStudentSession()) return;
    var SITE_HISTORY_KEYS = {
      'vstepwritingpractice-b1': ['writing_history', 'essay_history', 'vstep_essay_history'],
      'vstepwritingpractice-b2': ['writing_history', 'essay_history', 'vstep_essay_history'],
      'vstepwritingtask1practice': ['letter_history'],
      'vstepwritingtask1practice-b1': ['letter_history'],
      'vstepwritingtask1practice-b2': ['letter_history'],
      'writingtask1practice-b2nangcao': ['letter_history']
    };
    var historyKeys = SITE_HISTORY_KEYS[SITE_ID] || [];
    if (!historyKeys.length) return;

    var doneKey = 'vstep_local_backfill_v2_' + SITE_ID + '_' + stripTones(sessionState.studentName).replace(/\s+/g, '_');
    if (safeStorageGet(localStorage, doneKey) === '1') return;
    safeStorageSet(localStorage, doneKey, '1');

    var curNameNorm = stripTones(sessionState.studentName);
    var sentCount = 0;
    for (var i = 0; i < historyKeys.length && sentCount < 12; i++) {
      var arr = safeJsonParse(safeStorageGet(localStorage, historyKeys[i]));
      if (!Array.isArray(arr) || !arr.length) continue;
      for (var j = 0; j < arr.length && sentCount < 12; j++) {
        var item = arr[j];
        if (!item || typeof item !== 'object') continue;
        var owner = item.studentName || item.student || item.userName || '';
        if (owner && stripTones(owner) !== curNameNorm) continue;
        var text = String(item.text || item.essay || item.content || item.letter || '').trim();
        var score = item.score != null ? String(item.score) : '';
        var topic = cleanText(item.topicTitle || item.topic || item.title || item.prompt || SITE_NAME, 220);
        if (!text && !score) continue;
        var wc = countWords(text);
        var resText = [score ? ('Điểm: ' + score) : '', wc > 0 ? (wc + ' từ') : ''].filter(Boolean).join(' | ');
        var subId = 'locold_' + SITE_ID.slice(0, 10) + '_' + simpleHash(sessionState.studentName + '|' + topic + '|' + text.slice(0, 100));
        sendSubmissionPayload({
          submissionId: subId,
          skillType: inferSiteSkill(),
          topic: topic + ' (Lịch sử cũ trên máy)',
          result: resText,
          workText: text
        }, false);
        sentCount++;
      }
    }
  }

  // ==========================================================================
  // 7. VÒNG LẶP CHÍNH (TICK 1 GIÂY + BẮT BÀI LÀM + SỰ KIỆN)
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
      setTimeout(backfillLocalHistoryOnce, 4500);
      scheduleFlush(1800);
      ensureLiveRealtimeStarted();
      syncLivePresence(true);
      return;
    }

    ensureLiveRealtimeStarted();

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
      scanAndUploadSpeakingAudios();
      if (resultChanged) {
        captureQuizAndDictationResult(false);
        captureWritingWork(false);
        scheduleFlush(2000);
      } else if (contentChanged && (now - lastSentAt) > 12000) {
        scheduleFlush(3500);
      }
    }

    // Tự động sao lưu bài viết Writing định kỳ mỗi 30 giây nếu học viên đã viết >= 25 từ
    if (tickCount % 30 === 0 && isActiveTab) {
      captureWritingWork(false);
    }

    if ((now - lastSentAt) >= HEARTBEAT_INTERVAL_MS) {
      sendToSheet(false, false);
    }

    if (tickCount % 6 === 0) {
      syncLivePresence(false);
    }
    if (tickCount % 2 === 0 && liveTeacherWatching && isActiveTab) {
      broadcastLiveWorkSnapshot(false);
    }
  }

  function markActivity() {
    lastUserActivityAt = Date.now();
  }

  ['pointerdown', 'keydown', 'scroll', 'touchstart', 'input', 'change'].forEach(function (evt) {
    window.addEventListener(evt, markActivity, { passive: true, capture: true });
  });

  document.addEventListener('input', function (e) {
    captureLoginInputsFromDOM();
    onLiveWorkInputEvent(e);
  }, true);

  document.addEventListener('change', function (e) {
    onLiveWorkChangeEvent(e);
  }, true);

  document.addEventListener('click', function (e) {
    markActivity();
    captureLoginInputsFromDOM();
    recordLiveClickAction(e);

    // Nếu học viên bấm nút Nộp bài / Chấm điểm / Hoàn thành / Kiểm tra -> quét bắt bài làm ngay sau 1.2s
    var targetBtn = e.target && e.target.closest ? e.target.closest('button, a, .btn') : null;
    var btnTxt = targetBtn ? stripTones(targetBtn.textContent || '') : '';
    var isSubmitClick = /nop bai|submit|cham diem|cham bai|kiem tra|hoan thanh|ket thuc|xem ket qua|luu bai|finish|check/.test(btnTxt);

    setTimeout(function () {
      var id = detectStudentIdentity();
      if (id && !sessionState) {
        loadOrCreateSession(id);
        recordContentItem(detectCurrentContent());
        scheduleFlush(1500);
      } else if (sessionState) {
        var cChanged = recordContentItem(detectCurrentContent());
        var rChanged = recordResultItem(detectCurrentResult());
        scanAndUploadSpeakingAudios();
        if (isSubmitClick || rChanged) {
          captureWritingWork(false);
          captureQuizAndDictationResult(false);
          scheduleFlush(1800);
        } else if (cChanged && (Date.now() - lastSentAt) > 10000) {
          scheduleFlush(3000);
        }
      }
      onLiveWorkClickEvent();
    }, isSubmitClick ? 1200 : 600);
  }, true);

  document.addEventListener('submit', function () {
    markActivity();
    captureLoginInputsFromDOM();
    setTimeout(function () {
      onTick();
      captureWritingWork(false);
      captureQuizAndDictationResult(false);
    }, 800);
  }, true);

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      if (sessionState && !isMarkedTeacherSession()) {
        liveTabSwitchCount++;
        liveLastAwayAt = Date.now();
        pushLiveAction('⚠️ Rời khỏi tab làm bài (lần ' + liveTabSwitchCount + ')');
        recordContentItem(detectCurrentContent());
        recordResultItem(detectCurrentResult());
        captureWritingWork(true);
        captureQuizAndDictationResult(true);
        persistSession();
        sendToSheet(true, true);
        syncLivePresence(true);
        broadcastLiveWorkSnapshot(true);
      }
    } else {
      markActivity();
      if (sessionState && !isMarkedTeacherSession()) {
        pushLiveAction('↩️ Quay lại trang học');
        syncLivePresence(true);
        if (liveTeacherWatching) broadcastLiveWorkSnapshot(true);
      }
    }
  });

  window.addEventListener('pagehide', function () {
    if (sessionState && !isMarkedTeacherSession()) {
      recordContentItem(detectCurrentContent());
      recordResultItem(detectCurrentResult());
      captureWritingWork(true);
      captureQuizAndDictationResult(true);
      persistSession();
      sendToSheet(true, true);
      teardownLiveRealtime();
    }
  });

  setInterval(onTick, 1000);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      initPortalSSOAndGuards();
      setTimeout(onTick, 1200);
    });
  } else {
    initPortalSSOAndGuards();
    setTimeout(onTick, 1200);
  }

  // ==========================================================================
  // 8. E-LEARNING PROFILE SSO, KHÓA TRÌNH ĐỘ B1/B2 & NÚT QUAY VỀ HỒ SƠ
  // ==========================================================================
  function injectResponsiveLoginModalFix() {
    if (typeof document === 'undefined' || document.getElementById('vstep-login-modal-responsive-fix')) return;
    var target = document.head || document.documentElement;
    if (!target) return;
    var st = document.createElement('style');
    st.id = 'vstep-login-modal-responsive-fix';
    st.textContent = [
      /* Đảm bảo mọi lớp phủ đăng nhập luôn cuộn được mượt mà, không bao giờ cắt mất nút BẮT ĐẦU HỌC */
      '#access-gateway,#welcome-modal,#loginOverlay,#loginModalOverlay,#login-modal,#vstep-login-overlay,#student-modal,#name-modal,#lock-screen,.login-overlay,.login-modal-overlay,.vstep-modal-overlay,.lock-screen-overlay,.vstep-auth-overlay,#vstep-auth-overlay{',
      '  overflow-y:auto!important;overflow-x:hidden!important;-webkit-overflow-scrolling:touch!important;',
      '  align-items:flex-start!important;justify-content:center!important;',
      '  padding:16px 12px 24px 12px!important;box-sizing:border-box!important;',
      '}',
      '.login-card-custom,.login-modal-card,.vstep-login-card,.lock-card,.lock-screen-card,.vstep-auth-card{',
      '  margin:auto!important;flex-shrink:0!important;box-sizing:border-box!important;',
      '  max-height:calc(100vh - 32px)!important;max-height:calc(100dvh - 32px)!important;',
      '  overflow-y:auto!important;-webkit-overflow-scrolling:touch!important;',
      '}',
      /* Chỉ thu gọn nhẹ nhàng trên màn hình thật sự thấp hoặc điện thoại nhỏ, tuyệt đối không đè nhãn LEAD INSTRUCTOR lên avatar */
      '@media (max-height:680px),(max-width:520px){',
      '  .login-card-custom,.login-modal-card,.vstep-login-card,.lock-card,.lock-screen-card,.vstep-auth-card{',
      '    padding:1.45rem 1.4rem 1.35rem!important;border-radius:22px!important;',
      '  }',
      '  .login-teacher-avatar-wrap,.login-avatar-container{margin-bottom:0.75rem!important;}',
      '  .login-teacher-halo{width:84px!important;height:84px!important;min-width:84px!important;min-height:84px!important;max-width:84px!important;max-height:84px!important;}',
      '  .login-avatar-img{width:78px!important;height:78px!important;}',
      '  .login-teacher-badge,.login-instructor-badge{margin-top:0.5rem!important;}',
      '  .login-title-custom,.login-welcome-title{font-size:1.3rem!important;line-height:1.28!important;margin-bottom:0.9rem!important;}',
      '  .input-group-custom,.vstep-input-group,.login-input-group{margin-bottom:0.85rem!important;}',
      '  .login-card-custom .btn-login-custom,.login-card-custom .btn-login-submit,.login-card-custom .login-btn,.login-card-custom #start-btn,.login-card-custom #loginBtn,.login-card-custom #start-lesson-btn,.login-modal-card .btn-login-custom,.vstep-login-card .btn-login-custom,.lock-card .btn-login-custom{',
      '    flex-shrink:0!important;',
      '  }',
      '}',
      '@media (max-height:560px){',
      '  .login-card-custom,.login-modal-card,.vstep-login-card,.lock-card,.lock-screen-card,.vstep-auth-card{',
      '    padding:1.1rem 1.2rem 1rem!important;',
      '  }',
      '  .login-teacher-halo{width:68px!important;height:68px!important;min-width:68px!important;min-height:68px!important;max-width:68px!important;max-height:68px!important;}',
      '  .login-teacher-badge,.login-instructor-badge{margin-top:0.4rem!important;}',
      '}'
    ].join('\n');
    target.appendChild(st);
  }
  injectResponsiveLoginModalFix();

  function readPortalSSO() {
    var raw = safeStorageGet(localStorage, PORTAL_SSO_KEY);
    var sso = safeJsonParse(raw);
    if (!sso || typeof sso !== 'object') return null;
    return sso;
  }

  function mountPortalBackButton() {
    if (!document.body || document.getElementById('vstep-portal-back-pill')) return;
    var a = document.createElement('a');
    a.id = 'vstep-portal-back-pill';
    a.href = PORTAL_HOME_URL;
    a.title = 'Quay về trang E-Learning Profile – English with Miss Nguyet';
    a.innerHTML = '<span>⬅️</span><span>Hồ sơ học tập</span>';
    a.setAttribute('style', [
      'position:fixed',
      'left:14px',
      'bottom:14px',
      'z-index:99990',
      'display:inline-flex',
      'align-items:center',
      'gap:6px',
      'padding:8px 13px',
      'border-radius:999px',
      'background:rgba(30,27,75,0.9)',
      'color:#ffffff',
      'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif',
      'font-size:12.5px',
      'font-weight:700',
      'text-decoration:none',
      'box-shadow:0 6px 18px rgba(15,23,42,0.25)',
      'border:1px solid rgba(255,255,255,0.22)',
      'backdrop-filter:blur(6px)',
      'transition:transform .16s ease, background .16s ease'
    ].join(';'));
    a.onmouseenter = function () { a.style.transform = 'translateY(-2px)'; a.style.background = '#4338ca'; };
    a.onmouseleave = function () { a.style.transform = 'none'; a.style.background = 'rgba(30,27,75,0.9)'; };
    document.body.appendChild(a);
  }

  function mountLevelLockOverlay(requiredLevel, studentLevel, studentName, classCode) {
    if (!document.body || document.getElementById('vstep-level-lock-overlay')) return;
    var ov = document.createElement('div');
    ov.id = 'vstep-level-lock-overlay';
    ov.setAttribute('style', [
      'position:fixed',
      'inset:0',
      'z-index:2147483647',
      'background:rgba(15,23,42,0.94)',
      'backdrop-filter:blur(8px)',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:20px',
      'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif'
    ].join(';'));
    ov.innerHTML = '' +
      '<div style="max-width:480px;width:100%;background:#ffffff;border-radius:20px;padding:28px 24px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.4);">' +
        '<div style="width:60px;height:60px;border-radius:50%;background:#ffe4e6;color:#e11d48;display:flex;align-items:center;justify-content:center;font-size:28px;margin:0 auto 14px;">🔒</div>' +
        '<h2 style="margin:0 0 10px;font-size:20px;color:#0f172a;font-weight:800;">Nội dung chỉ dành cho Khóa ' + escHtml(requiredLevel) + '</h2>' +
        '<p style="margin:0 0 18px;font-size:14.5px;color:#475569;line-height:1.55;">' +
          'Tài khoản <strong>' + escHtml(studentName) + '</strong> (Lớp <strong>' + escHtml(classCode) + '</strong> – Khóa <strong>' + escHtml(studentLevel) + '</strong>) không có quyền truy cập học liệu riêng của Khóa <strong>' + escHtml(requiredLevel) + '</strong>.' +
        '</p>' +
        '<a href="' + PORTAL_HOME_URL + '" style="display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:12px 22px;border-radius:12px;background:#4338ca;color:#ffffff;font-weight:700;font-size:14.5px;text-decoration:none;box-shadow:0 8px 20px rgba(67,56,202,0.35);">' +
          '⬅️ Quay về E-Learning Profile' +
        '</a>' +
      '</div>';
    document.body.appendChild(ov);
    try { document.documentElement.style.overflow = 'hidden'; } catch (_) {}
  }

  function mountClassSiteLockOverlay(studentName, classCode) {
    if (!document.body || document.getElementById('vstep-level-lock-overlay')) return;
    var ov = document.createElement('div');
    ov.id = 'vstep-level-lock-overlay';
    ov.setAttribute('style', [
      'position:fixed',
      'inset:0',
      'z-index:2147483647',
      'background:rgba(15,23,42,0.94)',
      'backdrop-filter:blur(8px)',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:20px',
      'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif'
    ].join(';'));
    ov.innerHTML = '' +
      '<div style="max-width:480px;width:100%;background:#ffffff;border-radius:20px;padding:28px 24px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.4);">' +
        '<div style="width:60px;height:60px;border-radius:50%;background:#fef3c7;color:#d97706;display:flex;align-items:center;justify-content:center;font-size:28px;margin:0 auto 14px;">🔒</div>' +
        '<h2 style="margin:0 0 10px;font-size:20px;color:#0f172a;font-weight:800;">Chưa mở khóa cho Lớp ' + escHtml(classCode) + '</h2>' +
        '<p style="margin:0 0 18px;font-size:14.5px;color:#475569;line-height:1.55;">' +
          'Chào <strong>' + escHtml(studentName) + '</strong>! Trang học liệu này chưa được Miss Nguyệt mở khóa cho lớp <strong>' + escHtml(classCode) + '</strong>. Cô sẽ mở khi lớp học tới phần này nhé!' +
        '</p>' +
        '<a href="' + PORTAL_HOME_URL + '" style="display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:12px 22px;border-radius:12px;background:#4338ca;color:#ffffff;font-weight:700;font-size:14.5px;text-decoration:none;box-shadow:0 8px 20px rgba(67,56,202,0.35);">' +
          '⬅️ Quay về E-Learning Profile' +
        '</a>' +
      '</div>';
    document.body.appendChild(ov);
    try { document.documentElement.style.overflow = 'hidden'; } catch (_) {}
  }

  function setInputValueSafely(el, val) {
    if (!el) return;
    var str = String(val == null ? '' : val);
    if (el.value === str) return;
    try {
      var proto = el.tagName === 'SELECT'
        ? (window.HTMLSelectElement && window.HTMLSelectElement.prototype)
        : (window.HTMLInputElement && window.HTMLInputElement.prototype);
      var desc = proto && Object.getOwnPropertyDescriptor(proto, 'value');
      if (desc && typeof desc.set === 'function') desc.set.call(el, str);
      else el.value = str;
    } catch (_) {
      el.value = str;
    }
    try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {}
    try { el.dispatchEvent(new Event('change', { bubbles: true })); } catch (_) {}
  }

  function isSafeLoginTextField(el) {
    if (!el || el.nodeType !== 1 || el.disabled || el.readOnly) return false;
    var type = String(el.type || '').toLowerCase();
    if (type && type !== 'text') return false;
    var idCls = ((el.id || '') + ' ' + (el.name || '')).toLowerCase();
    if (/(pass|pw|unlock|search|filter|email|topic|note|comment|feedback)/.test(idCls)) return false;
    var ph = String(el.placeholder || '').toLowerCase();
    if (/(tìm|tim\s|search|lọc|loc\s)/.test(ph)) return false;
    return true;
  }

  function bindUserEditGuard(el) {
    if (!el || el.dataset.vstepEditGuard === '1') return;
    el.dataset.vstepEditGuard = '1';
    el.addEventListener('input', function (ev) {
      if (ev && ev.isTrusted) el.dataset.vstepUserEdited = '1';
    });
  }

  var ssoPrefillObserver = null;

  function prefillLoginInputsFromSSO(sso) {
    if (!sso || !sso.studentName) return;
    var filledAnyVisible = false;
    var lastContainer = null;

    function fillMatches(selectors, val) {
      if (!val) return;
      for (var i = 0; i < selectors.length; i++) {
        var els;
        try { els = document.querySelectorAll(selectors[i]); } catch (_) { continue; }
        for (var j = 0; j < els.length; j++) {
          var el = els[j];
          if (!isSafeLoginTextField(el)) continue;
          bindUserEditGuard(el);
          if (el.dataset.vstepUserEdited === '1') continue;
          // Điền khi ô trống, hoặc ghi đè 1 lần nếu đang lưu tên cũ khác với tài khoản E-Learning hiện tại
          if (!String(el.value || '').trim() || el.dataset.vstepSsoFilled !== '1') {
            setInputValueSafely(el, val);
            el.dataset.vstepSsoFilled = '1';
          }
          if (isVisible(el)) {
            filledAnyVisible = true;
            lastContainer = el.closest('form, .modal, .login-box, .gateway-card, #access-gateway, #loginOverlay, #vstep-login-overlay, #login-overlay, .login-overlay, .vstep-auth-overlay, .lock-screen-overlay, [role="dialog"]') || document;
          }
        }
      }
    }

    fillMatches(LOGIN_NAME_SELECTORS, sso.studentName);
    fillMatches(LOGIN_CLASS_SELECTORS, sso.classCode || '');

    // Sau khi điền sẵn Họ tên & Lớp, tự đưa con trỏ vào ô Mật khẩu (tuyệt đối KHÔNG điền sẵn mật khẩu)
    if (filledAnyVisible && lastContainer) {
      var pwEl = lastContainer.querySelector('input[type="password"]');
      if (pwEl && isVisible(pwEl) && !pwEl.disabled && pwEl.dataset.vstepSsoFocused !== '1') {
        pwEl.dataset.vstepSsoFocused = '1';
        try { pwEl.focus(); } catch (_) {}
      }
    }
  }

  function startSSOPrefillWatcher(sso) {
    if (!sso || !sso.studentName) return;
    prefillLoginInputsFromSSO(sso);
    var delays = [300, 900, 2000, 4000];
    for (var i = 0; i < delays.length; i++) {
      setTimeout(function () { prefillLoginInputsFromSSO(sso); }, delays[i]);
    }
    if (ssoPrefillObserver || !window.MutationObserver || !document.body) return;
    var timer = null;
    ssoPrefillObserver = new MutationObserver(function () {
      if (timer) return;
      timer = setTimeout(function () {
        timer = null;
        var cur = readPortalSSO() || sso;
        if (cur && cur.studentName) prefillLoginInputsFromSSO(cur);
      }, 120);
    });
    try { ssoPrefillObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] }); } catch (_) {}
  }

  function isValidPortalEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || '').trim().toLowerCase());
  }

  function hasSavedTeacherPortalSession() {
    try {
      var raw = localStorage.getItem('vstep_elearning_teacher_v1');
      if (!raw) return false;
      var parsed = JSON.parse(raw);
      return !!(parsed && parsed.key === TEACHER_API_KEY);
    } catch (_) {
      return false;
    }
  }

  function mountEmailLoginRequiredOverlay() {
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', mountEmailLoginRequiredOverlay, { once: true });
      return;
    }
    if (document.getElementById('vstep-level-lock-overlay')) return;
    var ov = document.createElement('div');
    ov.id = 'vstep-level-lock-overlay';
    ov.setAttribute('style', [
      'position:fixed',
      'inset:0',
      'z-index:2147483647',
      'background:rgba(15,23,42,0.95)',
      'backdrop-filter:blur(10px)',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:20px',
      'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif'
    ].join(';'));
    ov.innerHTML =
      '<div style="max-width:480px;width:100%;background:#ffffff;border-radius:22px;padding:30px 26px;text-align:center;box-shadow:0 28px 70px rgba(0,0,0,0.45);border:1px solid #e2e8f0;">' +
        '<div style="width:68px;height:68px;margin:0 auto 14px;border-radius:18px;background:#eef2ff;color:#4338ca;display:flex;align-items:center;justify-content:center;font-size:32px;">🔐</div>' +
        '<h2 style="margin:0 0 10px;font-size:21px;font-weight:800;color:#0f172a;line-height:1.3;">Yêu cầu đăng nhập & gắn Email</h2>' +
        '<p style="margin:0 0 14px;font-size:14.5px;line-height:1.65;color:#475569;">' +
          'Để vào học trang <strong>' + escHtml(SITE_NAME) + '</strong>, học viên bắt buộc phải đăng nhập bằng <strong>Mã lớp + Mật khẩu lớp + Email cá nhân</strong> tại <strong>E-Learning Profile – English with Miss Nguyet</strong>.' +
        '</p>' +
        '<p style="margin:0 0 22px;font-size:13px;line-height:1.55;color:#64748b;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:10px 12px;">' +
          '⚠️ Tài khoản <strong>chưa gắn Email</strong> không được phép truy cập trực tiếp. Chỉ cần đăng nhập 1 lần tại E-Learning Profile để mở tự động toàn bộ bài học của lớp.' +
        '</p>' +
        '<a href="' + PORTAL_HOME_URL + '" style="display:inline-flex;align-items:center;justify-content:center;gap:8px;width:100%;box-sizing:border-box;padding:13px 22px;border-radius:13px;background:linear-gradient(135deg,#4338ca,#6366f1);color:#ffffff;font-weight:800;font-size:15px;text-decoration:none;box-shadow:0 10px 24px rgba(67,56,202,0.35);">' +
          '🔐 Đăng nhập & gắn Email ngay →' +
        '</a>' +
        '<div style="margin-top:16px;">' +
          '<button type="button" id="vstep-teacher-quick-unlock" style="background:none;border:none;color:#64748b;font-size:12.5px;font-weight:600;cursor:pointer;text-decoration:underline;">' +
            '👩‍🏫 Dành cho Giáo viên (Miss Nguyệt)' +
          '</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(ov);
    try { document.documentElement.style.overflow = 'hidden'; } catch (_) {}

    var tcBtn = document.getElementById('vstep-teacher-quick-unlock');
    if (tcBtn) {
      tcBtn.addEventListener('click', function () {
        var key = window.prompt('Nhập mật khẩu Giáo viên (Miss Nguyệt):');
        if (key && String(key).trim() === TEACHER_API_KEY) {
          markTeacherSession(true);
          try {
            localStorage.setItem(PORTAL_SSO_KEY, JSON.stringify({
              studentName: 'PTMN',
              classCode: 'GV',
              level: 'ALL',
              email: '',
              isTeacher: true,
              updatedAt: Date.now()
            }));
          } catch (_) {}
          ov.remove();
          try { document.documentElement.style.overflow = ''; } catch (_) {}
        } else if (key !== null) {
          window.alert('Mật khẩu giáo viên chưa chính xác.');
        }
      });
    }
  }

  function mountDemoStudentPill() {
    if (!document.body || document.getElementById('vstep-demo-student-pill')) return;
    var el = document.createElement('div');
    el.id = 'vstep-demo-student-pill';
    el.innerHTML = '<span>🧪</span><span>Tài khoản Học viên Mẫu (DEMO)</span>';
    el.title = 'Tài khoản thử nghiệm: hiện trên Mode LIVE, không ghi vào báo cáo Google Sheet học viên thật';
    el.setAttribute('style', [
      'position:fixed',
      'left:14px',
      'bottom:54px',
      'z-index:99991',
      'display:inline-flex',
      'align-items:center',
      'gap:6px',
      'padding:6px 11px',
      'border-radius:999px',
      'background:linear-gradient(135deg,#d97706,#f59e0b)',
      'color:#ffffff',
      'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif',
      'font-size:11.5px',
      'font-weight:800',
      'box-shadow:0 6px 16px rgba(217,119,6,0.34)',
      'border:1px solid rgba(255,255,255,0.35)',
      'pointer-events:none'
    ].join(';'));
    document.body.appendChild(el);
  }

  function unlockLocalSiteGatesForDemo(sso) {
    if (!sso || !sso.studentName) return;
    try {
      sessionStorage.setItem('current_user_name', sso.studentName);
      sessionStorage.setItem('current_user_class', 'DEMO');
      sessionStorage.setItem('unlocked_student_name', sso.studentName);
      sessionStorage.setItem('unlocked_student_class', 'DEMO');
      sessionStorage.setItem('vstep_student_name', sso.studentName);
      sessionStorage.setItem('vstep_student_class', 'DEMO');
      localStorage.setItem('vstep_student_name', sso.studentName);
      localStorage.setItem('vstep_student_class', 'DEMO');
      localStorage.setItem('vstep_student_logged_in', 'true');
      localStorage.setItem('vstep_user_logged_in', 'true');
    } catch (_) {}

    if (typeof window.validateStudentIdentity === 'function' && !window.validateStudentIdentity.__vstepDemoWrapped) {
      var origVal = window.validateStudentIdentity;
      window.validateStudentIdentity = function (fullName, className) {
        if (String(className || '').trim().toUpperCase() === 'DEMO' || isDemoStudentSession()) {
          return { ok: true, matchedName: sso.studentName || fullName || 'Học Viên Mẫu (Test)', className: 'DEMO' };
        }
        return origVal.apply(this, arguments);
      };
      window.validateStudentIdentity.__vstepDemoWrapped = true;
    }
    var snInput = document.getElementById('student-name');
    if (snInput && (!snInput.value || isPlaceholderName(snInput.value))) {
      snInput.value = sso.studentName;
    }
    try { if (typeof window.renderStudentBadge === 'function') window.renderStudentBadge(); } catch (_) {}

    var gateIds = [
      'access-gateway', 'loginOverlay', 'vstep-login-overlay', 'login-overlay',
      'lock-screen', 'login-modal', 'auth-modal', 'student-modal', 'studentModalOverlay',
      'welcome-modal'
    ];
    for (var i = 0; i < gateIds.length; i++) {
      var g = document.getElementById(gateIds[i]);
      if (g) {
        g.classList.remove('active', 'show');
        g.classList.add('hidden-gateway');
        g.style.setProperty('display', 'none', 'important');
      }
    }
    var overlayCls = document.querySelectorAll('.lock-screen-overlay, .login-overlay, .vstep-auth-overlay');
    for (var j = 0; j < overlayCls.length; j++) {
      overlayCls[j].classList.remove('active', 'show');
      overlayCls[j].style.setProperty('display', 'none', 'important');
    }

    var appContainers = ['app-container', 'appShell', 'main-app', 'app-shell'];
    for (var k = 0; k < appContainers.length; k++) {
      var ac = document.getElementById(appContainers[k]);
      if (ac) {
        var cs = window.getComputedStyle(ac);
        if (cs && cs.display === 'none') {
          ac.style.setProperty('display', appContainers[k] === 'app-container' ? 'flex' : 'block', 'important');
        }
        ac.classList.remove('hidden');
      }
    }
    try { document.documentElement.style.overflow = ''; document.body.style.overflow = ''; } catch (_) {}
  }

  function initPortalSSOAndGuards() {
    mountPortalBackButton();

    var sso = readPortalSSO();

    // Nếu E-Learning Profile đang đăng nhập HỌC VIÊN rõ ràng -> xóa cờ giáo viên cũ còn sót trong sessionStorage
    if (sso && !sso.isTeacher && sso.studentName && !hasSavedTeacherPortalSession()) {
      markTeacherSession(false);
    }

    // Giáo viên (Miss Nguyệt) được vào thẳng toàn bộ các trang web (kể cả khi xem thử trên localhost)
    if ((sso && sso.isTeacher) || hasSavedTeacherPortalSession() || isMarkedTeacherSession()) {
      markTeacherSession(true);
      try {
        if (!localStorage.getItem('vstep_student_name')) {
          localStorage.setItem('vstep_student_name', 'PTMN');
          localStorage.setItem('vstep_student_class', 'GV');
        }
      } catch (_) {}
      startSSOPrefillWatcher({
        studentName: (sso && sso.studentName) || 'PTMN',
        classCode: (sso && sso.classCode) || 'GV',
        isTeacher: true
      });
      return;
    }

    // Tài khoản Học viên Giả định (DEMO): vào thẳng toàn bộ 29 web không bị chặn danh sách lớp cũ, không ghi Google Sheet, vẫn chạy LIVE đầy đủ
    if (sso && !sso.isTeacher && (sso.isDemo || String(sso.classCode || '').toUpperCase() === 'DEMO')) {
      cachedLoginInput = { name: sso.studentName || 'Học Viên Mẫu (Test)', classCode: 'DEMO' };
      safeStorageSet(sessionStorage, TAB_LOGIN_CACHE_KEY, JSON.stringify(cachedLoginInput));
      mountDemoStudentPill();
      unlockLocalSiteGatesForDemo(sso);
      setTimeout(function () { unlockLocalSiteGatesForDemo(sso); }, 450);
      setTimeout(function () { unlockLocalSiteGatesForDemo(sso); }, 1400);
      return;
    }

    // Cho phép cô xem thử file nội bộ trên máy (localhost / file://) không bị chặn
    if (location.protocol === 'file:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
      return;
    }

    // BẮT BUỘC học viên phải đăng nhập & gắn Email hợp lệ qua E-Learning Profile
    if (!sso || !sso.studentName || !sso.classCode || !sso.classPassword || !isValidPortalEmail(sso.email)) {
      mountEmailLoginRequiredOverlay();
      setTimeout(mountEmailLoginRequiredOverlay, 1200);
      return;
    }

    // Chặn ngay lập tức các học viên đã hoàn thành kỳ thi (bị Miss Nguyệt khóa quyền truy cập)
    if (isLockedExamStudent(sso.classCode, sso.studentName)) {
      liveAuthBlocked = true;
      clearRevokedStudentSession();
      mountRemoteAccessBlockedOverlay(
        'STUDENT_EXAM_COMPLETED',
        'Tài khoản của bạn đã được Miss Nguyệt khóa quyền truy cập sau khi hoàn thành kỳ thi. Nếu cần hỗ trợ thêm, vui lòng liên hệ Miss Nguyệt.',
        sso.studentName,
        sso.classCode
      );
      return;
    }

    // Chặn ngay lập tức các lớp đã hết thời hạn mở truy cập (giờ Việt Nam GMT+7)
    var expiredClsCfg = getExpiredClassConfig(sso.classCode);
    if (expiredClsCfg) {
      liveAuthBlocked = true;
      clearRevokedStudentSession();
      mountRemoteAccessBlockedOverlay(
        'CLASS_LOCKED',
        'Lớp "' + sso.classCode + '" đã hết thời hạn truy cập (đến hết ngày ' + expiredClsCfg.displayUntil + ') và đã được tự động khóa. Vui lòng liên hệ Miss Nguyệt nếu cần gia hạn.',
        sso.studentName,
        sso.classCode
      );
      return;
    }

    if (sso.studentName && sso.classCode) {
      var reqLevel = SITE_LEVEL_MAP[SITE_ID] || 'BOTH';
      var stLevel = String(sso.level || '').toUpperCase();
      var levelAllowed = true;
      if (reqLevel === 'ALL') {
        levelAllowed = true;
      } else if (reqLevel === 'TOEIC') {
        levelAllowed = (stLevel === 'TOEIC');
      } else if (reqLevel === 'BOTH') {
        levelAllowed = (stLevel === 'B1' || stLevel === 'B2');
      } else if (reqLevel === 'B1' || reqLevel === 'B2') {
        levelAllowed = (stLevel === reqLevel);
      }
      if (stLevel && !levelAllowed) {
        var displayReq = reqLevel === 'BOTH' ? 'VSTEP (B1 / B2)' : reqLevel;
        mountLevelLockOverlay(displayReq, stLevel, sso.studentName, sso.classCode);
        return;
      }

      // Kiểm tra phân quyền mở từng trang web theo lớp (nếu Miss Nguyệt chưa mở trang này cho lớp)
      var rawAllowed = String(sso.allowedSites == null ? 'ALL' : sso.allowedSites).trim();
      if (rawAllowed && rawAllowed.toUpperCase() !== 'ALL') {
        var allowedList = rawAllowed.toUpperCase() === 'NONE'
          ? []
          : rawAllowed.split(',').map(function (x) { return x.trim(); });
        if (allowedList.indexOf(SITE_ID) === -1) {
          mountClassSiteLockOverlay(sso.studentName, sso.classCode);
          return;
        }
      }

      // Lưu sẵn cache đăng nhập từ E-Learning Profile để tracker ghi nhận ngay lập tức
      cachedLoginInput = { name: sso.studentName, classCode: sso.classCode };
      safeStorageSet(sessionStorage, TAB_LOGIN_CACHE_KEY, JSON.stringify(cachedLoginInput));
      startSSOPrefillWatcher(sso);

      // Xác thực TRỰC TIẾP với Google Sheet (chặn ngay cả khi học viên mở link bookmark trực tiếp sau khi cô bấm "Khóa lớp", đổi mật khẩu hoặc tắt web trong "Chọn web mở")
      startLiveClassAccessMonitor(sso);
    }
  }

  var LOCKED_EXAM_STUDENT_KEYS = {
    'CB213|pham nhut tien': true,
    'CB210|tran thi tien tien': true,
    'CB210|nguyen cao ky duyen': true,
    'CB210|nguyen vo thanh dat': true,
    'CB210|dao ngoc han': true,
    'CB210|tran van huu': true,
    'CB210|tran van kim khoa': true,
    'CB210|nguyen thanh nang': true,
    'CB210|huynh ky nguyen': true,
    'CB210|vo thi kim nguyen': true,
    'CB210|vo hung sanh': true
  };

  function isLockedExamStudent(classCode, studentName) {
    var cls = String(classCode || '').toUpperCase().trim();
    var slug = String(studentName || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd')
      .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!cls || !slug) return false;
    return !!LOCKED_EXAM_STUDENT_KEYS[cls + '|' + slug];
  }

  var CLASS_AUTO_LOCK_AFTER = {
    'CB210':  { lockAtIso: '2027-01-01T00:00:00+07:00', displayUntil: '31/12/2026' },
    'CB211':  { lockAtIso: '2027-01-01T00:00:00+07:00', displayUntil: '31/12/2026' },
    'CB213':  { lockAtIso: '2027-01-01T00:00:00+07:00', displayUntil: '31/12/2026' },
    'ONB103': { lockAtIso: '2027-01-01T00:00:00+07:00', displayUntil: '31/12/2026' }
  };

  function getExpiredClassConfig(classCode) {
    var cls = String(classCode || '').toUpperCase().trim();
    var cfg = CLASS_AUTO_LOCK_AFTER[cls];
    if (!cfg) return null;
    return Date.now() >= new Date(cfg.lockAtIso).getTime() ? cfg : null;
  }

  var liveAuthCheckInFlight = false;
  var liveAuthLastCheckAt = 0;
  var liveAuthBlocked = false;
  var liveAuthMonitorStarted = false;

  function fetchPortalAuthJson(url, timeoutMs) {
    var ms = timeoutMs || 12000;
    return new Promise(function (resolve, reject) {
      var settled = false;
      function done(ok, val) {
        if (settled) return;
        settled = true;
        if (ok) resolve(val);
        else reject(val);
      }

      function tryJsonp() {
        var cbName = '__vstep_auth_cb_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
        var script = document.createElement('script');
        var timer = setTimeout(function () {
          cleanup();
          done(false, new Error('jsonp timeout'));
        }, ms);
        function cleanup() {
          clearTimeout(timer);
          try { delete window[cbName]; } catch (_) { window[cbName] = undefined; }
          if (script && script.parentNode) script.parentNode.removeChild(script);
        }
        window[cbName] = function (data) {
          cleanup();
          done(true, data);
        };
        script.onerror = function () {
          cleanup();
          done(false, new Error('jsonp error'));
        };
        script.src = url + (url.indexOf('?') === -1 ? '?' : '&') + 'callback=' + encodeURIComponent(cbName);
        (document.head || document.documentElement).appendChild(script);
      }

      if (typeof window.fetch === 'function') {
        var fetchTimer = setTimeout(function () { tryJsonp(); }, ms);
        window.fetch(url, { method: 'GET', redirect: 'follow' })
          .then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          })
          .then(function (data) {
            clearTimeout(fetchTimer);
            done(true, data);
          })
          .catch(function () {
            clearTimeout(fetchTimer);
            tryJsonp();
          });
      } else {
        tryJsonp();
      }
    });
  }

  function clearRevokedStudentSession() {
    try { localStorage.removeItem(PORTAL_SSO_KEY); } catch (_) {}
    try { localStorage.removeItem('vstep_student_name'); } catch (_) {}
    try { localStorage.removeItem('vstep_student_class'); } catch (_) {}
    try { sessionStorage.removeItem(TAB_LOGIN_CACHE_KEY); } catch (_) {}
    cachedLoginInput = null;
    sessionState = null;
  }

  function mountRemoteAccessBlockedOverlay(code, errorMsg, studentName, classCode) {
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', function () {
        mountRemoteAccessBlockedOverlay(code, errorMsg, studentName, classCode);
      }, { once: true });
      return;
    }
    var existing = document.getElementById('vstep-level-lock-overlay');
    if (existing) existing.remove();

    var isLocked = code === 'CLASS_LOCKED';
    var isExamDone = code === 'STUDENT_EXAM_COMPLETED';
    var isWrongPw = code === 'WRONG_CLASS_PASSWORD';
    var heading = isExamDone
      ? 'Tài khoản đã khóa sau kỳ thi'
      : (isLocked
        ? ('Lớp ' + escHtml(classCode) + ' hiện đang tạm khóa')
        : (isWrongPw
          ? ('Mật khẩu lớp ' + escHtml(classCode) + ' đã thay đổi')
          : 'Quyền truy cập không còn hiệu lực'));
    var detail = errorMsg || (isLocked
      ? ('Lớp "' + classCode + '" hiện đang được Miss Nguyệt khóa quyền truy cập.')
      : 'Phiên đăng nhập của bạn đã hết hiệu lực. Vui lòng quay lại E-Learning Profile để đăng nhập lại.');

    var ov = document.createElement('div');
    ov.id = 'vstep-level-lock-overlay';
    ov.setAttribute('style', [
      'position:fixed',
      'inset:0',
      'z-index:2147483647',
      'background:rgba(15,23,42,0.95)',
      'backdrop-filter:blur(10px)',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:20px',
      'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif'
    ].join(';'));
    ov.innerHTML =
      '<div style="max-width:480px;width:100%;background:#ffffff;border-radius:22px;padding:30px 26px;text-align:center;box-shadow:0 28px 70px rgba(0,0,0,0.45);border:1px solid #fecaca;">' +
        '<div style="width:68px;height:68px;margin:0 auto 14px;border-radius:50%;background:#fee2e2;color:#dc2626;display:flex;align-items:center;justify-content:center;font-size:32px;">⛔</div>' +
        '<h2 style="margin:0 0 10px;font-size:20px;font-weight:800;color:#0f172a;line-height:1.3;">' + heading + '</h2>' +
        '<p style="margin:0 0 18px;font-size:14.5px;line-height:1.65;color:#475569;">' +
          'Chào <strong>' + escHtml(studentName || 'bạn') + '</strong>! ' + escHtml(detail) +
        '</p>' +
        '<a href="' + PORTAL_HOME_URL + '" style="display:inline-flex;align-items:center;justify-content:center;gap:8px;width:100%;box-sizing:border-box;padding:13px 22px;border-radius:13px;background:linear-gradient(135deg,#4338ca,#6366f1);color:#ffffff;font-weight:800;font-size:15px;text-decoration:none;box-shadow:0 10px 24px rgba(67,56,202,0.35);">' +
          '⬅️ Quay về E-Learning Profile' +
        '</a>' +
        '<div style="margin-top:16px;">' +
          '<button type="button" id="vstep-teacher-quick-unlock-locked" style="background:none;border:none;color:#64748b;font-size:12.5px;font-weight:600;cursor:pointer;text-decoration:underline;">' +
            '👩‍🏫 Dành cho Giáo viên (Miss Nguyệt)' +
          '</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(ov);
    try { document.documentElement.style.overflow = 'hidden'; } catch (_) {}

    var tcBtn = document.getElementById('vstep-teacher-quick-unlock-locked');
    if (tcBtn) {
      tcBtn.addEventListener('click', function () {
        var key = window.prompt('Nhập mật khẩu Giáo viên (Miss Nguyệt):');
        if (key && String(key).trim() === TEACHER_API_KEY) {
          markTeacherSession(true);
          try {
            localStorage.setItem(PORTAL_SSO_KEY, JSON.stringify({
              studentName: 'PTMN',
              classCode: 'GV',
              level: 'ALL',
              email: '',
              isTeacher: true,
              updatedAt: Date.now()
            }));
          } catch (_) {}
          liveAuthBlocked = false;
          ov.remove();
          try { document.documentElement.style.overflow = ''; } catch (_) {}
        } else if (key !== null) {
          window.alert('Mật khẩu giáo viên chưa chính xác.');
        }
      });
    }
  }

  function verifyLiveClassAccess(initialSso) {
    if (liveAuthCheckInFlight || liveAuthBlocked) return;
    if (isMarkedTeacherSession() || hasSavedTeacherPortalSession() || isDemoStudentSession()) return;
    var sso = readPortalSSO() || initialSso;
    if (!sso || sso.isTeacher || sso.isDemo || String(sso.classCode || '').toUpperCase() === 'DEMO') return;
    if (!sso.studentName || !sso.classCode || !sso.classPassword || !isValidPortalEmail(sso.email)) return;

    var expCfgNow = getExpiredClassConfig(sso.classCode);
    if (expCfgNow) {
      liveAuthBlocked = true;
      clearRevokedStudentSession();
      mountRemoteAccessBlockedOverlay(
        'CLASS_LOCKED',
        'Lớp "' + sso.classCode + '" đã hết thời hạn truy cập (đến hết ngày ' + expCfgNow.displayUntil + ') và đã được tự động khóa. Vui lòng liên hệ Miss Nguyệt nếu cần gia hạn.',
        sso.studentName,
        sso.classCode
      );
      return;
    }

    liveAuthCheckInFlight = true;
    liveAuthLastCheckAt = Date.now();

    var url = ENDPOINT_URL +
      '?action=student_login' +
      '&classCode=' + encodeURIComponent(sso.classCode) +
      '&classPassword=' + encodeURIComponent(sso.classPassword) +
      '&studentName=' + encodeURIComponent(sso.studentName) +
      '&email=' + encodeURIComponent(sso.email) +
      '&_t=' + Date.now();

    fetchPortalAuthJson(url, 12000).then(function (res) {
      liveAuthCheckInFlight = false;
      if (!res || typeof res !== 'object') return;

      var revokeCodes = {
        CLASS_LOCKED: true,
        WRONG_CLASS_PASSWORD: true,
        CLASS_NOT_FOUND: true,
        EMAIL_MISMATCH: true,
        NEEDS_CONFIRM: true,
        EMAIL_IN_USE: true,
        AUTH_INVALID: true
      };

      if (res.ok === false && revokeCodes[res.code]) {
        liveAuthBlocked = true;
        clearRevokedStudentSession();
        mountRemoteAccessBlockedOverlay(res.code, res.error, sso.studentName, sso.classCode);
        return;
      }

      if (res.ok === true && res.student) {
        var freshAllowed = String(res.student.allowedSites == null ? 'ALL' : res.student.allowedSites).trim() || 'ALL';
        var isToeicClass = /^(TOEIC|TC|TO)/i.test(String(sso.classCode || ''));
        var mergedSso = Object.assign({}, sso, {
          allowedSites: freshAllowed,
          level: isToeicClass ? 'TOEIC' : (res.student.level || sso.level),
          updatedAt: Date.now()
        });
        try { localStorage.setItem(PORTAL_SSO_KEY, JSON.stringify(mergedSso)); } catch (_) {}

        if (freshAllowed.toUpperCase() !== 'ALL') {
          var allowedList = freshAllowed.toUpperCase() === 'NONE'
            ? []
            : freshAllowed.split(',').map(function (x) { return x.trim(); });
          if (allowedList.indexOf(SITE_ID) === -1) {
            liveAuthBlocked = true;
            sessionState = null;
            mountClassSiteLockOverlay(sso.studentName, sso.classCode);
          }
        }
      }
    }).catch(function () {
      // Lỗi mạng tạm thời -> không đá nhầm học viên hợp lệ
      liveAuthCheckInFlight = false;
    });
  }

  function startLiveClassAccessMonitor(sso) {
    if (liveAuthMonitorStarted) return;
    liveAuthMonitorStarted = true;
    // Kiểm tra ngay khi vừa mở trang (kể cả khi mở trực tiếp từ bookmark)
    verifyLiveClassAccess(sso);
    // Kiểm tra lại mỗi 3 phút trong lúc học viên đang mở trang
    setInterval(function () {
      if (liveAuthBlocked || document.visibilityState === 'hidden') return;
      verifyLiveClassAccess();
    }, 180000);
    // Kiểm tra lại ngay khi học viên quay lại tab sau hơn 60 giây
    document.addEventListener('visibilitychange', function () {
      if (liveAuthBlocked || document.visibilityState !== 'visible') return;
      if (Date.now() - liveAuthLastCheckAt >= 60000) {
        verifyLiveClassAccess();
      }
    });
  }

  // ==========================================================================
  // 9. CHẾ ĐỘ GIÁM SÁT TRỰC TIẾP LIVE (SUPABASE REALTIME: PRESENCE + BROADCAST)
  // ==========================================================================
  var liveClient = null;
  var liveChannel = null;
  var liveConnected = false;
  var liveInitStarted = false;
  var liveSdkLoading = false;
  var liveTeacherWatching = false;
  var liveTabSwitchCount = 0;
  var liveLastAwayAt = 0;
  var liveLastTypingAt = 0;
  var liveLastPresenceAt = 0;
  var liveLastPresenceSig = '';
  var liveLastWorkSig = '';
  var liveLastBroadcastAt = 0;
  var liveBroadcastTimer = null;
  var liveTypingStopTimer = null;
  var liveActiveRecorders = 0;
  var liveRecordingStartedAt = 0;
  var liveAudioBroadcastedBlobs = {};
  var liveRecentAudioClips = []; // cache tối đa 2 bản thu mới nhất (<= 1.5MB) để gửi lại nếu cô bật LIVE sau
  var liveRecentActions = []; // Nhật ký 8 thao tác LIVE gần nhất (click, mở đề, chuyển bước, cuộn, ghi âm...)
  var liveLastScrollLogAt = 0;
  var liveLastTypeActionAt = 0;

  function formatShortTimeVN() {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
      }).format(new Date());
    } catch (_) {
      var d = new Date();
      var p = function (n) { return String(n).padStart(2, '0'); };
      return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
    }
  }

  function pushLiveAction(text) {
    if (!sessionState || isMarkedTeacherSession()) return;
    var clean = cleanText(text, 110);
    if (!clean) return;
    var now = Date.now();
    if (liveRecentActions.length && liveRecentActions[0].text === clean && (now - liveRecentActions[0].ts) < 5000) {
      return;
    }
    liveRecentActions.unshift({ time: formatShortTimeVN(), text: clean, ts: now });
    if (liveRecentActions.length > 8) liveRecentActions = liveRecentActions.slice(0, 8);
  }

  function recordLiveClickAction(e) {
    if (!sessionState || isMarkedTeacherSession()) return;
    try {
      var t = e && e.target;
      if (!t || !t.closest) return;
      if (t.closest('#vsm-teacher-modal, #vsm-live-drawer, #vsm-teacher-dock, #access-gateway, #loginOverlay')) return;
      var clickable = t.closest('button, a, .step-tab, .topic-card, .nav-item, .tab-btn, .filter-pill-btn, .vocab-card, .flashcard, .option-btn, .choice-btn, label, [role="button"], [onclick]');
      if (!clickable) return;
      var raw = cleanText(clickable.getAttribute('aria-label') || clickable.innerText || clickable.textContent || clickable.title || '', 72);
      if (!raw || raw.length < 2) return;
      pushLiveAction('🖱️ Bấm: "' + raw + '"');
      if (liveTeacherWatching) scheduleLiveWorkBroadcast(false);
    } catch (_) {}
  }

  window.addEventListener('scroll', function () {
    if (!sessionState || isMarkedTeacherSession()) return;
    var now = Date.now();
    if ((now - liveLastScrollLogAt) < 9000) return;
    liveLastScrollLogAt = now;
    try {
      var docH = Math.max(1, (document.documentElement.scrollHeight || document.body.scrollHeight || 1) - window.innerHeight);
      var pct = Math.min(100, Math.max(0, Math.round((window.scrollY / docH) * 100)));
      if (pct >= 10) {
        pushLiveAction('📜 Đang cuộn đọc trang (' + pct + '%)');
        if (liveTeacherWatching) scheduleLiveWorkBroadcast(false);
      }
    } catch (_) {}
  }, { passive: true });

  function detectCurrentLiveStep() {
    var stepEl = document.getElementById('workspace-step-status-tag');
    if (stepEl && isVisible(stepEl)) {
      var st = cleanText(stepEl.innerText || stepEl.textContent, 80);
      if (st) return st;
    }
    var activeStep = document.querySelector('.step-tab.active, .part-tab.active, .skill-tab.active, .timeline-step.active, .tab-btn.active');
    if (activeStep && isVisible(activeStep)) {
      var asTxt = cleanText(activeStep.innerText || activeStep.textContent, 80);
      if (asTxt) return asTxt;
    }
    var wsScreen = document.getElementById('screen-workspace');
    var catScreen = document.getElementById('screen-category');
    var dashScreen = document.getElementById('screen-dashboard');
    if (dashScreen && isVisible(dashScreen)) return 'Đang ở trang chủ / xem hướng dẫn';
    if (catScreen && isVisible(catScreen)) {
      var ph = document.getElementById('page-header-title');
      return 'Đang duyệt danh sách đề' + (ph && isVisible(ph) ? (': ' + cleanText(ph.textContent, 50)) : '');
    }
    if (wsScreen && isVisible(wsScreen)) return 'Đang trong phòng làm bài';
    return '';
  }

  // Quan sát không xâm lấn MediaRecorder để nhận biết CHÍNH XÁC 100% lúc học viên đang ghi âm Speaking
  (function installSafeMediaRecorderObserver() {
    if (typeof window === 'undefined' || !window.MediaRecorder || !window.MediaRecorder.prototype) return;
    if (window.MediaRecorder.prototype.__vstepLiveObserved__) return;
    window.MediaRecorder.prototype.__vstepLiveObserved__ = true;
    var origStart = window.MediaRecorder.prototype.start;
    window.MediaRecorder.prototype.start = function () {
      try {
        if (!this.__vstepLiveTracked__) {
          this.__vstepLiveTracked__ = true;
          var rec = this;
          rec.addEventListener('start', function () {
            liveActiveRecorders++;
            if (!liveRecordingStartedAt) liveRecordingStartedAt = Date.now();
            syncLivePresence(true);
            broadcastLiveWorkSnapshot(true);
          });
          var onEnd = function () {
            liveActiveRecorders = Math.max(0, liveActiveRecorders - 1);
            if (liveActiveRecorders === 0) liveRecordingStartedAt = 0;
            syncLivePresence(true);
            broadcastLiveWorkSnapshot(true);
            setTimeout(function () {
              scanAndBroadcastLiveAudios(false);
              syncLivePresence(true);
              broadcastLiveWorkSnapshot(true);
            }, 950);
          };
          rec.addEventListener('stop', onEnd);
          rec.addEventListener('error', onEnd);
        }
      } catch (_) {}
      return origStart.apply(this, arguments);
    };
  })();

  function sendLiveAudioClipInChunks(clip) {
    if (!liveConnected || !liveChannel || !liveTeacherWatching || !clip || !clip.base64) return;
    try {
      var CHUNK_SIZE = 32000;
      var totalChunks = Math.ceil(clip.base64.length / CHUNK_SIZE);
      if (totalChunks > 65) return; // Giới hạn an toàn ~1.5MB
      for (var c = 0; c < totalChunks; c++) {
        (function (idx) {
          setTimeout(function () {
            if (!liveConnected || !liveChannel) return;
            try {
              liveChannel.send({
                type: 'broadcast',
                event: 'live_audio_chunk',
                payload: {
                  sessionId: sessionState.sessionId,
                  audioId: clip.audioId,
                  label: clip.label,
                  topic: clip.topic,
                  mime: clip.mime,
                  recordedAt: clip.recordedAt,
                  chunkIndex: idx,
                  totalChunks: totalChunks,
                  data: clip.base64.slice(idx * CHUNK_SIZE, (idx + 1) * CHUNK_SIZE)
                }
              });
            } catch (_) {}
          }, idx * 45);
        })(c);
      }
    } catch (_) {}
  }

  function scanAndBroadcastLiveAudios(resendCached) {
    if (!sessionState || isMarkedTeacherSession() || !liveConnected) return;
    if (resendCached && liveTeacherWatching && liveRecentAudioClips.length) {
      liveRecentAudioClips.forEach(function (clip) {
        sendLiveAudioClipInChunks(clip);
      });
    }
    var audios = document.querySelectorAll('audio');
    for (var i = 0; i < audios.length; i++) {
      var el = audios[i];
      var blobUrl = el.currentSrc || el.src || '';
      if (!blobUrl || blobUrl.indexOf('blob:') !== 0) continue;
      if (liveAudioBroadcastedBlobs[blobUrl]) continue;
      liveAudioBroadcastedBlobs[blobUrl] = true;

      (function (audioEl, url, idx) {
        fetch(url)
          .then(function (r) { return r.blob(); })
          .then(function (blob) {
            if (!blob || blob.size < 1200 || blob.size > 1500000) return;
            var reader = new FileReader();
            reader.onloadend = function () {
              var res = String(reader.result || '');
              var b64 = res.indexOf(',') !== -1 ? res.split(',')[1] : '';
              if (!b64) return;
              var label = '';
              var aid = String(audioEl.id || '');
              if (/p1/i.test(aid)) label = 'Speaking Part 1';
              else if (/p2/i.test(aid)) label = 'Speaking Part 2';
              else if (/p3/i.test(aid)) label = 'Speaking Part 3';
              else label = 'Bản ghi âm #' + (idx + 1);
              var clip = {
                audioId: 'aud_' + sessionState.sessionId + '_' + simpleHash(url),
                label: label,
                topic: cleanText(detectCurrentContent() || SITE_NAME, 120),
                mime: blob.type || 'audio/webm',
                recordedAt: Date.now(),
                base64: b64
              };
              liveRecentAudioClips.push(clip);
              if (liveRecentAudioClips.length > 2) liveRecentAudioClips = liveRecentAudioClips.slice(-2);
              if (liveTeacherWatching) {
                sendLiveAudioClipInChunks(clip);
              }
            };
            reader.readAsDataURL(blob);
          })
          .catch(function () {});
      })(el, blobUrl, i);
    }
  }

  var liveSdkCallbacks = [];

  function loadSupabaseSdk(cb) {
    if (window.supabase && typeof window.supabase.createClient === 'function') {
      cb(true);
      return;
    }
    liveSdkCallbacks.push(cb);
    if (liveSdkLoading) return;
    liveSdkLoading = true;
    var idx = 0;

    function finishAll(ok) {
      liveSdkLoading = false;
      var cbs = liveSdkCallbacks.slice();
      liveSdkCallbacks = [];
      for (var i = 0; i < cbs.length; i++) {
        try { cbs[i](ok); } catch (_) {}
      }
    }

    function tryNext() {
      if (window.supabase && typeof window.supabase.createClient === 'function') {
        finishAll(true);
        return;
      }
      if (idx >= SUPABASE_CDN_URLS.length) {
        finishAll(false);
        return;
      }
      var s = document.createElement('script');
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        try { s.remove(); } catch (_) {}
        tryNext();
      }, 6500);
      s.src = SUPABASE_CDN_URLS[idx++];
      s.async = true;
      s.onload = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (window.supabase && typeof window.supabase.createClient === 'function') {
          finishAll(true);
        } else {
          tryNext();
        }
      };
      s.onerror = function () {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { s.remove(); } catch (_) {}
        tryNext();
      };
      (document.head || document.documentElement).appendChild(s);
    }
    tryNext();
  }

  function isIgnoredWorkInput(el) {
    if (!el || el.nodeType !== 1) return true;
    if (el.closest && el.closest('#vsm-teacher-modal, #vsm-live-drawer, #vsm-live-stage-bar, #vsm-stage-coach-bar, #vsm-live-stage-canvas, #vsm-hl-popover, #vsm-student-correction-box, #vsm-student-highlight-box, #access-gateway, #cheat-warning-modal, #login-modal, #auth-modal, #welcome-modal, .lock-screen-overlay, .login-overlay, #vstep-level-lock-overlay')) {
      return true;
    }
    var id = String(el.id || '').toLowerCase();
    var nm = String(el.name || '').toLowerCase();
    var cls = String(el.className || '').toLowerCase();
    var type = String(el.type || '').toLowerCase();
    if (type === 'password' || type === 'email' || type === 'search' || type === 'hidden' || type === 'checkbox' || type === 'file' || type === 'number' || type === 'date') return true;
    if (/teacher-feedback|comment-input|teacher-comment|backup|import|export|json|login|gateway|student-name|student-class|studentname|studentclass|class-pw|password|email|search|filter|unlock/.test(id + ' ' + nm + ' ' + cls)) {
      return true;
    }
    if (/login|auth|search|vocab-search/.test(cls)) return true;
    return false;
  }

  function getLiveFieldLabel(el, idx) {
    var id = String(el.id || '');
    var nm = String(el.name || '');
    var combo = id + ' ' + nm;
    if (/task1|letter/i.test(combo)) return 'TASK 1 (THƯ)';
    if (/task2|essay/i.test(combo)) return 'BÀI VIẾT LUẬN (TASK 2)';
    if (/trans-input/i.test(combo)) return 'LUYỆN DỊCH CÂU #' + (id.replace(/\D+/g, '') || (idx + 1));
    if (/recitation/i.test(combo)) return 'LUYỆN VIẾT THEO DÀN Ý';
    if (/dt-sent|dict/i.test(combo)) return 'NGHE CHÉP CHÍNH TẢ';
    if (/sentence|sent/i.test(combo)) return 'LUYỆN VIẾT CÂU';

    if (id) {
      try {
        var lbl = document.querySelector('label[for="' + id.replace(/"/g, '\\"') + '"]');
        if (lbl && cleanText(lbl.textContent, 50)) return cleanText(lbl.textContent, 50);
      } catch (_) {}
    }
    var aria = el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('data-label'));
    if (aria && cleanText(aria, 50)) return cleanText(aria, 50);
    var ph = el.getAttribute && el.getAttribute('placeholder');
    if (ph && ph.length >= 3 && ph.length <= 48 && !/nhập|type here|write here/i.test(ph)) {
      return cleanText(ph, 48);
    }
    return idx === 0 ? 'Bài viết đang làm' : ('Ô bài làm ' + (idx + 1));
  }

  function collectLiveWorkSnapshot() {
    var fields = [];
    var totalWords = 0;
    var activeEl = document.activeElement;
    var focusedPreview = '';
    var fallbackPreview = '';

    // 1. Textareas (Writing Task 1/2, Essays, Letters, Sentence Writing, Dictation sentences)
    var textareas = document.querySelectorAll('textarea');
    for (var i = 0; i < textareas.length; i++) {
      var ta = textareas[i];
      if (isIgnoredWorkInput(ta)) continue;
      var raw = String(ta.value || '');
      var trimmed = raw.trim();
      var visible = isVisible(ta);
      var focused = (activeEl === ta);
      if (!visible && !trimmed) continue;
      if (!trimmed && !focused) continue;
      // Bỏ qua chuỗi JSON backup
      if (trimmed.charAt(0) === '{' && trimmed.charAt(trimmed.length - 1) === '}') continue;

      var wc = countWords(trimmed);
      totalWords += wc;
      var safeText = raw.length > 10000 ? (raw.slice(0, 10000) + '\n... [đã rút gọn hiển thị live]') : raw;
      fields.push({
        id: ta.id || ('ta_' + i),
        label: getLiveFieldLabel(ta, fields.length),
        text: safeText,
        words: wc,
        focused: focused
      });

      var tail = trimmed.length > 150 ? ('…' + trimmed.slice(-150)) : trimmed;
      if (focused && tail) focusedPreview = tail;
      else if (!fallbackPreview && tail) fallbackPreview = tail;
    }

    // 2. Contenteditable editors (nếu có)
    var editables = document.querySelectorAll('[contenteditable="true"]');
    for (var e = 0; e < editables.length; e++) {
      var ed = editables[e];
      if (isIgnoredWorkInput(ed) || !isVisible(ed)) continue;
      var edRaw = String(ed.innerText || ed.textContent || '');
      var edTrim = edRaw.trim();
      var edFocused = (activeEl === ed);
      if (!edTrim && !edFocused) continue;
      var edWc = countWords(edTrim);
      totalWords += edWc;
      fields.push({
        id: ed.id || ('ed_' + e),
        label: getLiveFieldLabel(ed, fields.length),
        text: edRaw.slice(0, 10000),
        words: edWc,
        focused: edFocused
      });
      var edTail = edTrim.length > 150 ? ('…' + edTrim.slice(-150)) : edTrim;
      if (edFocused && edTail) focusedPreview = edTail;
      else if (!fallbackPreview && edTail) fallbackPreview = edTail;
    }

    // 3. Dictation / Sentence / Vocab / Blank text inputs (bắt chi tiết từng câu hỏi kèm đề bài & trạng thái đúng/sai)
    var workInputs = document.querySelectorAll('input[type="text"], input:not([type])');
    var inputItems = [];
    var filledBlanks = [];
    var totalVisibleBlanks = 0;
    var blankFocused = false;
    function extractQuestionPrompt(el, fallbackNum) {
      try {
        if (typeof window.VstepGetLiveAnswerKey === 'function' && el && el.id) {
          var ak = window.VstepGetLiveAnswerKey(el.id);
          if (ak && ak.prompt) return cleanText(ak.prompt, 160);
        }
      } catch (_) {}
      var card = el.closest && el.closest('.quiz-item, .trans-card, .trans-card-clean, .translation-card, .exercise-card, .question-card, .sentence-card, .practice-item, .answer-input-section');
      if (card) {
        var pEl = card.querySelector('.trans-vi-prompt, .trans-prompt-text, p, .question-text, .prompt-text, .vi-text, .trans-vi, .sentence-prompt, h3, h4');
        if (pEl) {
          var pt = cleanText(pEl.innerText || pEl.textContent, 160);
          if (pt && pt.length >= 2) return pt;
        }
      }
      var globalVi = document.querySelector('#vietnamesePrompt, #viSentenceText, #exercisePromptVi, .vietnamese-sentence, .vi-prompt-text');
      if (globalVi && isVisible(globalVi)) {
        var gvt = cleanText(globalVi.innerText || globalVi.textContent, 160);
        if (gvt && gvt.length >= 2) return gvt;
      }
      return 'Câu ' + fallbackNum;
    }
    function extractQuestionStatus(el) {
      var card = el.closest && el.closest('.quiz-item, .trans-card, .trans-card-clean, .translation-card, .exercise-card, .question-card, .sentence-card, .answer-input-section');
      if (!card) return '';
      var exp = card.querySelector('[id*="exp"], [id*="eval-result"], [id*="ans-box"], [id*="answer-"], [id*="feedback"], .feedback, .result-msg');
      if (exp && isVisible(exp)) {
        var et = cleanText(exp.innerText || exp.textContent, 140);
        if (/✅|chính xác|xuất sắc|đúng rồi|100%|correct/i.test(et) && !/chưa chính xác/i.test(et)) return 'correct';
        if (/❌|chưa chính xác|sai|incorrect/i.test(et)) return 'wrong';
        if (/⚠️|gần đúng|thiếu dấu/i.test(et)) return 'near';
      }
      return '';
    }

    // Cũng đưa các textarea luyện dịch từng câu (#trans-input-..., #userTranslationInput, #recitationInput) vào inputItems để hiện inline dưới từng câu
    for (var ti = 0; ti < textareas.length; ti++) {
      var tta = textareas[ti];
      if (isIgnoredWorkInput(tta) || !isVisible(tta)) continue;
      if (!/trans-input|userTranslationInput|recitationInput|sent/i.test(tta.id || '')) continue;
      var ttv = String(tta.value || '');
      var ttFocused = (activeEl === tta);
      if (ttv.trim() || ttFocused) {
        var akMeta = null;
        try {
          if (typeof window.VstepGetLiveAnswerKey === 'function' && tta.id) akMeta = window.VstepGetLiveAnswerKey(tta.id);
        } catch (_) {}
        inputItems.push({
          id: tta.id || ('ta_' + ti),
          key: (akMeta && akMeta.key) || '',
          prompt: extractQuestionPrompt(tta, ti + 1),
          value: ttv.slice(0, 600),
          focused: ttFocused,
          status: extractQuestionStatus(tta)
        });
      }
    }

    for (var b = 0; b < workInputs.length; b++) {
      var inp = workInputs[b];
      if (isIgnoredWorkInput(inp) || !isVisible(inp)) continue;
      totalVisibleBlanks++;
      var bvRaw = String(inp.value || '');
      var bv = bvRaw.trim();
      var inpFocused = (activeEl === inp);
      if (inpFocused) blankFocused = true;
      var qPrompt = extractQuestionPrompt(inp, totalVisibleBlanks);
      if (bv || inpFocused) {
        if (inputItems.length < 40) {
          inputItems.push({
            id: inp.id || ('inp_' + totalVisibleBlanks),
            prompt: qPrompt,
            value: bvRaw.slice(0, 500),
            focused: inpFocused,
            status: extractQuestionStatus(inp)
          });
        }
      }
      if (bv) {
        filledBlanks.push('Câu ' + totalVisibleBlanks + (qPrompt !== ('Câu ' + totalVisibleBlanks) ? (' (' + qPrompt.slice(0, 65) + ')') : '') + ':\n  → ' + bv);
        totalWords += countWords(bv);
      }
    }
    if (filledBlanks.length > 0 || (blankFocused && totalVisibleBlanks > 0)) {
      var blankText = filledBlanks.slice(0, 40).join('\n');
      fields.push({
        id: 'live_blanks',
        label: 'Bài tập gõ câu / dịch (' + filledBlanks.length + '/' + totalVisibleBlanks + ' câu)',
        text: blankText,
        words: countWords(blankText),
        focused: blankFocused
      });
      if (!focusedPreview && blankText) {
        fallbackPreview = blankText.slice(-150);
      }
    }

    // 4. Quiz / Reading / Listening radio & option answers
    var allRadios = document.querySelectorAll('input[type="radio"]');
    var groupSeen = {};
    var totalQuestions = 0;
    var answeredCount = 0;
    var answers = [];
    for (var r = 0; r < allRadios.length; r++) {
      var rad = allRadios[r];
      if (isIgnoredWorkInput(rad)) continue;
      var gName = rad.name || ('q_' + r);
      if (!groupSeen[gName]) {
        groupSeen[gName] = true;
        totalQuestions++;
      }
      if (rad.checked) {
        answeredCount++;
        if (answers.length < 45) {
          var shortName = gName.replace(/^(question[-_]?|q[-_]?)/i, 'Q');
          answers.push(shortName + ': ' + cleanText(rad.value, 24));
        }
      }
    }

    // Nếu không dùng radio mà dùng nút chọn đáp án tùy chỉnh
    if (totalQuestions === 0) {
      var selectedOpts = document.querySelectorAll('.option-btn.selected, .choice-btn.selected, .answer-option.selected, .quiz-option.selected, [data-option-selected="true"]');
      if (selectedOpts.length > 0) {
        answeredCount = selectedOpts.length;
        for (var so = 0; so < Math.min(selectedOpts.length, 30); so++) {
          answers.push('#' + (so + 1) + ': ' + cleanText(selectedOpts[so].textContent, 30));
        }
      }
    }

    // 5. Speaking recording status (MediaRecorder observer + DOM fallback)
    var audios = document.querySelectorAll('audio');
    var recordedAudioCount = 0;
    for (var a = 0; a < audios.length; a++) {
      var src = audios[a].currentSrc || audios[a].src || '';
      if (src.indexOf('blob:') === 0) recordedAudioCount++;
    }
    var speakingStatus = '';
    if (liveActiveRecorders > 0) {
      speakingStatus = 'recording';
    } else {
      var recActiveEl = document.querySelector('.recording, .is-recording, [data-recording="true"], .rec-indicator.active, .recording-dot');
      if (recActiveEl && isVisible(recActiveEl)) {
        speakingStatus = 'recording';
        if (!liveRecordingStartedAt) liveRecordingStartedAt = Date.now();
      } else {
        var btns = document.querySelectorAll('button');
        for (var bt = 0; bt < btns.length; bt++) {
          if (!isVisible(btns[bt])) continue;
          var btxt = stripTones(btns[bt].textContent || '');
          if (/dung ghi am|dang ghi am|stop recording|recording\.\.\./.test(btxt)) {
            speakingStatus = 'recording';
            if (!liveRecordingStartedAt) liveRecordingStartedAt = Date.now();
            break;
          }
        }
      }
    }
    if (speakingStatus !== 'recording') {
      liveRecordingStartedAt = 0;
    }
    if (!speakingStatus && recordedAudioCount > 0) {
      speakingStatus = 'recorded';
    }

    return {
      fields: fields,
      inputItems: inputItems,
      totalWords: totalWords,
      preview: focusedPreview || fallbackPreview || '',
      answeredCount: answeredCount,
      totalQuestions: totalQuestions,
      answers: answers,
      speakingStatus: speakingStatus,
      recordingStartedAt: liveRecordingStartedAt,
      recordedAudioCount: recordedAudioCount
    };
  }

  function detectCurrentTopicTitle() {
    var sels = [
      '#workspace-topic-title', '#topic-title', '#lesson-title', '#current-topic-title',
      '#practice-title', '#test-title', '#exam-title'
    ];
    for (var i = 0; i < sels.length; i++) {
      var el = document.querySelector(sels[i]);
      if (el && isVisible(el)) {
        var txt = cleanText(el.innerText || el.textContent, 100);
        if (txt && !isGenericLabel(txt)) return txt;
      }
    }
    try {
      var decodedPath = decodeURIComponent(location.pathname || '');
      var mTest = decodedPath.match(/test\s*0*(\d+)/i);
      if (mTest) return 'Test ' + String(mTest[1]).padStart(2, '0');
    } catch (_) {}
    return '';
  }

  function buildLivePresencePayload(snapshot) {
    var snap = snapshot || collectLiveWorkSnapshot();
    var now = Date.now();
    var currentContent = detectCurrentContent() ||
      sessionState.customContent ||
      (sessionState.contentHistory.length ? sessionState.contentHistory[sessionState.contentHistory.length - 1] : SITE_NAME);

    return {
      role: 'student',
      sessionId: sessionState.sessionId,
      studentName: sessionState.studentName,
      classCode: sessionState.classCode || 'Chưa rõ',
      siteId: SITE_ID,
      siteName: SITE_NAME,
      siteUrl: location.href,
      skill: inferSiteSkill(),
      topicTitle: cleanText(detectCurrentTopicTitle(), 100),
      content: cleanText(currentContent, 140),
      result: cleanText(sessionState.result || detectCurrentResult() || '', 160),
      startTime: sessionState.startTime || '',
      durationSec: Math.max(0, Math.round(sessionState.durationSec || 0)),
      device: getDeviceLabel(),
      tabVisible: document.visibilityState === 'visible',
      tabSwitchCount: liveTabSwitchCount,
      lastAwayAt: liveLastAwayAt,
      isTyping: (now - liveLastTypingAt) < 3500,
      lastTypingAt: liveLastTypingAt,
      totalWords: snap.totalWords,
      answeredCount: snap.answeredCount,
      totalQuestions: snap.totalQuestions,
      speakingStatus: snap.speakingStatus,
      recordingStartedAt: snap.recordingStartedAt || 0,
      recordedAudioCount: snap.recordedAudioCount,
      currentStep: cleanText(detectCurrentLiveStep(), 90),
      mediaPlaying: isAnyMediaActive(),
      pausedByTeacher: !!livePausedByTeacher,
      lastActivityAt: lastUserActivityAt,
      lastAction: liveRecentActions.length ? liveRecentActions[0].text : '',
      preview: cleanText(snap.preview, 160),
      updatedAt: now
    };
  }

  function syncLivePresence(force) {
    if (!liveConnected || !liveChannel || !sessionState || isMarkedTeacherSession()) return;
    try {
      var snap = collectLiveWorkSnapshot();
      var payload = buildLivePresencePayload(snap);
      // Chỉ re-track Presence khi trạng thái tổng thể đổi (tránh spam leave+join liên tục khi đang gõ)
      var coarseSig = [
        payload.content, payload.tabVisible ? '1' : '0', payload.speakingStatus
      ].join('|');

      var now = Date.now();
      var minGap = liveTeacherWatching ? 45000 : 25000;
      if (!force) {
        if (coarseSig === liveLastPresenceSig && (now - liveLastPresenceAt) < minGap) {
          return;
        }
        if (coarseSig !== liveLastPresenceSig && (now - liveLastPresenceAt) < 8000) {
          return;
        }
      }
      liveLastPresenceSig = coarseSig;
      liveLastPresenceAt = now;
      liveChannel.track(payload);
    } catch (_) {}
  }

  function broadcastLiveWorkSnapshot(force) {
    if (!liveConnected || !liveChannel || !sessionState || isMarkedTeacherSession()) return;
    if (!force && !liveTeacherWatching) return;
    try {
      var snap = collectLiveWorkSnapshot();
      var meta = buildLivePresencePayload(snap);
      var fullPayload = {
        sessionId: meta.sessionId,
        studentName: meta.studentName,
        classCode: meta.classCode,
        siteId: meta.siteId,
        siteName: meta.siteName,
        siteUrl: meta.siteUrl,
        skill: meta.skill,
        topicTitle: meta.topicTitle || '',
        content: meta.content,
        result: meta.result,
        durationSec: meta.durationSec,
        device: meta.device,
        tabVisible: meta.tabVisible,
        tabSwitchCount: meta.tabSwitchCount,
        lastAwayAt: meta.lastAwayAt,
        isTyping: meta.isTyping,
        lastTypingAt: meta.lastTypingAt,
        totalWords: snap.totalWords,
        fields: snap.fields,
        inputItems: snap.inputItems || [],
        answeredCount: snap.answeredCount,
        totalQuestions: snap.totalQuestions,
        answers: snap.answers,
        speakingStatus: snap.speakingStatus,
        recordingStartedAt: snap.recordingStartedAt || 0,
        recordedAudioCount: snap.recordedAudioCount,
        currentStep: meta.currentStep,
        mediaPlaying: meta.mediaPlaying,
        pausedByTeacher: !!livePausedByTeacher,
        lastActivityAt: meta.lastActivityAt,
        lastAction: meta.lastAction,
        recentActions: liveRecentActions.slice(0, 6),
        updatedAt: Date.now()
      };

      var sig = simpleHash(JSON.stringify({
        c: fullPayload.content,
        cs: fullPayload.currentStep,
        la: fullPayload.lastAction,
        mp: fullPayload.mediaPlaying,
        r: fullPayload.result,
        tv: fullPayload.tabVisible,
        ts: fullPayload.tabSwitchCount,
        it: fullPayload.isTyping,
        f: fullPayload.fields,
        ii: fullPayload.inputItems,
        a: fullPayload.answers,
        sp: fullPayload.speakingStatus,
        ra: fullPayload.recordedAudioCount
      }));

      if (!force && sig === liveLastWorkSig) return;
      liveLastWorkSig = sig;
      liveLastBroadcastAt = Date.now();

      liveChannel.send({
        type: 'broadcast',
        event: 'live_work_update',
        payload: fullPayload
      });
    } catch (_) {}
  }

  function scheduleLiveWorkBroadcast(immediate) {
    if (!liveConnected || !sessionState || isMarkedTeacherSession()) return;
    if (!liveTeacherWatching) return;
    var elapsed = Date.now() - liveLastBroadcastAt;
    if (immediate || elapsed >= 550) {
      if (liveBroadcastTimer) {
        clearTimeout(liveBroadcastTimer);
        liveBroadcastTimer = null;
      }
      broadcastLiveWorkSnapshot(false);
    } else if (!liveBroadcastTimer) {
      liveBroadcastTimer = setTimeout(function () {
        liveBroadcastTimer = null;
        broadcastLiveWorkSnapshot(false);
      }, Math.max(120, 550 - elapsed));
    }
  }

  function onLiveWorkInputEvent(e) {
    if (!sessionState || isMarkedTeacherSession()) return;
    var target = e && e.target;
    if (!target || isIgnoredWorkInput(target)) return;
    var tag = String(target.tagName || '').toUpperCase();
    var isWorkField = (tag === 'TEXTAREA' || target.isContentEditable || tag === 'INPUT');
    if (!isWorkField) return;

    liveLastTypingAt = Date.now();
    if (liveStudentHighlights.length && document.getElementById('vsm-student-highlight-box')) {
      renderStudentHighlightOverlay(true);
    }
    if ((liveLastTypingAt - liveLastTypeActionAt) > 12000) {
      liveLastTypeActionAt = liveLastTypingAt;
      pushLiveAction('✍️ Đang gõ vào: ' + getLiveFieldLabel(target, 0));
    }
    if (liveTeacherWatching) {
      scheduleLiveWorkBroadcast(false);
    }
    if (liveTypingStopTimer) clearTimeout(liveTypingStopTimer);
    liveTypingStopTimer = setTimeout(function () {
      liveTypingStopTimer = null;
      if (liveTeacherWatching) {
        broadcastLiveWorkSnapshot(false);
      } else {
        syncLivePresence(false);
      }
    }, 3600);
  }

  function onLiveWorkChangeEvent(e) {
    if (!sessionState || isMarkedTeacherSession()) return;
    var target = e && e.target;
    if (!target || isIgnoredWorkInput(target)) return;
    if (liveTeacherWatching) {
      scheduleLiveWorkBroadcast(true);
    } else {
      syncLivePresence(false);
    }
  }

  function onLiveWorkClickEvent() {
    if (!sessionState || isMarkedTeacherSession()) return;
    if (liveTeacherWatching) {
      scheduleLiveWorkBroadcast(false);
    }
  }

  function refreshTeacherWatchingState() {
    if (!liveChannel) {
      liveTeacherWatching = false;
      return;
    }
    try {
      var st = liveChannel.presenceState() || {};
      var watching = false;
      var keys = Object.keys(st);
      for (var i = 0; i < keys.length; i++) {
        var metas = st[keys[i]] || [];
        for (var j = 0; j < metas.length; j++) {
          if (metas[j] && metas[j].role === 'teacher_watching') {
            watching = true;
            break;
          }
        }
        if (watching) break;
      }
      var wasWatching = liveTeacherWatching;
      liveTeacherWatching = watching;
      if (watching && !wasWatching) {
        // Giáo viên vừa mở tab LIVE -> gửi ngay bản đầy đủ bài đang làm
        broadcastLiveWorkSnapshot(true);
      }
    } catch (_) {}
  }

  // ==========================================================================
  // 9A. TƯƠNG TÁC 2 CHIỀU TỪ GIÁO VIÊN -> HỌC VIÊN (NHẮC NHỞ, TẠM DỪNG, SỬA XANH DƯƠNG)
  // ==========================================================================
  var livePausedByTeacher = false;
  var liveHandledActionIds = {};
  var liveStudentUndoMap = {}; // fieldId -> previous text before teacher edit
  var liveStudentHighlights = [];
  var liveStudentHighlightFieldId = '';
  var liveStudentHighlightSnapshot = '';

  function buildHighlightedTextHtml(rawText, highlights, isTeacherInteractive) {
    var text = String(rawText == null ? '' : rawText);
    if (!text) return '';
    if (!Array.isArray(highlights) || !highlights.length) return escHtml(text);

    var ranges = [];
    for (var i = 0; i < highlights.length; i++) {
      var h = highlights[i];
      if (!h || !h.quote) continue;
      var q = String(h.quote);
      var matches = [];
      var pos = text.indexOf(q, 0);
      while (pos !== -1 && matches.length < 60) {
        matches.push(pos);
        pos = text.indexOf(q, pos + 1);
      }
      if (!matches.length) continue;
      var occ = typeof h.occurrence === 'number' && h.occurrence >= 0 ? h.occurrence : 0;
      var start = occ < matches.length ? matches[occ] : matches[0];
      ranges.push({ start: start, end: start + q.length, h: h });
    }
    if (!ranges.length) return escHtml(text);

    ranges.sort(function (a, b) {
      if (a.start !== b.start) return a.start - b.start;
      return (b.end - b.start) - (a.end - a.start);
    });

    var clean = [];
    var lastEnd = 0;
    for (var r = 0; r < ranges.length; r++) {
      if (ranges[r].start >= lastEnd) {
        clean.push(ranges[r]);
        lastEnd = ranges[r].end;
      }
    }

    var colorSet = { yellow: 1, red: 1, green: 1, blue: 1 };
    var out = [];
    var cursor = 0;
    for (var c = 0; c < clean.length; c++) {
      var item = clean[c];
      if (item.start > cursor) out.push(escHtml(text.slice(cursor, item.start)));
      var col = colorSet[item.h.color] ? item.h.color : 'yellow';
      var noteHtml = item.h.note ? ('<span class="vsm-hl-note">' + escHtml(item.h.note) + '</span>') : '';
      var delHtml = isTeacherInteractive
        ? ('<button type="button" class="vsm-hl-del" data-hl-del="' + escHtml(item.h.id) + '" title="Xóa highlight này">×</button>')
        : '';
      out.push(
        '<mark class="vsm-hl vsm-hl-' + col + '" data-hl-id="' + escHtml(item.h.id) + '">' +
          escHtml(text.slice(item.start, item.end)) +
          noteHtml +
          delHtml +
        '</mark>'
      );
      cursor = item.end;
    }
    if (cursor < text.length) out.push(escHtml(text.slice(cursor)));
    return out.join('');
  }

  function buildTeacherBlueDiffHtml(origText, newText) {
    var oldStr = String(origText == null ? '' : origText).replace(/\r\n/g, '\n');
    var newStr = String(newText == null ? '' : newText).replace(/\r\n/g, '\n');
    if (oldStr === newStr) return escHtml(newStr);
    if (!oldStr.trim()) {
      return newStr.split('\n').map(function (ln) {
        return ln ? ('<span class="vsm-blue-line">' + escHtml(ln) + '</span>') : '<br>';
      }).join('');
    }

    function diffWordsInline(aLine, bLine) {
      var a = aLine.split(/(\s+)/);
      var b = bLine.split(/(\s+)/);
      if (a.length * b.length > 9000) {
        return '<span class="vsm-blue-line">' + escHtml(bLine) + '</span>';
      }
      var m = a.length, n = b.length;
      var dp = new Array(m + 1);
      for (var i = 0; i <= m; i++) {
        dp[i] = new Int32Array(n + 1);
      }
      for (var i2 = m - 1; i2 >= 0; i2--) {
        for (var j2 = n - 1; j2 >= 0; j2--) {
          if (a[i2] === b[j2]) dp[i2][j2] = 1 + dp[i2 + 1][j2 + 1];
          else dp[i2][j2] = dp[i2 + 1][j2] >= dp[i2][j2 + 1] ? dp[i2 + 1][j2] : dp[i2][j2 + 1];
        }
      }
      var out = [];
      var ii = 0, jj = 0;
      var insBuf = '';
      var delBuf = '';
      function flushDel() {
        if (delBuf.trim()) out.push('<del class="vsm-del-span">' + escHtml(delBuf) + '</del>');
        else if (delBuf) out.push(escHtml(delBuf));
        delBuf = '';
      }
      function flushIns() {
        if (insBuf.trim()) out.push('<span class="vsm-blue-span">' + escHtml(insBuf) + '</span>');
        else if (insBuf) out.push(escHtml(insBuf));
        insBuf = '';
      }
      while (ii < m && jj < n) {
        if (a[ii] === b[jj]) {
          flushDel(); flushIns();
          out.push(escHtml(a[ii]));
          ii++; jj++;
        } else if (dp[ii + 1][jj] >= dp[ii][jj + 1]) {
          flushIns();
          delBuf += a[ii++];
        } else {
          flushDel();
          insBuf += b[jj++];
        }
      }
      while (ii < m) { flushIns(); delBuf += a[ii++]; }
      while (jj < n) { flushDel(); insBuf += b[jj++]; }
      flushDel(); flushIns();
      return out.join('');
    }

    var oldLines = oldStr.split('\n');
    var newLines = newStr.split('\n');
    var oldSet = {};
    for (var oi = 0; oi < oldLines.length; oi++) oldSet[oldLines[oi].trim()] = true;

    var parts = [];
    for (var ni = 0; ni < newLines.length; ni++) {
      var nl = newLines[ni];
      var ol = ni < oldLines.length ? oldLines[ni] : '';
      if (nl === ol) {
        parts.push(escHtml(nl));
      } else if (!ol || (!oldSet[nl.trim()] && ni >= oldLines.length)) {
        parts.push(nl.trim() ? ('<span class="vsm-blue-line">' + escHtml(nl) + '</span>') : '');
      } else {
        // Nếu dòng mới hoàn toàn khác (ví dụ cô chèn dòng chú thích ở giữa)
        var commonPrefix = 0;
        var oWords = ol.trim().split(/\s+/);
        var nWords = nl.trim().split(/\s+/);
        var oMap = {};
        for (var ow = 0; ow < oWords.length; ow++) oMap[oWords[ow].toLowerCase()] = true;
        for (var nw = 0; nw < nWords.length; nw++) {
          if (oMap[nWords[nw].toLowerCase()]) commonPrefix++;
        }
        var overlap = nWords.length ? (commonPrefix / nWords.length) : 0;
        if (overlap < 0.25 && nl.trim()) {
          parts.push('<span class="vsm-blue-line">' + escHtml(nl) + '</span>');
        } else {
          parts.push(diffWordsInline(ol, nl));
        }
      }
    }
    return parts.join('\n');
  }

  function injectStudentCoachStyles() {
    if (document.getElementById('vsm-student-coach-styles')) return;
    var st = document.createElement('style');
    st.id = 'vsm-student-coach-styles';
    st.textContent = [
      '.vsm-blue-line{display:block;color:#1d4ed8!important;background:#eff6ff;border-left:3.5px solid #2563eb;padding:3px 10px;margin:4px 0;border-radius:0 8px 8px 0;font-weight:700;}',
      '.vsm-blue-span{color:#1d4ed8!important;background:#dbeafe;padding:0 4px;border-radius:4px;font-weight:700;}',
      '.vsm-del-span{color:#94a3b8;text-decoration:line-through;font-size:0.94em;margin-right:2px;}',
      '.vsm-hl{padding:1px 4px;border-radius:5px;box-decoration-break:clone;-webkit-box-decoration-break:clone;position:relative;color:#0f172a;}',
      '.vsm-hl-yellow{background:#fef08a;border-bottom:2px solid #eab308;}',
      '.vsm-hl-red{background:#fecdd3;border-bottom:2px solid #f43f5e;color:#881337;}',
      '.vsm-hl-green{background:#bbf7d0;border-bottom:2px solid #10b981;color:#064e3b;}',
      '.vsm-hl-blue{background:#bfdbfe;border-bottom:2px solid #3b82f6;color:#1e3a8a;}',
      '.vsm-hl-note{display:inline-block;margin-left:5px;padding:1px 6px;border-radius:999px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:11px;font-weight:800;background:rgba(15,23,42,0.86);color:#ffffff;vertical-align:middle;user-select:none;}',
      '.vsm-hl-del{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;margin-left:4px;border:none;border-radius:999px;background:rgba(15,23,42,0.22);color:#0f172a;font-size:11px;font-weight:900;cursor:pointer;vertical-align:middle;line-height:1;padding:0;user-select:none;}',
      '.vsm-hl-del:hover{background:#e11d48;color:#ffffff;}',
      '.vsm-hl-toolbar{padding:7px 14px;background:#ffffff;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:12px;}',
      '.vsm-hl-swatch{border:1.5px solid #cbd5e1;background:#ffffff;color:#334155;border-radius:999px;padding:3px 10px;font-size:11.8px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:5px;transition:all .14s ease;}',
      '.vsm-hl-swatch:hover{transform:translateY(-1px);box-shadow:0 2px 6px rgba(15,23,42,0.1);}',
      '.vsm-hl-swatch.active{box-shadow:0 0 0 2.5px #4f46e5;border-color:#4f46e5;}',
      '.vsm-hl-swatch.sw-yellow{background:#fef9c3;border-color:#eab308;color:#854d0e;}',
      '.vsm-hl-swatch.sw-red{background:#ffe4e6;border-color:#f43f5e;color:#9f1239;}',
      '.vsm-hl-swatch.sw-green{background:#dcfce7;border-color:#10b981;color:#065f46;}',
      '.vsm-hl-swatch.sw-blue{background:#dbeafe;border-color:#3b82f6;color:#1e40af;}',
      '.vsm-sc-paper.hl-brush-on{cursor:text;box-shadow:inset 0 3px 0 #eab308;}',
      '.vsm-sc-paper.hl-brush-red{box-shadow:inset 0 3px 0 #f43f5e;}',
      '.vsm-sc-paper.hl-brush-green{box-shadow:inset 0 3px 0 #10b981;}',
      '.vsm-sc-paper.hl-brush-blue{box-shadow:inset 0 3px 0 #3b82f6;}',
      '#vsm-hl-popover{position:fixed;z-index:2147483620;display:none;flex-direction:column;gap:7px;padding:9px 11px;border-radius:12px;background:#0f172a;color:#ffffff;box-shadow:0 14px 36px rgba(15,23,42,0.38);border:1px solid rgba(255,255,255,0.18);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;min-width:250px;max-width:330px;}',
      '#vsm-hl-popover.open{display:flex;}',
      '.vsm-hl-pop-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.vsm-hl-pop-btn{border:none;border-radius:8px;padding:5px 9px;font-size:12px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:4px;}',
      '.vsm-hl-pop-note{width:100%;height:30px;padding:0 9px;border-radius:7px;border:1px solid rgba(255,255,255,0.22);background:rgba(255,255,255,0.12);color:#ffffff;font-size:12px;outline:none;box-sizing:border-box;}',
      '.vsm-hl-pop-note::placeholder{color:rgba(255,255,255,0.62);}',
      '#vsm-student-toast-stack{position:fixed;top:16px;right:16px;z-index:2147483580;display:flex;flex-direction:column;gap:10px;max-width:370px;width:calc(100vw - 32px);pointer-events:none;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;}',
      '.vsm-st-toast{pointer-events:auto;background:#ffffff;border-radius:14px;padding:12px 14px;box-shadow:0 14px 36px rgba(15,23,42,0.22);border:2px solid #3b82f6;color:#0f172a;display:flex;flex-direction:column;gap:5px;animation:vsmToastIn .24s ease;}',
      '.vsm-st-toast.praise{border-color:#10b981;background:linear-gradient(135deg,#ecfdf5,#ffffff);}',
      '.vsm-st-toast.warn{border-color:#f59e0b;background:linear-gradient(135deg,#fffbeb,#ffffff);}',
      '.vsm-st-toast.tip{border-color:#2563eb;background:linear-gradient(135deg,#eff6ff,#ffffff);}',
      '.vsm-st-toast-head{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;font-weight:800;color:#1d4ed8;}',
      '.vsm-st-toast.praise .vsm-st-toast-head{color:#047857;}',
      '.vsm-st-toast.warn .vsm-st-toast-head{color:#b45309;}',
      '.vsm-st-toast-msg{font-size:13.8px;font-weight:700;line-height:1.48;color:#0f172a;}',
      '.vsm-st-toast-close{border:none;background:rgba(15,23,42,0.08);color:#334155;border-radius:6px;width:22px;height:22px;font-size:12px;font-weight:800;cursor:pointer;line-height:1;}',
      '@keyframes vsmToastIn{from{opacity:0;transform:translateY(-10px) scale(0.97);}to{opacity:1;transform:none;}}',
      '#vsm-student-pause-banner{margin-bottom:10px;padding:12px 15px;border-radius:12px;background:linear-gradient(135deg,#1e3a8a,#2563eb);color:#ffffff;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;box-shadow:0 8px 22px rgba(37,99,235,0.28);}',
      '.vsm-student-paused-ta{background:#f1f5f9!important;border-color:#3b82f6!important;box-shadow:0 0 0 3px rgba(59,130,246,0.2)!important;cursor:not-allowed!important;opacity:0.92;}',
      '#vsm-student-correction-box{margin-bottom:12px;border-radius:13px;border:2px solid #2563eb;background:#ffffff;overflow:hidden;box-shadow:0 10px 28px rgba(37,99,235,0.16);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;}',
      '.vsm-scb-head{padding:10px 14px;background:linear-gradient(135deg,#1d4ed8,#2563eb);color:#ffffff;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:13px;font-weight:800;}',
      '.vsm-scb-body{padding:13px 16px;background:#fffefb;color:#0f172a;font-family:Georgia,"Times New Roman",serif;font-size:15px;line-height:1.72;white-space:pre-wrap;word-break:break-word;max-height:280px;overflow-y:auto;border-bottom:1px solid #e2e8f0;}',
      '.vsm-scb-foot{padding:9px 14px;background:#f8fafc;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:12px;color:#475569;}',
      '.vsm-scb-btn{border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;border-radius:8px;padding:6px 12px;font-size:12.5px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:5px;}',
      '.vsm-scb-btn.primary{background:#2563eb;color:#ffffff;border-color:#2563eb;}',
      '.vsm-scb-btn.primary:hover{background:#1d4ed8;}',
      '.vsm-scb-btn.undo{background:#fef3c7;color:#92400e;border-color:#fcd34d;}',
      '.vsm-hl{padding:1px 4px;border-radius:5px;box-decoration-break:clone;-webkit-box-decoration-break:clone;color:#0f172a;}',
      '.vsm-hl-yellow{background:#fef08a;border-bottom:2px solid #eab308;}',
      '.vsm-hl-red{background:#fecdd3;border-bottom:2px solid #f43f5e;color:#881337;}',
      '.vsm-hl-green{background:#bbf7d0;border-bottom:2px solid #10b981;color:#064e3b;}',
      '.vsm-hl-blue{background:#bfdbfe;border-bottom:2px solid #3b82f6;color:#1e3a8a;}',
      '.vsm-hl-note{display:inline-block;margin-left:5px;padding:1px 6px;border-radius:999px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:11px;font-weight:800;background:rgba(15,23,42,0.86);color:#ffffff;vertical-align:middle;}',
      '#vsm-student-highlight-box{margin-bottom:12px;border-radius:13px;border:2px solid #eab308;background:#ffffff;overflow:hidden;box-shadow:0 10px 26px rgba(234,179,8,0.16);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;}',
      '.vsm-shb-head{padding:9px 14px;background:linear-gradient(135deg,#fef08a,#fde047);color:#713f12;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:13px;font-weight:800;}',
      '.vsm-shb-body{padding:13px 16px;background:#fffefb;color:#0f172a;font-family:Georgia,"Times New Roman",serif;font-size:15px;line-height:1.76;white-space:pre-wrap;word-break:break-word;max-height:290px;overflow-y:auto;border-bottom:1px solid #e2e8f0;}',
      '.vsm-shb-foot{padding:8px 14px;background:#f8fafc;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;font-size:11.8px;color:#475569;}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  }

  function playSoftCoachChime() {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      var ctx = new Ctx();
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.3);
      setTimeout(function () { try { ctx.close(); } catch (_) {} }, 400);
    } catch (_) {}
  }

  function showStudentCoachToast(title, message, tone) {
    injectStudentCoachStyles();
    if (!document.body) return;
    var stack = document.getElementById('vsm-student-toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'vsm-student-toast-stack';
      document.body.appendChild(stack);
    }
    var card = document.createElement('div');
    card.className = 'vsm-st-toast ' + (tone || 'tip');
    card.innerHTML =
      '<div class="vsm-st-toast-head">' +
        '<span>' + escHtml(title || '👩‍🏫 Cô Nguyệt nhắn bạn') + '</span>' +
        '<button type="button" class="vsm-st-toast-close" aria-label="Đóng">✕</button>' +
      '</div>' +
      '<div class="vsm-st-toast-msg">' + escHtml(message) + '</div>';
    var closeBtn = card.querySelector('.vsm-st-toast-close');
    if (closeBtn) closeBtn.addEventListener('click', function () { card.remove(); });
    stack.insertBefore(card, stack.firstChild);
    while (stack.children.length > 4) stack.removeChild(stack.lastChild);
    playSoftCoachChime();
    setTimeout(function () {
      if (card && card.parentNode) card.remove();
    }, 22000);
  }

  function findStudentWritingTarget(fieldId) {
    if (fieldId) {
      var byId = document.getElementById(fieldId);
      if (byId && !isIgnoredWorkInput(byId) && isVisible(byId)) return byId;
    }
    var main = findMainWritingEditor();
    if (main) return main;
    var tas = document.querySelectorAll('textarea');
    for (var i = 0; i < tas.length; i++) {
      if (!isIgnoredWorkInput(tas[i]) && isVisible(tas[i])) return tas[i];
    }
    return null;
  }

  function applyStudentWritingPause(paused, reason, fieldId) {
    injectStudentCoachStyles();
    livePausedByTeacher = !!paused;
    var tas = [];
    var target = findStudentWritingTarget(fieldId);
    if (target) tas.push(target);
    var allTas = document.querySelectorAll('#essay-textarea, #letter-textarea, #textarea-task1, #textarea-task2, #writing-textarea, #fullPracticeInput, #recitationInput');
    for (var i = 0; i < allTas.length; i++) {
      if (tas.indexOf(allTas[i]) === -1) tas.push(allTas[i]);
    }
    for (var j = 0; j < tas.length; j++) {
      tas[j].readOnly = !!paused;
      tas[j].classList.toggle('vsm-student-paused-ta', !!paused);
    }
    var existing = document.getElementById('vsm-student-pause-banner');
    if (paused) {
      var anchor = target || tas[0];
      if (anchor && anchor.parentElement) {
        if (!existing) {
          existing = document.createElement('div');
          existing.id = 'vsm-student-pause-banner';
          anchor.parentElement.insertBefore(existing, anchor);
        }
        existing.innerHTML =
          '<div style="display:flex;align-items:center;gap:9px;font-size:13.5px;font-weight:800;">' +
            '<span style="font-size:18px;">⏸️</span>' +
            '<span>' + escHtml(reason || 'Cô Nguyệt đang tạm dừng ô viết để sửa bài — hãy nhìn màn hình cô nhé!') + '</span>' +
          '</div>' +
          '<span style="font-size:11.5px;background:rgba(255,255,255,0.2);padding:3px 9px;border-radius:999px;font-weight:700;">Chờ cô mở lại…</span>';
      }
      playSoftCoachChime();
    } else {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      showStudentCoachToast('▶️ Đã mở lại ô viết', 'Cô Nguyệt đã cho phép gõ tiếp — bạn tiếp tục hoàn thành bài nhé!', 'praise');
      if (target) { try { target.focus(); } catch (_) {} }
    }
    syncLivePresence(true);
    broadcastLiveWorkSnapshot(true);
  }

  function applyTeacherEditToStudentTextarea(ta, newText) {
    if (!ta) return;
    var key = ta.id || '_main';
    liveStudentUndoMap[key] = String(ta.value || '');
    ta.value = String(newText == null ? '' : newText);
    try {
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (_) {}
    broadcastLiveWorkSnapshot(true);
  }

  function showStudentTeacherCorrectionBox(payload) {
    injectStudentCoachStyles();
    var ta = findStudentWritingTarget(payload.fieldId);
    if (!ta || !ta.parentElement) {
      showStudentCoachToast('👩‍🏫 Cô Nguyệt vừa gửi bản sửa bài', payload.newText ? payload.newText.slice(0, 180) : '', 'tip');
      return;
    }
    var isDirect = payload.mode === 'direct';
    var baseBefore = String(ta.value || payload.originalText || '');
    if (isDirect) {
      applyTeacherEditToStudentTextarea(ta, payload.newText);
    }

    var box = document.getElementById('vsm-student-correction-box');
    if (box && box.parentNode) box.parentNode.removeChild(box);
    box = document.createElement('div');
    box.id = 'vsm-student-correction-box';

    var diffHtml = buildTeacherBlueDiffHtml(payload.originalText != null ? payload.originalText : baseBefore, payload.newText || '');
    box.innerHTML =
      '<div class="vsm-scb-head">' +
        '<span>👩‍🏫 ' + (isDirect ? 'Cô Nguyệt vừa sửa trực tiếp bài của bạn (chữ màu xanh dương)' : 'Cô Nguyệt gửi gợi ý sửa bài (chữ màu xanh dương)') + '</span>' +
        '<button type="button" class="vsm-st-toast-close" style="background:rgba(255,255,255,0.22);color:#fff;" data-scb="close">✕</button>' +
      '</div>' +
      '<div class="vsm-scb-body">' + diffHtml + '</div>' +
      '<div class="vsm-scb-foot">' +
        '<span>💡 Chữ <strong style="color:#1d4ed8;">màu xanh dương</strong> là phần cô Nguyệt vừa viết/sửa cho bạn.</span>' +
        '<div style="display:flex;gap:7px;flex-wrap:wrap;">' +
          (!isDirect ? '<button type="button" class="vsm-scb-btn primary" data-scb="apply">✅ Áp dụng bản cô sửa vào bài</button>' : '') +
          '<button type="button" class="vsm-scb-btn undo" data-scb="undo" style="' + (isDirect ? '' : 'display:none;') + '">↩️ Hoàn tác bản cũ</button>' +
          '<button type="button" class="vsm-scb-btn" data-scb="close">Đã hiểu, đóng</button>' +
        '</div>' +
      '</div>';

    var insertBeforeEl = document.getElementById('vsm-student-pause-banner') || ta;
    ta.parentElement.insertBefore(box, insertBeforeEl);
    playSoftCoachChime();

    box.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-scb]') : null;
      if (!btn) return;
      var act = btn.getAttribute('data-scb');
      if (act === 'close') {
        box.remove();
      } else if (act === 'apply') {
        applyTeacherEditToStudentTextarea(ta, payload.newText);
        btn.textContent = '✅ Đã áp dụng vào bài!';
        btn.disabled = true;
        var undoBtn = box.querySelector('[data-scb="undo"]');
        if (undoBtn) undoBtn.style.display = 'inline-flex';
      } else if (act === 'undo') {
        var key = ta.id || '_main';
        if (Object.prototype.hasOwnProperty.call(liveStudentUndoMap, key)) {
          ta.value = liveStudentUndoMap[key];
          try {
            ta.dispatchEvent(new Event('input', { bubbles: true }));
            ta.dispatchEvent(new Event('change', { bubbles: true }));
          } catch (_) {}
          broadcastLiveWorkSnapshot(true);
          showStudentCoachToast('↩️ Đã hoàn tác', 'Bài viết đã khôi phục về phiên bản trước khi cô sửa.', 'tip');
          box.remove();
        }
      }
    });
  }

  function renderStudentHighlightOverlay(silent) {
    injectStudentCoachStyles();
    var existing = document.getElementById('vsm-student-highlight-box');
    if (!Array.isArray(liveStudentHighlights) || !liveStudentHighlights.length) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      return;
    }
    var ta = findStudentWritingTarget(liveStudentHighlightFieldId);
    if (!ta || !ta.parentElement) return;
    var textNow = (ta.value && ta.value.trim()) ? ta.value : (liveStudentHighlightSnapshot || '');
    var htmlBody = buildHighlightedTextHtml(textNow, liveStudentHighlights, false);

    if (!existing || existing.parentElement !== ta.parentElement) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      existing = document.createElement('div');
      existing.id = 'vsm-student-highlight-box';
      var anchor = document.getElementById('vsm-student-correction-box') || document.getElementById('vsm-student-pause-banner') || ta;
      ta.parentElement.insertBefore(existing, anchor);
      existing.addEventListener('click', function (ev) {
        var b = ev.target && ev.target.closest ? ev.target.closest('[data-shb]') : null;
        if (!b) return;
        var a = b.getAttribute('data-shb');
        if (a === 'close') {
          existing.remove();
        } else if (a === 'toggle') {
          var bd = existing.querySelector('.vsm-shb-body');
          if (bd) {
            var hid = bd.style.display === 'none';
            bd.style.display = hid ? 'block' : 'none';
            b.textContent = hid ? 'Thu gọn' : 'Mở rộng';
          }
        }
      });
    }

    var bodyEl = existing.querySelector('.vsm-shb-body');
    var cntEl = existing.querySelector('#vsm-shb-cnt');
    if (!bodyEl) {
      existing.innerHTML =
        '<div class="vsm-shb-head">' +
          '<span>🖍️ Cô Nguyệt vừa highlight trên bài của bạn (<span id="vsm-shb-cnt">' + liveStudentHighlights.length + '</span> đánh dấu)</span>' +
          '<div style="display:flex;gap:6px;">' +
            '<button type="button" class="vsm-scb-btn" style="padding:3px 9px;font-size:11.5px;" data-shb="toggle">Thu gọn</button>' +
            '<button type="button" class="vsm-scb-btn" style="padding:3px 8px;font-size:11.5px;" data-shb="close">✕ Đóng</button>' +
          '</div>' +
        '</div>' +
        '<div class="vsm-shb-body">' + htmlBody + '</div>' +
        '<div class="vsm-shb-foot">' +
          '<span><mark class="vsm-hl vsm-hl-yellow">Chú ý</mark> · <mark class="vsm-hl vsm-hl-red">Lỗi sai</mark> · <mark class="vsm-hl vsm-hl-green">Câu hay</mark> · <mark class="vsm-hl vsm-hl-blue">Gợi ý</mark></span>' +
          '<span>Bạn cứ sửa tiếp vào ô viết bài bên dưới nhé!</span>' +
        '</div>';
    } else {
      bodyEl.innerHTML = htmlBody;
      if (cntEl) cntEl.textContent = String(liveStudentHighlights.length);
    }
    if (!silent) playSoftCoachChime();
  }

  function handleTeacherIntervention(msg) {
    if (!sessionState || isMarkedTeacherSession()) return;
    var p = (msg && msg.payload) || null;
    if (!p || !p.kind) return;
    if (p.actionId && liveHandledActionIds[p.actionId]) return;
    if (p.targetSessionId === '*') {
      if (p.targetSiteId && String(p.targetSiteId).toLowerCase() !== String(SITE_ID || '').toLowerCase()) return;
    } else if (p.targetSessionId !== sessionState.sessionId) {
      return;
    }
    if (p.actionId) liveHandledActionIds[p.actionId] = true;

    if (p.kind === 'nudge') {
      var title = p.targetSessionId === '*' ? '📢 Cô Nguyệt nhắn cả lớp' : '👩‍🏫 Cô Nguyệt nhắn riêng bạn';
      showStudentCoachToast(title, p.message || '', p.tone || 'tip');
      pushLiveAction('💬 Nhận nhắc từ cô: "' + cleanText(p.message, 50) + '"');
    } else if (p.kind === 'pause') {
      applyStudentWritingPause(true, p.reason, p.fieldId);
      pushLiveAction('⏸️ Cô Nguyệt tạm dừng ô viết');
    } else if (p.kind === 'resume') {
      applyStudentWritingPause(false, '', p.fieldId);
      pushLiveAction('▶️ Cô Nguyệt mở lại ô viết');
    } else if (p.kind === 'edit') {
      showStudentTeacherCorrectionBox(p);
      pushLiveAction(p.mode === 'direct' ? '✏️ Cô Nguyệt vừa sửa trực tiếp bài' : '💡 Cô Nguyệt gửi gợi ý sửa bài');
    } else if (p.kind === 'highlights') {
      liveStudentHighlights = Array.isArray(p.highlights) ? p.highlights : [];
      liveStudentHighlightFieldId = p.fieldId || '';
      liveStudentHighlightSnapshot = p.snapshotText || '';
      renderStudentHighlightOverlay(false);
      if (liveStudentHighlights.length) {
        pushLiveAction('🖍️ Cô Nguyệt vừa highlight trên bài (' + liveStudentHighlights.length + ' vị trí)');
      } else {
        showStudentCoachToast('🧹 Đã xóa highlight', 'Cô Nguyệt đã gỡ các đánh dấu highlight trên bài của bạn.', 'tip');
      }
    }
  }

  function ensureLiveRealtimeStarted() {
    if (liveInitStarted || !sessionState || isMarkedTeacherSession()) return;
    if (!sessionState.studentName || isTeacherAccount(sessionState.studentName, sessionState.classCode)) return;
    if (!SUPABASE_URL || !SUPABASE_KEY) return;

    liveInitStarted = true;
    loadSupabaseSdk(function (ok) {
      if (!ok || !sessionState || isMarkedTeacherSession()) {
        liveInitStarted = false;
        return;
      }
      try {
        liveClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
          realtime: { params: { eventsPerSecond: 10 } }
        });

        liveChannel = liveClient.channel(LIVE_CHANNEL_NAME, {
          config: {
            presence: { key: sessionState.sessionId },
            broadcast: { self: false }
          }
        });

        liveChannel
          .on('presence', { event: 'sync' }, function () {
            refreshTeacherWatchingState();
          })
          .on('presence', { event: 'join' }, function () {
            refreshTeacherWatchingState();
          })
          .on('presence', { event: 'leave' }, function () {
            refreshTeacherWatchingState();
          })
          .on('broadcast', { event: 'live_request_snapshot' }, function (msg) {
            var p = (msg && msg.payload) || {};
            if (!p.targetSessionId || p.targetSessionId === '*' || p.targetSessionId === sessionState.sessionId) {
              liveTeacherWatching = true;
              syncLivePresence(true);
              broadcastLiveWorkSnapshot(true);
              scanAndBroadcastLiveAudios(true);
            }
          })
          .on('broadcast', { event: 'live_teacher_action' }, handleTeacherIntervention)
          .subscribe(function (status) {
            if (status === 'SUBSCRIBED') {
              liveConnected = true;
              syncLivePresence(true);
              refreshTeacherWatchingState();
            } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              liveConnected = false;
              // Tự động kết nối lại sau 5 giây nếu mạng chập chờn / rớt WebSocket
              setTimeout(function () {
                if (!liveConnected && sessionState && !isMarkedTeacherSession()) {
                  teardownLiveRealtime();
                  liveInitStarted = false;
                  ensureLiveRealtimeStarted();
                }
              }, 5000);
            }
          });
      } catch (_) {
        liveInitStarted = false;
      }
    });
  }

  window.addEventListener('online', function () {
    if (sessionState && !isMarkedTeacherSession()) {
      if (!liveConnected) {
        teardownLiveRealtime();
        liveInitStarted = false;
        ensureLiveRealtimeStarted();
      } else {
        syncLivePresence(true);
        if (liveTeacherWatching) broadcastLiveWorkSnapshot(true);
      }
    }
  });

  function teardownLiveRealtime() {
    try {
      if (liveChannel) {
        liveChannel.untrack();
        if (liveClient) liveClient.removeChannel(liveChannel);
      }
    } catch (_) {}
    liveConnected = false;
    liveChannel = null;
  }

  // ==========================================================================
  // 9B. CHẾ ĐỘ MODE LIVE NGAY TRÊN TỪNG TRANG WEB (CHỈ DÀNH CHO GIÁO VIÊN)
  // ==========================================================================
  var tcSiteLive = {
    started: false,
    status: 'idle',
    watching: false,
    liveActive: false,
    drawerOpen: false,
    drawerExpanded: false,
    inlineEnabled: true,
    showAnswers: true,
    stageEnabled: true,
    stageMode: 'mirror', // mirror | grid | own
    stageTopicOnly: true,
    stageAnon: false,
    stageSelectedSid: '',
    stageFontSize: 16,
    stageMountedTa: null,
    stageEditingSid: '',
    stageEditOrigText: '',
    stageEditFieldId: '',
    stageEditDraft: '',
    stageTeacherDiffs: {}, // sid -> { origText, newText, at }
    stageHighlights: {},   // sid -> [{ id, quote, occurrence, color, note, createdAt }]
    stageHlBrush: '',      // '' | 'yellow' | 'red' | 'green' | 'blue'
    stagePointerDown: false,
    pendingHlSelection: null,
    stageAllPaused: false,
    anonMap: {},
    anonSeq: 0,
    drawerClass: 'ALL',
    drawerSearch: '',
    client: null,
    channel: null,
    key: 'tc_site_' + SITE_ID.slice(0, 10) + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5),
    students: {},
    audioBuffers: {}, // audioId -> { chunks:[], total, mime, label, topic, sessionId, received }
    audios: {},       // sessionId -> [{ audioId, label, topic, url, recordedAt }]
    tickTimer: null,
    presenceSyncTimer: null,
    lastJoinPingAt: 0
  };
  var LIVE_LEAVE_GRACE_MS = 10000;

  function getTeacherSiteLiveCount() {
    var count = 0;
    Object.keys(tcSiteLive.students).forEach(function (sid) {
      var st = tcSiteLive.students[sid];
      if (st && String(st.siteId || '').toLowerCase() === String(SITE_ID || '').toLowerCase()) count++;
    });
    return count;
  }

  function isTeacherLiveViewingAny() {
    var modal = document.getElementById('vsm-teacher-modal');
    var modalLiveOpen = !!(modal && modal.classList.contains('open') && tmState.activeTab === 'live');
    return !!(tcSiteLive.liveActive || tcSiteLive.drawerOpen || modalLiveOpen);
  }

  function updateTeacherSiteLiveBadges() {
    var thisSiteCount = getTeacherSiteLiveCount();
    var allCount = Object.keys(tcSiteLive.students).length;

    var toggleBtn = document.getElementById('vsm-live-toggle-btn');
    var toggleLbl = document.getElementById('vsm-live-toggle-label');
    if (toggleBtn) toggleBtn.classList.toggle('is-on', tcSiteLive.liveActive);
    if (toggleLbl) toggleLbl.textContent = tcSiteLive.liveActive ? 'Mode LIVE: ĐANG BẬT' : 'Mode LIVE: TẮT';

    var miniOnline = document.getElementById('vsm-mini-online-txt');
    if (miniOnline) miniOnline.textContent = thisSiteCount + ' online';

    var fabBadge = document.getElementById('vsm-fab-live-badge');
    if (fabBadge) {
      if (thisSiteCount > 0) {
        fabBadge.style.display = 'inline-flex';
        fabBadge.textContent = '● ' + thisSiteCount + ' online';
      } else {
        fabBadge.style.display = 'none';
      }
    }

    var tabCnt = document.getElementById('vsm-live-tab-count');
    if (tabCnt) {
      var showCnt = tmState.liveShowAllSites ? allCount : thisSiteCount;
      if (showCnt > 0) {
        tabCnt.style.display = 'inline-block';
        tabCnt.textContent = String(showCnt);
      } else {
        tabCnt.style.display = 'none';
      }
    }

    var cSite = document.getElementById('vsm-ld-cnt-site');
    var cAll = document.getElementById('vsm-ld-cnt-all');
    if (cSite) cSite.textContent = String(thisSiteCount);
    if (cAll) cAll.textContent = String(allCount);
  }

  function clearInlineQuestionLiveBoxes() {
    var boxes = document.querySelectorAll('.vsm-inline-live-box');
    for (var i = 0; i < boxes.length; i++) {
      if (boxes[i].parentNode) boxes[i].parentNode.removeChild(boxes[i]);
    }
  }

  function normLiveAns(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[.,!?;:'"()]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function getLiveAnswerKeyForInput(inp, card) {
    try {
      if (typeof window.VstepGetLiveAnswerKey === 'function' && inp && inp.id) {
        var k = window.VstepGetLiveAnswerKey(inp.id);
        if (k && Array.isArray(k.answers) && k.answers.length) return k;
      }
    } catch (_) {}
    // Fallback chung: nếu card có khung đáp án mẫu sẵn trong DOM (vd: PHÒNG VIẾT LUẬN Bước 2 / Luyện viết câu)
    if (card) {
      var ansEl = card.querySelector('.trans-answer-text, .sample-answer, .model-answer, .answer-key, .trans-sample, [data-answer]');
      if (ansEl) {
        var raw = ansEl.getAttribute('data-answer') || cleanText(ansEl.textContent, 500);
        if (raw) return { answers: [raw], prompt: '' };
      }
    }
    return null;
  }

  function syncInlineQuestionLiveBoxes() {
    if (!tcSiteLive.liveActive || !tcSiteLive.inlineEnabled) {
      clearInlineQuestionLiveBoxes();
      return;
    }

    // Tìm tất cả ô gõ bài tập dạng câu hỏi đang hiển thị trên màn hình của cô
    var candidates = [];
    var seenCards = [];
    var inputs = document.querySelectorAll('input[type="text"], input:not([type]), textarea');
    for (var i = 0; i < inputs.length; i++) {
      var el = inputs[i];
      if (isIgnoredWorkInput(el) || !isVisible(el)) continue;
      var card = el.closest && el.closest('.quiz-item, .trans-card, .trans-card-clean, .translation-card, .exercise-card, .question-card, .sentence-card, .practice-item, .answer-input-section');
      // Bỏ qua khung essay/letter lớn 1 ô duy nhất (đã xem ở bảng bên rồi); chỉ gắn inline cho bài tập câu hỏi / luyện dịch câu
      if (!card) continue;
      if (seenCards.indexOf(card) !== -1) continue;
      seenCards.push(card);
      var akPeek = null;
      try {
        if (typeof window.VstepGetLiveAnswerKey === 'function' && el.id) akPeek = window.VstepGetLiveAnswerKey(el.id);
      } catch (_) {}
      var promptEl = card.querySelector('.trans-vi-prompt, .trans-prompt-text, p, .question-text, .prompt-text, .vi-text, .trans-vi, .sentence-prompt, h3, h4');
      var promptTxt = (akPeek && akPeek.prompt) ? cleanText(akPeek.prompt, 160) : (promptEl ? cleanText(promptEl.innerText || promptEl.textContent, 160) : '');
      candidates.push({ el: el, card: card, id: el.id || '', key: (akPeek && akPeek.key) || '', prompt: promptTxt });
    }

    if (!candidates.length) {
      clearInlineQuestionLiveBoxes();
      return;
    }

    // Lấy danh sách học viên online của trang hiện tại (lọc theo lớp nếu cô đang chọn lớp trong drawer)
    var thisSiteStudents = Object.keys(tcSiteLive.students).map(function (k) { return tcSiteLive.students[k]; }).filter(function (st) {
      if (!st) return false;
      if (!tmState.liveShowAllSites && String(st.siteId || '').toLowerCase() !== String(SITE_ID || '').toLowerCase()) return false;
      if (tcSiteLive.drawerClass && tcSiteLive.drawerClass !== 'ALL' && String(st.classCode || '').toUpperCase() !== String(tcSiteLive.drawerClass).toUpperCase()) return false;
      return true;
    });

    var now = Date.now();
    for (var c = 0; c < candidates.length; c++) {
      var item = candidates[c];
      var ansKey = tcSiteLive.showAnswers ? getLiveAnswerKeyForInput(item.el, item.card) : null;
      var normCardPrompt = normLiveAns(item.prompt);

      // Tìm tất cả học viên đang gõ / đã gõ đúng câu hỏi này (ưu tiên khớp key -> khớp prompt để tránh nhầm giữa 2 đề có cùng trans-input-0!)
      var matches = [];
      for (var s = 0; s < thisSiteStudents.length; s++) {
        var st = thisSiteStudents[s];
        var stItems = Array.isArray(st.inputItems) ? st.inputItems : [];
        var found = null;
        for (var j = 0; j < stItems.length; j++) {
          var si = stItems[j];
          if (!si) continue;
          if (item.key && si.key) {
            if (si.key === item.key) { found = si; break; }
            continue;
          }
          var normSiPrompt = normLiveAns(si.prompt);
          if (normCardPrompt && normSiPrompt) {
            if (normSiPrompt === normCardPrompt) { found = si; break; }
            continue;
          }
          if (item.id && si.id && si.id === item.id) {
            found = si;
            break;
          }
        }
        if (found) {
          var stTyping = ((st.lastTypingAt && (now - st.lastTypingAt) < 4200) || (st.isTyping && st.updatedAt && (now - st.updatedAt) < 4500)) && found.focused;
          var valTrim = String(found.value || '').trim();
          var autoStatus = found.status || '';
          if (!autoStatus && valTrim && ansKey && ansKey.answers && ansKey.answers.length) {
            var nv = normLiveAns(valTrim);
            var isExact = ansKey.answers.some(function (a) { return normLiveAns(a) === nv; });
            if (isExact) autoStatus = 'correct';
            else if (!stTyping && valTrim.length >= 2) autoStatus = 'wrong';
          }
          matches.push({
            studentName: st.studentName,
            classCode: st.classCode || 'Chưa rõ',
            value: String(found.value || ''),
            typing: stTyping,
            focused: !!found.focused,
            status: autoStatus
          });
        }
      }

      var ansHtml = '';
      if (ansKey && ansKey.answers && ansKey.answers.length) {
        var primary = ansKey.answers[0];
        var alts = ansKey.answers.slice(1, 4);
        ansHtml =
          '<div class="vsm-il-ans">' +
            '<span class="vsm-il-ans-tag">✅ ĐÁP ÁN ĐẦY ĐỦ</span>' +
            '<div class="vsm-il-ans-list">' +
              '<span>' + escHtml(primary) + '</span>' +
              (alts.length ? '<span class="vsm-il-ans-alt">Hoặc: ' + alts.map(escHtml).join('  •  ') + '</span>' : '') +
            '</div>' +
          '</div>';
      }

      var rowsHtml = '';
      if (matches.length) {
        rowsHtml = '<div class="vsm-il-rows">' + matches.map(function (m) {
          var rowCls = m.typing ? 'typing' : (m.status === 'correct' ? 'correct' : (m.status === 'wrong' ? 'wrong' : ''));
          var badge = m.typing
            ? '<span class="vsm-badge vsm-badge-good">✍️ đang gõ…</span>'
            : (m.status === 'correct'
              ? '<span class="vsm-badge vsm-badge-good">✅ Khớp đáp án</span>'
              : (m.status === 'wrong'
                ? '<span class="vsm-badge vsm-badge-none">⚠️ Chưa khớp</span>'
                : '<span class="vsm-badge" style="background:#eef2ff;color:#3730a3;">Đang làm</span>'));
          return '<div class="vsm-il-row ' + rowCls + '">' +
            '<span class="vsm-il-who"><span>' + (m.typing ? '🟢' : '●') + '</span>' + escHtml(m.studentName) + ' <span class="vsm-badge vsm-badge-cls">' + escHtml(m.classCode) + '</span></span>' +
            '<span class="vsm-il-val">' +
              (m.value ? escHtml(m.value) : '<em style="color:#94a3b8;font-weight:500;">(vừa đặt con trỏ vào ô này...)</em>') +
              (m.typing ? '<span class="vsm-live-caret"></span>' : '') +
            '</span>' +
            badge +
          '</div>';
        }).join('') + '</div>';
      } else {
        rowsHtml = '<div class="vsm-il-empty">👀 Chưa có học viên nào đánh máy câu này (' + thisSiteStudents.length + ' bạn đang online trên trang).</div>';
      }

      var boxHtml =
        ansHtml +
        '<div class="vsm-il-head">' +
          '<span>🔴 Học viên đang gõ câu này (' + matches.length + ')</span>' +
        '</div>' +
        rowsHtml;

      var existing = item.card.querySelector(':scope > .vsm-inline-live-box');
      if (!existing) {
        existing = document.createElement('div');
        existing.className = 'vsm-inline-live-box';
        item.card.appendChild(existing);
      }
      if (existing.getAttribute('data-sig') !== boxHtml) {
        existing.innerHTML = boxHtml;
        existing.setAttribute('data-sig', boxHtml);
      }
    }
  }

  function getVietnameseSortKey(name) {
    var clean = String(name || '').trim().replace(/\s+/g, ' ');
    if (!clean) return '';
    var parts = clean.split(' ');
    var given = parts[parts.length - 1] || '';
    return given + ' ' + clean;
  }

  function compareLiveStudentsStable(a, b) {
    if (tcSiteLive.stageAnon) {
      var la = getAnonLabel(a.sessionId);
      var lb = getAnonLabel(b.sessionId);
      var na = parseInt(la.replace(/\D+/g, ''), 10) || 0;
      var nb = parseInt(lb.replace(/\D+/g, ''), 10) || 0;
      if (na !== nb) return na - nb;
    }
    var ka = getVietnameseSortKey(a.studentName);
    var kb = getVietnameseSortKey(b.studentName);
    var cmp = ka.localeCompare(kb, 'vi', { sensitivity: 'base' });
    if (cmp !== 0) return cmp;
    return String(a.sessionId || '').localeCompare(String(b.sessionId || ''));
  }

  function getAnonLabel(sid) {
    if (!tcSiteLive.anonMap[sid]) {
      tcSiteLive.anonSeq++;
      tcSiteLive.anonMap[sid] = 'Học viên #' + tcSiteLive.anonSeq;
    }
    return tcSiteLive.anonMap[sid];
  }

  function findMainWritingEditor() {
    var prioritySelectors = [
      '#essay-textarea', '#letter-textarea', '#textarea-task1', '#textarea-task2',
      '#writing-textarea', '#fullPracticeInput', '#recitationInput',
      'textarea.writing-textarea', 'textarea.writing-editor'
    ];
    for (var i = 0; i < prioritySelectors.length; i++) {
      var list = document.querySelectorAll(prioritySelectors[i]);
      for (var j = 0; j < list.length; j++) {
        var ta = list[j];
        if (!ta || isIgnoredWorkInput(ta)) continue;
        if (ta.closest && ta.closest('.quiz-item, .trans-card, .trans-card-clean, .translation-card, .exercise-card, .question-card, .sentence-card')) continue;
        var vis = ta.classList.contains('vsm-stage-ta-hidden')
          ? (ta.parentElement && isVisible(ta.parentElement))
          : isVisible(ta);
        if (vis) return ta;
      }
    }
    return null;
  }

  function clearMainWritingLiveStage() {
    var bar = document.getElementById('vsm-live-stage-bar');
    if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
    var coachBar = document.getElementById('vsm-stage-coach-bar');
    if (coachBar && coachBar.parentNode) coachBar.parentNode.removeChild(coachBar);
    var canvas = document.getElementById('vsm-live-stage-canvas');
    if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    hideTeacherHighlightPopover();
    var hiddenTas = document.querySelectorAll('textarea.vsm-stage-ta-hidden');
    for (var i = 0; i < hiddenTas.length; i++) {
      hiddenTas[i].classList.remove('vsm-stage-ta-hidden');
    }
    tcSiteLive.stageMountedTa = null;
    tcSiteLive.stageEditingSid = '';
  }

  function hideTeacherHighlightPopover() {
    var pop = document.getElementById('vsm-hl-popover');
    if (pop) pop.classList.remove('open');
    tcSiteLive.pendingHlSelection = null;
  }

  function ensureTeacherHighlightPopover() {
    var pop = document.getElementById('vsm-hl-popover');
    if (pop) return pop;
    pop = document.createElement('div');
    pop.id = 'vsm-hl-popover';
    pop.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;font-size:11.5px;font-weight:800;color:#cbd5e1;">' +
        '<span>🖍️ Highlight đoạn vừa chọn</span>' +
        '<button type="button" data-hl-pop="close" style="border:none;background:rgba(255,255,255,0.14);color:#fff;border-radius:6px;width:20px;height:20px;cursor:pointer;font-size:11px;font-weight:800;">✕</button>' +
      '</div>' +
      '<input type="text" id="vsm-hl-pop-note-inp" class="vsm-hl-pop-note" placeholder="Ghi chú ngắn (tùy chọn, vd: sai thì, từ hay...)" />' +
      '<div class="vsm-hl-pop-row">' +
        '<button type="button" class="vsm-hl-pop-btn" data-hl-pop-color="yellow" style="background:#fef08a;color:#713f12;">🟡 Chú ý</button>' +
        '<button type="button" class="vsm-hl-pop-btn" data-hl-pop-color="red" style="background:#fecdd3;color:#881337;">🔴 Lỗi sai</button>' +
        '<button type="button" class="vsm-hl-pop-btn" data-hl-pop-color="green" style="background:#bbf7d0;color:#064e3b;">🟢 Câu hay</button>' +
        '<button type="button" class="vsm-hl-pop-btn" data-hl-pop-color="blue" style="background:#bfdbfe;color:#1e3a8a;">🔵 Gợi ý</button>' +
      '</div>';
    document.body.appendChild(pop);

    pop.addEventListener('click', function (ev) {
      var closeB = ev.target && ev.target.closest ? ev.target.closest('[data-hl-pop="close"]') : null;
      if (closeB) {
        hideTeacherHighlightPopover();
        try { window.getSelection().removeAllRanges(); } catch (_) {}
        syncMainWritingLiveStage();
        return;
      }
      var colB = ev.target && ev.target.closest ? ev.target.closest('[data-hl-pop-color]') : null;
      if (!colB || !tcSiteLive.pendingHlSelection) return;
      var color = colB.getAttribute('data-hl-pop-color') || 'yellow';
      var noteInp = document.getElementById('vsm-hl-pop-note-inp');
      var note = cleanText(noteInp ? noteInp.value : '', 80);
      var pend = tcSiteLive.pendingHlSelection;
      addTeacherHighlightForStudent(pend.sid, pend.quote, pend.occurrence, color, note, pend.fieldId, pend.fullText);
      hideTeacherHighlightPopover();
      try { window.getSelection().removeAllRanges(); } catch (_) {}
      syncMainWritingLiveStage();
    });
    return pop;
  }

  function pushStudentHighlightsRealtime(sid, fieldId, snapshotText) {
    var list = tcSiteLive.stageHighlights[sid] || [];
    sendTeacherIntervention({
      targetSessionId: sid,
      kind: 'highlights',
      fieldId: fieldId || '',
      snapshotText: snapshotText || '',
      highlights: list
    });
  }

  function addTeacherHighlightForStudent(sid, quote, occurrence, color, note, fieldId, fullText) {
    if (!sid || !quote || !quote.trim()) return;
    var list = tcSiteLive.stageHighlights[sid] || [];
    var hl = {
      id: 'hl_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5),
      quote: quote,
      occurrence: typeof occurrence === 'number' ? occurrence : 0,
      color: color || 'yellow',
      note: cleanText(note || '', 80),
      createdAt: Date.now()
    };
    list.push(hl);
    if (list.length > 40) list = list.slice(-40);
    tcSiteLive.stageHighlights[sid] = list;
    pushStudentHighlightsRealtime(sid, fieldId, fullText);
    var stRef = tcSiteLive.students[sid];
    flashCoachStatus('🖍️ Đã highlight trên bài của ' + (stRef ? stRef.studentName : 'học viên') + '!');
  }

  function computeCleanPaperOffset(paperEl, targetNode, targetOffset) {
    try {
      var walker = document.createTreeWalker(paperEl, NodeFilter.SHOW_TEXT, {
        acceptNode: function (node) {
          var p = node.parentElement;
          if (p && p.closest && p.closest('.vsm-hl-note, .vsm-hl-del, .vsm-live-caret')) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      });
      var total = 0;
      var cur;
      while ((cur = walker.nextNode())) {
        if (cur === targetNode) {
          return total + targetOffset;
        }
        total += (cur.nodeValue || '').length;
      }
      return total;
    } catch (_) {
      return 0;
    }
  }

  function getCleanSelectionQuote(paperEl, range) {
    try {
      var frag = range.cloneContents();
      frag.querySelectorAll('.vsm-hl-note, .vsm-hl-del, .vsm-live-caret').forEach(function (el) {
        if (el.parentNode) el.parentNode.removeChild(el);
      });
      return String(frag.textContent || '');
    } catch (_) {
      return String(range.toString() || '');
    }
  }

  function isTeacherSelectingInStage() {
    if (tcSiteLive.stagePointerDown) return true;
    var pop = document.getElementById('vsm-hl-popover');
    if (pop && pop.classList.contains('open')) return true;
    try {
      var sel = window.getSelection && window.getSelection();
      if (sel && !sel.isCollapsed && String(sel.toString() || '').trim().length > 0) {
        var paper = document.querySelector('#vsm-live-stage-canvas .vsm-sc-paper');
        if (paper && sel.anchorNode && paper.contains(sel.anchorNode)) return true;
      }
    } catch (_) {}
    return false;
  }

  function sendTeacherIntervention(payload) {
    if (!tcSiteLive.channel || tcSiteLive.status !== 'connected') return false;
    try {
      var full = Object.assign({
        actionId: 'ta_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
        targetSiteId: SITE_ID,
        teacherName: 'Cô Nguyệt',
        sentAt: Date.now()
      }, payload || {});
      tcSiteLive.channel.send({
        type: 'broadcast',
        event: 'live_teacher_action',
        payload: full
      });
      return true;
    } catch (_) {
      return false;
    }
  }

  function flashCoachStatus(text) {
    var el = document.getElementById('vsm-cb-status-txt');
    if (!el) return;
    el.textContent = text;
    clearTimeout(el.__t);
    el.__t = setTimeout(function () {
      if (el) el.textContent = '';
    }, 3200);
  }

  function doesStudentMatchTeacherTopic(st, teacherTopic) {
    if (!teacherTopic) return true;
    var nt = stripTones(teacherTopic);
    if (!nt || nt.length < 2) return true;
    var hay = stripTones([st.topicTitle || '', st.content || '', decodeURIComponent(st.siteUrl || '')].join(' '));
    if (hay.indexOf(nt) !== -1) return true;
    // Khớp Test XX (vd "test 07" <-> "test 7")
    var mT = nt.match(/test\s*0*(\d+)/);
    if (mT) {
      var num = String(parseInt(mT[1], 10));
      var re = new RegExp('test\\s*0*' + num + '(?:\\b|\\D)');
      if (re.test(hay)) return true;
    }
    return false;
  }

  function getStageFieldForEditor(st, ta) {
    var fields = Array.isArray(st.fields) ? st.fields : [];
    var taId = String((ta && ta.id) || '').toLowerCase();
    if (fields.length) {
      if (taId) {
        for (var i = 0; i < fields.length; i++) {
          if (String(fields[i].id || '').toLowerCase() === taId) return fields[i];
        }
        if (/task1|letter/.test(taId)) {
          for (var j = 0; j < fields.length; j++) {
            if (/task\s*0?1|letter|thư/i.test((fields[j].id || '') + ' ' + (fields[j].label || ''))) return fields[j];
          }
        }
        if (/task2|essay/.test(taId)) {
          for (var k = 0; k < fields.length; k++) {
            if (/task\s*0?2|essay|luận/i.test((fields[k].id || '') + ' ' + (fields[k].label || ''))) return fields[k];
          }
        }
      }
      for (var f = 0; f < fields.length; f++) {
        if (fields[f].focused) return fields[f];
      }
      var best = fields[0];
      for (var m = 1; m < fields.length; m++) {
        if ((fields[m].words || 0) > (best.words || 0)) best = fields[m];
      }
      return best;
    }
    return {
      id: taId || 'live',
      label: 'Bài viết',
      text: st.preview || '',
      words: st.totalWords || 0,
      focused: !!st.isTyping
    };
  }

  function syncMainWritingLiveStage() {
    if (!tcSiteLive.liveActive || !tcSiteLive.stageEnabled) {
      clearMainWritingLiveStage();
      return;
    }

    var ta = findMainWritingEditor();
    if (!ta || !ta.parentElement) {
      clearMainWritingLiveStage();
      return;
    }

    if (tcSiteLive.stageMountedTa && tcSiteLive.stageMountedTa !== ta) {
      clearMainWritingLiveStage();
    }
    tcSiteLive.stageMountedTa = ta;

    var bar = document.getElementById('vsm-live-stage-bar');
    if (!bar || bar.parentElement !== ta.parentElement) {
      if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
      bar = document.createElement('div');
      bar.id = 'vsm-live-stage-bar';
      ta.parentElement.insertBefore(bar, ta);
      bar.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('[data-stage-act]') : null;
        if (!btn) return;
        var act = btn.getAttribute('data-stage-act');
        if (act === 'select') {
          tcSiteLive.stageSelectedSid = btn.getAttribute('data-sid') || '';
          tcSiteLive.stageEditingSid = '';
          if (tcSiteLive.stageMode === 'own') tcSiteLive.stageMode = 'mirror';
          syncMainWritingLiveStage();
        } else if (act === 'mode') {
          tcSiteLive.stageMode = btn.getAttribute('data-val') || 'mirror';
          if (tcSiteLive.stageMode !== 'mirror') tcSiteLive.stageEditingSid = '';
          syncMainWritingLiveStage();
        } else if (act === 'anon') {
          tcSiteLive.stageAnon = !tcSiteLive.stageAnon;
          syncMainWritingLiveStage();
        } else if (act === 'topic') {
          tcSiteLive.stageTopicOnly = (btn.getAttribute('data-val') === '1');
          syncMainWritingLiveStage();
        } else if (act === 'drawer') {
          tcSiteLive.drawerOpen = !tcSiteLive.drawerOpen;
          var dr = document.getElementById('vsm-live-drawer');
          var mb = document.getElementById('vsm-inline-mini-bar');
          if (dr) dr.classList.toggle('open', tcSiteLive.drawerOpen);
          if (mb) mb.classList.toggle('open', !tcSiteLive.drawerOpen && tcSiteLive.liveActive);
          if (tcSiteLive.drawerOpen) renderTeacherSiteLiveDrawer();
          syncMainWritingLiveStage();
        } else if (act === 'ping') {
          requestTeacherSiteLiveSnapshot();
        } else if (act === 'off') {
          toggleTeacherSiteLiveDrawer(false);
        }
      });
    }

    var coachBar = document.getElementById('vsm-stage-coach-bar');
    if (!coachBar || coachBar.parentElement !== ta.parentElement) {
      if (coachBar && coachBar.parentNode) coachBar.parentNode.removeChild(coachBar);
      coachBar = document.createElement('div');
      coachBar.id = 'vsm-stage-coach-bar';
      coachBar.innerHTML =
        '<div class="vsm-cb-row">' +
          '<span style="font-size:11.5px;font-weight:800;color:#1d4ed8;">👩‍🏫 CAN THIỆP TRỰC TIẾP:</span>' +
          '<button type="button" class="vsm-cb-chip praise" data-coach-chip="👍 Rất tốt, tiếp tục phát huy nhé!" data-coach-tone="praise">👍 Rất tốt!</button>' +
          '<button type="button" class="vsm-cb-chip warn" data-coach-chip="⚠️ Chú ý kiểm tra lại ngữ pháp & chia thì nhé!" data-coach-tone="warn">⚠️ Xem ngữ pháp</button>' +
          '<button type="button" class="vsm-cb-chip" data-coach-chip="🔗 Nhớ dùng thêm từ nối (Moreover, However, Therefore...) cho mạch lạc nhé!" data-coach-tone="tip">🔗 Thêm từ nối</button>' +
          '<button type="button" class="vsm-cb-chip" data-coach-chip="📏 Phát triển thêm ý / ví dụ để đảm bảo đủ số từ yêu cầu nhé!" data-coach-tone="tip">📏 Viết thêm ý</button>' +
          '<button type="button" class="vsm-cb-chip" data-coach-chip="🎯 Đọc kỹ lại yêu cầu đề để tránh lạc đề nhé!" data-coach-tone="tip">🎯 Bám sát đề</button>' +
          '<span id="vsm-cb-status-txt" class="vsm-cb-status"></span>' +
        '</div>' +
        '<div class="vsm-cb-row">' +
          '<input type="text" id="vsm-cb-custom-input" class="vsm-cb-input" placeholder="Nhập lời nhắc / gợi ý gửi thẳng lên góc màn hình học viên..." />' +
          '<button type="button" class="vsm-cb-send" id="vsm-cb-send-one">💬 Gửi bạn này</button>' +
          '<button type="button" class="vsm-cb-send all" id="vsm-cb-send-all">📢 Gửi cả lớp</button>' +
          '<button type="button" class="vsm-sb-btn amber" id="vsm-cb-pause-all" title="Tạm dừng ô viết của tất cả học viên trên trang này">⏸️ Tạm dừng cả lớp</button>' +
        '</div>';
      ta.parentElement.insertBefore(coachBar, ta);

      var customInp = coachBar.querySelector('#vsm-cb-custom-input');
      var sendOneFn = function () {
        var msg = cleanText(customInp ? customInp.value : '', 240);
        if (!msg) { if (customInp) customInp.focus(); return; }
        var targetSid = tcSiteLive.stageSelectedSid;
        if (!targetSid) {
          flashCoachStatus('⚠️ Chưa chọn học viên');
          return;
        }
        if (sendTeacherIntervention({ targetSessionId: targetSid, kind: 'nudge', message: msg, tone: 'tip' })) {
          customInp.value = '';
          var stRef = tcSiteLive.students[targetSid];
          flashCoachStatus('✅ Đã gửi cho ' + (stRef ? stRef.studentName : 'học viên') + '!');
        }
      };
      coachBar.querySelector('#vsm-cb-send-one').addEventListener('click', sendOneFn);
      if (customInp) {
        customInp.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            sendOneFn();
          }
        });
      }
      coachBar.querySelector('#vsm-cb-send-all').addEventListener('click', function () {
        var msg = cleanText(customInp ? customInp.value : '', 240);
        if (!msg) { if (customInp) customInp.focus(); return; }
        if (sendTeacherIntervention({ targetSessionId: '*', kind: 'nudge', message: msg, tone: 'tip' })) {
          customInp.value = '';
          flashCoachStatus('✅ Đã gửi cho cả lớp trên trang này!');
        }
      });
      coachBar.querySelector('#vsm-cb-pause-all').addEventListener('click', function () {
        tcSiteLive.stageAllPaused = !tcSiteLive.stageAllPaused;
        var kind = tcSiteLive.stageAllPaused ? 'pause' : 'resume';
        sendTeacherIntervention({
          targetSessionId: '*',
          kind: kind,
          reason: 'Cô Nguyệt đang tạm dừng cả lớp để sửa bài — hãy nhìn màn hình cô nhé!'
        });
        var btnP = coachBar.querySelector('#vsm-cb-pause-all');
        if (btnP) {
          btnP.textContent = tcSiteLive.stageAllPaused ? '▶️ Cho cả lớp gõ tiếp' : '⏸️ Tạm dừng cả lớp';
          btnP.className = 'vsm-sb-btn ' + (tcSiteLive.stageAllPaused ? 'green' : 'amber');
        }
        flashCoachStatus(tcSiteLive.stageAllPaused ? '⏸️ Đã tạm dừng cả lớp!' : '▶️ Đã mở lại cho cả lớp!');
      });
      coachBar.addEventListener('click', function (ev) {
        var chip = ev.target && ev.target.closest ? ev.target.closest('[data-coach-chip]') : null;
        if (!chip) return;
        var msg = chip.getAttribute('data-coach-chip') || '';
        var tone = chip.getAttribute('data-coach-tone') || 'tip';
        var targetSid = (tcSiteLive.stageMode === 'mirror' && tcSiteLive.stageSelectedSid) ? tcSiteLive.stageSelectedSid : '*';
        if (sendTeacherIntervention({ targetSessionId: targetSid, kind: 'nudge', message: msg, tone: tone })) {
          var stRef = targetSid !== '*' ? tcSiteLive.students[targetSid] : null;
          flashCoachStatus('✅ Đã gửi ' + (stRef ? ('cho ' + stRef.studentName) : 'cho cả lớp') + '!');
        }
      });
    }

    var canvas = document.getElementById('vsm-live-stage-canvas');
    if (!canvas || canvas.parentElement !== ta.parentElement) {
      if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
      canvas = document.createElement('div');
      canvas.id = 'vsm-live-stage-canvas';
      ta.parentElement.insertBefore(canvas, ta);
      canvas.addEventListener('mousedown', function (ev) {
        if (ev.target && ev.target.closest && ev.target.closest('.vsm-sc-paper')) {
          tcSiteLive.stagePointerDown = true;
        }
      });
      window.addEventListener('mouseup', function () {
        if (tcSiteLive.stagePointerDown) {
          tcSiteLive.stagePointerDown = false;
        }
      });
      canvas.addEventListener('mouseup', function (ev) {
        var paper = ev.target && ev.target.closest ? ev.target.closest('.vsm-sc-paper') : null;
        if (!paper) return;
        if (ev.target && ev.target.closest && ev.target.closest('.vsm-hl-del')) return;
        setTimeout(function () {
          try {
            var sel = window.getSelection && window.getSelection();
            if (!sel || sel.isCollapsed || !sel.rangeCount) {
              hideTeacherHighlightPopover();
              return;
            }
            var range = sel.getRangeAt(0);
            if (!paper.contains(range.startContainer) || !paper.contains(range.endContainer)) return;
            var rawQuote = getCleanSelectionQuote(paper, range);
            var trimmed = rawQuote.trim();
            if (!trimmed || trimmed.length > 420) return;

            var sid = tcSiteLive.stageSelectedSid;
            var stObj = tcSiteLive.students[sid];
            if (!stObj) return;
            var curTa = findMainWritingEditor();
            var fld = getStageFieldForEditor(stObj, curTa);
            var fullText = (fld && fld.text) || '';
            if (!fullText) return;

            // Tính chính xác vị trí xuất hiện thứ mấy (occurrence) của đoạn chữ vừa bôi đen
            var startOffset = computeCleanPaperOffset(paper, range.startContainer, range.startOffset);
            var leadSpaces = rawQuote.length - rawQuote.replace(/^\s+/, '').length;
            var approxPos = Math.max(0, startOffset + leadSpaces);
            var occ = 0;
            var idxPos = fullText.indexOf(trimmed, 0);
            var bestOcc = 0;
            var bestDist = Infinity;
            while (idxPos !== -1 && occ < 60) {
              var dist = Math.abs(idxPos - approxPos);
              if (dist < bestDist) {
                bestDist = dist;
                bestOcc = occ;
              }
              occ++;
              idxPos = fullText.indexOf(trimmed, idxPos + 1);
            }

            if (tcSiteLive.stageHlBrush) {
              // Chế độ bút highlight bật sẵn -> tô ngay lập tức sau 1 cú kéo chuột!
              addTeacherHighlightForStudent(sid, trimmed, bestOcc, tcSiteLive.stageHlBrush, '', (fld && fld.id) || (curTa && curTa.id) || '', fullText);
              try { sel.removeAllRanges(); } catch (_) {}
              syncMainWritingLiveStage();
            } else {
              // Chưa chọn màu bút -> mở thanh nổi ngay trên đoạn chữ vừa bôi đen (kèm ô ghi chú ngắn)
              tcSiteLive.pendingHlSelection = {
                sid: sid,
                quote: trimmed,
                occurrence: bestOcc,
                fieldId: (fld && fld.id) || (curTa && curTa.id) || '',
                fullText: fullText
              };
              var pop = ensureTeacherHighlightPopover();
              var noteInp = document.getElementById('vsm-hl-pop-note-inp');
              if (noteInp) noteInp.value = '';
              var rect = range.getBoundingClientRect();
              var topPos = Math.max(12, rect.top - 106);
              var leftPos = Math.min(window.innerWidth - 340, Math.max(12, rect.left));
              pop.style.top = topPos + 'px';
              pop.style.left = leftPos + 'px';
              pop.classList.add('open');
            }
          } catch (_) {}
        }, 15);
      });
      canvas.addEventListener('input', function (ev) {
        if (ev.target && ev.target.id === 'vsm-stage-edit-ta') {
          tcSiteLive.stageEditDraft = ev.target.value;
          var prevEl = document.getElementById('vsm-stage-edit-preview');
          if (prevEl) {
            prevEl.innerHTML = buildTeacherBlueDiffHtml(tcSiteLive.stageEditOrigText, tcSiteLive.stageEditDraft);
          }
        }
      });
      canvas.addEventListener('click', function (ev) {
        var delHlBtn = ev.target && ev.target.closest ? ev.target.closest('[data-hl-del]') : null;
        if (delHlBtn) {
          ev.stopPropagation();
          var delId = delHlBtn.getAttribute('data-hl-del');
          var sidD = tcSiteLive.stageSelectedSid;
          if (sidD && tcSiteLive.stageHighlights[sidD]) {
            tcSiteLive.stageHighlights[sidD] = tcSiteLive.stageHighlights[sidD].filter(function (x) { return x.id !== delId; });
            var stD = tcSiteLive.students[sidD];
            var curTaD = findMainWritingEditor();
            var fldD = stD ? getStageFieldForEditor(stD, curTaD) : null;
            pushStudentHighlightsRealtime(sidD, (fldD && fldD.id) || (curTaD && curTaD.id) || '', (fldD && fldD.text) || '');
            flashCoachStatus('🗑️ Đã xóa 1 highlight');
            syncMainWritingLiveStage();
          }
          return;
        }
        var btn = ev.target && ev.target.closest ? ev.target.closest('[data-canvas-act], [data-edit-act]') : null;
        if (!btn) return;
        var editAct = btn.getAttribute('data-edit-act');
        if (editAct) {
          var sidE = tcSiteLive.stageEditingSid;
          var editTa = document.getElementById('vsm-stage-edit-ta');
          var draftNow = editTa ? editTa.value : tcSiteLive.stageEditDraft;
          if (editAct === 'cancel') {
            tcSiteLive.stageEditingSid = '';
            canvas.removeAttribute('data-sig');
            syncMainWritingLiveStage();
          } else if (editAct === 'insert-note') {
            if (editTa) {
              var prefix = (editTa.value && !editTa.value.endsWith('\n')) ? '\n' : '';
              editTa.value = editTa.value + prefix + '[Cô Nguyệt gợi ý]: ';
              tcSiteLive.stageEditDraft = editTa.value;
              editTa.focus();
              editTa.selectionStart = editTa.selectionEnd = editTa.value.length;
              var pv = document.getElementById('vsm-stage-edit-preview');
              if (pv) pv.innerHTML = buildTeacherBlueDiffHtml(tcSiteLive.stageEditOrigText, tcSiteLive.stageEditDraft);
            }
          } else if (editAct === 'reload-latest') {
            var stLatest = tcSiteLive.students[sidE];
            var curTaRef = findMainWritingEditor();
            var fLatest = stLatest ? getStageFieldForEditor(stLatest, curTaRef) : null;
            if (fLatest && editTa) {
              tcSiteLive.stageEditOrigText = fLatest.text || '';
              tcSiteLive.stageEditDraft = fLatest.text || '';
              editTa.value = tcSiteLive.stageEditDraft;
              var pv2 = document.getElementById('vsm-stage-edit-preview');
              if (pv2) pv2.innerHTML = buildTeacherBlueDiffHtml(tcSiteLive.stageEditOrigText, tcSiteLive.stageEditDraft);
              flashCoachStatus('🔄 Đã nạp bản mới nhất của học viên');
            }
          } else if (editAct === 'push-direct' || editAct === 'push-suggest') {
            var mode = editAct === 'push-direct' ? 'direct' : 'suggest';
            if (sidE && sendTeacherIntervention({
              targetSessionId: sidE,
              kind: 'edit',
              mode: mode,
              fieldId: tcSiteLive.stageEditFieldId || (ta && ta.id) || '',
              originalText: tcSiteLive.stageEditOrigText,
              newText: draftNow
            })) {
              tcSiteLive.stageTeacherDiffs[sidE] = {
                origText: tcSiteLive.stageEditOrigText,
                newText: draftNow,
                at: Date.now()
              };
              tcSiteLive.stageEditingSid = '';
              canvas.removeAttribute('data-sig');
              flashCoachStatus(mode === 'direct' ? '⚡ Đã cập nhật thẳng vào bài học viên (màu xanh dương)!' : '💡 Đã gửi gợi ý sửa (màu xanh dương) cho học viên!');
              syncMainWritingLiveStage();
            }
          }
          return;
        }
        var act = btn.getAttribute('data-canvas-act');
        if (act === 'zoom') {
          tcSiteLive.stageSelectedSid = btn.getAttribute('data-sid') || '';
          tcSiteLive.stageEditingSid = '';
          tcSiteLive.stageMode = 'mirror';
          syncMainWritingLiveStage();
        } else if (act === 'font-dec') {
          tcSiteLive.stageFontSize = Math.max(13, tcSiteLive.stageFontSize - 2);
          syncMainWritingLiveStage();
        } else if (act === 'font-inc') {
          tcSiteLive.stageFontSize = Math.min(24, tcSiteLive.stageFontSize + 2);
          syncMainWritingLiveStage();
        } else if (act === 'edit-start') {
          var sidStart = btn.getAttribute('data-sid') || tcSiteLive.stageSelectedSid;
          var stStart = tcSiteLive.students[sidStart];
          if (!stStart) return;
          var fldStart = getStageFieldForEditor(stStart, findMainWritingEditor());
          tcSiteLive.stageEditingSid = sidStart;
          tcSiteLive.stageEditOrigText = (fldStart && fldStart.text) || '';
          tcSiteLive.stageEditFieldId = (fldStart && fldStart.id) || (ta && ta.id) || '';
          tcSiteLive.stageEditDraft = tcSiteLive.stageEditOrigText;
          canvas.removeAttribute('data-sig');
          syncMainWritingLiveStage();
          setTimeout(function () {
            var et = document.getElementById('vsm-stage-edit-ta');
            if (et) et.focus();
          }, 40);
        } else if (act === 'hl-brush') {
          var nextCol = btn.getAttribute('data-col') || '';
          tcSiteLive.stageHlBrush = (tcSiteLive.stageHlBrush === nextCol) ? '' : nextCol;
          hideTeacherHighlightPopover();
          syncMainWritingLiveStage();
        } else if (act === 'hl-clear-all') {
          var sidCl = btn.getAttribute('data-sid') || tcSiteLive.stageSelectedSid;
          if (sidCl) {
            tcSiteLive.stageHighlights[sidCl] = [];
            var stCl = tcSiteLive.students[sidCl];
            var curTaCl = findMainWritingEditor();
            var fldCl = stCl ? getStageFieldForEditor(stCl, curTaCl) : null;
            pushStudentHighlightsRealtime(sidCl, (fldCl && fldCl.id) || (curTaCl && curTaCl.id) || '', (fldCl && fldCl.text) || '');
            flashCoachStatus('🧹 Đã xóa toàn bộ highlight trên bài');
            syncMainWritingLiveStage();
          }
        } else if (act === 'clear-blue') {
          var sidCb = btn.getAttribute('data-sid');
          if (sidCb) delete tcSiteLive.stageTeacherDiffs[sidCb];
          syncMainWritingLiveStage();
        } else if (act === 'toggle-pause') {
          var sidP = btn.getAttribute('data-sid') || tcSiteLive.stageSelectedSid;
          var stP = tcSiteLive.students[sidP];
          if (!stP) return;
          var nextPause = !stP.pausedByTeacher;
          stP.pausedByTeacher = nextPause;
          sendTeacherIntervention({
            targetSessionId: sidP,
            kind: nextPause ? 'pause' : 'resume',
            fieldId: (ta && ta.id) || '',
            reason: 'Cô Nguyệt đang sửa bài cho bạn — vui lòng dừng tay và nhìn màn hình cô nhé!'
          });
          flashCoachStatus(nextPause ? ('⏸️ Đã tạm dừng ô gõ của ' + stP.studentName) : ('▶️ Đã cho ' + stP.studentName + ' gõ tiếp'));
          syncMainWritingLiveStage();
        } else if (act === 'copy') {
          var sid = btn.getAttribute('data-sid');
          var stObj = tcSiteLive.students[sid];
          var fld = stObj ? getStageFieldForEditor(stObj, ta) : null;
          if (fld && fld.text) {
            try {
              navigator.clipboard.writeText(fld.text).then(function () {
                btn.textContent = '✅ Đã copy';
                setTimeout(function () { btn.textContent = '📋 Copy'; }, 1400);
              });
            } catch (_) {}
          }
        } else if (act === 'show-all-topic') {
          tcSiteLive.stageTopicOnly = false;
          syncMainWritingLiveStage();
        } else if (act === 'own') {
          tcSiteLive.stageMode = 'own';
          tcSiteLive.stageEditingSid = '';
          syncMainWritingLiveStage();
        }
      });
    }

    var now = Date.now();
    var teacherTopic = detectCurrentTopicTitle();
    var sitePool = Object.keys(tcSiteLive.students).map(function (k) { return tcSiteLive.students[k]; }).filter(function (st) {
      if (!st) return false;
      if (String(st.siteId || '').toLowerCase() !== String(SITE_ID || '').toLowerCase()) return false;
      if (tcSiteLive.drawerClass && tcSiteLive.drawerClass !== 'ALL' && String(st.classCode || '').toUpperCase() !== String(tcSiteLive.drawerClass).toUpperCase()) return false;
      return true;
    });
    var topicPool = teacherTopic ? sitePool.filter(function (st) { return doesStudentMatchTeacherTopic(st, teacherTopic); }) : sitePool;
    var activePool = (tcSiteLive.stageTopicOnly && teacherTopic) ? topicPool : sitePool;

    activePool.sort(compareLiveStudentsStable);

    // Giữ nguyên học viên đang chọn; nếu chưa chọn hoặc học viên đã rời khỏi danh sách -> tự chọn bạn đầu tiên
    var selectedSt = null;
    for (var s = 0; s < activePool.length; s++) {
      if (activePool[s].sessionId === tcSiteLive.stageSelectedSid) {
        selectedSt = activePool[s];
        break;
      }
    }
    if (!selectedSt && activePool.length) {
      selectedSt = activePool[0];
      tcSiteLive.stageSelectedSid = selectedSt.sessionId;
    }

    var displayName = function (st) {
      return tcSiteLive.stageAnon ? getAnonLabel(st.sessionId) : st.studentName;
    };

    var topicBtnsHtml = teacherTopic
      ? ('<button type="button" class="vsm-sb-btn ' + (tcSiteLive.stageTopicOnly ? 'active' : '') + '" data-stage-act="topic" data-val="1">🎯 Đúng đề này (' + topicPool.length + ')</button>' +
         '<button type="button" class="vsm-sb-btn ' + (!tcSiteLive.stageTopicOnly ? 'active' : '') + '" data-stage-act="topic" data-val="0">🌐 Cả trang (' + sitePool.length + ')</button>')
      : '';

    var stPillsHtml = activePool.length
      ? activePool.map(function (st) {
          var isSel = selectedSt && selectedSt.sessionId === st.sessionId && tcSiteLive.stageMode === 'mirror';
          var isTyp = (st.lastTypingAt && (now - st.lastTypingAt) < 4200) || (st.isTyping && st.updatedAt && (now - st.updatedAt) < 4500);
          var isAway = st.tabVisible === false;
          var fld = getStageFieldForEditor(st, ta);
          var dot = isAway ? '⚠️' : (isTyp ? '🟢' : '●');
          return '<button type="button" class="vsm-sb-st ' + (isSel ? 'active' : '') + ' ' + (isTyp ? 'typing' : (isAway ? 'away' : '')) + '" data-stage-act="select" data-sid="' + escHtml(st.sessionId) + '">' +
            '<span>' + dot + '</span>' +
            '<span>' + escHtml(displayName(st)) + '</span>' +
            '<span class="wc">(' + (fld.words || 0) + ' từ)</span>' +
          '</button>';
        }).join('')
      : '<span style="font-size:12px;color:#64748b;font-style:italic;">👀 Đang chờ học viên mở đề và bắt đầu gõ…</span>';

    var barHtml =
      '<div class="vsm-sb-top">' +
        '<div class="vsm-sb-brand">' +
          '<span class="vsm-sb-pill-live"><span class="vsm-live-dot"></span> LIVE TRÊN ĐỀ</span>' +
          (teacherTopic ? ('<span>' + escHtml(teacherTopic) + '</span>') : '') +
        '</div>' +
        '<div class="vsm-sb-controls">' +
          topicBtnsHtml +
          '<button type="button" class="vsm-sb-btn ' + (tcSiteLive.stageMode === 'mirror' ? 'active' : '') + '" data-stage-act="mode" data-val="mirror">📺 Chiếu 1 bạn</button>' +
          '<button type="button" class="vsm-sb-btn ' + (tcSiteLive.stageMode === 'grid' ? 'active' : '') + '" data-stage-act="mode" data-val="grid">🧩 Xem lưới (' + activePool.length + ')</button>' +
          '<button type="button" class="vsm-sb-btn ' + (tcSiteLive.stageAnon ? 'anon-on' : '') + '" data-stage-act="anon" title="Ẩn tên thật thành Học viên #1, #2 khi chiếu cho cả lớp xem">🎭 ' + (tcSiteLive.stageAnon ? 'Đang ẩn tên' : 'Ẩn tên') + '</button>' +
          '<button type="button" class="vsm-sb-btn ' + (tcSiteLive.stageMode === 'own' ? 'active' : '') + '" data-stage-act="mode" data-val="own">✍️ Tự cô gõ</button>' +
          '<button type="button" class="vsm-sb-btn" data-stage-act="drawer">' + (tcSiteLive.drawerOpen ? '🙈 Ẩn bảng bên' : '◧ Bảng bên') + '</button>' +
          '<button type="button" class="vsm-sb-btn" data-stage-act="ping" title="Đồng bộ bài viết ngay">⚡</button>' +
          '<button type="button" class="vsm-sb-btn" style="background:#e11d48;color:#fff;border-color:#e11d48;" data-stage-act="off" title="Tắt chế độ LIVE">⏹ Tắt</button>' +
        '</div>' +
      '</div>' +
      '<div class="vsm-sb-students">' + stPillsHtml + '</div>';

    if (bar.getAttribute('data-sig') !== barHtml) {
      bar.innerHTML = barHtml;
      bar.setAttribute('data-sig', barHtml);
    }

    if (tcSiteLive.stageMode === 'own') {
      ta.classList.remove('vsm-stage-ta-hidden');
      coachBar.classList.remove('open');
      canvas.style.display = 'none';
      return;
    }

    ta.classList.add('vsm-stage-ta-hidden');
    canvas.style.display = 'flex';
    coachBar.classList.toggle('open', activePool.length > 0);
    var sendOneBtn = coachBar.querySelector('#vsm-cb-send-one');
    if (sendOneBtn) {
      if (tcSiteLive.stageMode === 'mirror' && selectedSt) {
        sendOneBtn.style.display = 'inline-flex';
        sendOneBtn.textContent = '💬 Gửi ' + displayName(selectedSt);
      } else {
        sendOneBtn.style.display = 'none';
      }
    }

    // Nếu cô đang mở khung Sửa bài cho bạn này -> GIỮ NGUYÊN textarea cô đang gõ, không render đè làm mất con trỏ!
    if (tcSiteLive.stageMode === 'mirror' && selectedSt && tcSiteLive.stageEditingSid === selectedSt.sessionId) {
      var sfldEd = getStageFieldForEditor(selectedSt, ta);
      var editMountedKey = 'EDITING:' + selectedSt.sessionId;
      if (canvas.getAttribute('data-sig') !== editMountedKey) {
        canvas.className = '';
        canvas.innerHTML =
          '<div class="vsm-sc-head" style="background:linear-gradient(135deg,#dbeafe,#eff6ff);border-bottom:1.5px solid #93c5fd;">' +
            '<div class="vsm-sc-who">' +
              '<span style="color:#1d4ed8;">✏️ ĐANG SỬA BÀI CỦA: ' + escHtml(displayName(selectedSt)) + '</span>' +
              (!tcSiteLive.stageAnon ? '<span class="vsm-badge vsm-badge-cls">' + escHtml(selectedSt.classCode || 'Chưa rõ') + '</span>' : '') +
              '<span id="vsm-stage-edit-live-note" style="display:none;font-size:11.5px;color:#b45309;background:#fef3c7;padding:2px 8px;border-radius:999px;">ℹ️ Học viên vừa gõ thêm</span>' +
            '</div>' +
            '<div class="vsm-sc-tools">' +
              '<button type="button" class="vsm-sb-btn" data-edit-act="insert-note">+ Chèn ghi chú xanh</button>' +
              '<button type="button" class="vsm-sb-btn" data-edit-act="reload-latest">🔄 Nạp bản mới nhất</button>' +
              '<button type="button" class="vsm-sb-btn" data-edit-act="cancel">✕ Hủy</button>' +
            '</div>' +
          '</div>' +
          '<div class="vsm-sc-edit-wrap">' +
            '<textarea id="vsm-stage-edit-ta" class="vsm-sc-edit-ta" placeholder="Sửa trực tiếp hoặc chèn gợi ý cho học viên..."></textarea>' +
            '<div>' +
              '<div style="font-size:11.5px;font-weight:800;color:#1d4ed8;margin-bottom:4px;">👁️ XEM TRƯỚC HIỂN THỊ (phần cô viết/sửa sẽ hiện màu xanh dương):</div>' +
              '<div id="vsm-stage-edit-preview" class="vsm-sc-edit-preview"></div>' +
            '</div>' +
            '<div class="vsm-sc-edit-actions">' +
              '<span style="font-size:12px;color:#475569;">💡 Học viên luôn có nút <strong>Hoàn tác</strong> nên tuyệt đối không sợ mất bài cũ.</span>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                '<button type="button" class="vsm-sb-btn" style="border-color:#2563eb;color:#1d4ed8;background:#eff6ff;" data-edit-act="push-suggest">💡 Gửi gợi ý sửa (HS bấm Áp dụng)</button>' +
                '<button type="button" class="vsm-sb-btn blue" data-edit-act="push-direct">⚡ Cập nhật thẳng vào bài học viên</button>' +
              '</div>' +
            '</div>' +
          '</div>';
        canvas.setAttribute('data-sig', editMountedKey);
        var eta = document.getElementById('vsm-stage-edit-ta');
        if (eta) eta.value = tcSiteLive.stageEditDraft;
        var epv = document.getElementById('vsm-stage-edit-preview');
        if (epv) epv.innerHTML = buildTeacherBlueDiffHtml(tcSiteLive.stageEditOrigText, tcSiteLive.stageEditDraft);
      } else {
        var noteEl = document.getElementById('vsm-stage-edit-live-note');
        if (noteEl && sfldEd && sfldEd.text !== tcSiteLive.stageEditOrigText) {
          noteEl.style.display = 'inline-block';
        }
      }
      return;
    }

    var canvasHtml = '';
    var canvasCls = '';

    if (!activePool.length) {
      canvasHtml =
        '<div class="vsm-sc-empty">' +
          '<div style="font-size:32px;">📺</div>' +
          '<strong style="font-size:15px;color:#0f172a;">Chưa có học viên nào đang làm ' + (teacherTopic && tcSiteLive.stageTopicOnly ? ('đề "' + escHtml(teacherTopic) + '"') : 'trên trang này') + '</strong>' +
          '<div style="font-size:13px;color:#64748b;max-width:520px;line-height:1.55;">Ngay khi học viên gõ chữ trên máy của các bạn, bài viết sẽ chạy trực tiếp ngay tại khung này để cô xem và sửa trực tiếp.</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:6px;">' +
            (tcSiteLive.stageTopicOnly && sitePool.length > 0
              ? '<button type="button" class="vsm-sb-btn active" data-canvas-act="show-all-topic">🌐 Xem ' + sitePool.length + ' bạn đang học đề khác trên trang này</button>'
              : '') +
            '<button type="button" class="vsm-sb-btn" data-canvas-act="own">✍️ Chuyển sang khung tự cô gõ</button>' +
          '</div>' +
        '</div>';
    } else if (tcSiteLive.stageMode === 'grid') {
      canvasHtml = '<div class="vsm-sc-grid">' + activePool.map(function (st) {
        var fld = getStageFieldForEditor(st, ta);
        var isTyp = (st.lastTypingAt && (now - st.lastTypingAt) < 4200) || (st.isTyping && st.updatedAt && (now - st.updatedAt) < 4500);
        var isAway = st.tabVisible === false;
        var stBadge = isAway
          ? '<span class="vsm-badge" style="background:#e11d48;color:#fff;">⚠️ Rời tab</span>'
          : (isTyp
            ? '<span class="vsm-badge vsm-badge-good">✍️ đang gõ…</span>'
            : '<span class="vsm-badge" style="background:#eef2ff;color:#3730a3;">' + (fld.words || 0) + ' từ</span>');
        return '<div class="vsm-sc-gcard ' + (isAway ? 'away' : (isTyp ? 'typing' : '')) + '">' +
          '<div class="vsm-sc-ghead">' +
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
              '<strong style="color:#0f172a;">' + escHtml(displayName(st)) + '</strong>' +
              (!tcSiteLive.stageAnon ? '<span class="vsm-badge vsm-badge-cls">' + escHtml(st.classCode || 'Chưa rõ') + '</span>' : '') +
              stBadge +
            '</div>' +
            '<button type="button" class="vsm-sb-btn" style="padding:3px 8px;font-size:11.5px;" data-canvas-act="zoom" data-sid="' + escHtml(st.sessionId) + '">🔍 Phóng to</button>' +
          '</div>' +
          '<div class="vsm-sc-gbody" data-stage-scroll="' + escHtml(st.sessionId) + '">' +
            (fld.text
              ? (escHtml(fld.text) + (isTyp ? '<span class="vsm-live-caret"></span>' : ''))
              : '<em style="color:#94a3b8;">' + escHtml(st.currentStep || '👀 Học viên đang đọc đề / chuẩn bị gõ...') + '</em>') +
          '</div>' +
        '</div>';
      }).join('') + '</div>';
    } else if (selectedSt) {
      var sfld = getStageFieldForEditor(selectedSt, ta);
      var sTyp = (selectedSt.lastTypingAt && (now - selectedSt.lastTypingAt) < 4200) || (selectedSt.isTyping && selectedSt.updatedAt && (now - selectedSt.updatedAt) < 4500);
      var sAway = selectedSt.tabVisible === false;
      var sPaused = !!selectedSt.pausedByTeacher;
      canvasCls = sAway ? 'away' : (sTyp ? 'typing' : '');
      var sPill = sPaused
        ? '<span class="vsm-badge" style="background:#2563eb;color:#fff;">⏸️ ĐANG TẠM DỪNG</span>'
        : (sAway
          ? '<span class="vsm-badge" style="background:#e11d48;color:#fff;">⚠️ ĐANG RỜI TAB</span>'
          : (sTyp
            ? '<span class="vsm-badge vsm-badge-good">✍️ Đang gõ trực tiếp…</span>'
            : '<span class="vsm-badge vsm-badge-good">● Đang trên trang</span>'));

      var diffRec = tcSiteLive.stageTeacherDiffs[selectedSt.sessionId] || null;
      var hlList = tcSiteLive.stageHighlights[selectedSt.sessionId] || [];
      var paperBodyHtml = '';
      if (sfld.text) {
        if (hlList.length && (!diffRec || sfld.text === diffRec.origText)) {
          paperBodyHtml = buildHighlightedTextHtml(sfld.text, hlList, true) + (sTyp ? '<span class="vsm-live-caret"></span>' : '');
        } else if (diffRec && diffRec.origText != null && sfld.text !== diffRec.origText) {
          // Nếu vừa có sửa xanh dương vừa có highlight -> hiển thị cả highlight lên bài hiện tại khi có highlight, hoặc giữ diff xanh dương
          paperBodyHtml = (hlList.length
            ? buildHighlightedTextHtml(sfld.text, hlList, true)
            : buildTeacherBlueDiffHtml(diffRec.origText, sfld.text)) + (sTyp ? '<span class="vsm-live-caret"></span>' : '');
        } else {
          paperBodyHtml = escHtml(sfld.text) + (sTyp ? '<span class="vsm-live-caret"></span>' : '');
        }
      } else {
        paperBodyHtml = '<div style="color:#64748b;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;font-size:14px;">' +
          '<div style="font-weight:700;color:#4338ca;margin-bottom:6px;">📍 ' + escHtml(selectedSt.currentStep || 'Đang ở phòng viết bài') + '</div>' +
          '<div>👀 Học viên chưa bắt đầu gõ vào ô bài viết. Ngay khi bạn gõ chữ đầu tiên, nội dung sẽ hiện trực tiếp tại đây!</div>' +
          (selectedSt.lastAction ? '<div style="margin-top:8px;font-size:12.5px;color:#475569;">Thao tác gần nhất: ' + escHtml(selectedSt.lastAction) + '</div>' : '') +
        '</div>';
      }

      var bCol = tcSiteLive.stageHlBrush || '';
      var paperBrushCls = bCol ? (' hl-brush-on hl-brush-' + bCol) : '';
      var hlBarHtml = sfld.text
        ? '<div class="vsm-hl-toolbar">' +
            '<span style="font-weight:800;color:#475569;">🖍️ Bút Highlight:</span>' +
            '<button type="button" class="vsm-hl-swatch ' + (!bCol ? 'active' : '') + '" data-canvas-act="hl-brush" data-col="">Chọn màu khi bôi đen</button>' +
            '<button type="button" class="vsm-hl-swatch sw-yellow ' + (bCol === 'yellow' ? 'active' : '') + '" data-canvas-act="hl-brush" data-col="yellow">🟡 Chú ý</button>' +
            '<button type="button" class="vsm-hl-swatch sw-red ' + (bCol === 'red' ? 'active' : '') + '" data-canvas-act="hl-brush" data-col="red">🔴 Lỗi sai</button>' +
            '<button type="button" class="vsm-hl-swatch sw-green ' + (bCol === 'green' ? 'active' : '') + '" data-canvas-act="hl-brush" data-col="green">🟢 Câu hay</button>' +
            '<button type="button" class="vsm-hl-swatch sw-blue ' + (bCol === 'blue' ? 'active' : '') + '" data-canvas-act="hl-brush" data-col="blue">🔵 Gợi ý</button>' +
            (hlList.length ? '<button type="button" class="vsm-sb-btn" style="padding:3px 9px;font-size:11.5px;margin-left:auto;" data-canvas-act="hl-clear-all" data-sid="' + escHtml(selectedSt.sessionId) + '">🧹 Xóa hết (' + hlList.length + ')</button>' : '<span style="font-size:11.5px;color:#64748b;margin-left:auto;">💡 Kéo bôi đen chữ trên bài để highlight ngay</span>') +
          '</div>'
        : '';

      canvasHtml =
        '<div class="vsm-sc-head">' +
          '<div class="vsm-sc-who">' +
            '<span>' + (tcSiteLive.stageAnon ? '🎭' : '👤') + ' ' + escHtml(displayName(selectedSt)) + '</span>' +
            (!tcSiteLive.stageAnon ? '<span class="vsm-badge vsm-badge-cls">' + escHtml(selectedSt.classCode || 'Chưa rõ') + '</span>' : '') +
            sPill +
            '<span class="vsm-badge" style="background:#eef2ff;color:#3730a3;font-size:12px;">📝 ' + (sfld.words || 0) + ' từ</span>' +
            (selectedSt.topicTitle ? '<span style="font-size:12px;color:#64748b;font-weight:600;">📌 ' + escHtml(selectedSt.topicTitle) + '</span>' : '') +
          '</div>' +
          '<div class="vsm-sc-tools">' +
            '<button type="button" class="vsm-sb-btn blue" style="padding:4px 10px;" data-canvas-act="edit-start" data-sid="' + escHtml(selectedSt.sessionId) + '">✏️ Sửa bài (chữ xanh)</button>' +
            '<button type="button" class="vsm-sb-btn ' + (sPaused ? 'green' : 'amber') + '" style="padding:4px 10px;" data-canvas-act="toggle-pause" data-sid="' + escHtml(selectedSt.sessionId) + '">' + (sPaused ? '▶️ Cho gõ tiếp' : '⏸️ Tạm dừng gõ') + '</button>' +
            (diffRec ? '<button type="button" class="vsm-sb-btn" style="padding:4px 8px;font-size:11px;" data-canvas-act="clear-blue" data-sid="' + escHtml(selectedSt.sessionId) + '">Tắt tô xanh</button>' : '') +
            '<button type="button" class="vsm-sb-btn" style="padding:4px 8px;" data-canvas-act="font-dec" title="Giảm cỡ chữ">A-</button>' +
            '<button type="button" class="vsm-sb-btn" style="padding:4px 8px;" data-canvas-act="font-inc" title="Tăng cỡ chữ chiếu lớp">A+</button>' +
            (sfld.text ? '<button type="button" class="vsm-sb-btn" style="padding:4px 9px;" data-canvas-act="copy" data-sid="' + escHtml(selectedSt.sessionId) + '">📋 Copy</button>' : '') +
          '</div>' +
        '</div>' +
        hlBarHtml +
        '<div class="vsm-sc-paper' + paperBrushCls + '" data-stage-scroll="' + escHtml(selectedSt.sessionId) + '" style="font-size:' + tcSiteLive.stageFontSize + 'px;">' +
          paperBodyHtml +
        '</div>';
    }

    canvas.className = canvasCls;
    if (canvas.getAttribute('data-sig') !== canvasHtml) {
      // Tuyệt đối không vẽ đè khi giáo viên đang kéo chuột bôi đen hoặc đang mở bảng chọn màu highlight!
      if (isTeacherSelectingInStage()) return;
      // Giữ vị trí cuộn nếu giáo viên đang cuộn đọc đoạn trên; tự cuộn đáy nếu đang ở gần đáy
      var scrollSnap = {};
      canvas.querySelectorAll('[data-stage-scroll]').forEach(function (box) {
        var k = box.getAttribute('data-stage-scroll');
        var nearBottom = (box.scrollHeight - box.scrollTop - box.clientHeight) < 48;
        scrollSnap[k] = nearBottom ? 'BOTTOM' : box.scrollTop;
      });
      canvas.innerHTML = canvasHtml;
      canvas.setAttribute('data-sig', canvasHtml);
      canvas.querySelectorAll('[data-stage-scroll]').forEach(function (box) {
        var k = box.getAttribute('data-stage-scroll');
        if (scrollSnap[k] === 'BOTTOM' || scrollSnap[k] == null) {
          box.scrollTop = box.scrollHeight;
        } else {
          box.scrollTop = scrollSnap[k];
        }
      });
    }
  }

  function toggleTeacherSiteLiveDrawer(open) {
    tcSiteLive.liveActive = !!open;
    var hasMainEditor = !!(open && tcSiteLive.stageEnabled && findMainWritingEditor());
    tcSiteLive.drawerOpen = !!(open && !hasMainEditor);
    var drawer = document.getElementById('vsm-live-drawer');
    var miniBar = document.getElementById('vsm-inline-mini-bar');
    if (drawer) drawer.classList.toggle('open', tcSiteLive.drawerOpen);
    if (miniBar) miniBar.classList.toggle('open', !!(open && hasMainEditor));
    startTeacherSiteLiveMonitor();
    setTeacherSiteLiveWatching(isTeacherLiveViewingAny());
    updateTeacherSiteLiveBadges();
    if (tcSiteLive.liveActive) {
      if (tcSiteLive.drawerOpen) renderTeacherSiteLiveDrawer();
      syncInlineQuestionLiveBoxes();
      syncMainWritingLiveStage();
      setTimeout(requestTeacherSiteLiveSnapshot, 220);
    } else {
      clearInlineQuestionLiveBoxes();
      clearMainWritingLiveStage();
    }
  }

  function playTeacherLiveAudio(studentName, label, audioUrl) {
    var bar = document.getElementById('vsm-live-audio-bar');
    var titleEl = document.getElementById('vsm-live-audio-title');
    var player = document.getElementById('vsm-live-audio-player');
    if (!bar || !player) return;
    if (titleEl) titleEl.textContent = '🎙️ ' + studentName + ' — ' + label;
    player.src = audioUrl;
    bar.classList.add('open');
    try { player.play(); } catch (_) {}
  }

  function handleTeacherLiveAudioChunk(msg) {
    var p = msg && msg.payload;
    if (!p || !p.audioId || !p.sessionId || typeof p.chunkIndex !== 'number' || !p.totalChunks) return;
    var buf = tcSiteLive.audioBuffers[p.audioId];
    if (!buf) {
      buf = {
        chunks: new Array(p.totalChunks),
        total: p.totalChunks,
        received: 0,
        mime: p.mime || 'audio/webm',
        label: p.label || 'Bản ghi âm',
        topic: p.topic || '',
        sessionId: p.sessionId,
        recordedAt: p.recordedAt || Date.now()
      };
      tcSiteLive.audioBuffers[p.audioId] = buf;
    }
    if (buf.chunks[p.chunkIndex] == null) {
      buf.chunks[p.chunkIndex] = p.data || '';
      buf.received++;
    }
    if (buf.received >= buf.total) {
      try {
        var b64 = buf.chunks.join('');
        var binStr = atob(b64);
        var bytes = new Uint8Array(binStr.length);
        for (var i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        var blob = new Blob([bytes], { type: buf.mime });
        var url = URL.createObjectURL(blob);
        var list = tcSiteLive.audios[buf.sessionId] || [];
        list = list.filter(function (x) { return x.audioId !== p.audioId; });
        list.unshift({
          audioId: p.audioId,
          label: buf.label,
          topic: buf.topic,
          url: url,
          recordedAt: buf.recordedAt
        });
        tcSiteLive.audios[buf.sessionId] = list.slice(0, 4);
        delete tcSiteLive.audioBuffers[p.audioId];
        refreshTeacherLiveViews();
      } catch (_) {
        delete tcSiteLive.audioBuffers[p.audioId];
      }
    }
  }

  function refreshTeacherLiveViews() {
    updateTeacherSiteLiveBadges();
    if (tcSiteLive.drawerOpen) renderTeacherSiteLiveDrawer();
    if (tcSiteLive.liveActive) {
      syncInlineQuestionLiveBoxes();
      syncMainWritingLiveStage();
    }
    var modal = document.getElementById('vsm-teacher-modal');
    if (modal && modal.classList.contains('open') && tmState.activeTab === 'live') {
      renderTeacherSiteLiveTab();
    }
  }

  function pruneMissingTeacherLiveStudents() {
    var now = Date.now();
    var removed = false;
    Object.keys(tcSiteLive.students).forEach(function (sid) {
      var st = tcSiteLive.students[sid];
      if (!st) return;
      if (st._missingSince && (now - st._missingSince) >= LIVE_LEAVE_GRACE_MS) {
        if (!st._lastBroadcastAt || (now - st._lastBroadcastAt) >= LIVE_LEAVE_GRACE_MS) {
          delete tcSiteLive.students[sid];
          removed = true;
        }
      }
    });
    return removed;
  }

  function syncTeacherSitePresence() {
    if (!tcSiteLive.channel) return;
    var stMap = tcSiteLive.channel.presenceState() || {};
    var alive = {};
    var now = Date.now();
    var hasBrandNew = false;
    Object.keys(stMap).forEach(function (k) {
      var arr = stMap[k] || [];
      for (var i = 0; i < arr.length; i++) {
        var m = arr[i];
        if (!m || m.role !== 'student' || !m.sessionId) continue;
        alive[m.sessionId] = true;
        var prev = tcSiteLive.students[m.sessionId];
        if (!prev) hasBrandNew = true;
        prev = prev || {};
        tcSiteLive.students[m.sessionId] = Object.assign({}, prev, m, {
          fields: prev.fields || [],
          inputItems: prev.inputItems || [],
          answers: prev.answers || [],
          recentActions: prev.recentActions || [],
          _missingSince: 0,
          _lastBroadcastAt: prev._lastBroadcastAt || 0,
          _rxAt: now
        });
      }
    });
    // Không xóa ngay khi Presence vừa phát leave (tránh nhấp nháy lúc học viên cập nhật track)
    Object.keys(tcSiteLive.students).forEach(function (sid) {
      if (!alive[sid]) {
        var st = tcSiteLive.students[sid];
        if (st && !st._missingSince) st._missingSince = now;
      }
    });
    pruneMissingTeacherLiveStudents();
    refreshTeacherLiveViews();
    if (hasBrandNew && tcSiteLive.watching && (now - tcSiteLive.lastJoinPingAt) > 2500) {
      tcSiteLive.lastJoinPingAt = now;
      requestTeacherSiteLiveSnapshot();
    }
  }

  function scheduleTeacherPresenceSync() {
    if (tcSiteLive.presenceSyncTimer) return;
    tcSiteLive.presenceSyncTimer = setTimeout(function () {
      tcSiteLive.presenceSyncTimer = null;
      syncTeacherSitePresence();
    }, 280);
  }

  function requestTeacherSiteLiveSnapshot() {
    if (!tcSiteLive.channel || tcSiteLive.status !== 'connected') return;
    try {
      tcSiteLive.channel.send({
        type: 'broadcast',
        event: 'live_request_snapshot',
        payload: { targetSessionId: '*', requestedAt: Date.now() }
      });
    } catch (_) {}
  }

  function setTeacherSiteLiveWatching(isWatching) {
    var next = !!isWatching;
    var changed = tcSiteLive.watching !== next;
    tcSiteLive.watching = next;
    if (tcSiteLive.channel && tcSiteLive.status === 'connected') {
      try {
        tcSiteLive.channel.track({
          role: next ? 'teacher_watching' : 'teacher_idle',
          siteId: SITE_ID,
          updatedAt: Date.now()
        });
      } catch (_) {}
      if (next && changed) {
        requestTeacherSiteLiveSnapshot();
      }
    }
  }

  function startTeacherSiteLiveMonitor() {
    if (tcSiteLive.started || !isMarkedTeacherSession()) return;
    tcSiteLive.started = true;
    tcSiteLive.status = 'connecting';
    loadSupabaseSdk(function (ok) {
      if (!ok || !tcSiteLive.started) {
        tcSiteLive.status = 'error';
        refreshTeacherLiveViews();
        return;
      }
      try {
        tcSiteLive.client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
          realtime: { params: { eventsPerSecond: 15 } }
        });
        tcSiteLive.channel = tcSiteLive.client.channel(LIVE_CHANNEL_NAME, {
          config: { presence: { key: tcSiteLive.key }, broadcast: { self: false } }
        });
        tcSiteLive.channel
          .on('presence', { event: 'sync' }, scheduleTeacherPresenceSync)
          .on('presence', { event: 'join' }, scheduleTeacherPresenceSync)
          .on('presence', { event: 'leave' }, scheduleTeacherPresenceSync)
          .on('broadcast', { event: 'live_work_update' }, function (msg) {
            var p = msg && msg.payload;
            if (!p || !p.sessionId) return;
            var prev = tcSiteLive.students[p.sessionId] || {};
            var now = Date.now();
            tcSiteLive.students[p.sessionId] = Object.assign({}, prev, p, {
              role: 'student',
              _missingSince: 0,
              _lastBroadcastAt: now,
              _rxAt: now
            });
            refreshTeacherLiveViews();
          })
          .on('broadcast', { event: 'live_audio_chunk' }, handleTeacherLiveAudioChunk)
          .subscribe(function (status) {
            if (!tcSiteLive.started) return;
            if (status === 'SUBSCRIBED') {
              tcSiteLive.status = 'connected';
              setTeacherSiteLiveWatching(isTeacherLiveViewingAny());
              if (tcSiteLive.watching) setTimeout(requestTeacherSiteLiveSnapshot, 250);
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              tcSiteLive.status = 'error';
            }
            refreshTeacherLiveViews();
          });

        if (!tcSiteLive.tickTimer) {
          tcSiteLive.tickTimer = setInterval(function () {
            var pruned = pruneMissingTeacherLiveStudents();
            if (pruned) {
              refreshTeacherLiveViews();
            } else if (isTeacherLiveViewingAny()) {
              if (Object.keys(tcSiteLive.students).length > 0 || tcSiteLive.liveActive) {
                refreshTeacherLiveViews();
              }
            }
          }, 1500);
        }
      } catch (_) {
        tcSiteLive.status = 'error';
        refreshTeacherLiveViews();
      }
    });
  }

  function stopTeacherSiteLiveMonitor() {
    tcSiteLive.started = false;
    tcSiteLive.watching = false;
    tcSiteLive.liveActive = false;
    tcSiteLive.drawerOpen = false;
    clearInlineQuestionLiveBoxes();
    clearMainWritingLiveStage();
    if (tcSiteLive.tickTimer) {
      clearInterval(tcSiteLive.tickTimer);
      tcSiteLive.tickTimer = null;
    }
    if (tcSiteLive.presenceSyncTimer) {
      clearTimeout(tcSiteLive.presenceSyncTimer);
      tcSiteLive.presenceSyncTimer = null;
    }
    try {
      if (tcSiteLive.channel) {
        tcSiteLive.channel.untrack();
        if (tcSiteLive.client) tcSiteLive.client.removeChannel(tcSiteLive.channel);
      }
    } catch (_) {}
    tcSiteLive.channel = null;
    tcSiteLive.client = null;
    tcSiteLive.students = {};
    tcSiteLive.audios = {};
    tcSiteLive.audioBuffers = {};
    tcSiteLive.status = 'idle';
  }

  function formatSiteLiveDur(sec) {
    var s = Math.max(0, Math.floor(Number(sec) || 0));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
  }

  function buildTeacherLiveStudentCardHtml(st, showSiteTag) {
    var now = Date.now();
    var isAway = st.tabVisible === false;
    var isTyping = (st.lastTypingAt && (now - st.lastTypingAt) < 4200) || (st.isTyping && st.updatedAt && (now - st.updatedAt) < 4500);
    var isRecording = st.speakingStatus === 'recording';
    var extraSec = (!isAway && st._rxAt) ? Math.min(60, Math.max(0, Math.floor((now - st._rxAt) / 1000))) : 0;
    var durStr = formatSiteLiveDur((Number(st.durationSec) || 0) + extraSec);

    var fieldsHtml = '';
    if (Array.isArray(st.fields) && st.fields.length) {
      fieldsHtml = st.fields.map(function (f, fidx) {
        var showCaret = isTyping && (f.focused || st.fields.length === 1);
        return '<div style="margin-top:10px;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:800;color:#4338ca;margin-bottom:4px;">' +
            '<span>✍️ ' + escHtml(f.label || 'Bài viết') + (showCaret ? ' <span style="background:#d1fae5;color:#065f46;padding:1px 7px;border-radius:999px;font-size:11px;">đang gõ…</span>' : '') + '</span>' +
            '<span style="display:inline-flex;align-items:center;gap:8px;">' +
              '<span style="background:#eef2ff;color:#3730a3;padding:2px 8px;border-radius:999px;">' + (f.words || 0) + ' từ</span>' +
              (f.text ? '<button type="button" class="vsm-live-copy" data-sid="' + escHtml(st.sessionId) + '" data-fidx="' + fidx + '" style="border:1px solid #cbd5e1;background:#fff;border-radius:6px;padding:2px 8px;font-size:11px;font-weight:700;cursor:pointer;">📋 Copy</button>' : '') +
            '</span>' +
          '</div>' +
          '<div class="vsm-live-paper" data-autoscroll-box="1">' +
            (f.text ? escHtml(f.text) : '<em style="color:#94a3b8;">Đang chuẩn bị gõ...</em>') +
            (showCaret ? '<span class="vsm-live-caret"></span>' : '') +
          '</div>' +
        '</div>';
      }).join('');
    } else if (st.preview) {
      fieldsHtml = '<div class="vsm-live-paper" data-autoscroll-box="1">' + escHtml(st.preview) + (isTyping ? '<span class="vsm-live-caret"></span>' : '') + '</div>';
    }

    var speakingHtml = '';
    if (isRecording) {
      var recSec = st.recordingStartedAt ? Math.max(0, Math.floor((now - st.recordingStartedAt) / 1000)) : 0;
      speakingHtml += '<div class="vsm-rec-banner">' +
        '<div style="display:flex;align-items:center;font-weight:800;font-size:13px;">' +
          '<span class="vsm-eq-bars" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></span>' +
          '<span>🎙️ ĐANG GHI ÂM TRỰC TIẾP</span>' +
        '</div>' +
        '<span style="background:#e11d48;color:#fff;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:800;font-variant-numeric:tabular-nums;">' + formatSiteLiveDur(recSec) + '</span>' +
      '</div>';
    }

    var clips = tcSiteLive.audios[st.sessionId] || [];
    if (clips.length > 0) {
      speakingHtml += clips.map(function (c, cidx) {
        return '<div class="vsm-rec-ready">' +
          '<span><strong>🎙️ ' + escHtml(c.label) + '</strong> · Vừa thu xong</span>' +
          '<button type="button" class="vsm-play-live-btn" data-play-sid="' + escHtml(st.sessionId) + '" data-play-idx="' + cidx + '">▶️ Nghe ngay</button>' +
        '</div>';
      }).join('');
    } else if (!isRecording && st.recordedAudioCount > 0) {
      speakingHtml += '<div class="vsm-rec-ready"><span>🎙️ Đã thu <strong>' + st.recordedAudioCount + '</strong> bản ghi âm trong phiên này</span></div>';
    }

    var quizHtml = '';
    if (st.totalQuestions > 0 || st.answeredCount > 0) {
      var ansStr = (st.answers && st.answers.length) ? (' — ' + st.answers.slice(0, 20).join(', ')) : '';
      quizHtml += '<div style="margin-top:8px;padding:8px 10px;border-radius:8px;background:#f0f9ff;color:#0c4a6e;border:1px solid #bae6fd;font-size:12.5px;">' +
        '<strong>📋 Trắc nghiệm: ' + (st.answeredCount || 0) + (st.totalQuestions ? (' / ' + st.totalQuestions + ' câu') : ' câu') + '</strong>' + escHtml(ansStr) +
      '</div>';
    }
    if (st.result) {
      quizHtml += '<div style="margin-top:8px;padding:7px 10px;border-radius:8px;background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0;font-size:12.5px;font-weight:700;">🎯 ' + escHtml(st.result) + '</div>';
    }

    var activityHtml = '';
    var idleSec = st.lastActivityAt ? Math.max(0, Math.floor((now - st.lastActivityAt) / 1000)) : 0;
    var stepLine = st.currentStep
      ? '<div style="font-size:12px;font-weight:800;color:#4338ca;margin-bottom:4px;">📍 Đang ở: ' + escHtml(st.currentStep) + '</div>'
      : '';
    var mediaLine = st.mediaPlaying
      ? '<div style="font-size:12px;font-weight:800;color:#0284c7;margin-bottom:4px;">🔊 Đang nghe audio / phát âm trên trang</div>'
      : '';
    var idleLine = (!isTyping && !isRecording && !st.mediaPlaying && !isAway && idleSec >= 45)
      ? '<div style="font-size:12px;font-weight:700;color:#b45309;margin-bottom:4px;">💤 Đứng yên ' + formatSiteLiveDur(idleSec) + ' chưa chạm chuột/phím</div>'
      : '';
    var acts = Array.isArray(st.recentActions) ? st.recentActions : (st.lastAction ? [{ time: '', text: st.lastAction }] : []);
    var actListHtml = acts.length
      ? '<div style="display:flex;flex-direction:column;gap:3px;margin-top:4px;">' + acts.slice(0, 4).map(function (ac) {
          return '<div style="font-size:11.8px;color:#334155;">' + (ac.time ? '<span style="color:#64748b;font-variant-numeric:tabular-nums;margin-right:6px;">' + escHtml(ac.time) + '</span>' : '') + escHtml(ac.text) + '</div>';
        }).join('') + '</div>'
      : '';
    if (stepLine || mediaLine || idleLine || actListHtml) {
      activityHtml = '<div style="margin-top:8px;padding:9px 11px;border-radius:10px;background:#f8fafc;border:1px solid #e2e8f0;">' +
        stepLine + mediaLine + idleLine + actListHtml +
      '</div>';
    }

    var statusPill = isAway
      ? '<span class="vsm-badge" style="background:#e11d48;color:#fff;">⚠️ ĐANG RỜI TAB!</span>'
      : (isRecording
        ? '<span class="vsm-badge" style="background:#e11d48;color:#fff;">🎙️ ĐANG GHI ÂM</span>'
        : (isTyping
          ? '<span class="vsm-badge vsm-badge-good">✍️ Đang gõ…</span>'
          : (st.mediaPlaying
            ? '<span class="vsm-badge" style="background:#e0f2fe;color:#0369a1;">🔊 Đang nghe</span>'
            : (idleSec >= 60
              ? '<span class="vsm-badge vsm-badge-low">💤 Đứng yên ' + formatSiteLiveDur(idleSec) + '</span>'
              : '<span class="vsm-badge vsm-badge-good">● Đang trên trang</span>'))));

    var canProject = !!findMainWritingEditor();
    var projectBtnHtml = canProject
      ? '<button type="button" class="vsm-live-project-btn" data-proj-sid="' + escHtml(st.sessionId) + '" style="border:none;background:#4f46e5;color:#fff;border-radius:7px;padding:3px 9px;font-size:11.5px;font-weight:700;cursor:pointer;">📺 Chiếu lên khung viết</button>'
      : '';

    return '<div class="vsm-live-card ' + (isAway || isRecording ? 'away' : (isTyping ? 'typing' : '')) + '">' +
      '<div class="vsm-sub-top">' +
        '<div>' +
          '<strong style="font-size:15px;color:#0f172a;">' + escHtml(st.studentName) + '</strong> ' +
          '<span class="vsm-badge vsm-badge-cls">' + escHtml(st.classCode || 'Chưa rõ') + '</span> ' +
          (showSiteTag ? '<span class="vsm-badge" style="background:#f1f5f9;color:#334155;">🌐 ' + escHtml(st.siteName || st.siteId) + '</span> ' : '') +
          '<div style="font-size:12.5px;color:#475569;margin-top:4px;">📌 ' + escHtml(st.content || 'Đang mở trang học') + ' · 💻 ' + escHtml(st.device || '') + '</div>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
          projectBtnHtml +
          statusPill +
          '<span class="vsm-badge" style="background:#f1f5f9;color:#0f172a;">⏱ ' + durStr + '</span>' +
          '<span class="vsm-badge ' + (st.tabSwitchCount > 0 ? 'vsm-badge-none' : '') + '" style="' + (st.tabSwitchCount > 0 ? '' : 'background:#f8fafc;color:#64748b;border:1px solid #e2e8f0;') + '">Rời tab: ' + (st.tabSwitchCount || 0) + '</span>' +
        '</div>' +
      '</div>' +
      (fieldsHtml + speakingHtml + quizHtml + activityHtml || '<div style="font-size:12.5px;color:#64748b;margin-top:6px;">👀 Học viên đang xem đề / chuẩn bị làm bài…</div>') +
    '</div>';
  }

  function bindTeacherLiveCardButtons(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll('.vsm-live-copy').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sid = btn.getAttribute('data-sid');
        var fidx = parseInt(btn.getAttribute('data-fidx'), 10);
        var st = tcSiteLive.students[sid];
        var txt = st && st.fields && st.fields[fidx] ? st.fields[fidx].text : '';
        if (!txt) return;
        try {
          navigator.clipboard.writeText(txt).then(function () {
            btn.textContent = '✅ Đã copy';
            setTimeout(function () { btn.textContent = '📋 Copy'; }, 1400);
          });
        } catch (_) {}
      });
    });
    rootEl.querySelectorAll('.vsm-live-project-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sid = btn.getAttribute('data-proj-sid');
        if (!sid) return;
        tcSiteLive.stageEnabled = true;
        tcSiteLive.stageMode = 'mirror';
        tcSiteLive.stageSelectedSid = sid;
        tcSiteLive.stageTopicOnly = false;
        tcSiteLive.drawerOpen = false;
        var dr = document.getElementById('vsm-live-drawer');
        var mb = document.getElementById('vsm-inline-mini-bar');
        if (dr) dr.classList.remove('open');
        if (mb && tcSiteLive.liveActive) mb.classList.add('open');
        syncMainWritingLiveStage();
      });
    });
    rootEl.querySelectorAll('.vsm-play-live-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var sid = btn.getAttribute('data-play-sid');
        var cidx = parseInt(btn.getAttribute('data-play-idx'), 10);
        var st = tcSiteLive.students[sid];
        var clip = tcSiteLive.audios[sid] && tcSiteLive.audios[sid][cidx];
        if (!clip || !clip.url) return;
        if (!tcSiteLive.drawerOpen) toggleTeacherSiteLiveDrawer(true);
        playTeacherLiveAudio(st ? st.studentName : 'Học viên', clip.label, clip.url);
      });
    });
    rootEl.querySelectorAll('[data-autoscroll-box]').forEach(function (box) {
      box.scrollTop = box.scrollHeight;
    });
  }

  function renderTeacherSiteLiveDrawer() {
    if (!tcSiteLive.drawerOpen) return;
    var listEl = document.getElementById('vsm-ld-list');
    var kpiEl = document.getElementById('vsm-ld-kpis');
    var connEl = document.getElementById('vsm-ld-conn');
    var clsSel = document.getElementById('vsm-ld-class-filter');
    if (!listEl) return;

    if (connEl) {
      if (tcSiteLive.status === 'connected') {
        connEl.className = 'vsm-ld-conn';
        connEl.textContent = '● Realtime OK';
      } else if (tcSiteLive.status === 'error') {
        connEl.className = 'vsm-ld-conn err';
        connEl.textContent = '⚠️ Lỗi kết nối';
      } else {
        connEl.className = 'vsm-ld-conn';
        connEl.textContent = '⏳ Kết nối...';
      }
    }

    var allOnline = Object.keys(tcSiteLive.students).map(function (k) { return tcSiteLive.students[k]; });
    var thisSiteOnline = allOnline.filter(function (st) {
      return String(st.siteId || '').toLowerCase() === String(SITE_ID || '').toLowerCase();
    });
    var pool = tmState.liveShowAllSites ? allOnline : thisSiteOnline;

    // Cập nhật dropdown lớp trong drawer
    if (clsSel) {
      var clsMap = {};
      pool.forEach(function (st) { if (st.classCode) clsMap[st.classCode] = true; });
      var clsList = Object.keys(clsMap).sort();
      var sig = clsList.join(',');
      if (clsSel.getAttribute('data-sig') !== sig) {
        clsSel.innerHTML = '<option value="ALL">Tất cả lớp</option>' + clsList.map(function (c) {
          return '<option value="' + escHtml(c) + '">Lớp ' + escHtml(c) + '</option>';
        }).join('');
        clsSel.setAttribute('data-sig', sig);
        clsSel.value = clsList.indexOf(tcSiteLive.drawerClass) !== -1 ? tcSiteLive.drawerClass : 'ALL';
      }
    }

    var q = stripTones(tcSiteLive.drawerSearch || '');
    var filtered = pool.filter(function (st) {
      if (tcSiteLive.drawerClass !== 'ALL' && String(st.classCode || '').toUpperCase() !== String(tcSiteLive.drawerClass).toUpperCase()) return false;
      if (q && stripTones([st.studentName, st.classCode, st.siteName, st.content].join(' ')).indexOf(q) === -1) return false;
      return true;
    });

    var now = Date.now();
    filtered.sort(compareLiveStudentsStable);

    var typingCnt = pool.filter(function (s) { return (s.lastTypingAt && (now - s.lastTypingAt) < 4200) || (s.isTyping && (now - (s.updatedAt || 0)) < 4500); }).length;
    var recCnt = pool.filter(function (s) { return s.speakingStatus === 'recording'; }).length;
    var awayCnt = pool.filter(function (s) { return s.tabVisible === false; }).length;

    if (kpiEl) {
      kpiEl.innerHTML =
        '<span class="vsm-ld-kpi green">🟢 ' + pool.length + ' online</span>' +
        '<span class="vsm-ld-kpi indigo">✍️ ' + typingCnt + ' đang gõ</span>' +
        '<span class="vsm-ld-kpi ' + (recCnt > 0 ? 'rose' : '') + '">🎙️ ' + recCnt + ' đang ghi âm</span>' +
        '<span class="vsm-ld-kpi ' + (awayCnt > 0 ? 'rose' : '') + '">⚠️ ' + awayCnt + ' rời tab</span>';
    }

    if (!filtered.length) {
      var emptyHtml =
        '<div class="vsm-sub-card" style="text-align:center;color:#475569;padding:32px 16px;">' +
          '<div style="font-size:30px;margin-bottom:8px;">📡</div>' +
          '<strong style="font-size:14.5px;color:#0f172a;">Chưa có học viên nào đang làm bài trên trang này</strong>' +
          '<div style="margin-top:6px;font-size:12.5px;color:#64748b;line-height:1.55;">' +
            (allOnline.length > 0 && !tmState.liveShowAllSites
              ? 'Hiện có <strong>' + allOnline.length + ' bạn</strong> đang học ở trang web khác — cô bấm nút <em>"🌐 Tất cả 29 web"</em> phía trên để xem ngay.'
              : 'Mode LIVE đang bật sẵn! Ngay khi học viên vào trang này gõ bài Writing hoặc bấm Ghi âm Speaking, mọi hoạt động sẽ tự hiện ngay tại đây.') +
          '</div>' +
        '</div>';
      if (listEl.getAttribute('data-sig') !== emptyHtml) {
        listEl.innerHTML = emptyHtml;
        listEl.setAttribute('data-sig', emptyHtml);
      }
      return;
    }

    var cardsHtml = filtered.map(function (st) {
      return buildTeacherLiveStudentCardHtml(st, tmState.liveShowAllSites);
    }).join('');
    if (listEl.getAttribute('data-sig') !== cardsHtml) {
      listEl.innerHTML = cardsHtml;
      listEl.setAttribute('data-sig', cardsHtml);
      bindTeacherLiveCardButtons(listEl);
    }
  }

  function renderTeacherSiteLiveTab() {
    var area = document.getElementById('vsm-content-area');
    if (!area) return;
    updateTeacherSiteLiveBadges();

    var allOnline = Object.keys(tcSiteLive.students).map(function (k) { return tcSiteLive.students[k]; });
    var thisSiteOnline = allOnline.filter(function (st) {
      return String(st.siteId || '').toLowerCase() === String(SITE_ID || '').toLowerCase();
    });
    var pool = tmState.liveShowAllSites ? allOnline : thisSiteOnline;
    var q = stripTones(tmState.search || '');
    var filtered = pool.filter(function (st) {
      if (tmState.classCode !== 'ALL' && String(st.classCode || '').toUpperCase() !== String(tmState.classCode).toUpperCase()) return false;
      if (q && stripTones([st.studentName, st.classCode, st.siteName, st.content].join(' ')).indexOf(q) === -1) return false;
      return true;
    });

    filtered.sort(compareLiveStudentsStable);

    var connHtml = tcSiteLive.status === 'connected'
      ? '<span style="color:#059669;font-weight:800;">● Đã kết nối LIVE (Supabase Realtime)</span>'
      : (tcSiteLive.status === 'error'
        ? '<span style="color:#dc2626;font-weight:800;">⚠️ Mất kết nối kênh LIVE</span>'
        : '<span style="color:#6366f1;font-weight:700;">⏳ Đang kết nối kênh LIVE...</span>');

    var topBar =
      '<div class="vsm-live-bar">' +
        '<div>' + connHtml + ' · Trang hiện tại: <strong>' + escHtml(SITE_NAME) + '</strong> (<strong>' + thisSiteOnline.length + '</strong> đang học / ' + allOnline.length + ' toàn hệ thống)</div>' +
        '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">' +
          '<label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;font-weight:700;color:#334155;">' +
            '<input type="checkbox" id="vsm-live-all-sites" ' + (tmState.liveShowAllSites ? 'checked' : '') + '> Xem cả các web khác (' + allOnline.length + ')' +
          '</label>' +
          '<button type="button" class="vsm-btn" id="vsm-live-ping-btn" style="background:#4f46e5;color:#fff;padding:5px 10px;">⚡ Đồng bộ ngay</button>' +
        '</div>' +
      '</div>';

    if (!filtered.length) {
      area.innerHTML = topBar +
        '<div class="vsm-sub-card" style="text-align:center;color:#475569;padding:30px 18px;">' +
          '<div style="font-size:28px;margin-bottom:8px;">📡</div>' +
          '<strong style="font-size:15px;color:#0f172a;">Hiện chưa có học viên nào đang mở trang ' + escHtml(SITE_NAME) + '</strong>' +
          '<div style="margin-top:6px;font-size:13px;color:#64748b;">' +
            (allOnline.length > 0 && !tmState.liveShowAllSites
              ? 'Đang có <strong>' + allOnline.length + ' học viên</strong> học ở trang web khác — cô có thể tích ô <em>"Xem cả các web khác"</em> ở trên để xem ngay.'
              : 'Ngay khi học viên mở trang này và bắt đầu gõ bài / chọn câu / thu âm, mọi thao tác sẽ xuất hiện trực tiếp tại đây.') +
          '</div>' +
        '</div>';
    } else {
      area.innerHTML = topBar + filtered.map(function (st) {
        return buildTeacherLiveStudentCardHtml(st, tmState.liveShowAllSites);
      }).join('');
      bindTeacherLiveCardButtons(area);
    }

    var allSitesCb = document.getElementById('vsm-live-all-sites');
    if (allSitesCb) {
      allSitesCb.addEventListener('change', function (e) {
        tmState.liveShowAllSites = !!e.target.checked;
        renderTeacherSiteLiveTab();
      });
    }
    var pingBtn = document.getElementById('vsm-live-ping-btn');
    if (pingBtn) {
      pingBtn.addEventListener('click', requestTeacherSiteLiveSnapshot);
    }
  }

  // ==========================================================================
  // 8. ĐỒNG BỘ & CÔ LẬP TIẾN ĐỘ LÀM BÀI THEO TÊN + LỚP (LOCAL VAULT + CLOUD)
  // - Tự động tách riêng tiến độ theo từng học viên (không lẫn bài khi dùng chung máy)
  // - Tự động sao lưu & khôi phục đa thiết bị qua Firebase RTDB (đổi máy vẫn giữ nguyên tiến độ)
  // - Không đụng chạm các web đã có đồng bộ cloud riêng (Luyện viết câu, Phòng viết luận)
  // ==========================================================================
  var PROGRESS_RTDB_BASE = 'https://vstep6868-default-rtdb.firebaseio.com/vstep_unified_progress_v1';
  var PROGRESS_INDEX_RTDB_BASE = 'https://vstep6868-default-rtdb.firebaseio.com/vstep_progress_index_v1';
  var PROGRESS_VAULT_PREFIX = 'vstep_prog_vault_v1__';
  var PROGRESS_OWNER_PREFIX = 'vstep_prog_owner_v1__';
  var PROGRESS_META_PREFIX = 'vstep_prog_meta_v1__';

  var SITE_PROGRESS_SPECS = {
    'vsteplistening': {
      bucket: 'vsteplistening',
      exact: ['vstep-listening-progress', 'vstep-dictation-progress'],
      prefixes: []
    },
    'luyennghechongdiec': {
      bucket: 'luyennghechongdiec',
      exact: [],
      prefixes: ['vstep_day_']
    },
    'luyennghetangcuong': {
      bucket: 'luyennghetangcuong',
      exact: ['vstepListeningAnswers', 'vstepListeningTimes'],
      prefixes: []
    },
    'vsteplisteningmocktests': {
      bucket: 'vsteplisteningmocktests',
      exact: [],
      prefixes: ['vstep_saved_progress_']
    },
    'vstepreadingskills': {
      bucket: 'vstepreadingskills',
      perStudentKeys: true,
      exact: ['vstep_progress', 'vstep_mini_practices', 'vstep_mock_exam', 'vstep_saved_vocab'],
      prefixes: ['vstep_progress_', 'vstep_mini_practices_', 'vstep_mock_exam_', 'vstep_saved_vocab_'],
      excludeExact: ['vstep_progress_latest_key']
    },
    'vstepreadingmocktests': {
      bucket: 'vstepreadingmocktests',
      exact: ['vstep_reading_history', 'vstep_saved_exam_progress', 'vstep_postreading_viewed', 'vstep_pretest_mastered'],
      prefixes: []
    },
    'vstepbasicwriting': {
      bucket: 'vstepbasicwriting',
      exact: ['studentProgress'],
      prefixes: []
    },
    'sentencewritingpractice': { nativeCloud: true },
    'vstepwritingtask1b1': {
      bucket: 'shared_writing_letters_lesson',
      exact: ['vstep_extra_practice_results', 'vstep_recitation_results', 'vstep_full_practice_results'],
      prefixes: ['vstep_draft_recitation_', 'vstep_draft_full_practice_', 'vstep_draft_extra_practice_']
    },
    'vstepwritingtask1b2': {
      bucket: 'shared_writing_letters_lesson',
      exact: ['vstep_extra_practice_results', 'vstep_recitation_results', 'vstep_full_practice_results'],
      prefixes: ['vstep_draft_recitation_', 'vstep_draft_full_practice_', 'vstep_draft_extra_practice_']
    },
    'vstepwritingtask2b1': {
      bucket: 'vstepwritingtask2b1',
      exact: ['vstep_completed_outlines', 'vstep_completed_essays'],
      prefixes: ['vstep_recitation_save_']
    },
    'vstepwritingtask2b2': {
      bucket: 'vstepwritingtask2b2',
      exact: ['vstep_b2_completed_essays', 'vstep_b2_completed_outlines'],
      prefixes: ['vstep_b2_recitation_save_']
    },
    'vstepwritingtask1practice': {
      bucket: 'shared_letter_practice_b1',
      exact: ['letter_gamify_stats', 'letter_selected_ideas', 'letter_history'],
      prefixes: ['letter_draft_', 'letter_saved_time_']
    },
    'vstepwritingtask1practice-b1': {
      bucket: 'shared_letter_practice_b1',
      exact: ['letter_gamify_stats', 'letter_selected_ideas', 'letter_history'],
      prefixes: ['letter_draft_', 'letter_saved_time_']
    },
    'vstepwritingtask1practice-b2': {
      bucket: 'shared_letter_practice_b2',
      exact: ['vstep_letters_b2_history', 'vstep_letters_b2_drafts', 'vstep_letters_b2_selected_ideas_v2'],
      prefixes: []
    },
    'writingtask1practice-b2nangcao': {
      bucket: 'shared_letter_practice_b2',
      exact: ['vstep_letters_b2_history', 'vstep_letters_b2_drafts', 'vstep_letters_b2_selected_ideas_v2'],
      prefixes: []
    },
    'vstepwritingpractice-b1': { nativeCloud: true },
    'vstepwritingpractice-b2': { nativeCloud: true },
    'vstepwritingmocktests': { nativeCloud: true },
    'vstepspeakingmocktests': { nativeCloud: true },
    'vstepspeakingpart1b1': {
      bucket: 'vstepspeakingpart1b1',
      exact: ['vstep_sp1_learning_progress'],
      prefixes: []
    },
    'vstepspeakingpart1b2': {
      bucket: 'vstepspeakingpart1b2',
      perStudentKeys: true,
      exact: [],
      prefixes: ['vstep_progress_'],
      excludeExact: ['vstep_progress_latest_key']
    },
    'speakingpart2b1': {
      bucket: 'speakingpart2b1',
      exact: ['vstep_sp2_learning_progress'],
      prefixes: []
    },
    'speakingpart2b2': {
      bucket: 'speakingpart2b2',
      perStudentKeys: true,
      exact: ['vstep_sp2_b2_progress'],
      prefixes: ['vstep_sp2_b2_progress_']
    },
    'speakingpart3b1': {
      bucket: 'speakingpart3b1',
      exact: ['vstep_sp3_completed_topics'],
      prefixes: []
    },
    'speakingpart3b2': {
      bucket: 'speakingpart3b2',
      exact: ['vstep_sp3_b2_completed_topics'],
      prefixes: []
    },
    'vstepmocktests': {
      bucket: 'vstepmocktests',
      perStudentKeys: true,
      exact: [],
      prefixes: ['vstep_mock_progress_']
    },
    'listeningpartpractice': {
      bucket: 'listeningpartpractice',
      exact: ['vstep_lp1_progress'],
      prefixes: ['vstep_lp1_']
    },
    'pronunciation': {
      bucket: 'pronunciation',
      exact: ['pronunciation_progress', 'ngu_am_progress'],
      prefixes: ['pronun_progress_']
    },
    'toeiclistening': {
      bucket: 'toeiclistening',
      exact: ['toeic_answered_questions', 'p3_trabai_learned_ids', 'p1_trabai_learned_ids'],
      prefixes: ['p1_trabai_learned_ids_', 'p2_temp_answers_']
    },
    'toeicreadingpart5': {
      bucket: 'toeicreadingpart5',
      exact: ['toeic_reading_progress_v1'],
      prefixes: ['chapter_', 'test_']
    },
    'toeicwriting': {
      bucket: 'toeicwriting',
      exact: ['toeic_writing_progress'],
      prefixes: []
    },
    'toeicplacementtest': {
      bucket: 'toeicplacementtest',
      exact: ['toeic_exam_drafts_v2', 'toeic_exam_draft_v1'],
      prefixes: []
    }
  };

  function computeProgressSummaryText(siteId, kvMap) {
    var keys = Object.keys(kvMap || {});
    if (!keys.length) return '';
    var sid = String(siteId || '').toLowerCase();
    try {
      if (sid === 'speakingpart3b1' || sid === 'speakingpart3b2') {
        var arr = safeJsonParse(kvMap[keys[0]]);
        if (Array.isArray(arr) && arr.length) return arr.length + ' chủ đề đã luyện';
      }
      if (sid === 'vstepspeakingpart1b1' || sid === 'vstepspeakingpart1b2' || sid === 'speakingpart2b1' || sid === 'speakingpart2b2') {
        var obj = safeJsonParse(kvMap[keys[0]]);
        if (obj && typeof obj === 'object') {
          var topics = Array.isArray(obj.completedTopics) ? obj.completedTopics.length : (obj.completed && typeof obj.completed === 'object' ? Object.keys(obj.completed).length : 0);
          if (topics > 0) return topics + ' chủ đề đã luyện';
        }
      }
      if (sid === 'vsteplistening') {
        var lp = safeJsonParse(kvMap['vstep-listening-progress']);
        if (lp && lp.completedTests) {
          var doneT = Object.keys(lp.completedTests).length;
          if (doneT > 0) return doneT + ' bài nghe đã làm';
        }
      }
      if (sid === 'luyennghechongdiec') {
        var days = keys.filter(function (k) { return k.indexOf('vstep_day_') === 0; }).length;
        if (days > 0) return days + ' ngày đã luyện';
      }
      if (sid === 'luyennghetangcuong') {
        var ans = safeJsonParse(kvMap['vstepListeningAnswers']);
        if (ans && typeof ans === 'object') {
          var cnt = Object.keys(ans).length;
          if (cnt > 0) return cnt + ' bài đã lưu đáp án';
        }
      }
      if (sid === 'vstepreadingmocktests') {
        var hist = safeJsonParse(kvMap['vstep_reading_history']);
        if (Array.isArray(hist) && hist.length) return hist.length + ' lượt thi đã lưu';
        if (kvMap['vstep_saved_exam_progress']) return 'Đang lưu bài thi dở';
      }
      if (sid === 'vstepwritingtask2b1' || sid === 'vstepwritingtask2b2') {
        var eArr = safeJsonParse(kvMap['vstep_completed_essays'] || kvMap['vstep_b2_completed_essays']);
        if (Array.isArray(eArr) && eArr.length) return eArr.length + ' bài luận đã hoàn thành';
      }
      if (sid === 'vstepwritingtask1practice-b1' || sid === 'vstepwritingtask1practice-b2' || sid === 'writingtask1practice-b2nangcao') {
        var lh = safeJsonParse(kvMap['letter_history'] || kvMap['vstep_letters_b2_history']);
        if (Array.isArray(lh) && lh.length) return lh.length + ' lá thư đã lưu';
      }
      if (sid === 'toeiclistening') {
        var aq = safeJsonParse(kvMap['toeic_answered_questions']);
        var qCnt = Array.isArray(aq) ? aq.length : (aq && typeof aq === 'object' ? Object.keys(aq).length : 0);
        if (qCnt > 0) return qCnt + ' câu nghe đã làm';
      }
      if (sid === 'toeicreadingpart5') {
        var r5 = safeJsonParse(kvMap['toeic_reading_progress_v1']);
        if (r5 && typeof r5 === 'object') {
          var p5c = r5.part5 && typeof r5.part5 === 'object' ? Object.keys(r5.part5).length : 0;
          var p6c = r5.part6 && typeof r5.part6 === 'object' ? Object.keys(r5.part6).length : 0;
          var p7c = r5.part7 && typeof r5.part7 === 'object' ? Object.keys(r5.part7).length : 0;
          var totR = p5c + p6c + p7c;
          if (totR > 0) return totR + ' mục đọc đã lưu';
        }
      }
      if (sid === 'toeicwriting') {
        var tw = safeJsonParse(kvMap['toeic_writing_progress']);
        if (tw && typeof tw === 'object') {
          var twCnt = Array.isArray(tw) ? tw.length : Object.keys(tw).length;
          if (twCnt > 0) return twCnt + ' mục đã luyện';
        }
      }
      if (sid === 'toeicplacementtest') {
        var td = safeJsonParse(kvMap['toeic_exam_drafts_v2']);
        if (td && typeof td === 'object' && Object.keys(td).length > 0) return 'Đang lưu bài thi dở (' + Object.keys(td).length + ' đề)';
      }
      if (sid === 'vstepmocktests') {
        return keys.length + ' đề đang lưu tiến độ';
      }
    } catch (_) {}
    return 'Đã sao lưu tiến độ (' + keys.length + ' mục)';
  }

  function buildProgressStudentSlug(name, classCode) {
    var cleanName = stripTones(name).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    var cleanCls = stripTones(normalizeClassCode(classCode)).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!cleanName) return '';
    return cleanCls ? (cleanCls + '__' + cleanName) : cleanName;
  }

  function isKeyManagedByProgressSpec(key, spec, studentNameOpt) {
    if (!key || !spec || spec.nativeCloud) return false;
    if (
      key.indexOf(PROGRESS_VAULT_PREFIX) === 0 ||
      key.indexOf(PROGRESS_OWNER_PREFIX) === 0 ||
      key.indexOf(PROGRESS_META_PREFIX) === 0 ||
      key === PORTAL_SSO_KEY
    ) return false;
    if (spec.excludeExact && spec.excludeExact.indexOf(key) !== -1) return false;

    var matched = false;
    if (spec.exact && spec.exact.indexOf(key) !== -1) matched = true;
    if (!matched && spec.prefixes) {
      for (var i = 0; i < spec.prefixes.length; i++) {
        if (key.indexOf(spec.prefixes[i]) === 0) {
          matched = true;
          break;
        }
      }
    }
    if (!matched) return false;

    // Với web vốn đã đặt tên học viên vào key (perStudentKeys: true), chỉ đồng bộ key khớp tên học viên hiện tại
    if (spec.perStudentKeys && studentNameOpt) {
      var isExactMatch = spec.exact && spec.exact.indexOf(key) !== -1;
      if (!isExactMatch) {
        var nameNorm = stripTones(studentNameOpt).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
        var nameCompact = stripTones(studentNameOpt).replace(/[^a-z0-9]+/g, '');
        var keyLow = String(key).toLowerCase();
        if (nameNorm && keyLow.indexOf(nameNorm) === -1 && (!nameCompact || keyLow.indexOf(nameCompact) === -1)) {
          return false;
        }
      }
    }
    return true;
  }

  function stableProgressHash(kvMap) {
    var keys = Object.keys(kvMap || {}).sort();
    var parts = [];
    for (var i = 0; i < keys.length; i++) {
      parts.push(keys[i] + '=' + String(kvMap[keys[i]]));
    }
    return simpleHash(parts.join('\u0001'));
  }

  var progSync = {
    initialized: false,
    activeSlug: '',
    activeName: '',
    activeClass: '',
    isCloudAllowed: false,
    internalMutation: false,
    pushTimer: null,
    dirty: false,
    origSetItem: null,
    origRemoveItem: null
  };

  function getProgressSpecForSite(siteIdOpt) {
    var sid = String(siteIdOpt || SITE_ID || '').toLowerCase();
    return SITE_PROGRESS_SPECS[sid] || null;
  }

  function rawLocalGet(k) {
    try { return localStorage.getItem(k); } catch (_) { return null; }
  }
  function rawLocalSet(k, v) {
    progSync.internalMutation = true;
    try {
      if (progSync.origSetItem) progSync.origSetItem.call(localStorage, k, v);
      else localStorage.setItem(k, v);
    } catch (_) {}
    progSync.internalMutation = false;
  }
  function rawLocalRemove(k) {
    progSync.internalMutation = true;
    try {
      if (progSync.origRemoveItem) progSync.origRemoveItem.call(localStorage, k);
      else localStorage.removeItem(k);
    } catch (_) {}
    progSync.internalMutation = false;
  }

  function collectActiveProgressMap(spec, studentNameOpt) {
    var out = {};
    var totalBytes = 0;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!isKeyManagedByProgressSpec(k, spec, studentNameOpt)) continue;
        var val = rawLocalGet(k);
        if (val == null || val === '') continue;
        if (val.length > 250000) continue;
        if (totalBytes + val.length > 600000) continue;
        out[k] = val;
        totalBytes += val.length;
      }
    } catch (_) {}
    return out;
  }

  function clearActiveProgressKeys(spec, studentNameOpt) {
    if (spec.perStudentKeys) return;
    var toRemove = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (isKeyManagedByProgressSpec(k, spec, studentNameOpt)) toRemove.push(k);
      }
    } catch (_) {}
    for (var j = 0; j < toRemove.length; j++) {
      rawLocalRemove(toRemove[j]);
    }
  }

  function applyProgressMapToLocal(spec, targetMap, studentNameOpt) {
    clearActiveProgressKeys(spec, studentNameOpt);
    var keys = Object.keys(targetMap || {});
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (!isKeyManagedByProgressSpec(k, spec, studentNameOpt)) continue;
      if (typeof targetMap[k] === 'string') rawLocalSet(k, targetMap[k]);
    }
  }

  function vaultKeyFor(siteId, slug) {
    return PROGRESS_VAULT_PREFIX + String(siteId).toLowerCase() + '__' + slug;
  }
  function ownerKeyFor(spec) {
    return PROGRESS_OWNER_PREFIX + (spec.bucket || SITE_ID);
  }
  function metaKeyFor(siteId, slug) {
    return PROGRESS_META_PREFIX + String(siteId).toLowerCase() + '__' + slug;
  }

  function readLocalVault(siteId, slug) {
    var parsed = safeJsonParse(rawLocalGet(vaultKeyFor(siteId, slug)));
    if (!parsed || typeof parsed !== 'object') return null;
    if (!parsed.data || typeof parsed.data !== 'object') return null;
    return parsed;
  }

  function writeLocalVault(siteId, slug, kvMap, updatedAtMs) {
    var payload = {
      siteId: String(siteId).toLowerCase(),
      slug: slug,
      updatedAt: updatedAtMs || Date.now(),
      data: kvMap || {}
    };
    rawLocalSet(vaultKeyFor(siteId, slug), JSON.stringify(payload));
    rawLocalSet(metaKeyFor(siteId, slug), JSON.stringify({ updatedAt: payload.updatedAt, hash: stableProgressHash(kvMap) }));
    return payload;
  }

  function showProgressSyncToast(text) {
    try {
      if (!document.body) return;
      var old = document.getElementById('vstep-progsync-toast');
      if (old) old.remove();
      var el = document.createElement('div');
      el.id = 'vstep-progsync-toast';
      el.textContent = text;
      el.setAttribute('style', [
        'position:fixed',
        'top:16px',
        'right:16px',
        'z-index:2147483600',
        'padding:10px 15px',
        'border-radius:12px',
        'background:linear-gradient(135deg,#059669,#10b981)',
        'color:#ffffff',
        'font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif',
        'font-size:13px',
        'font-weight:700',
        'box-shadow:0 10px 28px rgba(5,150,105,0.35)',
        'transition:opacity 0.35s ease'
      ].join(';'));
      document.body.appendChild(el);
      setTimeout(function () {
        el.style.opacity = '0';
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 400);
      }, 3200);
    } catch (_) {}
  }

  function pushProgressToCloud(siteId, slug, studentName, classCode, kvMap, updatedAtMs, useKeepalive) {
    if (!siteId || !slug || !kvMap) return Promise.resolve({ ok: false, skipped: true });
    var keyList = Object.keys(kvMap);
    if (!keyList.length) return Promise.resolve({ ok: false, skipped: true });
    var dataJson = JSON.stringify(kvMap);
    if (dataJson.length > 620000) return Promise.resolve({ ok: false, skipped: true });

    var url = PROGRESS_RTDB_BASE + '/' + encodeURIComponent(String(siteId).toLowerCase()) + '/' + encodeURIComponent(slug) + '.json';
    var ts = updatedAtMs || Date.now();
    var summaryText = computeProgressSummaryText(siteId, kvMap);
    var body = JSON.stringify({
      siteId: String(siteId).toLowerCase(),
      siteName: SITE_NAME,
      studentName: studentName || '',
      classCode: normalizeClassCode(classCode || ''),
      updatedAt: ts,
      keyCount: keyList.length,
      summaryText: summaryText,
      dataJson: dataJson
    });

    // Đồng thời ghi 1 bản tóm tắt siêu nhẹ vào vstep_progress_index_v1/<slug>/<siteId> để E-Learning Profile đọc tức thì
    var idxUrl = PROGRESS_INDEX_RTDB_BASE + '/' + encodeURIComponent(slug) + '/' + encodeURIComponent(String(siteId).toLowerCase()) + '.json';
    var idxBody = JSON.stringify({
      siteId: String(siteId).toLowerCase(),
      siteName: SITE_NAME,
      studentName: studentName || '',
      classCode: normalizeClassCode(classCode || ''),
      updatedAt: ts,
      keyCount: keyList.length,
      summaryText: summaryText
    });
    try {
      fetch(idxUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: idxBody,
        keepalive: !!useKeepalive
      }).catch(function () {});
    } catch (_) {}

    return fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: body,
      keepalive: !!useKeepalive
    }).then(function (res) {
      return { ok: res.ok, status: res.status };
    }).catch(function () {
      return { ok: false };
    });
  }

  function pullProgressFromCloud(siteId, slug) {
    if (!siteId || !slug) return Promise.resolve(null);
    var url = PROGRESS_RTDB_BASE + '/' + encodeURIComponent(String(siteId).toLowerCase()) + '/' + encodeURIComponent(slug) + '.json';
    return fetch(url, { cache: 'no-store' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (doc) {
        if (!doc || typeof doc !== 'object' || typeof doc.dataJson !== 'string') return null;
        var parsed = safeJsonParse(doc.dataJson);
        if (!parsed || typeof parsed !== 'object') return null;
        return {
          updatedAt: Number(doc.updatedAt) || 0,
          data: parsed
        };
      })
      .catch(function () { return null; });
  }

  function triggerSafeOneShotReload(siteId, slug, studentName) {
    var guardKey = 'vstep_prog_reloaded_v1_' + String(siteId).toLowerCase() + '_' + slug;
    if (safeStorageGet(sessionStorage, guardKey) === '1') return false;
    safeStorageSet(sessionStorage, guardKey, '1');
    safeStorageSet(sessionStorage, 'vstep_prog_toast_v1_' + String(siteId).toLowerCase(), studentName || '');
    try { window.location.reload(); } catch (_) {}
    return true;
  }

  function flushCurrentProgress(useKeepalive) {
    var spec = getProgressSpecForSite(SITE_ID);
    if (!spec || spec.nativeCloud || !progSync.activeSlug) return;
    progSync.dirty = false;
    if (progSync.pushTimer) {
      clearTimeout(progSync.pushTimer);
      progSync.pushTimer = null;
    }
    var currentMap = collectActiveProgressMap(spec, progSync.activeName);
    var nowMs = Date.now();
    writeLocalVault(SITE_ID, progSync.activeSlug, currentMap, nowMs);
    if (progSync.isCloudAllowed && Object.keys(currentMap).length > 0) {
      pushProgressToCloud(SITE_ID, progSync.activeSlug, progSync.activeName, progSync.activeClass, currentMap, nowMs, !!useKeepalive);
    }
  }

  function scheduleProgressPush() {
    if (!progSync.activeSlug) return;
    progSync.dirty = true;
    if (progSync.pushTimer) clearTimeout(progSync.pushTimer);
    progSync.pushTimer = setTimeout(function () {
      flushCurrentProgress(false);
    }, 1800);
  }

  function installStorageHookForProgress(spec) {
    if (progSync.origSetItem || !window.Storage || !Storage.prototype) return;
    progSync.origSetItem = Storage.prototype.setItem;
    progSync.origRemoveItem = Storage.prototype.removeItem;

    Storage.prototype.setItem = function (key, value) {
      progSync.origSetItem.call(this, key, value);
      if (this === localStorage && !progSync.internalMutation && progSync.activeSlug) {
        if (isKeyManagedByProgressSpec(String(key || ''), spec, progSync.activeName)) {
          scheduleProgressPush();
        }
      }
    };

    Storage.prototype.removeItem = function (key) {
      progSync.origRemoveItem.call(this, key);
      if (this === localStorage && !progSync.internalMutation && progSync.activeSlug) {
        if (isKeyManagedByProgressSpec(String(key || ''), spec, progSync.activeName)) {
          scheduleProgressPush();
        }
      }
    };
  }

  function resolveIdentityForProgressSync() {
    // 1. Giáo viên / Demo vẫn được cô lập local vault riêng để không ghi đè bài học viên thật
    var sso = readPortalSSO();
    if (isMarkedTeacherSession() || (sso && sso.isTeacher)) {
      return { name: 'PTMN', classCode: 'GV', isCloudAllowed: false };
    }
    if (sso && !sso.isTeacher && (sso.isDemo || String(sso.classCode || '').toUpperCase() === 'DEMO')) {
      return { name: sso.studentName || 'Demo', classCode: 'DEMO', isCloudAllowed: false };
    }
    if (sso && !sso.isTeacher && sso.studentName && !isPlaceholderName(sso.studentName)) {
      return { name: sso.studentName, classCode: sso.classCode || '', isCloudAllowed: true };
    }
    var det = detectStudentIdentity();
    if (det && det.name && !isPlaceholderName(det.name)) {
      var isT = isTeacherAccount(det.name, det.classCode);
      var isDemo = String(det.classCode || '').toUpperCase() === 'DEMO';
      return { name: det.name, classCode: det.classCode || '', isCloudAllowed: !isT && !isDemo };
    }
    return null;
  }

  function activateProgressSyncForIdentity(identity, isAfterInitialLoad) {
    var spec = getProgressSpecForSite(SITE_ID);
    if (!spec || spec.nativeCloud || !identity || !identity.name) return;

    var slug = buildProgressStudentSlug(identity.name, identity.classCode);
    if (!slug) return;
    if (progSync.activeSlug === slug) return;

    installStorageHookForProgress(spec);

    var ownerStorageKey = ownerKeyFor(spec);
    var desiredOwnerToken = String(SITE_ID).toLowerCase() + '|' + slug;
    var prevOwnerToken = rawLocalGet(ownerStorageKey) || '';

    var beforeMap = collectActiveProgressMap(spec, identity.name);
    var beforeHash = stableProgressHash(beforeMap);
    var localChanged = false;

    // 1. Nếu trước đó là học viên KHÁC (hoặc web khác dùng chung key) trên cùng trình duyệt -> cất bài cũ vào vault & đổi sang vault học viên mới
    if (!spec.perStudentKeys && prevOwnerToken && prevOwnerToken !== desiredOwnerToken) {
      var parts = prevOwnerToken.split('|');
      var prevSite = parts[0] || String(SITE_ID).toLowerCase();
      var prevSlug = parts[1] || '';
      if (prevSlug) {
        var prevActiveMap = collectActiveProgressMap(spec, null);
        if (Object.keys(prevActiveMap).length > 0) {
          writeLocalVault(prevSite, prevSlug, prevActiveMap, Date.now());
          if (prevSlug.indexOf('gv__') !== 0 && prevSlug.indexOf('demo__') !== 0) {
            pushProgressToCloud(prevSite, prevSlug, '', '', prevActiveMap, Date.now(), false);
          }
        }
      }
      var myVault = readLocalVault(SITE_ID, slug);
      applyProgressMapToLocal(spec, myVault ? myVault.data : {}, identity.name);
      var afterSwapHash = stableProgressHash(collectActiveProgressMap(spec, identity.name));
      if (afterSwapHash !== beforeHash) localChanged = true;
    }

    rawLocalSet(ownerStorageKey, desiredOwnerToken);
    progSync.activeSlug = slug;
    progSync.activeName = identity.name;
    progSync.activeClass = identity.classCode || '';
    progSync.isCloudAllowed = !!identity.isCloudAllowed;

    // Đảm bảo dữ liệu local hiện tại của học viên có bản ghi vault
    var curMap = collectActiveProgressMap(spec, identity.name);
    var curMeta = safeJsonParse(rawLocalGet(metaKeyFor(SITE_ID, slug))) || {};
    var localUpdatedAt = Number(curMeta.updatedAt) || 0;
    if (Object.keys(curMap).length > 0 && !localUpdatedAt) {
      localUpdatedAt = Date.now();
      writeLocalVault(SITE_ID, slug, curMap, localUpdatedAt);
    }

    // 2. Đồng bộ 2 chiều với Firebase RTDB (chỉ cho học viên thật)
    if (progSync.isCloudAllowed) {
      pullProgressFromCloud(SITE_ID, slug).then(function (cloudSnap) {
        if (progSync.activeSlug !== slug) return;
        var latestLocalMap = collectActiveProgressMap(spec, identity.name);
        var latestLocalKeys = Object.keys(latestLocalMap);
        var latestLocalHash = stableProgressHash(latestLocalMap);

        var cloudData = cloudSnap && cloudSnap.data ? cloudSnap.data : null;
        var cloudKeys = cloudData ? Object.keys(cloudData) : [];
        var cloudUpdatedAt = cloudSnap ? (Number(cloudSnap.updatedAt) || 0) : 0;

        if (cloudKeys.length > 0) {
          var cloudHash = stableProgressHash(cloudData);
          var shouldRestoreCloud = (latestLocalKeys.length === 0) || (cloudUpdatedAt > localUpdatedAt && cloudHash !== latestLocalHash);
          if (shouldRestoreCloud) {
            applyProgressMapToLocal(spec, cloudData, identity.name);
            writeLocalVault(SITE_ID, slug, cloudData, cloudUpdatedAt || Date.now());
            if (!triggerSafeOneShotReload(SITE_ID, slug, identity.name)) {
              showProgressSyncToast('☁️ Đã đồng bộ tiến độ của ' + identity.name);
            }
            return;
          }
        }

        // Nếu máy có tiến độ mà cloud chưa có (hoặc máy mới hơn) -> đẩy lên cloud ngay
        if (latestLocalKeys.length > 0 && (cloudKeys.length === 0 || localUpdatedAt > cloudUpdatedAt)) {
          pushProgressToCloud(SITE_ID, slug, identity.name, identity.classCode, latestLocalMap, localUpdatedAt || Date.now(), false);
        }

        if (localChanged && isAfterInitialLoad) {
          triggerSafeOneShotReload(SITE_ID, slug, identity.name);
        }
      });
    } else if (localChanged && isAfterInitialLoad) {
      triggerSafeOneShotReload(SITE_ID, slug, identity.name);
    }
  }

  function initUnifiedProgressSync() {
    var spec = getProgressSpecForSite(SITE_ID);
    if (!spec || spec.nativeCloud) return;

    // Hiển thị thông báo nhỏ nếu vừa khôi phục tiến độ từ máy khác
    var toastKey = 'vstep_prog_toast_v1_' + String(SITE_ID).toLowerCase();
    var restoredName = safeStorageGet(sessionStorage, toastKey);
    if (restoredName) {
      safeStorageRemove(sessionStorage, toastKey);
      var showNow = function () { showProgressSyncToast('☁️ Đã khôi phục tiến độ làm bài của ' + restoredName); };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showNow);
      else setTimeout(showNow, 400);
    }

    // Chạy ngay nếu đã nhận diện được học viên (SSO)
    var initId = resolveIdentityForProgressSync();
    if (initId) {
      activateProgressSyncForIdentity(initId, true);
    }

    // Theo dõi trường hợp học viên đăng nhập thủ công qua modal của trang
    setInterval(function () {
      var id = resolveIdentityForProgressSync();
      if (id) activateProgressSyncForIdentity(id, true);
    }, 1800);

    // Đảm bảo lưu ngay lên cloud khi chuyển tab hoặc đóng trình duyệt
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden' && progSync.dirty) {
        flushCurrentProgress(true);
      }
    });
    window.addEventListener('pagehide', function () {
      if (progSync.dirty) flushCurrentProgress(true);
    });
  }
  initUnifiedProgressSync();

  window.VstepAccessTracker = {
    setContent: function (text) {
      if (isMarkedTeacherSession()) return;
      if (!sessionState) {
        var id = detectStudentIdentity();
        if (id) loadOrCreateSession(id);
      }
      if (sessionState && recordContentItem(text)) scheduleFlush(2500);
    },
    setResult: function (text) {
      if (isMarkedTeacherSession()) return;
      if (!sessionState) {
        var id = detectStudentIdentity();
        if (id) loadOrCreateSession(id);
      }
      if (sessionState && recordResultItem(text)) scheduleFlush(1500);
    },
    submitWork: function (opts) {
      if (isMarkedTeacherSession()) return;
      if (!sessionState) {
        var id = detectStudentIdentity();
        if (id) loadOrCreateSession(id);
      }
      if (sessionState && opts) sendSubmissionPayload(opts, false);
    },
    openTeacherManager: openTeacherManagerModal,
    flushProgress: function () {
      flushCurrentProgress(false);
    },
    flush: function () {
      flushCurrentProgress(false);
      sendToSheet(true, false);
    }
  };
})();
