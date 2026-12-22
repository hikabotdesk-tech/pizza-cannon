/** 表示言語(JA / EN)の判定・切替・保存。DOM が無い環境(テスト)でも動く */
import type { Stage } from './stages.ts';
import { yt } from '../sdk/ytPlayables.ts';

export type Lang = 'ja' | 'en';

export const LANG_KEY = 'pizzacannon.lang.v1';

/** テスト用に判定材料を差し替えるための入力(指定したキーだけグローバルより優先される) */
export interface LangEnv {
  /** location.search 相当(例: '?lang=en') */
  search?: string | null;
  /** localStorage に保存済みの値 */
  stored?: string | null;
  /** navigator.language 相当。無ければ(Node など) 'ja' 扱い */
  navigatorLang?: string | null;
}

export function parseLang(value: string | null | undefined): Lang | null {
  const v = value?.trim().toLowerCase();
  return v === 'ja' || v === 'en' ? v : null;
}

/** ブラウザ・Playables 共通: 言語コードを ja / en に丸める */
export function langFromLocale(locale: string | null | undefined): Lang {
  return locale && /^ja\b/i.test(locale) ? 'ja' : 'en';
}

function readSearch(): string | null {
  try {
    return typeof location === 'undefined' ? null : location.search;
  } catch {
    return null;
  }
}

function readStored(): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(LANG_KEY);
  } catch {
    return null;
  }
}

function readNavigatorLang(): string | null {
  try {
    return typeof navigator === 'undefined' ? null : navigator.language || null;
  } catch {
    return null;
  }
}

function queryLang(search: string | null | undefined): Lang | null {
  if (!search) return null;
  try {
    return parseLang(new URLSearchParams(search).get('lang'));
  } catch {
    return null;
  }
}

/** 手動指定(?lang= か保存済み設定)があればその言語。無ければ null */
export function explicitLang(env: LangEnv = {}): Lang | null {
  const search = 'search' in env ? env.search : readSearch();
  const stored = 'stored' in env ? env.stored : readStored();
  return queryLang(search) ?? parseLang(stored);
}

/** 優先順位: ?lang= → 保存済みの手動設定 → ブラウザ言語(navigator が無ければ ja) */
export function detectLang(env: LangEnv = {}): Lang {
  const explicit = explicitLang(env);
  if (explicit) return explicit;
  const nav = 'navigatorLang' in env ? env.navigatorLang : readNavigatorLang();
  return nav ? langFromLocale(nav) : 'ja';
}

let current: Lang | null = null;
const listeners = new Set<(lang: Lang) => void>();

function applyDocumentLang(lang: Lang): void {
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}

export function getLang(): Lang {
  if (current === null) {
    current = detectLang();
    applyDocumentLang(current);
  }
  return current;
}

/** 言語を切り替える。persist=true(手動切替)のときだけ localStorage に保存する */
export function setLang(lang: Lang, persist = true): void {
  const changed = getLang() !== lang;
  current = lang;
  applyDocumentLang(lang);
  if (persist) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(LANG_KEY, lang);
    } catch {
      // 保存できない環境(プライベートモードなど)は無視
    }
  }
  if (changed) for (const cb of [...listeners]) cb(lang);
}

export function toggleLang(): Lang {
  const next: Lang = getLang() === 'ja' ? 'en' : 'ja';
  setLang(next);
  return next;
}

export function onLangChange(cb: (lang: Lang) => void): void {
  listeners.add(cb);
}

/**
 * 手動切替も ?lang= も無いときだけ、YouTube Playables の言語設定に追従する(保存はしない)。
 * 通常ブラウザでは SDK が無いので何もしない。
 */
export async function followPlayablesLanguage(): Promise<void> {
  if (explicitLang()) return;
  const locale = await yt.getLanguage();
  if (!locale || explicitLang()) return;
  setLang(langFromLocale(locale), false);
}

// ---- ステージ文言 ----

export interface StageText {
  name: string;
  subtitle: string;
  customer: string;
}

/** 日本語は stages.ts の定義をそのまま使い、英語だけここに持つ */
export const STAGE_EN: Record<Stage['id'], StageText> = {
  1: {
    name: 'Downtown Steep Hill',
    subtitle: 'Tear down the hill and smash through terrace cafes',
    customer: 'Marco Down the Hill',
  },
  2: {
    name: 'Shrine Torii Stairs',
    subtitle: 'Start inside the shrine and blast down torii stone steps',
    customer: 'Shrine Priest',
  },
  3: {
    name: 'Castle Town Mega Jump',
    subtitle: 'Race the castle town and leap the gate for the King',
    customer: 'The Castle King',
  },
};

export function stageText(stage: Stage, lang: Lang = getLang()): StageText {
  return lang === 'en' ? STAGE_EN[stage.id] : { name: stage.name, subtitle: stage.subtitle, customer: stage.customer };
}
