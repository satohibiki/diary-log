import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import type { WebAuthnOptions } from '@diary/shared';
import { ErrorMessage } from '../../components/ErrorMessage.tsx';
import { api, ApiError } from '../../lib/api-client.ts';
import { UserFacingError } from '../../lib/errors.ts';
import { passkeysSupported, getPasskey, type RequestJSON } from '../../lib/passkey.ts';
import { useAction } from '../../lib/use-action.ts';
import { PasswordInput } from './PasswordInput.tsx';
import { PasskeyUnsupported } from './Unsupported.tsx';

/** 識別子とパスワードのどちらが違うかを示さない(004 FR-005、015 FR-005) */
const wrongCredentials = (error: unknown) =>
  error instanceof ApiError && error.status === 401 ? new UserFacingError('ID・メールアドレス、またはパスワードが正しくありません') : error;

/** 識別子とパスキーのどちらが違うかを示さない(019 FR-011) */
const wrongPasskey = (error: unknown) =>
  error instanceof ApiError && error.status === 401 ? new UserFacingError('ID・メールアドレス、またはパスキーが正しくありません') : error;

/**
 * ログイン(004 FR-002、FR-012、FR-015、015 FR-001、FR-008、FR-012)。ID またはメールアドレスとパスワードが標準で、
 * パスキー(ID またはメールアドレス)は別のボタン。初めて使う端末では、メールのワンタイムパスワードを求める
 */
export function LoginPage() {
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [verifyingDevice, setVerifyingDevice] = useState(false);
  const supported = passkeysSupported();

  const withPassword = useAction(async () => {
    try {
      const res = await api<{ next: 'verify-device' } | undefined>('/auth/login/password', {
        method: 'POST',
        json: { identifier, password },
      });
      if (res?.next === 'verify-device') {
        setVerifyingDevice(true);
        return;
      }
    } catch (error) {
      throw wrongCredentials(error);
    }
    await navigate('/', { replace: true });
  });
  const verifyDevice = useAction(async () => {
    await api('/auth/login/device/verify', { method: 'POST', json: { code } });
    await navigate('/', { replace: true });
  });
  const resend = useAction(async () => {
    await api('/auth/login/device/resend', { method: 'POST' });
  });
  const withPasskey = useAction(async () => {
    // 019 FR-010: 空の入力では、端末での認証を始める前に入力を求める
    if (identifier === '') throw new UserFacingError('ID またはメールアドレスを入力してください');
    const { challengeId, options } = await api<WebAuthnOptions<RequestJSON>>('/auth/login/options', { method: 'POST' });
    const credential = await getPasskey(options);
    try {
      await api('/auth/login/verify', { method: 'POST', json: { identifier, challengeId, credential } });
    } catch (error) {
      throw wrongPasskey(error);
    }
    await navigate('/', { replace: true });
  });

  if (verifyingDevice) {
    return (
      <main className="app-main auth">
        <h1>ログイン</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void verifyDevice.run();
          }}
        >
          <p role="status">
            初めて使う端末です。登録済みのメールアドレスにワンタイムパスワードを送信しました。10分以内に入力してください。
          </p>
          <label htmlFor="code">ワンタイムパスワード</label>
          <input
            id="code"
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
            <button type="submit" className="primary" disabled={verifyDevice.pending}>
              確認する
            </button>{' '}
            <button type="button" disabled={resend.pending} onClick={() => void resend.run()}>
              メールを再送する
            </button>
          </p>
          <ErrorMessage error={verifyDevice.error ?? resend.error} />
        </form>
      </main>
    );
  }

  return (
    <main className="app-main auth">
      <h1>ログイン</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void withPassword.run();
        }}
      >
        <label htmlFor="identifier">ID またはメールアドレス</label>
        <input
          id="identifier"
          type="text"
          autoComplete="username webauthn"
          autoCapitalize="none"
          spellCheck={false}
          required
          aria-describedby="login-identifier-hint"
          value={identifier}
          onChange={(e) => {
            setIdentifier(e.target.value.trim());
          }}
        />
        {/* 失敗したときだけ出すと重複の有無が分かるため、常に表示する(015 FR-012) */}
        <p id="login-identifier-hint" className="hint">
          複数のアカウントで同じメールアドレスを使っている場合は、ID でログインしてください。
        </p>
        <PasswordInput id="password" label="パスワード" autoComplete="current-password" value={password} onChange={setPassword} />
        <p>
          <button type="submit" className="primary" disabled={withPassword.pending}>
            ログイン
          </button>
        </p>
        <ErrorMessage error={withPassword.error ?? withPasskey.error} />
      </form>
      <p>
        <button
          type="button"
          disabled={!supported || withPasskey.pending}
          aria-describedby={supported ? undefined : 'passkey-unsupported'}
          onClick={() => {
            // 前のパスワードでの失敗の表示を残さない(残すと、パスキーの失敗の表示が隠れる)
            withPassword.setError(null);
            void withPasskey.run();
          }}
        >
          パスキーでログイン
        </button>
      </p>
      {!supported && <PasskeyUnsupported id="passkey-unsupported" />}
      <p>
        <Link to="/recover">パスワードを忘れた場合、パスキーを使えない場合はこちら</Link>
      </p>
      <p>
        はじめての方は <Link to="/signup">アカウントを作成</Link>
      </p>
    </main>
  );
}
