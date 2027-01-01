// DB のダンプに、本文、天気、メールアドレスの平文が含まれないことを確認する(T123)。
// 復号して得た平文が、DB のどの列にもそのまま現れないことを調べる。
// 実行: npm run verify:encryption
import pg from 'pg';
import { loadConfig } from '../apps/server/src/platform/config.ts';
import type { CoverSide } from '../packages/shared/src/cover.ts';
import { COVER_AAD_KINDS } from '../apps/server/src/cover/repository.ts';
import { aad, createCipherBox } from '../apps/server/src/platform/crypto.ts';

const config = loadConfig(process.env);
const cipher = createCipherBox(config.encryptionKeys, config.activeKeyVersion);
const client = new pg.Client({ connectionString: config.databaseUrl });
await client.connect();

const secrets = new Set<string>();
// 057: 短い値(本文・タグ)。暗号文はランダムなバイト列なので、短い値は偶然に含まれることがある(例: タグ「C++」)。
// 固定の長さで切ると、下書きの短い本文を調べられない。そこで、偶然に一致する見込みが低い値だけを調べる(下の isCheckable)
const shortSecrets = new Set<string>();
const draftBodies = new Set<string>();
const users = await client.query<{ id: string; email_enc: Buffer; key_version: number }>(
  'select id, email_enc, key_version from users',
);
for (const u of users.rows) {
  secrets.add(cipher.decrypt(u.email_enc, u.key_version, aad('user.email', u.id)).toString('utf8'));
}
const diaries = await client.query<{ id: string; content_enc: Buffer; key_version: number }>(
  'select id, content_enc, key_version from diaries',
);
let draftCount = 0;
for (const d of diaries.rows) {
  const content = JSON.parse(cipher.decrypt(d.content_enc, d.key_version, aad('diary.content', d.id)).toString('utf8')) as {
    body?: string;
    tags?: string[];
    draft?: number;
  };
  // 057: 下書きの行も同じ検査に含める(下書きの本文は、公開済みと同じく暗号文の中にだけある。本文が空の下書きもあり得る)
  if (content.draft === 1) draftCount += 1;
  // 短すぎる本文は偶然の一致が起こるため、8文字以上のものだけを調べる
  // 短い本文は、ほかの列の平文(ニックネームなど)と偶然に一致するため、全体のダンプでは 8 文字以上だけを調べる
  if (content.body !== undefined && content.body.length >= 8) secrets.add(content.body);
  // 057: 下書きの本文は長さによらず、diaries の行(暗号文の列)だけを調べる。ここには本文を平文で持つ列がない
  if (content.draft === 1 && content.body !== undefined && content.body.length > 0) draftBodies.add(content.body);
  // 022: タグ。2文字以上のものを調べる。1文字のタグ(「a」「旅」)は DB の他の値に偶然含まれるため誤検出になり、
  // 2文字なら偶然の一致がほとんどなく、実際に使われるタグの大半を調べられる(022 では暗号文の中に保存し、列は増やしていない)
  for (const tag of content.tags ?? []) if (tag.length >= 2) shortSecrets.add(tag);
}

// 011: コメント本文(復号した本文が、DB のどの列にもそのまま現れないこと)
const comments = await client.query<{ id: string; diary_id: string; content_enc: Buffer; key_version: number }>(
  'select id, diary_id, content_enc, key_version from diary_comments',
);
for (const c of comments.rows) {
  const content = JSON.parse(
    cipher.decrypt(c.content_enc, c.key_version, aad('diary.comment', `${c.diary_id}:${c.id}`)).toString('utf8'),
  ) as { body: string };
  if (content.body.length >= 8) secrets.add(content.body);
}

// 035・038: 表紙・裏表紙の飾りのテキスト(テキストの飾りで、2文字以上のもの。1文字の飾りは DB の他の値に偶然含まれるため調べない。タグと同じ理由)
const covers = await client.query<{ user_id: string; side: CoverSide; content_enc: Buffer; key_version: number }>(
  'select user_id, side, content_enc, key_version from cover_decorations',
);
for (const c of covers.rows) {
  const content = JSON.parse(cipher.decrypt(c.content_enc, c.key_version, aad(COVER_AAD_KINDS[c.side], c.user_id)).toString('utf8')) as {
    decorations: { kind: 'text' | 'emoji'; text: string }[];
  };
  // 絵文字の飾りは調べない(他の人のニックネームなどに同じ絵文字が含まれて誤検出になるため)。テキストの飾りだけを、2文字(書記素)以上のものについて調べる
  for (const d of content.decorations) if (d.kind === 'text' && [...new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(d.text)].length >= 2) secrets.add(d.text);
}

const tables = await client.query<{ tablename: string }>("select tablename from pg_tables where schemaname = 'public'");
let dump = '';
let diariesDump = '';
for (const { tablename } of tables.rows) {
  const rows = await client.query(`select * from "${tablename}"`);
  let table = '';
  for (const row of rows.rows as Record<string, unknown>[]) {
    for (const value of Object.values(row)) {
      const text = (Buffer.isBuffer(value) ? value.toString('utf8') + value.toString('latin1') : String(value)) + '\n';
      dump += text;
      table += text;
    }
  }
  if (tablename === 'diaries') diariesDump = table;
}
await client.end();

// 偶然に一致する見込み: ダンプの大きさ ÷ 256^(値のバイト数)。0.01 未満の短い値だけを調べ、それ以外は数えて報告する
const chanceOf = (value: string) => dump.length / 256 ** Buffer.byteLength(value);
let skipped = 0;
for (const v of shortSecrets) {
  if (chanceOf(v) < 0.01) secrets.add(v);
  else skipped += 1;
}
const leaked = [...secrets].filter((s) => dump.includes(s));
// 下書きの本文(短いものを含む)。偶然に一致する見込みが高い、ごく短い本文だけを数えて報告する
for (const body of draftBodies) {
  if (diariesDump.length / 256 ** Buffer.byteLength(body) >= 0.01) skipped += 1;
  else if (diariesDump.includes(body)) leaked.push(body);
}
process.stdout.write(`users: ${String(users.rowCount)}, diaries: ${String(diaries.rowCount)} (うち下書き ${String(draftCount)}), comments: ${String(comments.rowCount)}, covers: ${String(covers.rowCount)}, checked values: ${String(secrets.size)}, skipped short values: ${String(skipped)}\n`);
if (leaked.length > 0) {
  process.stderr.write(`平文のまま保存されている値が ${String(leaked.length)} 件あります\n`);
  process.exit(1);
}
process.stdout.write('OK: 平文は見つかりませんでした\n');
