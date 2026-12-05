// 006: 共有ダイアログ(contracts/share-ui.md §3、data-model.md の ShareState)。
// 形式を選ぶ → プレビューで確かめる → 確定したときだけ端末の共有機能を開く(FR-010、FR-013)
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { Diary } from '@diary/shared';

/** 008: 画像の取得を伴う共有は、US4 の実装(T037)まで絵日記だけを対象にする */
type PictureDiary = Extract<Diary, { style: 'picture' }>;
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { apiBlob } from '../../lib/api-client.ts';
import { renderPageImage, toJpeg } from './render.ts';
import { buildShareText, shareFileName } from './share-content.ts';
import { canShareFiles, shareContent, UnsupportedShareError, type ShareContent, type ShareFormat } from './web-share.ts';

type State =
  | { kind: 'unsupported' }
  | { kind: 'choosing' }
  | { kind: 'preparing'; format: ShareFormat }
  | { kind: 'previewing' | 'sharing'; content: ShareContent; previewUrl: string }
  | { kind: 'failed'; error: unknown };

type FormatOption = {
  format: ShareFormat;
  label: string;
  description: string;
  /** 共有用の内容を作る。使うのは日付・天気・文章と、本人の画像だけ(FR-008) */
  build: (diary: PictureDiary, image: Blob) => Promise<ShareContent>;
};

const FORMATS: FormatOption[] = [
  {
    format: 'page',
    label: '1枚の画像',
    description: '絵、日付、天気、文章を1枚の画像にまとめます',
    build: async ({ date, weather, body }, image) => ({
      format: 'page',
      file: await renderPageImage({ date, weather, body, image }),
    }),
  },
  {
    format: 'photo-text',
    label: '画像とテキスト',
    description: '絵と、日付・天気・文章のテキストを送ります',
    build: async ({ date, weather, body }, image) => ({
      format: 'photo-text',
      file: await toJpeg(image, shareFileName(date)),
      text: buildShareText({ date, weather, body }),
    }),
  },
];

export function ShareDialog({ diary, onClose }: { diary: PictureDiary; onClose: () => void }) {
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
      const image = await apiBlob(`/me/diaries/${diary.date}/image`);
      const content = await option.build(diary, image);
      if (current !== generationRef.current) return;
      const url = URL.createObjectURL(content.file);
      previewUrlRef.current = url;
      setState({ kind: 'previewing', content, previewUrl: url });
    } catch (error) {
      if (current !== generationRef.current) return;
      setState({ kind: 'failed', error });
    }
  };

  const confirm = (content: ShareContent, url: string) => {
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
          {FORMATS.map((option) => (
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
          <img className="share-dialog__image" src={state.previewUrl} alt="共有する画像のプレビュー" />
          {state.content.text !== undefined && (
            <p className="share-dialog__text" aria-label="共有するテキストのプレビュー">
              {state.content.text}
            </p>
          )}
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
