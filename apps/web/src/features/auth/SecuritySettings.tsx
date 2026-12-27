import { useEffect, useState } from 'react';
import type { Me, Passkey, WebAuthnOptions } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api } from '../../lib/api-client.ts';
import { explainCredentialError } from '../../lib/credential-error.ts';
import { createPasskey, type CreationJSON } from '../../lib/passkey.ts';
import { useAction, useLatestAction } from '../../lib/use-action.ts';
import { useMeState } from '../../components/RequireAuth.tsx';
import { assertSamePassword, explainPasswordError } from './password-errors.ts';
import { PasswordInput } from './PasswordInput.tsx';
import { useStepUp } from './StepUpDialog.tsx';

export function SecuritySettings() {
  const [passkeys, setPasskeys] = useState<Passkey[] | null>(null);
  const [name, setName] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const { stepUp, dialog } = useStepUp();

  // 049: 一覧の読み込みは、最後に始めた読み込みの応答だけを反映する(追加・削除の後の読み直しも同じ規則)
  const load = useLatestAction(() => api<Passkey[]>('/me/passkeys'), setPasskeys);
  const { run: reload } = load;
  useEffect(() => {
    void reload();
  }, [reload]);

  const add = useAction(async () => {
    if (!(await stepUp())) return;
    const { challengeId, options } = await api<WebAuthnOptions<CreationJSON>>('/me/passkeys/options', { method: 'POST' });
    const credential = await createPasskey(options);
    try {
      await api('/me/passkeys/finish', { method: 'POST', json: { challengeId, credential, name: name || undefined } });
    } catch (error) {
      throw explainCredentialError(error, 'パスキーを追加できませんでした。もう一度お試しください');
    }
    setName('');
    setNotice('パスキーを追加しました。登録済みのメールアドレスに通知を送りました');
    await reload();
  });

  const remove = useAction(async (passkey: Passkey) => {
    if (!window.confirm(`パスキー「${passkey.name}」を削除しますか?`)) return;
    if (!(await stepUp())) return;
    await api(`/me/passkeys/${passkey.id}`, { method: 'DELETE' });
    setNotice('パスキーを削除しました');
    await reload();
  });

  return (
    <section aria-labelledby="security-heading">
      <h2 id="security-heading">パスワード、パスキー、メールアドレス</h2>
      <PasswordSettings />
      <h3>パスキー</h3>
      <ErrorMessage error={load.error} />
      {passkeys && (
        <ul>
          {passkeys.map((p) => (
            <li key={p.id}>
              <span>{p.name}</span>{' '}
              <small>
                登録: {new Date(p.createdAt).toLocaleDateString('ja-JP')}
                {p.lastUsedAt && ` / 最終利用: ${new Date(p.lastUsedAt).toLocaleDateString('ja-JP')}`}
              </small>{' '}
              <button type="button" disabled={remove.pending} onClick={() => void remove.run(p)}>
                削除
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void add.run();
        }}
      >
        <label htmlFor="passkey-name">新しいパスキーの名前</label>
        <input
          id="passkey-name"
          type="text"
          maxLength={50}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
        <p>
          <button type="submit" disabled={add.pending}>
            パスキーを追加
          </button>
        </p>
      </form>
      {dialog}
      {notice && <p role="status">{notice}</p>}
      <ErrorMessage error={add.error ?? remove.error} />
      <EmailChange />
    </section>
  );
}

function EmailChange() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(false);
  const { stepUp, dialog } = useStepUp();

  const start = useAction(async () => {
    if (!(await stepUp())) return;
    await api('/me/email-change/start', { method: 'POST', json: { email } });
    setSent(true);
  });
  const verify = useAction(async () => {
    try {
      await api('/me/email-change/verify', { method: 'POST', json: { code } });
    } catch (error) {
      throw explainCredentialError(error, 'ワンタイムパスワードが正しくないか、有効期限が切れています');
    }
    setDone(true);
  });

  if (done) return <p role="status">メールアドレスを変更しました</p>;
  return (
    <>
      <h3>メールアドレスの変更</h3>
      {!sent ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void start.run();
          }}
        >
          <label htmlFor="new-email">新しいメールアドレス</label>
          <input
            id="new-email"
            type="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value.trim());
            }}
          />
          <p>
            <button type="submit" disabled={start.pending}>
              確認メールを送る
            </button>
          </p>
          <ErrorMessage error={start.error} />
        </form>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void verify.run();
          }}
        >
          <label htmlFor="email-code">ワンタイムパスワード</label>
          <input
            id="email-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{8}"
            required
            value={code}
            onChange={(e) => {
              setCode(e.target.value.trim());
            }}
          />
          <p>
            <button type="submit" disabled={verify.pending}>
              メールアドレスを変更
            </button>
          </p>
          <ErrorMessage error={verify.error} />
        </form>
      )}
      {/* ダイアログはフォームを含むため、変更フォームの外に置く(入れ子の form は送信できない) */}
      {dialog}
    </>
  );
}

/** パスワードの設定と変更(004 FR-007、FR-008、FR-016) */
function PasswordSettings() {
  const { me, setMe } = useMeState();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const { stepUp, dialog } = useStepUp();
  const hadPassword = me.hasPassword;

  const save = useAction(async () => {
    setNotice(null);
    assertSamePassword(password, confirmation);
    // パスワードを持たない利用者は、パスキーで本人確認をしてから設定する
    if (!hadPassword && !(await stepUp())) return;
    try {
      await api('/me/password', {
        method: 'PUT',
        json: hadPassword ? { currentPassword: current, newPassword: password } : { newPassword: password },
      });
    } catch (error) {
      throw explainCredentialError(explainPasswordError(error), '現在のパスワードが正しくありません');
    }
    setCurrent('');
    setPassword('');
    setConfirmation('');
    setNotice(`パスワードを${hadPassword ? '変更' : '設定'}しました。ほかの端末はログアウトされました`);
    setMe(await api<Me>('/me'));
  });

  return (
    <>
      <h3>パスワード</h3>
      <p>
        {me.passwordChangedAt
          ? `設定済み(最終変更: ${new Date(me.passwordChangedAt).toLocaleDateString('ja-JP')})`
          : 'パスワードは未設定です。設定すると、パスキーに対応していない端末でもログインできます。'}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save.run();
        }}
      >
        <input type="text" autoComplete="username" value={me.handle} readOnly hidden />
        {hadPassword && (
          <PasswordInput
            id="current-password"
            label="現在のパスワード"
            autoComplete="current-password"
            value={current}
            onChange={setCurrent}
          />
        )}
        <PasswordInput id="new-password" label="新しいパスワード" autoComplete="new-password" value={password} onChange={setPassword} />
        <PasswordInput
          id="new-password-confirmation"
          label="新しいパスワード(確認)"
          autoComplete="new-password"
          value={confirmation}
          onChange={setConfirmation}
        />
        <p>
          <button type="submit" disabled={save.pending}>
            {hadPassword ? 'パスワードを変更' : 'パスワードを設定'}
          </button>
        </p>
        {notice && <p role="status">{notice}</p>}
        <ErrorMessage error={save.error} />
      </form>
      {dialog}
    </>
  );
}
