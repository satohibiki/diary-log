// 音声入力(051): マイクの録音。メモリーの上の Blob にだけ録音し、端末の保存領域には書かない(FR-009)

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
      media = new MediaRecorder(opened);
      media.ondataavailable = (event: BlobEvent) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      media.start();
    },

    stop() {
      const recorder = media;
      if (!recorder) return Promise.reject(new Error('録音を始めていません'));
      return new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => {
          resolve(new Blob(chunks, { type: recorder.mimeType }));
          chunks = [];
        };
        recorder.onerror = () => {
          chunks = [];
          reject(new Error('録音を終えられませんでした'));
        };
        // 先にマイクを解放する。トラックを止めると録音も終わるブラウザーがあるため、録音が続いているときだけ止める
        release();
        if (recorder.state !== 'inactive') recorder.stop();
      });
    },

    cancel() {
      cancelled = true;
      if (media) {
        media.ondataavailable = null;
        media.onstop = null;
        media.onerror = null;
      }
      release();
      if (media && media.state !== 'inactive') media.stop();
      media = null;
      chunks = [];
    },
  };
}
