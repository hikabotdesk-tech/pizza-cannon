/** ハイスコア保存(localStorage が使えない環境でも落ちない) */
import { STAGES } from './stages.ts';

export interface StageRecord {
  score: number;
  stars: number;
  /** 配達成功した最速タイム(秒)。未達成は null */
  time: number | null;
}

export type SaveData = Record<string, StageRecord>;

export const SAVE_KEY = 'pizzabail.records.v1';

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function parseSave(raw: string | null): SaveData {
  if (!raw) return {};
  try {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object') return {};
    const out: SaveData = {};
    for (const [key, v] of Object.entries(data as Record<string, Partial<StageRecord>>)) {
      if (!v || typeof v !== 'object') continue;
      out[key] = {
        score: Number(v.score) || 0,
        stars: Math.max(0, Math.min(5, Number(v.stars) || 0)),
        time: typeof v.time === 'number' && Number.isFinite(v.time) ? v.time : null,
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function mergeRecord(
  data: SaveData,
  stageId: number,
  run: { score: number; stars: number; time: number; success: boolean },
): { data: SaveData; newBest: boolean } {
  const prev = data[stageId] ?? { score: 0, stars: 0, time: null };
  const time = run.success ? (prev.time === null ? run.time : Math.min(prev.time, run.time)) : prev.time;
  const next: StageRecord = { score: Math.max(prev.score, run.score), stars: Math.max(prev.stars, run.stars), time };
  return { data: { ...data, [stageId]: next }, newBest: run.score > prev.score };
}

/** 全ステージのベストの合計(タイトルの表示と Playables のスコア送信で共通) */
export function totalScore(data: SaveData): number {
  return STAGES.reduce((sum, stage) => sum + (data[stage.id]?.score ?? 0), 0);
}

export function mergeSaves(a: SaveData, b: SaveData): SaveData {
  let out: SaveData = { ...a };
  for (const [key, rec] of Object.entries(b)) {
    const merged = mergeRecord(out, Number(key), { ...rec, time: rec.time ?? 0, success: rec.time !== null });
    out = merged.data;
  }
  return out;
}

export function browserStore(): KeyValueStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadSave(store: KeyValueStore | null): SaveData {
  try {
    return parseSave(store?.getItem(SAVE_KEY) ?? null);
  } catch {
    return {};
  }
}

export function writeSave(store: KeyValueStore | null, data: SaveData): void {
  try {
    store?.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // 容量超過やプライベートモードは無視
  }
}
