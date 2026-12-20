import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router';
import type { UserSummary } from '@diary/shared';
import { useMe } from '../../components/RequireAuth.tsx';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api } from '../../lib/api-client.ts';
import { avatarPath } from '../../lib/avatar.ts';
import { useAction } from '../../lib/use-action.ts';
import { Notebook } from '../notebook/Notebook.tsx';

export function UserPage() {
  const { handle = '' } = useParams();
  const me = useMe();
  const [user, setUser] = useState<UserSummary | null>(null);
  const load = useAction(
    useCallback(async () => {
      setUser(await api<UserSummary>(`/users/${handle}`));
    }, [handle]),
  );
  const { run } = load;
  useEffect(() => {
    void run();
  }, [run]);

  return (
    <section>
      <ErrorMessage error={load.error} />
      {user && (
        <>
          <header className="user-header">
            {user.hasAvatar && <img className="avatar" src={avatarPath(user.handle)} alt="" />}
            <h1>{user.nickname}</h1>
            <p>ID: {user.handle}</p>
          </header>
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
