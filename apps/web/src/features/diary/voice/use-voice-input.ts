// 音声入力(051)の状態。録音・変換・送信をまとめ、結果を onText で渡す(data-model.md の状態の移り変わり)。
// 音声は端末の保存領域に書かず、console にも出さない(FR-009・FR-019)
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  VOICE_MAX_SECONDS,
  VOICE_MIN_SECONDS,
  VOICE_SAMPLE_RATE,
  voiceAvailabilitySchema,
  voiceTranscriptionSchema,
} from '@diary/shared';
import { api, ApiError } from '../../../lib/api-client.ts';
import { createRecorder, type Recorder } from './recorder.ts';
import { encodeWav, peak, toMono16k, VOICE_SILENCE_PEAK } from './wav.ts';

export type VoiceState = 'checking' | 'unsupported' | 'unavailable' | 'idle' | 'listening' | 'transcribing';

export type VoiceInput = {
  state: VoiceState;
  /** 直前の結果の知らせ(次の操作まで) */
  notice: string | null;
  /** 待機なら聞き取りを始め、聞き取り中なら止めて文字にする */
  toggle: () => Promise<void>;
  /** 聞き取りを直ちに止めて、録音と結果を捨てる(自動で再開しない) */
  cancel: () => void;
};

const AVAILABILITY_PATH = '/me/voice-transcriptions/availability';
const TRANSCRIBE_PATH = '/me/voice-transcriptions';

export const VOICE_MESSAGES = {
  stoppedAtLimit: `${String(VOICE_MAX_SECONDS)}秒で聞き取りを止めました`,
  failed: '文字にできませんでした。もう一度お試しください',
  notStarted: '音声入力を始められませんでした',
  notHeard: '聞き取れませんでした',
  offline: '音声入力にはインターネットへの接続が必要です',
  noMicrophone: 'マイクが見つかりません',
  microphoneBusy: 'マイクを使えません。ほかのアプリがマイクを使っていないか確かめてください',
  denied: 'マイクの利用が許可されていません。ブラウザーの設定で、このサイトのマイクを許可してください',
} as const;

/** マイクを使い始められなかった理由の文言(research.md §6) */
function startErrorMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return VOICE_MESSAGES.denied;
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return VOICE_MESSAGES.noMicrophone;
  if (name === 'NotReadableError' || name === 'AbortError') return VOICE_MESSAGES.microphoneBusy;
  return VOICE_MESSAGES.notStarted;
}

/**
 * 録音と変換に必要な API がそろっているか(research.md §6)。
 * ブラウザー内蔵の音声認識(SpeechRecognition)は、音声が提供元のサーバーへ送られうるため、使わない(FR-010)
 */
/** 送ったあとの失敗の文言(research.md §6)。接続の失敗と回数の上限は、既存の文言をそのまま使う */
function sendErrorMessage(error: unknown): string {
  if (error instanceof ApiError && (error.problem.type === 'network' || error.status === 429)) return error.problem.title;
  return VOICE_MESSAGES.failed;
}

export function isVoiceSupported(): boolean {
  // 安全でない配信元(HTTP)や古いブラウザーでは mediaDevices がない
  const devices = navigator.mediaDevices as MediaDevices | undefined;
  return (
    window.isSecureContext &&
    typeof devices?.getUserMedia === 'function' &&
    typeof window.MediaRecorder === 'function' &&
    typeof window.AudioContext === 'function' &&
    typeof window.OfflineAudioContext === 'function'
  );
}

export function useVoiceInput({ onText }: { onText: (text: string) => void }): VoiceInput {
  const [initial] = useState<VoiceState>(() => (isVoiceSupported() ? 'checking' : 'unsupported'));
  const [state, setState] = useState<VoiceState>(initial);
  const [notice, setNotice] = useState<string | null>(null);
  const stateRef = useRef<VoiceState>(initial);
  const go = useCallback((next: VoiceState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const onTextRef = useRef(onText);
  useEffect(() => {
    onTextRef.current = onText;
  });

  // 聞き取りの 1 回ごとの番号。cancel で進め、古い回の結果を捨てる
  const sessionRef = useRef(0);
  const startingRef = useRef(false);
  const autoStoppedRef = useRef(false);
  const recorderRef = useRef<Recorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // 画面を開いたときに、サーバーに認識の設定があるかだけ確かめる(マイクには触れない。FR-014)
  useEffect(() => {
    if (stateRef.current === 'unsupported') return;
    let active = true;
    api(AVAILABILITY_PATH)
      .then((body) => {
        if (!active) return;
        const parsed = voiceAvailabilitySchema.safeParse(body);
        go(parsed.success && !parsed.data.available ? 'unavailable' : 'idle');
      })
      .catch(() => {
        // 確認に失敗しても使えない扱いにはしない。押したときの送信で、使えなければ 503 で分かる(research.md §6)
        if (active) go('idle');
      });
    return () => {
      active = false;
    };
  }, [go]);

  const cancel = useCallback(() => {
    sessionRef.current += 1;
    startingRef.current = false;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    recorderRef.current?.cancel();
    recorderRef.current = null;
    abortRef.current?.abort();
    abortRef.current = null;
    if (stateRef.current === 'listening' || stateRef.current === 'transcribing') go('idle');
  }, [go]);

  // 部品が外れる・画面が背面に回る・タブを切り替える・ページを離れるときは、直ちに止めて捨てる(FR-012・SC-004)。自動で再開しない
  useEffect(() => {
    const stopWhenHidden = () => {
      if (document.visibilityState === 'hidden') cancel();
    };
    document.addEventListener('visibilitychange', stopWhenHidden);
    window.addEventListener('pagehide', cancel);
    return () => {
      document.removeEventListener('visibilitychange', stopWhenHidden);
      window.removeEventListener('pagehide', cancel);
      cancel();
    };
  }, [cancel]);

  const finish = useCallback(async () => {
    const session = sessionRef.current;
    const recorder = recorderRef.current;
    if (!recorder) return;
    const auto = autoStoppedRef.current;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    go('transcribing');
    const controller = new AbortController();
    abortRef.current = controller;
    const stale = () => session !== sessionRef.current;
    try {
      const recording = await recorder.stop();
      if (stale()) return;
      // 空の録音(マイクがすぐ外れたなど)は、解読に失敗する前に「聞き取れませんでした」とする
      if (recording.size === 0) {
        setNotice(VOICE_MESSAGES.notHeard);
        go('idle');
        return;
      }
      const decoded = await toMono16k(recording);
      if (stale()) return;
      // 60 秒で止めても、録音は少し長くなる(Firefox で 960,171 標本)。サーバーが 422 で拒まないよう、上限で切る(憲章 IV)
      const samples = decoded.length > VOICE_MAX_SECONDS * VOICE_SAMPLE_RATE ? decoded.subarray(0, VOICE_MAX_SECONDS * VOICE_SAMPLE_RATE) : decoded;
      // 短すぎる・無音の録音は送らない(FR-016)
      if (samples.length < VOICE_MIN_SECONDS * VOICE_SAMPLE_RATE || peak(samples) < VOICE_SILENCE_PEAK) {
        setNotice(VOICE_MESSAGES.notHeard);
        go('idle');
        return;
      }
      const form = new FormData();
      form.set('audio', encodeWav(samples), 'voice.wav');
      const body = await api(TRANSCRIBE_PATH, { method: 'POST', form, signal: controller.signal });
      if (stale()) return;
      const text = voiceTranscriptionSchema.parse(body).text;
      if (text === '') {
        setNotice(VOICE_MESSAGES.notHeard);
      } else {
        onTextRef.current(text);
        setNotice(auto ? VOICE_MESSAGES.stoppedAtLimit : null);
      }
      go('idle');
    } catch (error) {
      if (stale()) return;
      if (error instanceof ApiError && error.problem.type === 'voice-unavailable') {
        go('unavailable');
        return;
      }
      setNotice(sendErrorMessage(error));
      go('idle');
    } finally {
      if (!stale()) {
        recorderRef.current = null;
        abortRef.current = null;
      }
    }
  }, [go]);

  const begin = useCallback(async () => {
    if (startingRef.current) return;
    setNotice(null);
    // 接続がないときは、マイクを使わずに知らせる(FR-017)
    if (!navigator.onLine) {
      setNotice(VOICE_MESSAGES.offline);
      return;
    }
    const session = (sessionRef.current += 1);
    startingRef.current = true;
    autoStoppedRef.current = false;
    const recorder = createRecorder();
    recorderRef.current = recorder;
    try {
      await recorder.start();
    } catch (error) {
      if (session !== sessionRef.current) return;
      startingRef.current = false;
      recorderRef.current = null;
      setNotice(startErrorMessage(error));
      return;
    }
    if (session !== sessionRef.current) {
      recorder.cancel();
      return;
    }
    startingRef.current = false;
    go('listening');
    timerRef.current = setTimeout(() => {
      autoStoppedRef.current = true;
      void finish();
    }, VOICE_MAX_SECONDS * 1000);
  }, [finish, go]);

  const toggle = useCallback(async () => {
    if (stateRef.current === 'idle') await begin();
    else if (stateRef.current === 'listening') await finish();
  }, [begin, finish]);

  return { state, notice, toggle, cancel };
}
