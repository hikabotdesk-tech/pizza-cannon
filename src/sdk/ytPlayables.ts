/**
 * YouTube Playables SDK の安全ラッパー。
 * Playables 環境(ytgame.IN_PLAYABLES_ENV === true)でなければ、すべて無害なノーオペレーションになる。
 * 通常ブラウザに ytgame があっても、音声オフや一時停止の指示には従わない。
 */
interface YtGame {
  IN_PLAYABLES_ENV?: boolean;
  game?: {
    firstFrameReady?: () => void;
    gameReady?: () => void;
    saveData?: (data: string) => Promise<void>;
    loadData?: () => Promise<string>;
  };
  system?: {
    isAudioEnabled?: () => boolean;
    getLanguage?: () => Promise<string>;
    onAudioEnabledChange?: (cb: (enabled: boolean) => void) => void;
    onPause?: (cb: () => void) => void;
    onResume?: (cb: () => void) => void;
  };
  engagement?: {
    sendScore?: (score: { value: number }) => Promise<void> | void;
  };
}

function sdk(): YtGame | undefined {
  if (typeof window === 'undefined') return undefined;
  const game = (window as unknown as { ytgame?: YtGame }).ytgame;
  return game?.IN_PLAYABLES_ENV === true ? game : undefined;
}

/** SDK 呼び出しの例外や reject でゲームが止まらないようにする */
function safe<T>(fn: () => T): T | undefined {
  try {
    const result = fn();
    if (result instanceof Promise) result.catch(() => {});
    return result;
  } catch {
    return undefined;
  }
}

let firstFrameSent = false;
let readySent = false;

export const yt = {
  get available(): boolean {
    return sdk() !== undefined;
  },
  firstFrameReady(): void {
    if (firstFrameSent) return;
    firstFrameSent = true;
    safe(() => sdk()?.game?.firstFrameReady?.());
  },
  gameReady(): void {
    if (readySent) return;
    readySent = true;
    safe(() => sdk()?.game?.gameReady?.());
  },
  isAudioEnabled(): boolean {
    return safe(() => sdk()?.system?.isAudioEnabled?.()) ?? true;
  },
  onAudioEnabledChange(cb: (enabled: boolean) => void): void {
    safe(() => sdk()?.system?.onAudioEnabledChange?.(cb));
  },
  onPause(cb: () => void): void {
    safe(() => sdk()?.system?.onPause?.(cb));
  },
  onResume(cb: () => void): void {
    safe(() => sdk()?.system?.onResume?.(cb));
  },
  sendScore(value: number): void {
    safe(() => sdk()?.engagement?.sendScore?.({ value: Math.max(0, Math.round(value)) }));
  },
  saveData(data: string): void {
    safe(() => sdk()?.game?.saveData?.(data));
  },
  /** Playables 環境の言語コード(例: 'ja' / 'en-US')。取得できなければ null */
  async getLanguage(): Promise<string | null> {
    try {
      return (await sdk()?.system?.getLanguage?.()) || null;
    } catch {
      return null;
    }
  },
  async loadData(): Promise<string | null> {
    try {
      return (await sdk()?.game?.loadData?.()) || null;
    } catch {
      return null;
    }
  },
};
