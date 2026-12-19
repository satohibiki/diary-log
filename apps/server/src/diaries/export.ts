// 全絵日記を ZIP でエクスポートする(FR-020)。形式は docs/export-format.md を参照
import { Zip, ZipDeflate, ZipPassThrough, strToU8 } from 'fflate';
import { asc, eq } from 'drizzle-orm';
import type { ApiApp, AppDeps } from '../app.ts';
import { requireAuth } from '../auth/middleware.ts';
import { loadCover } from '../cover/repository.ts';
import { diaries } from '../platform/db/schema.ts';
import { readImage, readStored } from './repository.ts';

/** 010: お気に入りの印を加えたため 3、022: タグを加えたため 4、035: 表紙の飾りを加えたため 5、038: 裏表紙の飾りを加えたため 6(contracts/export-format.md)。インポートは 1〜6 を受け付ける */
export const EXPORT_SCHEMA_VERSION = 6;

/** manifest の日記。画像は絵日記だけ、天気のない1行日記は weather のキーを持たない */
type ManifestEntry = { date: string; style: string; body: string; weather?: string; image?: string; favorite: boolean; tags: string[] };

export function exportRoutes(api: ApiApp, deps: AppDeps): void {
  api.get('/me/export', requireAuth('full'), async (c) => {
    const { userId } = c.get('session');
    const dates = await deps.db
      .select({ id: diaries.id })
      .from(diaries)
      .where(eq(diaries.userId, userId))
      .orderBy(asc(diaries.diaryDate));

    const stream = new ReadableStream<Uint8Array>({
      start: async (controller) => {
        const zip = new Zip((error, chunk, final) => {
          if (error) {
            controller.error(error);
            return;
          }
          controller.enqueue(chunk);
          if (final) controller.close();
        });
        try {
          // 035: 表紙の飾り(本人のものだけ。飾りがなければ [])
          const coverDecorations = await loadCover(deps, userId, 'front');
          // 038: 裏表紙の飾り(本人のものだけ。飾りがなければ [])。表紙の飾りとは別の項目
          const backCoverDecorations = await loadCover(deps, userId, 'back');
          const entries: ManifestEntry[] = [];
          // 1件ずつ読み込み、メモリの使用量を抑える
          for (const { id } of dates) {
            const [row] = await deps.db.select().from(diaries).where(eq(diaries.id, id));
            if (!row) continue;
            const { content, favorite, tags } = readStored(deps, row);
            const entry: ManifestEntry = { date: row.diaryDate, ...content, favorite, tags };
            if (content.style === 'picture') {
              const path = `images/${row.diaryDate}.webp`;
              const file = new ZipPassThrough(path);
              zip.add(file);
              file.push(new Uint8Array(readImage(deps, row)), true);
              entry.image = path;
            }
            entries.push(entry);
          }
          const manifest = new ZipDeflate('manifest.json');
          zip.add(manifest);
          manifest.push(
            strToU8(JSON.stringify({ schemaVersion: EXPORT_SCHEMA_VERSION, exportedAt: deps.now().toISOString(), coverDecorations, backCoverDecorations, diaries: entries }, null, 2)),
            true,
          );
          zip.end();
        } catch (error) {
          deps.logger.errorFrom('export-failed', error, { userId });
          controller.error(error);
        }
      },
    });
    const stamp = deps.now().toISOString().slice(0, 10).replaceAll('-', '');
    return c.body(stream, 200, {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="diary-export-${stamp}.zip"`,
    });
  });
}
