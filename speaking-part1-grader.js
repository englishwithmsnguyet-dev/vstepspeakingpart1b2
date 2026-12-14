// ============================================================================
// VSTEP SPEAKING PART 01 (B1 & B2) — AI GRADING MODULE (TRỢ LÝ MISS NGUYỆT)
// Phạm vi: CHỈ gắn trong phòng thi "Luyện Tập Theo Chủ Đề" (openFullTopicExamModal)
// Giới hạn: Mỗi học viên tối đa 2 lượt gửi chấm điểm / ngày (giờ VN), trả bài sau 4 giờ.
// Giáo viên (PTMN / GV): Không giới hạn lượt chấm + nút mở Trang Giáo viên.
// ============================================================================

(function () {
  // --------------------------------------------------------------------------
  // PURE HELPERS (testable in Node & Browser)
  // --------------------------------------------------------------------------
  function getVnDateKey(dateInput) {
    const d = dateInput ? new Date(dateInput) : new Date();
    if (isNaN(d.getTime())) return "";
    try {
      const fmt = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Ho_Chi_Minh",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      });
      const out = fmt.format(d);
      if (/^\d{4}-\d{2}-\d{2}$/.test(out)) return out;
    } catch (e) {}
    const vnMs = d.getTime() + 7 * 3600 * 1000;
    const vd = new Date(vnMs);
    const pad = n => (n < 10 ? "0" + n : "" + n);
    return `${vd.getUTCFullYear()}-${pad(vd.getUTCMonth() + 1)}-${pad(vd.getUTCDate())}`;
  }

  function computePart1TestId(topicId, testIdBase) {
    const base = Number(testIdBase) || 300;
    const tid = Math.max(1, Math.min(299, parseInt(String(topicId || 1), 10) || 1));
    return base + tid;
  }

  function isTeacherIdentity(identity) {
    if (!identity) return false;
    if (identity.isTeacher === true) return true;
    const cls = String(identity.classCode || "").trim().toUpperCase();
    const name = String(identity.name || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase()
      .trim();
    if (cls === "GV" || cls === "TEACHER") return true;
    if (name === "ptmn" || name === "co nguyet" || name === "miss nguyet") return true;
    return false;
  }

  function computeDailyQuota(opts) {
    const o = opts || {};
    const dailyLimit = Math.max(1, Number(o.dailyLimit) || 2);
    if (o.isTeacher) {
      return {
        isTeacher: true,
        used: 0,
        serverUsed: 0,
        localUsed: 0,
        remaining: Infinity,
        allowed: true,
        limit: dailyLimit
      };
    }
    const todayKey = o.todayVnKey || getVnDateKey(new Date());
    const minId = Number(o.rangeMin) || 301;
    const maxId = Number(o.rangeMax) || 899;
    const items = Array.isArray(o.serverItems) ? o.serverItems : [];
    const serverUsed = items.filter(it => {
      if (!it) return false;
      const tid = Number(it.test_id);
      if (!Number.isFinite(tid) || tid < minId || tid > maxId) return false;
      if (it.state === "no_audio") return false;
      return getVnDateKey(it.submitted_at) === todayKey;
    }).length;
    const localUsed = Math.max(0, Number(o.localUsedCount) || 0);
    const used = Math.max(serverUsed, localUsed);
    const remaining = Math.max(0, dailyLimit - used);
    return {
      isTeacher: false,
      used,
      serverUsed,
      localUsed,
      remaining,
      allowed: remaining > 0,
      limit: dailyLimit
    };
  }

  function getEffectivePart1Band(item) {
    if (!item || !item.review_json) return "";
    const rj = item.review_json;
    const tOv = rj.teacher_override && typeof rj.teacher_override === "object" ? rj.teacher_override : null;
    if (tOv) {
      if (tOv.parts && tOv.parts.part1 && String(tOv.parts.part1.band || "").trim()) {
        return String(tOv.parts.part1.band).trim();
      }
      if (tOv.approved_part_bands && String(tOv.approved_part_bands.part1 || "").trim()) {
        return String(tOv.approved_part_bands.part1).trim();
      }
      if (String(tOv.overall_band || "").trim()) return String(tOv.overall_band).trim();
      if (String(tOv.approved_band || "").trim()) return String(tOv.approved_band).trim();
    }
    const p1 = rj.parts && rj.parts.part1 ? rj.parts.part1 : null;
    if (p1 && !p1.skipped && String(p1.estimated_band || "").trim()) {
      return String(p1.estimated_band).trim();
    }
    return String(rj.estimated_band || "").trim();
  }

  function buildPart1PromptText(topic1, topic2) {
    const formatOne = (t, numLabel) => {
      if (!t) return "";
      const qs = Array.isArray(t.questions) ? t.questions : [];
      const lines = qs.map((q, idx) => `- Q${idx + 1}: ${String(q.question || "").replace(/<[^>]*>?/gm, " ").replace(/\s+/g, " ").trim()}`);
      return `${numLabel}${String(t.title || "").trim()}\n${lines.join("\n")}`;
    };
    if (topic2 && topic2.id !== (topic1 && topic1.id)) {
      return `${formatOne(topic1, "Topic 1: ")}\n\n${formatOne(topic2, "Topic 2: ")}`;
    }
    return formatOne(topic1, "");
  }

  const HELPERS = {
    getVnDateKey,
    computePart1TestId,
    isTeacherIdentity,
    computeDailyQuota,
    getEffectivePart1Band,
    buildPart1PromptText
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = HELPERS;
  }
  if (typeof window === "undefined" || typeof document === "undefined") {
    return;
  }

  // --------------------------------------------------------------------------
  // BROWSER RUNTIME
  // --------------------------------------------------------------------------
  const CFG = window.VSTEP_SPEAKING_GRADER_CONFIG || {};
  const TARGET_LEVEL = String(CFG.targetLevel || "B1").toUpperCase() === "B2" ? "B2" : "B1";
  const SITE_LABEL = String(CFG.siteLabel || `Speaking Part 01 (${TARGET_LEVEL})`);
  const RELEASE_HOURS = Number(CFG.releaseDelayHours) || 4;
  const DAILY_LIMIT = Math.max(1, Number(CFG.dailyLimit) || 2);
  const TEST_ID_BASE = Number(CFG.testIdBase) || (TARGET_LEVEL === "B2" ? 600 : 300);
  const TEST_ID_MIN = Number(CFG.testIdMin) || TEST_ID_BASE + 1;
  const TEST_ID_MAX = Number(CFG.testIdMax) || TEST_ID_BASE + 299;
  const QUOTA_RANGE_MIN = Number(CFG.part1QuotaRangeMin) || 301;
  const QUOTA_RANGE_MAX = Number(CFG.part1QuotaRangeMax) || 899;
  const EDGE_FN = String(CFG.edgeFunctionName || "swift-worker").trim();
  const TEACHER_URL = String(
    CFG.teacherPageUrl || "https://englishwithmsnguyet-dev.github.io/vstepspeakingmocktests/teacher-grading.html"
  );

  function getBaseUrl() {
    return String(CFG.url || "").trim().replace(/\/+$/, "");
  }
  function getAnonKey() {
    return String(CFG.anonKey || "").trim();
  }
  function isConfigured() {
    const u = getBaseUrl();
    const k = getAnonKey();
    return Boolean(u && k && !u.includes("THAY-BANG") && !k.includes("THAY-BANG"));
  }
  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function formatDateTime(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    const pad = n => (n < 10 ? "0" + n : "" + n);
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function formatRemainingTime(isoReleaseAt) {
    if (!isoReleaseAt) return "";
    const targetMs = new Date(isoReleaseAt).getTime();
    if (isNaN(targetMs)) return "";
    const diffMs = targetMs - Date.now();
    if (diffMs <= 0) return "";
    const totalMins = Math.ceil(diffMs / 60000);
    const hours = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    if (hours > 0 && mins > 0) return `${hours} giờ ${mins} phút`;
    if (hours > 0) return `${hours} giờ`;
    return `${Math.max(1, mins)} phút`;
  }

  function getStudentIdentity() {
    try {
      if (typeof window.getPart1StudentIdentity === "function") {
        const info = window.getPart1StudentIdentity() || {};
        const name = String(info.name || "").trim();
        const classCode = String(info.classCode || "").trim().toUpperCase();
        const isTeacher = isTeacherIdentity({ name, classCode, isTeacher: Boolean(info.isTeacher) });
        if (name && name !== "Khách" && name !== "Guest") {
          return { name, classCode, isTeacher };
        }
      }
    } catch (e) {}

    const st = window.state || {};
    const name = String(st.studentName || "").trim();
    const classCode = String(st.studentClass || "").trim().toUpperCase();
    const isTeacher = isTeacherIdentity({
      name,
      classCode,
      isTeacher: st.userRole === "teacher" || window._currentUserRole === "teacher"
    });
    if (name && name !== "Khách" && name !== "Guest") {
      return { name, classCode, isTeacher };
    }
    return { name: "", classCode: "", isTeacher: false };
  }

  function isLoggedIn() {
    const id = getStudentIdentity();
    if (!id.name) return false;
    const wm = document.getElementById("welcome-modal");
    if (wm && !wm.classList.contains("hidden") && wm.style.display !== "none" && wm.style.opacity !== "0") {
      return false;
    }
    return true;
  }

  function getQuotaStorageKey(identity, dateKey) {
    const safeName = String((identity && identity.name) || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
    const safeClass = String((identity && identity.classCode) || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_");
    return `vstep_p1_grade_quota_v1_${safeClass}_${safeName}_${dateKey || getVnDateKey(new Date())}`;
  }

  function readLocalQuotaCount(identity) {
    if (!identity || !identity.name) return 0;
    try {
      const raw = localStorage.getItem(getQuotaStorageKey(identity, getVnDateKey(new Date())));
      return Math.max(0, parseInt(raw || "0", 10) || 0);
    } catch (e) {
      return 0;
    }
  }

  function bumpLocalQuotaCount(identity, minVal) {
    if (!identity || !identity.name) return;
    try {
      const key = getQuotaStorageKey(identity, getVnDateKey(new Date()));
      const cur = Math.max(0, parseInt(localStorage.getItem(key) || "0", 10) || 0);
      const next = Math.max(cur + 1, Number(minVal) || 0);
      localStorage.setItem(key, String(next));
    } catch (e) {}
  }

  async function callEdgeFunction(payload) {
    if (!isConfigured()) {
      return { ok: false, error: "Chưa cấu hình máy chủ chấm điểm trong speaking-grader-config.js." };
    }
    try {
      const res = await fetch(`${getBaseUrl()}/functions/v1/${EDGE_FN}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: getAnonKey()
        },
        body: JSON.stringify(payload)
      });
      const raw = await res.text().catch(() => "");
      let parsed = null;
      try {
        parsed = raw ? JSON.parse(raw) : null;
      } catch (e) {}
      if (!res.ok || !parsed || parsed.ok !== true) {
        const msg = (parsed && (parsed.error || parsed.message)) || raw.slice(0, 200) || `HTTP ${res.status}`;
        return { ok: false, error: msg };
      }
      return parsed;
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : "Lỗi kết nối máy chủ chấm bài." };
    }
  }

  // --------------------------------------------------------------------------
  // AUDIO CLEANING & MP3 COMPRESSION (16kHz mono 32kbps MP3, WAV fallback)
  // --------------------------------------------------------------------------
  let lamejsLoadPromise = null;
  function loadLameJsOnce() {
    if (window.lamejs && typeof window.lamejs.Mp3Encoder === "function") {
      return Promise.resolve(window.lamejs);
    }
    if (lamejsLoadPromise) return lamejsLoadPromise;
    lamejsLoadPromise = new Promise(resolve => {
      try {
        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/lamejs@1.2.1/lame.min.js";
        script.async = true;
        const timer = setTimeout(() => resolve(null), 4500);
        script.onload = () => {
          clearTimeout(timer);
          resolve(window.lamejs && typeof window.lamejs.Mp3Encoder === "function" ? window.lamejs : null);
        };
        script.onerror = () => {
          clearTimeout(timer);
          resolve(null);
        };
        document.head.appendChild(script);
      } catch (e) {
        resolve(null);
      }
    });
    return lamejsLoadPromise;
  }

  function encodeInt16MonoToMp3Blob(int16Samples, sampleRate, kbps) {
    if (!window.lamejs || typeof window.lamejs.Mp3Encoder !== "function") return null;
    try {
      const encoder = new window.lamejs.Mp3Encoder(1, sampleRate, kbps || 32);
      const mp3Chunks = [];
      const blockSize = 1152;
      for (let i = 0; i < int16Samples.length; i += blockSize) {
        const slice = int16Samples.subarray(i, Math.min(int16Samples.length, i + blockSize));
        const encoded = encoder.encodeBuffer(slice);
        if (encoded && encoded.length > 0) mp3Chunks.push(new Uint8Array(encoded));
      }
      const flushed = encoder.flush();
      if (flushed && flushed.length > 0) mp3Chunks.push(new Uint8Array(flushed));
      if (mp3Chunks.length === 0) return null;
      return new Blob(mp3Chunks, { type: "audio/mpeg" });
    } catch (e) {
      return null;
    }
  }

  async function convertBlobToCleanAudio16k(blob) {
    if (!blob || !(blob instanceof Blob) || blob.size < 200) return blob;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!AudioCtx || !OfflineCtx) return blob;
    try {
      const lameReadyPromise = loadLameJsOnce();
      const ab = await blob.arrayBuffer();
      const ctx = new AudioCtx();
      const decoded = await ctx.decodeAudioData(ab.slice(0));
      await ctx.close().catch(() => {});
      if (!decoded || !decoded.duration || decoded.duration <= 0) return blob;

      const targetRate = 16000;
      const frameCount = Math.max(1, Math.ceil(decoded.duration * targetRate));
      const offline = new OfflineCtx(1, frameCount, targetRate);
      const src = offline.createBufferSource();
      src.buffer = decoded;

      const highPass = offline.createBiquadFilter();
      highPass.type = "highpass";
      highPass.frequency.value = 80;
      highPass.Q.value = 0.707;

      const compressor = offline.createDynamicsCompressor();
      compressor.threshold.value = -28;
      compressor.knee.value = 24;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.15;

      src.connect(highPass);
      highPass.connect(compressor);
      compressor.connect(offline.destination);
      src.start(0);
      const rendered = await offline.startRendering();

      const samples = rendered.getChannelData(0);
      const frameLen = 800;
      const activeRms = [];
      for (let start = 0; start < samples.length; start += frameLen) {
        const end = Math.min(samples.length, start + frameLen);
        let sumSq = 0;
        for (let i = start; i < end; i++) sumSq += samples[i] * samples[i];
        const rms = Math.sqrt(sumSq / Math.max(1, end - start));
        if (rms > 0.003) activeRms.push(rms);
      }

      let gain = 1.0;
      if (activeRms.length > 0) {
        activeRms.sort((a, b) => a - b);
        const refRms = activeRms[Math.min(activeRms.length - 1, Math.floor(activeRms.length * 0.65))];
        if (refRms > 0.003 && refRms < 0.18) {
          gain = Math.min(14.0, 0.18 / refRms);
        }
      }

      const int16 = new Int16Array(samples.length);
      for (let i = 0; i < samples.length; i++) {
        const x = samples[i] * gain;
        const absX = Math.abs(x);
        const limited = absX <= 0.85 ? x : Math.sign(x) * (0.85 + 0.15 * Math.tanh((absX - 0.85) / 0.15));
        const s = Math.max(-1, Math.min(1, limited));
        int16[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
      }

      await lameReadyPromise;
      const mp3Blob = encodeInt16MonoToMp3Blob(int16, targetRate, 32);
      if (mp3Blob && mp3Blob.size >= 200) {
        mp3Blob._durationSec = Math.max(1, Math.round(decoded.duration));
        return mp3Blob;
      }

      const dataSize = int16.length * 2;
      const wavBuf = new ArrayBuffer(44 + dataSize);
      const view = new DataView(wavBuf);
      const writeStr = (off, s) => {
        for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
      };
      writeStr(0, "RIFF");
      view.setUint32(4, 36 + dataSize, true);
      writeStr(8, "WAVE");
      writeStr(12, "fmt ");
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, targetRate, true);
      view.setUint32(28, targetRate * 2, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      writeStr(36, "data");
      view.setUint32(40, dataSize, true);
      new Uint8Array(wavBuf, 44).set(new Uint8Array(int16.buffer));
      const wavBlob = new Blob([wavBuf], { type: "audio/wav" });
      wavBlob._durationSec = Math.max(1, Math.round(decoded.duration));
      return wavBlob;
    } catch (e) {
      return blob;
    }
  }

  // --------------------------------------------------------------------------
  // TTS PLAYBACK FOR REVIEW MODAL (GEMINI STUDIO TTS + BROWSER FALLBACK)
  // --------------------------------------------------------------------------
  const ttsBlobUrlCache = {};
  let activeTtsAudio = null;
  let activeTtsBtn = null;
  let activeTtsOrigHtml = "";
  let ttsReqSeq = 0;

  function stopActiveTts() {
    ttsReqSeq++;
    if (activeTtsAudio) {
      try {
        activeTtsAudio.pause();
        activeTtsAudio.currentTime = 0;
      } catch (e) {}
      activeTtsAudio = null;
    }
    if ("speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {}
    }
    if (activeTtsBtn) {
      activeTtsBtn.innerHTML = activeTtsOrigHtml;
      activeTtsBtn.disabled = false;
      activeTtsBtn = null;
      activeTtsOrigHtml = "";
    }
  }

  function pcmBase64ToWavUrl(base64Str, mimeType) {
    const m = String(mimeType || "").toLowerCase();
    const binary = atob(base64Str);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    if (m.includes("wav") || m.includes("mpeg") || m.includes("mp3") || m.includes("ogg")) {
      return URL.createObjectURL(new Blob([bytes], { type: m.split(";")[0] || "audio/wav" }));
    }
    const rateMatch = m.match(/rate=(\d+)/);
    const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
    const dataSize = bytes.byteLength;
    const wavBuf = new ArrayBuffer(44 + dataSize);
    const view = new DataView(wavBuf);
    const writeStr = (off, s) => {
      for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
    };
    writeStr(0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, dataSize, true);
    new Uint8Array(wavBuf, 44).set(bytes);
    return URL.createObjectURL(new Blob([wavBuf], { type: "audio/wav" }));
  }

  function playBrowserFallbackTts(cleanText, triggerBtn, seqId) {
    if (!("speechSynthesis" in window)) {
      if (triggerBtn && activeTtsBtn === triggerBtn) stopActiveTts();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(cleanText);
      u.lang = "en-US";
      u.rate = 0.94;
      const voices = window.speechSynthesis.getVoices() || [];
      const en = voices.find(v => /Google US English|Samantha|Ava|Aria|Jenny/i.test(v.name || "")) || voices.find(v => /^en[-_]US/i.test(v.lang || ""));
      if (en) u.voice = en;
      if (triggerBtn && seqId === ttsReqSeq) triggerBtn.innerHTML = "⏹ Dừng";
      u.onend = () => { if (seqId === ttsReqSeq) stopActiveTts(); };
      u.onerror = () => { if (seqId === ttsReqSeq) stopActiveTts(); };
      window.speechSynthesis.speak(u);
    } catch (e) {
      if (seqId === ttsReqSeq) stopActiveTts();
    }
  }

  async function speakEnglishText(rawText, triggerBtn) {
    const clean = String(rawText || "").replace(/<[^>]*>?/gm, " ").replace(/\s+/g, " ").trim();
    if (!clean) return;
    if (triggerBtn && activeTtsBtn === triggerBtn) {
      stopActiveTts();
      return;
    }
    stopActiveTts();
    const mySeq = ++ttsReqSeq;
    const origHtml = triggerBtn ? triggerBtn.innerHTML : "";
    if (triggerBtn) {
      activeTtsBtn = triggerBtn;
      activeTtsOrigHtml = origHtml;
    }
    const playUrl = url => {
      if (mySeq !== ttsReqSeq) return;
      const audio = new Audio(url);
      activeTtsAudio = audio;
      if (triggerBtn) triggerBtn.innerHTML = "⏹ Dừng";
      audio.onended = () => { if (mySeq === ttsReqSeq) stopActiveTts(); };
      audio.onerror = () => { if (mySeq === ttsReqSeq) playBrowserFallbackTts(clean, triggerBtn, mySeq); };
      audio.play().catch(() => { if (mySeq === ttsReqSeq) playBrowserFallbackTts(clean, triggerBtn, mySeq); });
    };
    if (ttsBlobUrlCache[clean]) {
      playUrl(ttsBlobUrlCache[clean]);
      return;
    }
    if (isConfigured()) {
      if (triggerBtn) triggerBtn.innerHTML = "⏳ Đang tạo giọng...";
      const res = await callEdgeFunction({ action: "tts", text: clean, voice: "Aoede" });
      if (mySeq !== ttsReqSeq) return;
      if (res.ok && res.audio_base64) {
        try {
          const wavUrl = pcmBase64ToWavUrl(res.audio_base64, res.mime_type);
          ttsBlobUrlCache[clean] = wavUrl;
          playUrl(wavUrl);
          return;
        } catch (e) {}
      }
    }
    playBrowserFallbackTts(clean, triggerBtn, mySeq);
  }

  // --------------------------------------------------------------------------
  // PART 1 FOCUSED REVIEW RENDERER (NO EMPTY PART 2 / PART 3 TABS)
  // --------------------------------------------------------------------------
  function getBandToneClass(band) {
    const low = String(band || "").toLowerCase();
    if (low.includes("chưa đạt")) return "band-below";
    if (low.includes("xấp xỉ")) return "band-approx";
    return "band-achieved";
  }

  function getCategoryClass(cat) {
    const low = String(cat || "").toLowerCase();
    if (low.includes("vietlish") || low.includes("việt")) return "vietlish";
    if (low.includes("từ vựng") || low.includes("tự nhiên") || low.includes("vocab")) return "vocab";
    return "grammar";
  }

  function renderSpeakMiniBtn(text, label) {
    const clean = String(text || "").trim();
    if (!clean) return "";
    return `<button type="button" class="sg-speak-btn" data-sg-speak="${escapeHtml(clean)}">🔊 ${escapeHtml(label || "Nghe")}</button>`;
  }

  function buildInlineHighlightedTranscript(text, corrections) {
    const clean = String(text || "").trim();
    const list = Array.isArray(corrections) ? corrections : [];
    if (!clean) {
      return `<span style="color:#b91c1c;font-style:italic;font-weight:600;">(Bài nói quá nhỏ hoặc hệ thống chưa nhận diện rõ lời nói trong bản ghi âm này)</span>`;
    }
    if (list.length === 0) return `“${escapeHtml(clean)}”`;

    const lower = clean.toLowerCase();
    const occupied = [];
    const matches = [];
    const overlaps = (s, e) => occupied.some(r => s < r.end && e > r.start);

    list.forEach((c, idx) => {
      const needle = String(c.original || "").trim();
      if (!needle) return;
      const num = c.id || idx + 1;
      let from = 0;
      while (from < clean.length) {
        let pos = clean.indexOf(needle, from);
        if (pos === -1) pos = lower.indexOf(needle.toLowerCase(), from);
        if (pos === -1) break;
        const end = pos + needle.length;
        if (!overlaps(pos, end)) {
          occupied.push({ start: pos, end });
          matches.push({
            start: pos,
            end,
            num,
            original: clean.slice(pos, end),
            corrected: String(c.corrected || ""),
            explanation: String(c.explanation_vi || "")
          });
          break;
        }
        from = pos + 1;
      }
    });

    if (matches.length === 0) return `“${escapeHtml(clean)}”`;
    matches.sort((a, b) => a.start - b.start);

    let out = "“";
    let cursor = 0;
    matches.forEach(m => {
      if (m.start > cursor) out += escapeHtml(clean.slice(cursor, m.start));
      out += `<span title="${escapeHtml(`#${m.num}: ${m.explanation}`)}"><del class="sg-del">${escapeHtml(m.original)}</del><ins class="sg-ins">${escapeHtml(m.corrected)}</ins><sup class="sg-sup">[${m.num}]</sup></span>`;
      cursor = m.end;
    });
    if (cursor < clean.length) out += escapeHtml(clean.slice(cursor));
    out += "”";
    return out;
  }

  function renderTeacherOverridePart1Html(tOv) {
    if (!tOv || typeof tOv !== "object") return "";
    const decision = String(tOv.decision || "");
    const p1Ov = tOv.parts && tOv.parts.part1 ? tOv.parts.part1 : {};
    const p1Band = String(p1Ov.band || "").trim();
    const p1Comment = String(p1Ov.comment || "").trim();
    const approvedNote = String(tOv.approved_comment || "").trim();
    const approvedBand = String(
      (tOv.approved_part_bands && tOv.approved_part_bands.part1) || tOv.approved_band || ""
    ).trim();

    let html = "";
    if (decision === "approved") {
      html += `
        <div class="sg-alert success" style="margin-top:0;margin-bottom:12px;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span>✅ <strong>Cô Nguyệt đã kiểm tra và duyệt bài sửa này.</strong></span>
            ${approvedBand ? `<span class="sg-badge ${getBandToneClass(approvedBand)}">Kết luận GV: ${escapeHtml(approvedBand)}</span>` : ""}
          </div>
          ${approvedNote ? `<div style="margin-top:6px;padding-top:6px;border-top:1px dashed #86efac;color:#14532d;line-height:1.6;white-space:pre-line;">👩‍🏫 <strong>Nhận xét của Cô Nguyệt:</strong> ${escapeHtml(approvedNote)}</div>` : ""}
        </div>`;
    }

    const overallBand = String(tOv.overall_band || p1Band || "").trim();
    const overallComment = String(tOv.overall_comment || "").trim();
    if (decision === "manual" || overallBand || overallComment || p1Comment) {
      html += `
        <div style="background:#f5f3ff;border:2px solid #7c3aed;border-radius:12px;padding:14px 16px;margin-bottom:12px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <strong style="font-size:14.5px;color:#4c1d95;">👩‍🏫 Nhận xét trực tiếp từ Cô Nguyệt</strong>
            ${overallBand ? `<span class="sg-badge ${getBandToneClass(overallBand)}">Đánh giá: ${escapeHtml(overallBand)}</span>` : ""}
          </div>
          ${overallComment ? `<div style="font-size:13.5px;color:#1f2937;line-height:1.6;white-space:pre-line;margin-bottom:${p1Comment ? "8px" : "0"};">${escapeHtml(overallComment)}</div>` : ""}
          ${p1Comment ? `<div style="font-size:13px;color:#27272a;line-height:1.55;white-space:pre-line;background:#fff;border:1.5px solid #e4e4e7;border-radius:10px;padding:10px 12px;">${escapeHtml(p1Comment)}</div>` : ""}
        </div>`;
    }
    return html;
  }

  function renderPart1ReviewHtml(item) {
    const rj = item && item.review_json ? item.review_json : null;
    if (!rj) return "";
    const targetLevel = String(item.target_level || rj.target_level || TARGET_LEVEL).toUpperCase();
    const tOv = rj.teacher_override && typeof rj.teacher_override === "object" ? rj.teacher_override : null;
    const tOvHtml = renderTeacherOverridePart1Html(tOv);

    const p1Raw = rj.parts && rj.parts.part1 ? rj.parts.part1 : null;
    if (rj.ai_hidden_by_teacher || !p1Raw || p1Raw.skipped) {
      return `<div class="sg-review-wrap" style="padding:16px;">${tOvHtml || `<div class="sg-alert info">Cô Nguyệt đang cập nhật nhận xét chi tiết cho bài nói của bạn.</div>`}</div>`;
    }

    const effectiveBand = getEffectivePart1Band(item);
    const crit = p1Raw.criteria || {};
    const pronFixes = Array.isArray(p1Raw.pronunciation_fixes) ? p1Raw.pronunciation_fixes : [];
    const corrections = Array.isArray(p1Raw.language_corrections) ? p1Raw.language_corrections : [];
    const sentenceReviews = Array.isArray(p1Raw.sentence_reviews) ? p1Raw.sentence_reviews : [];
    const promptChecklist = Array.isArray(p1Raw.prompt_checklist) ? p1Raw.prompt_checklist : [];
    const ideas = Array.isArray(p1Raw.idea_expansions) ? p1Raw.idea_expansions : [];
    const revised = String(p1Raw.natural_spoken_version || "").trim();

    const critList = [
      { k: "pronunciation_intonation", label: "🎙️ Phát âm & Ngữ điệu" },
      { k: "grammar", label: "📐 Ngữ pháp & Chia thì" },
      { k: "vocabulary_vietlish", label: "💬 Dùng từ tự nhiên & Vietlish" },
      { k: "coherence_logic", label: "🧭 Bố cục & Mạch logic" }
    ].filter(c => crit[c.k]);

    return `
      <div class="sg-review-wrap" style="padding:16px;">
        ${tOvHtml}
        <div class="sg-badges-row">
          <span class="sg-badge">Part 1 · Social Interaction · Mục tiêu ${escapeHtml(targetLevel)}</span>
          ${effectiveBand ? `<span class="sg-badge ${getBandToneClass(effectiveBand)}">Đánh giá: ${escapeHtml(effectiveBand)}</span>` : ""}
        </div>
        ${p1Raw.overall_comment ? `<p class="sg-overall-comment">${escapeHtml(p1Raw.overall_comment)}</p>` : ""}

        ${critList.length > 0 ? `<div class="sg-criteria-grid">${critList.map(c => `
          <div class="sg-criteria-card">
            <div class="sg-criteria-label">${escapeHtml(c.label)}</div>
            <div class="sg-criteria-text">${escapeHtml(crit[c.k])}</div>
          </div>`).join("")}</div>` : ""}

        ${promptChecklist.length > 0 ? `
          <div class="sg-block">
            <div class="sg-block-title">📋 Đối chiếu các câu hỏi trong chủ đề (${promptChecklist.length} mục)</div>
            <div class="sg-check-list">
              ${promptChecklist.map(pc => {
                const st = pc.status === "missing" ? "missing" : pc.status === "mismatch" ? "mismatch" : "covered";
                const lbl = st === "missing" ? "✕ Bỏ sót" : st === "mismatch" ? "⚠️ Lệch ý" : "✓ Đúng đề";
                return `
                  <div class="sg-check-row ${st}">
                    <span class="sg-check-pill ${st}">${lbl}</span>
                    <div class="sg-check-content">
                      <div class="sg-check-item">${escapeHtml(pc.item_vi)}</div>
                      ${pc.note_vi ? `<div class="sg-check-note">${escapeHtml(pc.note_vi)}</div>` : ""}
                    </div>
                  </div>`;
              }).join("")}
            </div>
          </div>` : ""}

        <div class="sg-block">
          <div class="sg-block-title">1. Lời nói nhận diện từ bản ghi âm &amp; đánh dấu chỗ cần chỉnh</div>
          <div class="sg-inline-transcript">${buildInlineHighlightedTranscript(p1Raw.recognized_transcript, corrections)}</div>
        </div>

        ${sentenceReviews.length > 0 ? `
          <div class="sg-block">
            <div class="sg-block-title">🔍 Mổ xẻ chi tiết từng câu nói — Phát âm &amp; Ngữ pháp (${sentenceReviews.length} câu)</div>
            <div class="sg-sent-list">
              ${sentenceReviews.map((sr, idx) => {
                const isGood = sr.status === "good";
                const secLabel = String(sr.section_label || "").trim();
                return `
                  <div class="sg-sent-card ${isGood ? "good" : "needs-fix"}">
                    <div class="sg-sent-head">
                      <div class="sg-sent-head-left">
                        <span class="sg-sent-num">Câu ${idx + 1}</span>
                        ${secLabel ? `<span class="sg-sent-section">${escapeHtml(secLabel)}</span>` : ""}
                      </div>
                      <span class="sg-sent-status ${isGood ? "good" : "needs-fix"}">${isGood ? "✓ Câu ổn" : "🔧 Cần chỉnh"}</span>
                    </div>
                    ${sr.original_sentence ? `<div class="sg-sent-orig"><span class="sg-sent-lbl">🗣️ Bạn nói:</span> “${escapeHtml(sr.original_sentence)}”</div>` : ""}
                    <div class="sg-sent-notes">
                      <div class="sg-sent-note pron">
                        <div class="sg-sent-note-title">🎙️ Phát âm</div>
                        <div class="sg-sent-note-body">${escapeHtml(sr.pronunciation_note_vi || "Phát âm câu này khá rõ.")}</div>
                      </div>
                      <div class="sg-sent-note gram">
                        <div class="sg-sent-note-title">📐 Ngữ pháp &amp; Từ vựng</div>
                        <div class="sg-sent-note-body">${escapeHtml(sr.grammar_vocab_note_vi || "Ngữ pháp và cách dùng từ ổn.")}</div>
                      </div>
                    </div>
                    ${sr.improved_sentence ? `
                      <div class="sg-sent-fix">
                        <div class="sg-sent-fix-text"><strong>✨ Câu sửa chuẩn:</strong> ${escapeHtml(sr.improved_sentence)}</div>
                        ${renderSpeakMiniBtn(sr.improved_sentence, "Nghe câu chuẩn")}
                      </div>` : ""}
                  </div>`;
              }).join("")}
            </div>
          </div>` : ""}

        <div class="sg-block">
          <div class="sg-block-title">2. Chỉnh phát âm &amp; trọng âm từ cụ thể (${pronFixes.length} từ)</div>
          ${pronFixes.length === 0
            ? `<p style="font-size:13px;color:#166534;margin:0;">✓ Các từ trong bài nói này nghe rõ chữ, không có lỗi phát âm gây khó hiểu.</p>`
            : `<div class="sg-pron-grid">${pronFixes.map(p => `
                <div class="sg-pron-card">
                  <div class="sg-pron-top">
                    ${renderSpeakMiniBtn(p.word, p.word)}
                    ${p.ipa ? `<span class="sg-ipa">${escapeHtml(p.ipa)}</span>` : ""}
                  </div>
                  <div style="font-size:12.5px;color:#3f3f46;line-height:1.45;">${escapeHtml(p.issue_vi)}</div>
                </div>`).join("")}</div>`}
        </div>

        <div class="sg-block">
          <div class="sg-block-title">3. Sửa Ngữ pháp, Dùng từ tự nhiên &amp; Lỗi "Vietlish" (${corrections.length} mục)</div>
          ${corrections.length === 0
            ? `<p style="font-size:13px;color:#166534;margin:0;">✓ Cách diễn đạt tự nhiên, không có lỗi ngữ pháp hoặc Vietlish đáng kể.</p>`
            : `<div class="sg-table-wrap"><table class="sg-table">
                <thead><tr>
                  <th style="width:34px;">#</th>
                  <th style="width:36%;">Cách nói cũ → Tự nhiên hơn</th>
                  <th style="width:120px;">Nhóm lỗi</th>
                  <th>Giải thích</th>
                </tr></thead>
                <tbody>${corrections.map((c, idx) => `
                  <tr>
                    <td><strong>${c.id || idx + 1}</strong></td>
                    <td>
                      <div style="color:#b91c1c;text-decoration:line-through;margin-bottom:4px;">${escapeHtml(c.original)}</div>
                      <div style="color:#15803d;font-weight:700;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                        <span>→ ${escapeHtml(c.corrected)}</span>
                        ${renderSpeakMiniBtn(c.corrected, "Nghe")}
                      </div>
                    </td>
                    <td><span class="sg-cat-pill ${getCategoryClass(c.category)}">${escapeHtml(c.category || "Ngữ pháp")}</span></td>
                    <td style="line-height:1.5;">${escapeHtml(c.explanation_vi || "")}</td>
                  </tr>`).join("")}</tbody>
              </table></div>`}
        </div>

        ${ideas.length > 0 ? `
          <div class="sg-block">
            <div class="sg-block-title">4. Gợi ý mở rộng ý còn "cụt" (chuẩn Level ${escapeHtml(targetLevel)})</div>
            ${ideas.map(it => `
              <div class="sg-idea-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                  <strong style="font-size:13px;color:#1e3a8a;">${escapeHtml(it.where_vi || "Gợi ý mở rộng")}</strong>
                  ${it.suggested_en ? renderSpeakMiniBtn(it.suggested_en, "Nghe câu gợi ý") : ""}
                </div>
                ${it.issue_vi ? `<div style="font-size:12.5px;color:#334155;margin-bottom:6px;">${escapeHtml(it.issue_vi)}</div>` : ""}
                ${it.suggested_en ? `<div style="font-size:13.5px;font-weight:700;color:#0f172a;margin-bottom:4px;">“${escapeHtml(it.suggested_en)}”</div>` : ""}
                ${it.meaning_vi ? `<div style="font-size:12.5px;color:#475569;font-style:italic;">${escapeHtml(it.meaning_vi)}</div>` : ""}
              </div>`).join("")}
          </div>` : ""}

        ${revised ? `
          <div class="sg-block">
            <div class="sg-block-title">✨ Bài nói hoàn chỉnh tự nhiên (giữ nguyên ý của bạn · Level ${escapeHtml(targetLevel)})</div>
            <div class="sg-revised-box">
              <div style="margin-bottom:8px;">“${escapeHtml(revised)}”</div>
              <div>${renderSpeakMiniBtn(revised, "Nghe mẫu toàn phần để luyện ngữ điệu")}</div>
            </div>
          </div>` : ""}
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // STATE & FLOATING WIDGETS (BELL + REVIEW MODAL)
  // --------------------------------------------------------------------------
  const appState = {
    allServerItems: [],
    loadingReviews: false,
    notifOpen: false,
    modalItem: null,
    // Active Topic Exam modal state
    examContext: null, // { topic1, topic2 }
    recordingBlob: null,
    recordingDurationSec: 0,
    submitting: false,
    submitStatusMsg: "",
    submitStatusTone: "", // "info" | "success" | "error"
    submittedForCurrentBlob: false
  };

  function getSiteReviews() {
    return appState.allServerItems.filter(it => {
      const tid = Number(it && it.test_id);
      return Number.isFinite(tid) && tid >= TEST_ID_MIN && tid <= TEST_ID_MAX;
    });
  }

  function getCurrentQuota() {
    const id = getStudentIdentity();
    return computeDailyQuota({
      serverItems: appState.allServerItems,
      localUsedCount: readLocalQuotaCount(id),
      isTeacher: id.isTeacher,
      todayVnKey: getVnDateKey(new Date()),
      dailyLimit: DAILY_LIMIT,
      rangeMin: QUOTA_RANGE_MIN,
      rangeMax: QUOTA_RANGE_MAX
    });
  }

  function renderQuotaPillHtml(quota) {
    if (quota.isTeacher) {
      return `<span class="sg-p1-quota-pill teacher">👩‍🏫 Giáo viên · Không giới hạn lượt chấm</span>`;
    }
    if (quota.remaining > 0) {
      return `<span class="sg-p1-quota-pill ok">🎯 Còn ${quota.remaining}/${quota.limit} lượt chấm hôm nay</span>`;
    }
    return `<span class="sg-p1-quota-pill exhausted">⛔ Đã dùng hết ${quota.limit}/${quota.limit} lượt hôm nay</span>`;
  }

  function renderExamGraderSlot() {
    const slot = document.getElementById("full-exam-grader-slot");
    if (!slot || !isConfigured()) return;

    const id = getStudentIdentity();
    const quota = getCurrentQuota();
    const hasBlob = appState.recordingBlob instanceof Blob && appState.recordingBlob.size > 0;

    if (!hasBlob) {
      slot.innerHTML = `
        <div class="sg-p1-strip ${!quota.allowed ? "exhausted" : ""}">
          <span>
            🤖 <strong>Chấm điểm AI (Trợ lý Miss Nguyệt)</strong> — Ghi âm xong sẽ hiện nút gửi chấm bài (trả sau ${RELEASE_HOURS} tiếng).
          </span>
          ${renderQuotaPillHtml(quota)}
        </div>
      `;
      return;
    }

    const durSec = Math.max(1, Math.round(appState.recordingDurationSec || 0));
    const btnDisabled = appState.submitting || appState.submittedForCurrentBlob || !quota.allowed;
    let btnText = "📤 Gửi Trợ lý Miss Nguyệt chấm điểm";
    if (appState.submitting) btnText = "⏳ Đang xử lý & gửi bài nói...";
    else if (appState.submittedForCurrentBlob) btnText = "✅ Đã gửi chấm điểm bài này";
    else if (!quota.allowed) btnText = `⛔ Đã hết ${quota.limit}/${quota.limit} lượt hôm nay`;

    const exhaustAlert = !quota.allowed && !appState.submittedForCurrentBlob
      ? `<div class="sg-alert error" style="margin-top:10px;">
          ⚠️ Bạn đã sử dụng hết <strong>${quota.limit}/${quota.limit} lượt gửi chấm điểm</strong> trong hôm nay (theo giờ Việt Nam).
          Bạn vẫn có thể ghi âm và nghe lại thoải mái, hệ thống sẽ tự mở lại <strong>${quota.limit} lượt mới vào 00:00 ngày mai</strong> nhé!
        </div>`
      : "";

    const statusAlert = appState.submitStatusMsg
      ? `<div class="sg-alert ${appState.submitStatusTone || "info"}" style="margin-top:10px;">${appState.submitStatusMsg}</div>`
      : "";

    slot.innerHTML = `
      <div class="sg-box sg-p1-box">
        <div class="sg-box-head" style="margin-bottom:10px;">
          <div>
            <span class="sg-eyebrow">Trợ lý Miss Nguyệt · Chấm Speaking Part 01</span>
            <h4 class="sg-title" style="font-size:16px;">Gửi bài nói chủ đề này để nhận bài sửa chi tiết</h4>
            <p class="sg-sub" style="font-size:12.5px;">
              Phân tích phát âm (US IPA), ngữ pháp, cụm Vietlish, đối chiếu đủ câu hỏi &amp; bài nói mẫu chuẩn <strong>${escapeHtml(TARGET_LEVEL)}</strong>.
              Kết quả sẽ hiện ở nút <strong>🔔 Bài sửa Part 1</strong> sau <strong>${RELEASE_HOURS} tiếng</strong>.
            </p>
          </div>
          ${renderQuotaPillHtml(quota)}
        </div>

        <div class="sg-submit-controls">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="sg-part-chip ready">✓ Bản ghi âm sẵn sàng (~${durSec}s)</span>
            <span class="sg-part-chip">🎯 Mục tiêu ${escapeHtml(TARGET_LEVEL)}</span>
            ${id.name ? `<span class="sg-part-chip">👤 ${escapeHtml(id.name)}${id.classCode ? ` (${escapeHtml(id.classCode)})` : ""}</span>` : ""}
          </div>
          <button type="button" class="sg-submit-btn" id="sg-p1-submit-btn" ${btnDisabled ? "disabled" : ""}>
            ${btnText}
          </button>
        </div>

        ${exhaustAlert}
        ${statusAlert}
      </div>
    `;

    const btn = document.getElementById("sg-p1-submit-btn");
    if (btn) btn.onclick = handlePart1Submit;
  }

  async function handlePart1Submit() {
    if (appState.submitting || appState.submittedForCurrentBlob) return;

    const id = getStudentIdentity();
    if (!id.name) {
      appState.submitStatusTone = "error";
      appState.submitStatusMsg = "⚠️ Vui lòng đăng nhập Họ tên & Mã lớp trước khi gửi chấm điểm.";
      renderExamGraderSlot();
      return;
    }

    const rawBlob = appState.recordingBlob;
    if (!(rawBlob instanceof Blob) || rawBlob.size < 400 || appState.recordingDurationSec < 3) {
      appState.submitStatusTone = "error";
      appState.submitStatusMsg = "⚠️ Bản ghi âm quá ngắn (dưới 3 giây). Hãy bấm <strong>Thi lại</strong> và trả lời đầy đủ các câu hỏi rồi gửi chấm nhé!";
      renderExamGraderSlot();
      return;
    }

    appState.submitting = true;
    appState.submitStatusTone = "info";
    appState.submitStatusMsg = "⏳ Đang kiểm tra lượt chấm hôm nay...";
    renderExamGraderSlot();

    try {
      // 1. Fresh server check để không vượt quá 2 lượt/ngày (kể cả khi đổi thiết bị hoặc xoá trình duyệt)
      if (!id.isTeacher) {
        await refreshServerReviews(true);
        const freshQuota = getCurrentQuota();
        if (!freshQuota.allowed) {
          appState.submitting = false;
          appState.submitStatusTone = "error";
          appState.submitStatusMsg = `⛔ Bạn đã dùng hết ${freshQuota.limit}/${freshQuota.limit} lượt gửi chấm điểm hôm nay. Hẹn bạn 00:00 ngày mai nhé!`;
          renderExamGraderSlot();
          return;
        }
      }

      // 2. Làm sạch & nén audio 16kHz mono MP3 32kbps (phát chuẩn mọi trình duyệt, AI nghe cực rõ)
      appState.submitStatusMsg = "⏳ Đang tối ưu chất lượng âm thanh...";
      renderExamGraderSlot();
      const cleanBlob = await convertBlobToCleanAudio16k(rawBlob);
      const mimeType = String(cleanBlob.type || rawBlob.type || "audio/webm").split(";")[0] || "audio/webm";
      const durSec = Math.max(
        1,
        Math.round(cleanBlob._durationSec || appState.recordingDurationSec || 10)
      );

      // 3. Tạo metadata đề bài Part 1
      const ctx = appState.examContext || {};
      const t1 = ctx.topic1 || { id: 1, title: "Chủ đề Part 1", questions: [] };
      const t2 = ctx.topic2 && ctx.topic2.id !== t1.id ? ctx.topic2 : null;
      const testId = computePart1TestId(t1.id, TEST_ID_BASE);
      const shortTitle = t2
        ? `${t1.title} & ${t2.title}`
        : `${t1.title}`;
      const testTitle = `${SITE_LABEL} · ${shortTitle}`.slice(0, 140);
      const promptPart1 = buildPart1PromptText(t1, t2);

      // 4. Tạo signed upload URL trên Supabase Storage
      appState.submitStatusMsg = "⏳ Đang tải bản ghi âm lên hệ thống...";
      renderExamGraderSlot();

      const createRes = await callEdgeFunction({
        action: "create_upload_urls",
        student_name: id.name,
        class_code: id.classCode,
        test_id: testId,
        test_title: testTitle,
        target_level: TARGET_LEVEL,
        parts: { "1": { present: true, mimeType } },
        prompts: { part1: promptPart1 }
      });

      if (!createRes.ok || !createRes.submission_id || !createRes.uploads || !createRes.uploads["1"]) {
        throw new Error(createRes.error || "Không tạo được phiên tải lên.");
      }

      const submissionId = createRes.submission_id;
      const uploadTarget = createRes.uploads["1"];

      const putRes = await fetch(uploadTarget.signedUrl, {
        method: "PUT",
        headers: {
          "Content-Type": mimeType,
          "x-upsert": "true"
        },
        body: cleanBlob
      });
      if (!putRes.ok) {
        throw new Error(`Tải file âm thanh thất bại (HTTP ${putRes.status}).`);
      }

      // 5. Xác nhận nộp bài & hẹn trả sau 4 giờ
      appState.submitStatusMsg = "⏳ Đang gửi yêu cầu chấm bài...";
      renderExamGraderSlot();

      const submitRes = await callEdgeFunction({
        action: "submit_and_grade",
        submission_id: submissionId,
        student_name: id.name,
        class_code: id.classCode,
        target_level: TARGET_LEVEL,
        release_delay_hours: RELEASE_HOURS,
        audio_paths: { "1": uploadTarget.path },
        durations: { 1: durSec }
      });

      if (!submitRes.ok) {
        throw new Error(submitRes.error || "Không xác nhận được bài nộp.");
      }

      const releaseAt = submitRes.release_at || new Date(Date.now() + RELEASE_HOURS * 3600 * 1000).toISOString();

      // Cập nhật bộ đếm lượt ngay lập tức
      if (!id.isTeacher) {
        const before = getCurrentQuota();
        bumpLocalQuotaCount(id, before.used + 1);
      }

      // Thêm bản ghi tạm vào danh sách thông báo để học viên thấy ngay
      appState.allServerItems.unshift({
        submission_id: submissionId,
        test_id: testId,
        test_title: testTitle,
        target_level: TARGET_LEVEL,
        submitted_at: new Date().toISOString(),
        release_at: releaseAt,
        state: "waiting",
        student_seen_at: null,
        review_json: null
      });

      appState.submittedForCurrentBlob = true;
      appState.submitting = false;
      appState.submitStatusTone = "success";
      const updatedQuota = getCurrentQuota();
      const remainNote = updatedQuota.isTeacher
        ? "Tài khoản Giáo viên không giới hạn lượt chấm."
        : `Hôm nay bạn còn <strong>${updatedQuota.remaining}/${updatedQuota.limit} lượt</strong> chấm điểm.`;
      appState.submitStatusMsg = `🎉 <strong>Đã nộp bài thành công!</strong> Trợ lý Miss Nguyệt sẽ trả bài sửa chi tiết lúc <strong>${escapeHtml(formatDateTime(releaseAt))}</strong> (sau ${RELEASE_HOURS} tiếng) tại nút <strong>🔔 Bài sửa Part 1</strong> ở góc dưới phải. ${remainNote}`;

      renderExamGraderSlot();
      renderFloatingWidgets();

      // Ghi nhận hoạt động học tập lên VSTEP Access Tracker (nếu có)
      try {
        if (window.VstepAccessTracker && typeof window.VstepAccessTracker.recordActivity === "function") {
          window.VstepAccessTracker.recordActivity(`Gửi chấm Speaking Part 1: ${shortTitle}`);
        }
      } catch (e) {}

      // 6. Kích hoạt chấm AI chạy nền cho Part 1 (không bắt học viên chờ)
      callEdgeFunction({
        action: "grade_student_part",
        submission_id: submissionId,
        student_name: id.name,
        class_code: id.classCode,
        part_num: 1
      }).catch(() => {});
    } catch (err) {
      appState.submitting = false;
      appState.submitStatusTone = "error";
      appState.submitStatusMsg = `❌ ${escapeHtml((err && err.message) || "Không thể gửi bài lúc này. Vui lòng thử lại sau ít phút.")}`;
      renderExamGraderSlot();
    }
  }

  // --------------------------------------------------------------------------
  // FLOATING BAR (🔔 BÀI SỬA PART 1 + 👩‍🏫 TRANG GIÁO VIÊN) & REVIEW MODAL
  // --------------------------------------------------------------------------
  let floatingBarEl = null;
  let dropdownRootEl = null;
  let modalRootEl = null;

  function ensureFloatingRoots() {
    if (!floatingBarEl) {
      floatingBarEl = document.createElement("div");
      floatingBarEl.className = "sg-floating-bar";
      floatingBarEl.id = "sg-p1-floating-bar";
      document.body.appendChild(floatingBarEl);
    }
    if (!dropdownRootEl) {
      dropdownRootEl = document.createElement("div");
      dropdownRootEl.id = "sg-p1-notif-root";
      document.body.appendChild(dropdownRootEl);
    }
    if (!modalRootEl) {
      modalRootEl = document.createElement("div");
      modalRootEl.id = "sg-p1-modal-root";
      document.body.appendChild(modalRootEl);
    }
  }

  function openReviewModal(item) {
    appState.modalItem = item;
    appState.notifOpen = false;
    if (item && item.state === "ready" && !item.student_seen_at) {
      item.student_seen_at = new Date().toISOString();
      const id = getStudentIdentity();
      callEdgeFunction({
        action: "mark_seen",
        submission_id: item.submission_id,
        student_name: id.name,
        class_code: id.classCode
      });
    }
    renderFloatingWidgets();
  }

  function renderFloatingWidgets() {
    if (!isConfigured()) return;
    ensureFloatingRoots();

    if (!isLoggedIn()) {
      floatingBarEl.innerHTML = "";
      dropdownRootEl.innerHTML = "";
      modalRootEl.innerHTML = "";
      return;
    }

    const id = getStudentIdentity();
    const siteItems = getSiteReviews();
    const readyItems = siteItems.filter(it => it.state === "ready" && it.review_json);
    const unreadCount = readyItems.filter(it => !it.student_seen_at).length;
    const quota = getCurrentQuota();

    floatingBarEl.innerHTML = `
      ${id.isTeacher
        ? `<a href="${escapeHtml(TEACHER_URL)}" target="_blank" rel="noopener noreferrer" class="sg-pill-btn teacher" title="Mở trang duyệt & quản lý bài chấm nói">👩‍🏫 Trang Giáo viên</a>`
        : ""}
      <button type="button" class="sg-pill-btn" id="sg-p1-bell-btn" title="Xem kết quả chấm điểm Luyện Tập Theo Chủ Đề">
        <span>🔔 Bài sửa Part 1</span>
        ${unreadCount > 0 ? `<span class="sg-bell-badge">${unreadCount > 9 ? "9+" : unreadCount}</span>` : ""}
      </button>
    `;

    const bellBtn = document.getElementById("sg-p1-bell-btn");
    if (bellBtn) {
      bellBtn.onclick = e => {
        e.stopPropagation();
        appState.notifOpen = !appState.notifOpen;
        renderFloatingWidgets();
        if (appState.notifOpen) refreshServerReviews(false);
      };
    }

    if (appState.notifOpen) {
      const quotaSummary = quota.isTeacher
        ? "GV · Không giới hạn"
        : `Hôm nay còn ${quota.remaining}/${quota.limit} lượt`;

      const listHtml = siteItems.length === 0
        ? `<div style="padding:18px 12px;text-align:center;font-size:13px;color:#71717a;line-height:1.55;">
            Chưa có bài nói Part 1 nào được gửi chấm.<br/>
            Hãy vào mục <strong>Luyện Tập Theo Chủ Đề</strong> → bấm <strong>Thi thử cả chủ đề</strong>, ghi âm xong rồi gửi chấm điểm để nhận bài sửa sau <strong>${RELEASE_HOURS} tiếng</strong> nhé!
          </div>`
        : siteItems.slice(0, 20).map(it => {
            const isReady = it.state === "ready" && it.review_json;
            const isUnread = isReady && !it.student_seen_at;
            const band = isReady ? getEffectivePart1Band(it) : "";
            const remain = it.state === "waiting" ? formatRemainingTime(it.release_at) : "";
            return `
              <button type="button" class="sg-notif-item ${isUnread ? "unread" : ""}" data-sg-p1-open="${escapeHtml(it.submission_id)}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
                  ${isReady
                    ? `<span class="sg-status-pill ${isUnread ? "unread" : "ready"}">${isUnread ? "Mới · Đã có bài sửa" : "✓ Đã trả bài sửa"}</span>`
                    : it.state === "no_audio"
                      ? `<span class="sg-status-pill error">Thiếu audio</span>`
                      : `<span class="sg-status-pill waiting">⏳ Chờ trả ${remain ? `(${escapeHtml(remain)})` : ""}</span>`}
                  <span style="font-size:11.5px;color:#71717a;">${escapeHtml(formatDateTime(it.submitted_at))}</span>
                </div>
                <div style="font-size:13px;font-weight:800;color:#18181b;">${escapeHtml(it.test_title)}</div>
                <div style="font-size:12px;color:#52525b;margin-top:2px;">
                  Level ${escapeHtml(it.target_level || TARGET_LEVEL)}${band ? ` · Đánh giá: <strong>${escapeHtml(band)}</strong>` : ""}${isReady ? " · Bấm xem chi tiết →" : ""}
                </div>
              </button>`;
          }).join("");

      dropdownRootEl.innerHTML = `
        <div class="sg-notif-dropdown" id="sg-p1-notif-dropdown">
          <div class="sg-notif-head">
            <span>🔔 Bài sửa Part 1 (${escapeHtml(TARGET_LEVEL)})</span>
            <span style="font-size:11.5px;color:#71717a;">${escapeHtml(quotaSummary)}</span>
          </div>
          <div class="sg-notif-list">${listHtml}</div>
        </div>
      `;

      dropdownRootEl.querySelectorAll("[data-sg-p1-open]").forEach(btn => {
        btn.onclick = () => {
          const sid = btn.getAttribute("data-sg-p1-open");
          const found = siteItems.find(x => x.submission_id === sid);
          if (found && found.state === "ready" && found.review_json) {
            openReviewModal(found);
          }
        };
      });
    } else {
      dropdownRootEl.innerHTML = "";
    }

    if (appState.modalItem && appState.modalItem.review_json) {
      const it = appState.modalItem;
      modalRootEl.innerHTML = `
        <div class="sg-modal-backdrop" id="sg-p1-modal-backdrop">
          <div class="sg-modal-panel">
            <div class="sg-modal-header">
              <div>
                <div style="font-size:16px;font-weight:900;color:#18181b;">📝 Trợ lý Miss Nguyệt sửa bài · ${escapeHtml(it.test_title)}</div>
                <div style="font-size:12.5px;color:#52525b;">Nộp lúc ${escapeHtml(formatDateTime(it.submitted_at))} · Trả lúc ${escapeHtml(formatDateTime(it.release_at))}</div>
              </div>
              <button type="button" class="sg-modal-close" id="sg-p1-modal-close">✕</button>
            </div>
            <div class="sg-modal-body">
              ${it.teacher_feedback || it.teacher_score
                ? `<div class="sg-alert success" style="margin-top:0;margin-bottom:12px;">
                    <strong>👩‍🏫 Nhận xét thêm của Cô Nguyệt${it.teacher_score ? ` · ${escapeHtml(it.teacher_score)}` : ""}:</strong>
                    ${it.teacher_feedback ? `<div style="margin-top:4px;white-space:pre-line;">${escapeHtml(it.teacher_feedback)}</div>` : ""}
                  </div>`
                : ""}
              ${renderPart1ReviewHtml(it)}
            </div>
          </div>
        </div>
      `;
      const closeModal = () => {
        stopActiveTts();
        appState.modalItem = null;
        renderFloatingWidgets();
      };
      const bd = document.getElementById("sg-p1-modal-backdrop");
      const cb = document.getElementById("sg-p1-modal-close");
      if (bd) bd.onclick = e => { if (e.target === bd) closeModal(); };
      if (cb) cb.onclick = closeModal;
    } else {
      modalRootEl.innerHTML = "";
    }
  }

  async function refreshServerReviews(force) {
    if (!isConfigured()) return;
    if (appState.loadingReviews && !force) return;
    const id = getStudentIdentity();
    if (!id.name) return;
    appState.loadingReviews = true;
    try {
      const res = await callEdgeFunction({
        action: "list_student_reviews",
        student_name: id.name,
        class_code: id.classCode
      });
      if (res.ok && Array.isArray(res.items)) {
        appState.allServerItems = res.items;
        renderFloatingWidgets();
        renderExamGraderSlot();
      }
    } finally {
      appState.loadingReviews = false;
    }
  }

  // Global delegation for TTS buttons + outside click / Esc
  document.addEventListener("click", e => {
    const speakBtn = e.target.closest("[data-sg-speak]");
    if (speakBtn) {
      e.stopPropagation();
      speakEnglishText(speakBtn.getAttribute("data-sg-speak"), speakBtn);
      return;
    }
    if (
      appState.notifOpen &&
      !e.target.closest("#sg-p1-notif-dropdown") &&
      !e.target.closest("#sg-p1-bell-btn")
    ) {
      appState.notifOpen = false;
      renderFloatingWidgets();
    }
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && (appState.notifOpen || appState.modalItem)) {
      stopActiveTts();
      appState.notifOpen = false;
      appState.modalItem = null;
      renderFloatingWidgets();
    }
  });

  // Public API called by Speaking Part 01 script.js
  window.VstepPart1Grader = {
    _helpers: HELPERS,
    onModalOpened(ctx) {
      appState.examContext = ctx || null;
      appState.recordingBlob = null;
      appState.recordingDurationSec = 0;
      appState.submitting = false;
      appState.submitStatusMsg = "";
      appState.submitStatusTone = "";
      appState.submittedForCurrentBlob = false;
      renderExamGraderSlot();
      refreshServerReviews(false);
    },
    onContextUpdated(ctx) {
      appState.examContext = ctx || appState.examContext;
      if (!appState.recordingBlob) renderExamGraderSlot();
    },
    onRecordingReady(blob, durationSec, ctx) {
      if (ctx) appState.examContext = ctx;
      appState.recordingBlob = blob || null;
      appState.recordingDurationSec = Math.max(0, Number(durationSec) || 0);
      appState.submitting = false;
      appState.submitStatusMsg = "";
      appState.submitStatusTone = "";
      appState.submittedForCurrentBlob = false;
      renderExamGraderSlot();
    },
    onRecordingReset() {
      appState.recordingBlob = null;
      appState.recordingDurationSec = 0;
      appState.submitting = false;
      appState.submitStatusMsg = "";
      appState.submitStatusTone = "";
      appState.submittedForCurrentBlob = false;
      renderExamGraderSlot();
    },
    onLoginChanged() {
      renderFloatingWidgets();
      refreshServerReviews(true);
    },
    refresh: () => refreshServerReviews(true)
  };

  // Auto-init & poll login / reviews gently
  let lastIdentityKey = "";
  function checkIdentitySync() {
    if (!isLoggedIn()) return;
    const id = getStudentIdentity();
    const key = `${id.name}__${id.classCode}__${id.isTeacher ? 1 : 0}`;
    if (key !== lastIdentityKey) {
      lastIdentityKey = key;
      renderFloatingWidgets();
      refreshServerReviews(true);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      checkIdentitySync();
    });
  } else {
    checkIdentitySync();
  }

  setInterval(checkIdentitySync, 2000);
  setInterval(() => {
    if (document.visibilityState === "visible" && isLoggedIn()) {
      refreshServerReviews(false);
    }
  }, 300000);
})();
