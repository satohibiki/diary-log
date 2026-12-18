import { useEffect } from 'react';
import { useBlocker } from 'react-router';

const DEFAULT_MESSAGE = '入力中のコメントは保存されていません。この画面を離れると、入力した内容は失われます。離れますか?';

/**
 * 入力が残っている間、画面を離れる前に確認を出す(憲章 IV、011 research.md §12)。
 * - タブを閉じる・再読み込み: ブラウザの確認(beforeunload)
 * - アプリ内の移動(メニューのリンク、戻る・進む): 確認のうえ、取り消せば移動しない(データルーターの useBlocker)
 * message は確認の文言(035: 表紙の編集でも使う)。入力内容は端末に保存しない(他人の日記への感想を端末に残さない)
 */
export function useLeaveGuard(dirty: boolean, message: string = DEFAULT_MESSAGE): void {
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // 一部のブラウザは returnValue の設定を確認の表示の条件にする
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- 互換のため(preventDefault だけでは確認が出ないブラウザがある)
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => {
      window.removeEventListener('beforeunload', handler);
    };
  }, [dirty]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm(message)) blocker.proceed();
    else blocker.reset();
  }, [blocker, message]);
}
