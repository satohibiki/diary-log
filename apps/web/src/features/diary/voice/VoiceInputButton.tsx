// 音声入力(051)のボタンと状態の文字(contracts/voice-input-ui.md「配置と名前」)。
// 状態は色だけで示さず、ボタンの文字・アイコン・状態の文字で伝える(FR-003)
import type { VoiceState } from './use-voice-input.ts';

export const VOICE_STATUS_ID = 'diary-voice-status';

const STATUS_TEXT: Partial<Record<VoiceState, string>> = {
  unsupported: 'このブラウザーでは音声入力を使えません',
  unavailable: 'このサービスでは音声入力を使えません',
  listening: '聞き取り中です',
  transcribing: '文字にしています',
};

export function VoiceInputButton({ state, notice, onToggle }: { state: VoiceState; notice: string | null; onToggle: () => void }) {
  const listening = state === 'listening';
  const statusText = STATUS_TEXT[state] ?? (state === 'idle' ? notice : null) ?? '';
  return (
    <div className="voice-input">
      <button
        type="button"
        className="voice-input__button"
        aria-pressed={listening}
        aria-describedby={VOICE_STATUS_ID}
        disabled={state !== 'idle' && !listening}
        onClick={onToggle}
      >
        <svg viewBox="0 0 24 24" width="1.25em" height="1.25em" fill="currentColor" aria-hidden="true" focusable="false">
          {listening ? (
            <rect x="6" y="6" width="12" height="12" rx="2" />
          ) : (
            <path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z" />
          )}
        </svg>
        <span>{listening ? '聞き取りを止める' : '音声入力'}</span>
      </button>
      <p id={VOICE_STATUS_ID} role="status" aria-live="polite" className="voice-input__status">
        {statusText}
      </p>
    </div>
  );
}
