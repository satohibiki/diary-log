// 045: Playwright の JSON レポートから、プロジェクトごとの件数を出し、排他を指定したテストの区間の重なりを確かめる
// (specs/045-e2e-test-speedup/contracts/e2e-runner.md R4)。使い方: node scripts/e2e-report.ts <レポートの JSON のパス>
// 出力するのは件数とテストの名前だけ。エラーのメッセージ・標準出力・添付ファイルは、秘密情報を含みうるため読まない・出さない(憲章 I)
import { appendFileSync, readFileSync } from 'node:fs';

type TestStatus = 'expected' | 'unexpected' | 'flaky' | 'skipped';
const STATUSES: readonly TestStatus[] = ['expected', 'unexpected', 'flaky', 'skipped'];
const EXCLUSIVE_KINDS = ['performance', 'ip-rate-limit'] as const;
type Exclusive = (typeof EXCLUSIVE_KINDS)[number];

type Annotation = { type?: unknown; description?: unknown };
type ReportTest = { projectName?: unknown; status?: unknown; annotations?: unknown; results?: unknown };
type ReportSpec = { title?: unknown; tests?: unknown };
type ReportSuite = { title?: unknown; specs?: unknown; suites?: unknown };

export type Counts = Record<TestStatus, number>;
export type Interval = { name: string; project: string; start: number; end: number; exclusive: Exclusive | undefined };
export type Analysis = { projects: Map<string, Counts>; total: Counts; intervals: Interval[]; problems: string[] };

const MAX_PROBLEMS_SHOWN = 20;

export class ReportError extends Error {}

const emptyCounts = (): Counts => ({ expected: 0, unexpected: 0, flaky: 0, skipped: 0 });
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

function annotationsOf(test: ReportTest): Annotation[] {
  const all: unknown[] = [];
  if (Array.isArray(test.annotations)) all.push(...(test.annotations as unknown[]));
  if (Array.isArray(test.results)) {
    for (const result of test.results as unknown[]) {
      if (isRecord(result) && Array.isArray(result.annotations)) all.push(...(result.annotations as unknown[]));
    }
  }
  return all.filter(isRecord);
}

function parseInterval(annotation: Annotation): { start: number; end: number } | undefined {
  if (typeof annotation.description !== 'string') return undefined;
  const parts = annotation.description.split('/');
  if (parts.length !== 2) return undefined;
  const start = Date.parse(parts[0] ?? '');
  const end = Date.parse(parts[1] ?? '');
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return undefined;
  return { start, end };
}

function visitSuite(suite: unknown, path: string[], visit: (spec: ReportSpec, path: string[]) => void): void {
  if (!isRecord(suite)) throw new ReportError('レポートの形式が違います(suites)');
  const s = suite as ReportSuite;
  const title = typeof s.title === 'string' ? s.title : '';
  const here = title === '' ? path : [...path, title];
  if (s.specs !== undefined) {
    if (!Array.isArray(s.specs)) throw new ReportError('レポートの形式が違います(specs)');
    for (const spec of s.specs as unknown[]) {
      if (!isRecord(spec)) throw new ReportError('レポートの形式が違います(spec)');
      visit(spec, here);
    }
  }
  if (s.suites !== undefined) {
    if (!Array.isArray(s.suites)) throw new ReportError('レポートの形式が違います(suites)');
    for (const child of s.suites as unknown[]) visitSuite(child, here, visit);
  }
}

/** JSON レポート(解析済み)から、件数・ロックを持っていた区間・問題を集める */
export function analyze(report: unknown): Analysis {
  if (!isRecord(report) || !Array.isArray(report.suites)) throw new ReportError('レポートの形式が違います(suites がありません)');
  const projects = new Map<string, Counts>();
  const total = emptyCounts();
  const intervals: Interval[] = [];
  const problems: string[] = [];

  for (const suite of report.suites as unknown[]) {
    visitSuite(suite, [], (spec, path) => {
      if (!Array.isArray(spec.tests)) throw new ReportError('レポートの形式が違います(tests)');
      const title = typeof spec.title === 'string' ? spec.title : '(名前なし)';
      for (const test of spec.tests as unknown[]) {
        if (!isRecord(test)) throw new ReportError('レポートの形式が違います(test)');
        const t = test as ReportTest;
        if (typeof t.projectName !== 'string' || !STATUSES.includes(t.status as TestStatus)) {
          throw new ReportError('レポートの形式が違います(projectName・status)');
        }
        const status = t.status as TestStatus;
        const counts = projects.get(t.projectName) ?? emptyCounts();
        counts[status] += 1;
        total[status] += 1;
        projects.set(t.projectName, counts);
        if (status === 'skipped') continue; // 実行しなかったテストは、ロックを取らない

        const name = `[${t.projectName}] ${[...path, title].join(' › ')}`;
        const annotations = annotationsOf(t);
        const held = annotations.find((a) => a.type === 'lock-held');
        if (!held) {
          problems.push(`lock-held の注記がありません(排他のロックを通っていません): ${name}`);
          continue;
        }
        const range = parseInterval(held);
        if (!range) {
          problems.push(`lock-held の注記の区間が読めません: ${name}`);
          continue;
        }
        const kind = annotations.find((a) => a.type === 'exclusive')?.description;
        const exclusive = EXCLUSIVE_KINDS.find((k) => k === kind);
        intervals.push({ name, project: t.projectName, ...range, exclusive });
      }
    });
  }
  return { projects, total, intervals, problems };
}

/** 区間 [a1, a2) と [b1, b2) は、a1 < b2 かつ b1 < a2 のときだけ重なる(終わりを含まない) */
const overlaps = (a: Interval, b: Interval) => a.start < b.end && b.start < a.end;

/** 排他を指定したテストの区間に重なりがあれば、その説明を返す */
export function findOverlaps(intervals: Interval[]): string[] {
  const found: string[] = [];
  const performance = intervals.filter((i) => i.exclusive === 'performance');
  for (const p of performance) {
    for (const other of intervals) {
      if (other === p) continue;
      // performance 同士は 1 回だけ数える
      if (other.exclusive === 'performance' && intervals.indexOf(other) < intervals.indexOf(p)) continue;
      if (overlaps(p, other)) found.push(`performance の区間に他のテストが重なっています: ${p.name} と ${other.name}`);
    }
  }
  const ip = intervals.filter((i) => i.exclusive === 'ip-rate-limit');
  for (const [index, a] of ip.entries()) {
    for (const b of ip.slice(index + 1)) {
      if (overlaps(a, b)) found.push(`ip-rate-limit の区間が重なっています: ${a.name} と ${b.name}`);
    }
  }
  return found;
}

export function formatCounts(analysis: Analysis): string[] {
  const line = (label: string, c: Counts) =>
    `${label}\texpected=${String(c.expected)}\tunexpected=${String(c.unexpected)}\tflaky=${String(c.flaky)}\tskipped=${String(c.skipped)}`;
  const names = [...analysis.projects.keys()].sort();
  return [...names.map((name) => line(name, analysis.projects.get(name) ?? emptyCounts())), line('total', analysis.total)];
}

export function formatSummaryTable(analysis: Analysis): string {
  const row = (label: string, c: Counts) =>
    `| ${label} | ${String(c.expected)} | ${String(c.unexpected)} | ${String(c.flaky)} | ${String(c.skipped)} |`;
  const names = [...analysis.projects.keys()].sort();
  return [
    '### E2E の件数',
    '',
    '| プロジェクト | 合格 | 失敗 | 不安定 | 省略 |',
    '|---|---|---|---|---|',
    ...names.map((name) => row(name, analysis.projects.get(name) ?? emptyCounts())),
    row('total', analysis.total),
    '',
  ].join('\n');
}

function main(): number {
  const path = process.argv[2];
  if (path === undefined) {
    console.error('使い方: node scripts/e2e-report.ts <レポートの JSON のパス>');
    return 1;
  }
  let analysis: Analysis;
  try {
    let text: string;
    try {
      text = readFileSync(path, 'utf8');
    } catch {
      throw new ReportError('レポートのファイルを読めません');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new ReportError('レポートが JSON として読めません');
    }
    analysis = analyze(parsed);
  } catch (error) {
    if (error instanceof ReportError) {
      console.error(error.message);
      return 1;
    }
    throw error;
  }

  console.log(formatCounts(analysis).join('\n'));
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) appendFileSync(summaryPath, formatSummaryTable(analysis));

  const problems = [...analysis.problems, ...findOverlaps(analysis.intervals)];
  // 問題が多いとログが読めなくなるため、先頭の 20 件だけ出す
  for (const problem of problems.slice(0, MAX_PROBLEMS_SHOWN)) console.error(problem);
  if (problems.length > MAX_PROBLEMS_SHOWN) console.error(`…ほか ${String(problems.length - MAX_PROBLEMS_SHOWN)} 件`);
  return problems.length === 0 ? 0 : 1;
}

if (import.meta.main) process.exitCode = main();
