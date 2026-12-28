// テスト用の偽の whisper-cli(051)。実行ファイルは Node のスクリプトで、
// 振る舞いは「モデルのパス + .json」の設定ファイルで指定する(子プロセスには環境変数を渡さないため)。
// 引数・環境変数の名前・標準入力のバイト列を `recordTo` に書く
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type FakeBehavior = {
  output?: string;
  exitCode?: number;
  delayMs?: number;
  /** 標準出力へ書くバイト数(出力が大きすぎる場合の確認用) */
  outputBytes?: number;
  stderr?: string;
};

export type FakeRecord = {
  args: string[];
  envKeys: string[];
  stdinBase64: string;
  startedAt: number;
  endedAt: number;
};

const SCRIPT = `#!${process.execPath}
const fs = require('node:fs');
const behavior = JSON.parse(fs.readFileSync(process.argv[process.argv.indexOf('-m') + 1] + '.json', 'utf8'));
const recordTo = process.argv[process.argv.indexOf('-m') + 1] + '.record';
const startedAt = Date.now();
const chunks = [];
process.stdin.on('data', (c) => chunks.push(c));
process.stdin.on('end', () => {
  const finish = () => {
    const record = {
      args: process.argv.slice(2),
      envKeys: Object.keys(process.env),
      stdinBase64: Buffer.concat(chunks).toString('base64'),
      startedAt,
      endedAt: Date.now(),
    };
    fs.appendFileSync(recordTo, JSON.stringify(record) + '\\n');
    if (behavior.stderr) process.stderr.write(behavior.stderr);
    if (behavior.outputBytes) process.stdout.write('a'.repeat(behavior.outputBytes));
    else process.stdout.write(behavior.output ?? '');
    process.exit(behavior.exitCode ?? 0);
  };
  setTimeout(finish, behavior.delayMs ?? 0);
});
`;

export type FakeWhisper = {
  cliPath: string;
  modelPath: string;
  setBehavior: (behavior: FakeBehavior) => void;
  records: () => FakeRecord[];
};

export function createFakeWhisper(behavior: FakeBehavior = {}): FakeWhisper {
  const dir = mkdtempSync(join(tmpdir(), 'fake-whisper-'));
  const cliPath = join(dir, 'whisper-cli');
  const modelPath = join(dir, 'model.bin');
  writeFileSync(cliPath, SCRIPT);
  chmodSync(cliPath, 0o755);
  writeFileSync(modelPath, 'fake-model');
  const setBehavior = (b: FakeBehavior) => { writeFileSync(`${modelPath}.json`, JSON.stringify(b)); };
  setBehavior(behavior);
  return {
    cliPath,
    modelPath,
    setBehavior,
    records: () => {
      try {
        return readFileSync(`${modelPath}.record`, 'utf8')
          .split('\n')
          .filter((line) => line !== '')
          .map((line) => JSON.parse(line) as FakeRecord);
      } catch {
        return [];
      }
    },
  };
}
