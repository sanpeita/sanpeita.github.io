/**
 * ポートフォリオのコンテンツ鮮度・更新タイミングのズレを検査する読み取り専用CLI。
 *
 * 既存の正本・公開ファイルは一切書き換えない。
 *
 *   node scripts/check-freshness.mjs              # オフライン検査（推奨：更新作業の前後に実行）
 *   node scripts/check-freshness.mjs --online     # gh CLI経由でGitHub公開リポジトリの更新・版数も確認
 *   node scripts/check-freshness.mjs --json       # 機械可読なJSONを出力
 *   node scripts/check-freshness.mjs --strict     # warn以上が1件でもあれば終了コード1
 *   node scripts/check-freshness.mjs --today=2026-12-25
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

import { loadSources, planAgentFiles } from "./generate-agent-files.mjs";

const CONTENT_FILES = [
  "index.html",
  "assets/chatbot/knowledge.json",
  "agent/profile.json",
  "lab/virtual-world/index.html",
  "lab/virtual-world/world.js",
  "exhibits/manifest.json"
];

const TIME_SENSITIVE_FILES = [
  "index.html",
  "agent/profile.json",
  "assets/chatbot/knowledge.json",
  "lab/virtual-world/index.html",
  "lab/virtual-world/world.js",
  "scripts/generate-agent-files.mjs"
];

/**
 * 見送りが確定した指摘の抑制リスト。
 * code が一致し、message に match を含む指摘を報告から除外する。
 * 見送りを解除するときは、この配列から該当行を削除する。
 */
export const SUPPRESSED_FINDINGS = [
  {
    code: "hardcoded-period-stale",
    match: "2026年7月",
    reason: "固定期間表記の整理は 2026-12-25 時点で見送り確定（うのっち判断）"
  },
  {
    code: "latest-label-stale",
    match: "「最新作」ラベル",
    reason: "「最新作」ラベルの整理は 2026-12-25 時点で見送り確定（うのっち判断）"
  }
];

/** 抑制リストに該当する指摘かを返す。 */
export function isSuppressed(finding) {
  return SUPPRESSED_FINDINGS.some(
    (rule) => rule.code === finding.code && (finding.message || "").includes(rule.match)
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** 実行日のJST日付（YYYY-MM-DD）を返す。 */
export function getTodayJst(now = new Date()) {
  const formatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  });
  return formatter.format(now);
}

/** YYYY-MM-DD 形式の日付文字列をUTC深夜のepoch msへ変換する。不正値は null。 */
export function parseIsoDate(value) {
  if (typeof value !== "string") return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ts = Date.UTC(year, month - 1, day);
  const check = new Date(ts);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ts;
}

/** today - target の日数差を返す。 */
export function daysSince(targetIso, todayIso) {
  const targetTs = parseIsoDate(targetIso);
  const todayTs = parseIsoDate(todayIso);
  if (targetTs === null || todayTs === null) return null;
  return Math.floor((todayTs - targetTs) / DAY_MS);
}

/** 年末（翌年まで残り31日以内）かどうかを返す。 */
function daysUntilNextYear(todayIso) {
  const todayTs = parseIsoDate(todayIso);
  if (todayTs === null) return null;
  const year = new Date(todayTs).getUTCFullYear();
  const nextJan1 = Date.UTC(year + 1, 0, 1);
  return Math.ceil((nextJan1 - todayTs) / DAY_MS);
}

function readTextIfExists(filePath) {
  if (!fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath, "utf8");
}

function getGitLastCommitDate(root, relPaths) {
  try {
    const out = execFileSync(
      "git",
      ["log", "-n", "1", "--date=short", "--format=%ad", "--", ...relPaths],
      { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }
    ).trim();
    return parseIsoDate(out) !== null ? out : null;
  } catch {
    return null;
  }
}

function findLineNumber(text, index) {
  return text.slice(0, index).split(/\r?\n/).length;
}

function addFinding(findings, severity, code, message, location = null) {
  findings.push({ severity, code, message, ...(location ? { location } : {}) });
}

/** 固定の期間表現（例: 2026年7月〜8月 / 2026年7月から8月）を抽出する。 */
export function extractMonthRanges(text) {
  const results = [];
  const regex = /(\d{4})年(\d{1,2})月(?:\s*(?:〜|~|\-|から)\s*(?:(\d{4})年)?(\d{1,2})月)?/g;
  for (const match of text.matchAll(regex)) {
    const startYear = Number(match[1]);
    const startMonth = Number(match[2]);
    const endYear = match[3] ? Number(match[3]) : startYear;
    const endMonth = match[4] ? Number(match[4]) : startMonth;
    results.push({
      raw: match[0],
      index: match.index ?? 0,
      line: findLineNumber(text, match.index ?? 0),
      startYear,
      startMonth,
      endYear,
      endMonth,
      isRange: match[4] !== undefined
    });
  }
  return results;
}

/** 外部バージョン＋更新日ピン（例: v1.3.1 / 2026年11月18日更新）を抽出する。 */
export function extractVersionDatePins(text) {
  const results = [];
  const regex = /v(\d+\.\d+\.\d+)\s*\/\s*(\d{4})年(\d{1,2})月(\d{1,2})日更新/g;
  for (const match of text.matchAll(regex)) {
    const year = match[2];
    const month = String(match[3]).padStart(2, "0");
    const day = String(match[4]).padStart(2, "0");
    results.push({
      raw: match[0],
      version: match[1],
      date: `${year}-${month}-${day}`,
      line: findLineNumber(text, match.index ?? 0)
    });
  }
  return results;
}

function monthsBetween(year, month, todayIso) {
  const todayTs = parseIsoDate(todayIso);
  if (todayTs === null) return null;
  const d = new Date(todayTs);
  return (d.getUTCFullYear() - year) * 12 + (d.getUTCMonth() + 1 - month);
}

/** 純粋関数：読み込み済みデータから鮮度アラート一覧を組み立てる。 */
export function evaluateFreshness({
  today,
  profile,
  exhibits,
  pendingGenerated = [],
  files = {},
  gitLatestContentDate = null,
  options = {},
  online = null
}) {
  const findings = [];
  const profileWarnDays = options.profileWarnDays ?? 30;
  const recentWarnDays = options.recentWarnDays ?? 60;
  const recentStaleDays = options.recentStaleDays ?? 120;
  const pinWarnDays = options.pinWarnDays ?? 30;
  const exhibitWarnDays = options.exhibitWarnDays ?? 120;

  // 1. 生成物の同期状態
  if (pendingGenerated.length > 0) {
    addFinding(
      findings,
      "error",
      "generated-files-drift",
      `エージェント向け生成物が正本と不一致です: ${pendingGenerated.join(", ")}（node scripts/generate-agent-files.mjs を実行）`
    );
  }

  // 2. agent/profile.json の updated 検査
  const updatedAge = daysSince(profile?.updated, today);
  if (updatedAge === null) {
    addFinding(findings, "error", "profile-updated-invalid", `agent/profile.json の updated が不正または未設定です: ${profile?.updated}`);
  } else {
    if (updatedAge < 0) {
      addFinding(findings, "warn", "profile-updated-future", `agent/profile.json の updated (${profile.updated}) が本日 (${today}) より未来です`);
    } else if (updatedAge > profileWarnDays) {
      addFinding(
        findings,
        "warn",
        "profile-updated-stale",
        `agent/profile.json の updated (${profile.updated}) から ${updatedAge} 日経過しています`
      );
    }
    if (gitLatestContentDate && gitLatestContentDate > profile.updated) {
      addFinding(
        findings,
        "warn",
        "profile-updated-behind-git",
        `主要コンテンツの最終コミット日 (${gitLatestContentDate}) が agent/profile.json の updated (${profile.updated}) より新しいです`
      );
    }
  }

  // 3. PORTFOLIO_ROADMAP.md の更新日との一致
  const roadmapText = files["PORTFOLIO_ROADMAP.md"];
  if (roadmapText) {
    const match = roadmapText.match(/^更新日:\s*(\d{4}-\d{2}-\d{2})/m);
    if (match && profile?.updated && match[1] !== profile.updated) {
      addFinding(
        findings,
        "info",
        "roadmap-date-diff",
        `PORTFOLIO_ROADMAP.md の更新日 (${match[1]}) が agent/profile.json の updated (${profile.updated}) と異なります`,
        "PORTFOLIO_ROADMAP.md"
      );
    }
  }

  // 4. recentWorks の鮮度
  const recentWorks = Array.isArray(profile?.recentWorks) ? profile.recentWorks : [];
  const validRecentDates = recentWorks
    .map((work) => ({ work, age: daysSince(work.publishedAt, today) }))
    .filter((entry) => entry.age !== null)
    .sort((a, b) => a.age - b.age);

  const newestRecent = validRecentDates[0] || null;
  if (newestRecent) {
    if (newestRecent.age > recentStaleDays) {
      addFinding(
        findings,
        "warn",
        "recent-works-very-stale",
        `「最近作」の最新公開日 (${newestRecent.work.publishedAt} / ${newestRecent.work.title}) から ${newestRecent.age} 日経過しています（差し替え検討）`,
        "agent/profile.json"
      );
    } else if (newestRecent.age > recentWarnDays) {
      addFinding(
        findings,
        "warn",
        "recent-works-stale",
        `「最近作」の最新公開日 (${newestRecent.work.publishedAt} / ${newestRecent.work.title}) から ${newestRecent.age} 日経過しています`,
        "agent/profile.json"
      );
    }
  }

  // 5. 公開作品（exhibits）の更新日鮮度
  const published = (exhibits || []).filter((e) => e.status === "published");
  const missingUpdated = published.filter((e) => !e.updatedAt).map((e) => e.id);
  if (missingUpdated.length > 0) {
    addFinding(
      findings,
      "info",
      "exhibit-missing-updatedAt",
      `updatedAt が未設定の公開作品があります: ${missingUpdated.join(", ")}`,
      "exhibits/"
    );
  }
  const exhibitAges = published
    .map((e) => ({ id: e.id, date: e.updatedAt || e.createdAt, age: daysSince(e.updatedAt || e.createdAt, today) }))
    .filter((entry) => entry.age !== null)
    .sort((a, b) => a.age - b.age);
  if (exhibitAges.length > 0 && exhibitAges[0].age > exhibitWarnDays) {
    addFinding(
      findings,
      "warn",
      "exhibits-all-stale",
      `公開作品（exhibits）の最新更新日 (${exhibitAges[0].date} / ${exhibitAges[0].id}) から ${exhibitAges[0].age} 日経過しています`,
      "exhibits/"
    );
  }

  // 6. コピーライト年（© YYYY）
  const todayYear = new Date(parseIsoDate(today)).getUTCFullYear();
  const nextYearIn = daysUntilNextYear(today);
  const indexText = files["index.html"];
  if (indexText) {
    for (const match of indexText.matchAll(/©\s*(\d{4})/g)) {
      const year = Number(match[1]);
      const line = findLineNumber(indexText, match.index ?? 0);
      if (year < todayYear) {
        addFinding(
          findings,
          "error",
          "copyright-year-outdated",
          `コピーライト表記が古いままです（© ${year}、現在は ${todayYear} 年）`,
          `index.html:${line}`
        );
      } else if (year === todayYear && nextYearIn !== null && nextYearIn <= 31) {
        addFinding(
          findings,
          "warn",
          "copyright-year-upcoming",
          `あと ${nextYearIn} 日で ${todayYear + 1} 年になります。コピーライト表記（© ${year}）の更新時期が近いです`,
          `index.html:${line}`
        );
      }
    }
  }

  // 7. 各ファイルの期間表現・バージョンピン・「最新作」ラベル・時間依存表現
  for (const relPath of TIME_SENSITIVE_FILES) {
    const text = files[relPath];
    if (!text) continue;

    // 7a. 期間表現（例: 2026年7月〜8月）
    for (const range of extractMonthRanges(text)) {
      if (!range.isRange) continue;
      const ageMonths = monthsBetween(range.endYear, range.endMonth, today);
      if (ageMonths !== null && ageMonths >= 3) {
        addFinding(
          findings,
          "warn",
          "hardcoded-period-stale",
          `固定の期間表記「${range.raw}」の終了月から約 ${ageMonths} か月経過しています`,
          `${relPath}:${range.line}`
        );
      }
    }

    // 7b. バージョン＋更新日ピン
    for (const pin of extractVersionDatePins(text)) {
      const pinAge = daysSince(pin.date, today);
      if (pinAge !== null && pinAge > pinWarnDays) {
        addFinding(
          findings,
          "warn",
          "version-date-pin-stale",
          `バージョン・更新日表記「${pin.raw}」から ${pinAge} 日経過しています。配布元の最新版と一致するか要確認`,
          `${relPath}:${pin.line}`
        );
      }
    }

    // 7c. 「最新作」ラベルと recentWorks 公開日のズレ
    if (newestRecent && newestRecent.age > recentWarnDays && text.includes("最新作")) {
      const idx = text.indexOf("最新作");
      const line = findLineNumber(text, idx);
      addFinding(
        findings,
        "warn",
        "latest-label-stale",
        `「最新作」ラベルが付いていますが、対応する recentWorks 最新日 (${newestRecent.work.publishedAt}) から ${newestRecent.age} 日経過しています`,
        `${relPath}:${line}`
      );
    }

    // 7d. 定期確認を推奨する時間依存ステータス表現
    const statusMatches = text.matchAll(/(いまは[^。"\n]{0,30}(?:試作|開発|検証)|別途検証中)/g);
    for (const match of statusMatches) {
      const line = findLineNumber(text, match.index ?? 0);
      addFinding(
        findings,
        "info",
        "status-copy-review",
        `進捗・状態を表す表現があります（更新時に現状と一致するか確認）: 「${match[0]}」`,
        `${relPath}:${line}`
      );
    }
  }

  // 8. --online によるGitHub外部照合結果
  if (online) {
    for (const item of online.findings || []) {
      findings.push(item);
    }
  }

  const suppressedFindings = findings.filter((finding) => isSuppressed(finding));
  const activeFindings = findings.filter((finding) => !isSuppressed(finding));

  const summary = {
    today,
    profileUpdated: profile?.updated ?? null,
    newestRecentDate: newestRecent?.work.publishedAt ?? null,
    suppressed: suppressedFindings.length,
    counts: {
      error: activeFindings.filter((f) => f.severity === "error").length,
      warn: activeFindings.filter((f) => f.severity === "warn").length,
      info: activeFindings.filter((f) => f.severity === "info").length
    }
  };

  return { summary, findings: activeFindings, suppressed: suppressedFindings };
}

function ghJson(args) {
  const out = execFileSync("gh", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  return JSON.parse(out);
}

/** GitHub（gh CLI）から公開リポジトリ更新・GitHub Pages未掲載・版数不一致を検査する。 */
export function runOnlineChecks({ owner = "sanpeita", profile, exhibits, files }) {
  const findings = [];
  const repoSelf = "sanpeita.github.io";
  const indexText = files["index.html"] || "";
  const exhibitUrls = new Set((exhibits || []).map((e) => e.url));
  const exhibitRepos = new Set((exhibits || []).map((e) => e.repository).filter(Boolean));
  const profileUpdated = profile?.updated || "1970-01-01";

  let repos;
  try {
    repos = ghJson(["api", `users/${owner}/repos?per_page=100&sort=pushed`]);
  } catch (error) {
    addFinding(findings, "warn", "online-check-unavailable", `gh CLI によるGitHub照合に失敗しました: ${error.message.split("\n")[0]}`);
    return { findings };
  }

  // 1. profile.updated より後に push された公開リポジトリ（フォーク除外）
  for (const repo of repos) {
    if (repo.name === repoSelf || repo.fork || repo.private) continue;
    const pushedDate = typeof repo.pushed_at === "string" ? repo.pushed_at.slice(0, 10) : "";
    if (pushedDate > profileUpdated) {
      addFinding(
        findings,
        "info",
        "github-repo-newer-than-profile",
        `profile.updated (${profileUpdated}) より後に更新された公開リポジトリ: ${repo.name} (${pushedDate})`,
        repo.html_url
      );
    }

    // 2. GitHub Pages 公開済みなのにポートフォリオ未参照（URL / リポジトリ名どちらも未記載）
    if (repo.has_pages) {
      const expectedUrl = repo.homepage || `https://unotchi.com/${repo.name}/`;
      const mentioned =
        exhibitUrls.has(expectedUrl) ||
        exhibitUrls.has(`https://unotchi.com/${repo.name}/`) ||
        exhibitRepos.has(repo.html_url) ||
        indexText.includes(repo.html_url) ||
        indexText.includes(expectedUrl);
      if (!mentioned) {
        addFinding(
          findings,
          "warn",
          "github-pages-unlisted",
          `GitHub Pages 公開リポジトリがポートフォリオに未掲載です: ${repo.name} (pushed ${pushedDate})`,
          repo.html_url
        );
      }
    }
  }

  // 3. agent/profile.json に書かれた vX.Y.Z と関連GitHubリポジトリの plugin.yaml / latest release を照合
  for (const project of profile?.projects || []) {
    const verMatch = (project.description || "").match(/v(\d+\.\d+\.\d+)/);
    if (!verMatch) continue;
    const declaredVer = verMatch[1];

    // calendar-agenda 等のプラグイン向けに、名前一致するリポジトリの plugin.yaml を確認
    const slugMatch = (project.title || "").match(/^([a-z0-9-]+)/i);
    const candidates = repos.filter((r) => {
      if (project.url && r.html_url && project.url.startsWith(r.html_url)) return true;
      if (slugMatch && r.name.toLowerCase().includes(slugMatch[1].toLowerCase())) return true;
      return false;
    });

    for (const repo of candidates) {
      try {
        const pluginYamlRes = ghJson(["api", `repos/${owner}/${repo.name}/contents/plugin.yaml`]);
        const yamlText = Buffer.from(pluginYamlRes.content, "base64").toString("utf8");
        const yamlVerMatch = yamlText.match(/^version:\s*["']?(\d+\.\d+\.\d+)["']?/m);
        if (yamlVerMatch && yamlVerMatch[1] !== declaredVer) {
          addFinding(
            findings,
            "error",
            "external-version-mismatch",
            `「${project.title}」の記載バージョン (v${declaredVer}) が ${owner}/${repo.name}/plugin.yaml (v${yamlVerMatch[1]}) と不一致です`,
            `${owner}/${repo.name}/plugin.yaml`
          );
        }
      } catch {
        // plugin.yaml が無いリポジトリは通常なので無視
      }
    }
  }

  return { findings };
}

export function formatReport({ summary, findings }) {
  const lines = [
    `鮮度チェック結果（基準日: ${summary.today} / profile.updated: ${summary.profileUpdated ?? "なし"} / 最新recentWork: ${summary.newestRecentDate ?? "なし"}）`,
    `合計: error=${summary.counts.error}, warn=${summary.counts.warn}, info=${summary.counts.info}`
  ];
  if (summary.suppressed > 0) {
    lines.push(`抑制（見送り確定）: ${summary.suppressed}件`);
  }

  const rank = { error: 0, warn: 1, info: 2 };
  const sorted = [...findings].sort((a, b) => rank[a.severity] - rank[b.severity]);
  for (const item of sorted) {
    const tag = item.severity.toUpperCase().padEnd(5, " ");
    const loc = item.location ? ` [${item.location}]` : "";
    lines.push(`- ${tag} ${item.message}${loc}`);
  }
  return lines.join("\n");
}

function parseArgs(argv) {
  const opts = { today: getTodayJst(), online: false, json: false, strict: false };
  for (const arg of argv) {
    if (arg === "--online") opts.online = true;
    else if (arg === "--json") opts.json = true;
    else if (arg === "--strict") opts.strict = true;
    else if (arg.startsWith("--today=")) opts.today = arg.slice("--today=".length);
  }
  return opts;
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (invokedDirectly) {
  const opts = parseArgs(process.argv.slice(2));
  if (parseIsoDate(opts.today) === null) {
    console.error(`不正な --today 日付です: ${opts.today}（YYYY-MM-DD形式で指定）`);
    process.exit(2);
  }

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const { profile, exhibits } = loadSources(root);
  const pendingGenerated = planAgentFiles(root);
  const files = {};
  for (const relPath of [...new Set([...TIME_SENSITIVE_FILES, "PORTFOLIO_ROADMAP.md"])]) {
    const text = readTextIfExists(path.join(root, relPath));
    if (text !== null) files[relPath] = text;
  }
  const gitLatestContentDate = getGitLastCommitDate(root, CONTENT_FILES);
  const online = opts.online ? runOnlineChecks({ profile, exhibits, files }) : null;
  const result = evaluateFreshness({
    today: opts.today,
    profile,
    exhibits,
    pendingGenerated,
    files,
    gitLatestContentDate,
    online
  });

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(formatReport(result));
  }

  const shouldFail =
    result.summary.counts.error > 0 || (opts.strict && result.summary.counts.warn > 0);
  if (shouldFail) process.exit(1);
}
