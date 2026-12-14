// ============================================================================
// CẤU HÌNH CHẤM ĐIỂM AI — SPEAKING PART 01 (B2 LEVEL) — TRỢ LÝ MISS NGUYỆT
// Dùng chung hạ tầng Supabase Edge Function `swift-worker` & Trang duyệt bài GV
// Dải test_id riêng cho Part 01 B2: 601..899 (không trùng Speaking Mock 1..99, Full Mock 101..299 hay Part 1 B1 301..599)
// ============================================================================
window.VSTEP_SPEAKING_GRADER_CONFIG = {
  url: "https://fgovkepicbypvjvpcvvh.supabase.co",
  anonKey: "sb_publishable_J7qL3xx5El3vdZSANHz2tw_8olX8ejq",
  edgeFunctionName: "swift-worker",
  targetLevel: "B2",
  siteLabel: "Speaking Part 01 (B2)",
  testIdBase: 600,
  testIdMin: 601,
  testIdMax: 899,
  part1QuotaRangeMin: 301,
  part1QuotaRangeMax: 899,
  dailyLimit: 2,
  releaseDelayHours: 4,
  teacherPageUrl: "https://englishwithmsnguyet-dev.github.io/vstepspeakingmocktests/teacher-grading.html"
};
