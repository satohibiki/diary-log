// 006: 共有ダイアログ(contracts/share-ui.md §3、data-model.md の ShareState)。
// 形式を選ぶ → プレビューで確かめる → 確定したときだけ端末の共有機能を開く(FR-010、FR-013)
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { Diary } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { apiBlob } from '../../lib/api-client.ts';
import { renderPageImage, toJpeg } from './render.ts';
import { buildShareText, shareFileName, type PageShareFields, type ShareFields } from './share-content.ts';
import { canShareFiles, shareContent, UnsupportedShareError, type ShareContent, type ShareFormat } from './web-share.ts';

type State =
  | { kind: 'unsupported' }
  | { kind: 'choosing' }
  | { kind: 'preparing'; format: ShareFormat }
  // 「テキスト」は画像のプレビューを持たない(previewUrl が null)
  | { kind: 'previewing' | 'sharing'; content: ShareContent; previewUrl: string | null }
  | { kind: 'failed'; error: unknown };

type FormatOption = {
  format: ShareFormat;
  label: string;
  description: string;
  /** 040: タグのある日記の説明(「1枚の画像」だけ。タグを含むことを示す。タグの文字は入れない) */
  descriptionWithTags?: string;
  /** 本人限定のエンドポイントから画像を取り直す必要があるか(絵日記のみ) */
  needsImage: boolean;
  /** 共有用の内容を作る。使うのは日付・天気・文章と、本人の画像だけ。タグを使うのは「1枚の画像」だけ(FR-008、040 FR-001) */
  build: (source: ShareSource, image: Blob | null) => Promise<ShareContent>;
};

/** 形式ごとの入力。Diary そのものは渡さない。タグは pageFields(「1枚の画像」)にだけある(040、ADR-0026) */
type ShareSource = { fields: ShareFields; pageFields: PageShareFields };

/** 共有に使う項目だけを取り出す(ID、ニックネーム、URL を渡さない) */
const fieldsOf = ({ date, weather, body }: Diary): ShareFields => ({ date, weather, body });

/** 040: 「1枚の画像」だけに、日記のタグを加えて取り出す */
const pageFieldsOf = ({ date, weather, body, tags }: Diary): PageShareFields => ({ date, weather, body, tags });

const requireImage = (image: Blob | null) => {
  if (!image) throw new Error('共有する画像がありません');
  return image;
};

const PICTURE_FORMATS: FormatOption[] = [
  {
    format: 'page',
    label: '1枚の画像',
    description: '絵、日付、天気、文章を1枚の画像にまとめます',
    descriptionWithTags: '絵、日付、天気、文章、タグを1枚の画像にまとめます',
    needsImage: true,
    build: async (source, image) => ({ format: 'page', file: await renderPageImage({ ...source.pageFields, image: requireImage(image) }) }),
  },
  {
    format: 'photo-text',
    label: '画像とテキスト',
    description: '絵と、日付・天気・文章のテキストを送ります',
    needsImage: true,
    build: async ({ fields }, image) => ({
      format: 'photo-text',
      file: await toJpeg(requireImage(image), shareFileName(fields.date)),
      text: buildShareText(fields),
    }),
  },
];

/** 008: 画像のない日記(テキスト日記・1行日記)の形式(FR-018)。画像のエンドポイントを呼ばない */
const TEXT_FORMATS: FormatOption[] = [
  {
    format: 'page',
    label: '1枚の画像',
    description: '日付、天気、文章を1枚の画像にまとめます',
    descriptionWithTags: '日付、天気、文章、タグを1枚の画像にまとめます',
    needsImage: false,
    build: async (source) => ({ format: 'page', file: await renderPageImage(source.pageFields) }),
  },
  {
    format: 'text',
    label: 'テキスト',
    description: '日付、天気、文章のテキストを送ります',
    needsImage: false,
    build: ({ fields }) => Promise.resolve({ format: 'text', text: buildShareText(fields) }),
  },
];

export function ShareDialog({ diary, onClose }: { diary: Diary; onClose: () => void }) {
  const hasTags = diary.tags.length > 0;
  const formats = (diary.style === 'picture' ? PICTURE_FORMATS : TEXT_FORMATS).map((option) => ({
    ...option,
    description: hasTags && option.descriptionWithTags !== undefined ? option.descriptionWithTags : option.description,
  }));
  const dialogRef = useRef<HTMLDialogElement>(null);
  const baseId = useId();
  const [state, setState] = useState<State>(() => (canShareFiles() ? { kind: 'choosing' } : { kind: 'unsupported' }));
  // プレビューの Object URL と作成の世代。閉じたり選び直したりした後に完成した内容は使わない
  const previewUrlRef = useRef<string | null>(null);
  const generationRef = useRef(0);

  /** 共有用の内容を破棄する。Object URL を解放し、作成中の結果も捨てる(FR-014) */
  const discard = useCallback(() => {
    generationRef.current += 1;
    if (previewUrlRef.current !== null) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    // アンマウント(ログアウトやログイン切れによる画面の移動を含む)でも破棄する
    return discard;
  }, [discard]);

  const handleClosed = () => {
    discard();
    onClose();
  };

  const close = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    else handleClosed();
  };

  const prepare = async (option: FormatOption) => {
    discard();
    const current = generationRef.current;
    setState({ kind: 'preparing', format: option.format });
    try {
      // 画像は本人限定のエンドポイントから取り直す。削除済みなら 404 で中止する(FR-017、research.md §5)
      const image = option.needsImage ? await apiBlob(`/me/diaries/${diary.date}/image`) : null;
      const content = await option.build({ fields: fieldsOf(diary), pageFields: pageFieldsOf(diary) }, image);
      if (current !== generationRef.current) return;
      const url = content.format === 'text' ? null : URL.createObjectURL(content.file);
      previewUrlRef.current = url;
      setState({ kind: 'previewing', content, previewUrl: url });
    } catch (error) {
      if (current !== generationRef.current) return;
      setState({ kind: 'failed', error });
    }
  };

  const confirm = (content: ShareContent, url: string | null) => {
    // 利用者の操作の直後に呼ぶ必要があるため、前に await を置かない(research.md §6)
    const result = shareContent(content);
    setState({ kind: 'sharing', content, previewUrl: url });
    result.then(
      () => {
        // 成功も取り消し(AbortError)も、何も表示せずに閉じる(FR-019)。履歴は記録しない(FR-015)
        close();
      },
      (error: unknown) => {
        discard();
        setState({ kind: 'failed', error });
      },
    );
  };

  const headingId = `${baseId}-heading`;
  const busy = state.kind === 'preparing' || state.kind === 'sharing';
  const selected = state.kind === 'preparing' ? state.format : 'content' in state ? state.content.format : null;
  const finished = state.kind === 'unsupported' || state.kind === 'failed';

  return (
    <dialog ref={dialogRef} className="share-dialog" aria-labelledby={headingId} onClose={handleClosed}>
      <h2 id={headingId}>絵日記を共有する</h2>
      {state.kind === 'unsupported' ? (
        // 代わりの手段(ダウンロードなど)は示さない(FR-011)
        <ErrorMessage error={new UnsupportedShareError()} />
      ) : state.kind === 'failed' ? (
        <ErrorMessage error={state.error} />
      ) : (
        <ul className="share-dialog__formats">
          {formats.map((option) => (
            <li key={option.format}>
              <button
                type="button"
                aria-describedby={`${baseId}-${option.format}`}
                aria-pressed={selected === option.format}
                disabled={busy}
                onClick={() => void prepare(option)}
              >
                {option.label}
              </button>
              <span id={`${baseId}-${option.format}`} className="hint">
                {option.description}
              </span>
            </li>
          ))}
        </ul>
      )}
      {state.kind === 'preparing' && <p role="status">共有用の内容を作っています</p>}
      {(state.kind === 'previewing' || state.kind === 'sharing') && (
        <div className="share-dialog__preview">
          {state.previewUrl !== null && (
            <img className="share-dialog__image" src={state.previewUrl} alt="共有する画像のプレビュー" />
          )}
          {state.content.format !== 'page' && (
            <p className="share-dialog__text" aria-label="共有するテキストのプレビュー">
              {state.content.text}
            </p>
          )}
          {hasTags && state.content.format === 'page' && <p className="share-dialog__notice">タグも画像に含まれます。</p>}
          <p className="share-dialog__notice">
            共有先へ渡した内容は、このサービスから取り消せません。送り先での扱いはあなたの判断になります。
          </p>
          <p className="hint">ID、ニックネーム、URL は含まれません。</p>
        </div>
      )}
      <p className="share-dialog__actions">
        {(state.kind === 'previewing' || state.kind === 'sharing') && (
          <button
            type="button"
            className="primary"
            disabled={state.kind === 'sharing'}
            onClick={() => {
              confirm(state.content, state.previewUrl);
            }}
          >
            共有する
          </button>
        )}
        <button type="button" onClick={close}>
          {finished ? '閉じる' : 'やめる'}
        </button>
      </p>
    </dialog>
  );
}
