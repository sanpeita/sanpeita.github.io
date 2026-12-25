const path = require("node:path");
const { pathToFileURL } = require("node:url");
const test = require("node:test");
const assert = require("node:assert/strict");

const root = path.resolve(__dirname, "..");

let freshnessModule;
async function mod() {
  freshnessModule ??= await import(pathToFileURL(path.join(root, "scripts/check-freshness.mjs")).href);
  return freshnessModule;
}

test("parseIsoDate と daysSince は閏年・不正日付を正しく扱う", async () => {
  const { parseIsoDate, daysSince } = await mod();
  assert.equal(parseIsoDate("2026-02-29"), null);
  assert.equal(parseIsoDate("2024-02-29") !== null, true);
  assert.equal(parseIsoDate("invalid"), null);
  assert.equal(daysSince("2026-12-21", "2026-12-25"), 4);
  assert.equal(daysSince("2026-12-30", "2026-12-25"), -5);
});

test("extractMonthRanges と extractVersionDatePins は固定表記を抽出する", async () => {
  const { extractMonthRanges, extractVersionDatePins } = await mod();
  const ranges = extractMonthRanges("最近の制作（2026年7月〜8月）\n2026年7月から8月の制作\n2026年10月");
  assert.equal(ranges.length, 3);
  assert.equal(ranges[0].isRange, true);
  assert.equal(ranges[0].endMonth, 8);
  assert.equal(ranges[1].isRange, true);
  assert.equal(ranges[1].endMonth, 8);
  assert.equal(ranges[2].isRange, false);

  const pins = extractVersionDatePins("公式掲載（v1.3.1 / 2026年11月18日更新）。");
  assert.equal(pins.length, 1);
  assert.equal(pins[0].version, "1.3.1");
  assert.equal(pins[0].date, "2026-11-18");
});

test("evaluateFreshness は鮮度異常・年跨ぎ・生成物ズレを検出する", async () => {
  const { evaluateFreshness } = await mod();
  const result = evaluateFreshness({
    today: "2026-12-25",
    profile: {
      updated: "2026-10-01",
      recentWorks: [{ title: "Test", publishedAt: "2026-08-04" }]
    },
    exhibits: [{ id: "demo", status: "published", createdAt: "2026-08-01" }],
    pendingGenerated: ["llms.txt"],
    gitLatestContentDate: "2026-12-21",
    files: {
      "index.html": "<p>2026年7月から8月の制作</p>\n<p>v1.3.1 / 2026年11月18日更新</p>\n<p>© 2026 Unotchi.</p>\n<p>別途検証中です。</p>",
      "lab/virtual-world/index.html": "<a href=\"#\">最新作へ</a>",
      "PORTFOLIO_ROADMAP.md": "更新日: 2026-12-21\n"
    }
  });

  const codes = new Set(result.findings.map((f) => f.code));
  assert.ok(codes.has("generated-files-drift"));
  assert.ok(codes.has("profile-updated-stale"));
  assert.ok(codes.has("profile-updated-behind-git"));
  assert.ok(codes.has("roadmap-date-diff"));
  assert.ok(codes.has("recent-works-very-stale"));
  assert.ok(codes.has("exhibit-missing-updatedAt"));
  assert.ok(codes.has("exhibits-all-stale"));
  assert.ok(codes.has("copyright-year-upcoming"));
  assert.ok(codes.has("version-date-pin-stale"));
  assert.ok(codes.has("status-copy-review"));
  // 見送り確定の2件（固定期間表記・「最新作」ラベル）は抑制される
  assert.ok(!codes.has("hardcoded-period-stale"));
  assert.ok(!codes.has("latest-label-stale"));
  assert.equal(result.summary.suppressed, 2);
  assert.equal(result.summary.counts.error, 1);
});

test("isSuppressed は見送り確定の指摘だけを抑制する", async () => {
  const { isSuppressed, SUPPRESSED_FINDINGS } = await mod();
  assert.ok(SUPPRESSED_FINDINGS.length >= 2);
  assert.equal(
    isSuppressed({
      code: "hardcoded-period-stale",
      message: "固定の期間表記「2026年7月〜8月」の終了月から約 4 か月経過しています"
    }),
    true
  );
  assert.equal(
    isSuppressed({
      code: "latest-label-stale",
      message: "「最新作」ラベルが付いていますが、対応する recentWorks 最新日 (2026-08-04) から 143 日経過しています"
    }),
    true
  );
  assert.equal(
    isSuppressed({
      code: "hardcoded-period-stale",
      message: "固定の期間表記「2027年1月〜2月」の終了月から約 4 か月経過しています"
    }),
    false
  );
  assert.equal(
    isSuppressed({
      code: "version-date-pin-stale",
      message: "バージョン・更新日表記「v0.1.1 / 2026年11月11日更新」から 44 日経過しています"
    }),
    false
  );
});

test("evaluateFreshness は最新の状態なら warn / error 0 件になる", async () => {
  const { evaluateFreshness } = await mod();
  const result = evaluateFreshness({
    today: "2026-05-10",
    profile: {
      updated: "2026-05-05",
      recentWorks: [{ title: "Fresh", publishedAt: "2026-05-01" }]
    },
    exhibits: [{ id: "demo", status: "published", updatedAt: "2026-05-01" }],
    pendingGenerated: [],
    gitLatestContentDate: "2026-05-05",
    files: {
      "index.html": "<p>© 2026 Unotchi.</p>",
      "PORTFOLIO_ROADMAP.md": "更新日: 2026-05-05\n"
    }
  });

  assert.equal(result.summary.counts.error, 0);
  assert.equal(result.summary.counts.warn, 0);
});

test("evaluateFreshness は過去のコピーライト年を error にする", async () => {
  const { evaluateFreshness } = await mod();
  const result = evaluateFreshness({
    today: "2027-01-02",
    profile: { updated: "2027-01-01", recentWorks: [{ title: "Fresh", publishedAt: "2027-01-01" }] },
    exhibits: [{ id: "demo", status: "published", updatedAt: "2027-01-01" }],
    files: { "index.html": "<p>© 2026 Unotchi.</p>" }
  });

  assert.ok(result.findings.some((f) => f.severity === "error" && f.code === "copyright-year-outdated"));
});
