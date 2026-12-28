// 音声入力(051): マイクの録音。メモリーの上の Blob にだけ録音し、端末の保存領域には書かない(FR-009)

/** 録音がすでに止まっているときに、最後のデータの通知を待つ上限(ミリ秒) */
const STOPPED_WAIT_MS = 500;

export type Recorder = {
  /** マイクを使い始める(初めてのときは、ブラウザーが許可を求める) */
  start: () => Promise<void>;
  /** マイクを解放してから、録音を 1 つの Blob にして返す */
  stop: () => Promise<Blob>;
  /** 直ちにマイクを解放し、録音を捨てる(同期。FR-012) */
  cancel: () => void;
};

export function createRecorder(): Recorder {
  let stream: MediaStream | null = null;
  let media: MediaRecorder | null = null;
  let chunks: Blob[] = [];
  let cancelled = false;
  let ended: Promise<void> | null = null;

  /** すべてのトラックを止めて、マイクを解放する */
  const release = () => {
    for (const track of stream?.getTracks() ?? []) track.stop();
    stream = null;
  };

  return {
    async start() {
      const opened = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
      if (cancelled) {
        // 許可を待っている間に離れた。マイクを開いたままにしない
        for (const track of opened.getTracks()) track.stop();
        return;
      }
      stream = opened;
      try {
        const recorder = new MediaRecorder(opened);
        recorder.ondataavailable = (event: BlobEvent) => {
          if (event.data.size > 0) chunks.push(event.data);
        };
        // 終わりの通知は、録音を始めるときに付ける。マイクが外れるなどで録音が自分で止まっても、stop() が終われるようにする
        ended = new Promise<void>((resolve, reject) => {
          recorder.onstop = () => {
            resolve();
          };
          recorder.onerror = () => {
            reject(new Error('録音を終えられませんでした'));
          };
        });
        ended.catch(() => undefined);
        media = recorder;
        recorder.start();
      } catch (error) {
        // MediaRecorder を作れない・始められないときも、マイクを開いたままにしない
        release();
        media = null;
        throw error;
      }
    },

    async stop() {
      const recorder = media;
      if (!recorder) throw new Error('録音を始めていません');
      // 先にマイクを解放する。トラックを止めると録音も終わるブラウザーがあるため、録音が続いているときだけ止める
      release();
      const wasRecording = recorder.state !== 'inactive';
      if (wasRecording) recorder.stop();
      if (wasRecording) {
        await ended;
      } else {
        // すでに止まっている(マイクが外れたなど)。終わりの通知がすでに届いていれば、すぐ終わる。
        // 届かなくても、ここで止まり続けないよう、短く待ってそこまでの録音を返す
        let timer: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([ended, new Promise<void>((resolve) => { timer = setTimeout(resolve, STOPPED_WAIT_MS); })]);
        clearTimeout(timer);
      }
      const blob = new Blob(chunks, { type: recorder.mimeType });
      chunks = [];
      return blob;
    },

    cancel() {
      cancelled = true;
      if (media) {
        media.ondataavailable = null;
        media.onstop = null;
        media.onerror = null;
      ended = null;
      }
      release();
      if (media && media.state !== 'inactive') media.stop();
      media = null;
      chunks = [];
    },
  };
}
