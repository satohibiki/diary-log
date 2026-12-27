import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import type { UserSummary } from '@diary/shared';
import { useMe } from '../../components/RequireAuth.tsx';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api } from '../../lib/api-client.ts';
import { useLatestAction } from '../../lib/use-action.ts';
import { Notebook } from '../notebook/Notebook.tsx';

export function UserPage() {
  const { handle = '' } = useParams();
  const me = useMe();
  const [user, setUser] = useState<UserSummary | null>(null);
  // 049: 表示する利用者は、URL の handle の最後の読み込みの結果だけにする(前の人の応答は捨てる)
  const load = useLatestAction((target: string) => api<UserSummary>(`/users/${target}`), setUser);
  const { run } = load;
  useEffect(() => {
    void run(handle);
  }, [run, handle]);

  return (
    <section>
      <ErrorMessage error={load.error} />
      {user && (
        <>
          {/* 046 FR-013・FR-014: 上部のプロフィール画像・ニックネーム・ID は出さない(日記の欄に出ている)。ページの見出しは、画面に表示せず読み上げにだけ残す */}
          <h1 className="visually-hidden">{user.nickname}</h1>
          <Notebook
            key={user.handle}
            handle={user.handle}
            owner={user}
            own={user.handle === me.handle}
            visibility={me.visibility}
            // 029: 自分のノートは0件でも今日のページで書ける。0件の文は他人のページだけ
            empty="まだ絵日記がありません。"
            notFound="フォローの申請が承認されると、この人が公開している絵日記を読めます。"
          />
        </>
      )}
    </section>
  );
}
