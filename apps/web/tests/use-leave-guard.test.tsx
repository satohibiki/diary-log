// 035: useLeaveGuard は確認の文言を引数で受け取る。既定の文言(コメント)は変えない
import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLeaveGuard } from '../src/lib/use-leave-guard.ts';
import { renderRoutes } from './helpers.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

function Guarded({ message }: { message?: string }) {
  useLeaveGuard(true, message);
  return <p>入力中</p>;
}

async function leave(message?: string) {
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  const { router } = renderRoutes(
    [
      { path: '/here', element: <Guarded {...(message === undefined ? {} : { message })} /> },
      { path: '/there', element: <p>別の画面</p> },
    ],
    ['/here'],
  );
  await screen.findByText('入力中');
  await act(async () => {
    await router.navigate('/there');
  });
  return confirm;
}

describe('useLeaveGuard message', () => {
  it('uses the comment wording by default', async () => {
    const confirm = await leave();
    expect(confirm).toHaveBeenCalledWith('入力中のコメントは保存されていません。この画面を離れると、入力した内容は失われます。離れますか?');
  });

  it('uses the given wording', async () => {
    const confirm = await leave('保存していない表紙の編集があります。この画面を離れますか?');
    expect(confirm).toHaveBeenCalledWith('保存していない表紙の編集があります。この画面を離れますか?');
  });
});
