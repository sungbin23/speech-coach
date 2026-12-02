/**
 * store.js — localStorage 래퍼
 * 버전 필드, try/catch, 마이그레이션 자리를 제공합니다.
 * 모든 읽기/쓰기는 이 모듈을 통해서만 합니다.
 */

import {
  STORAGE_VERSION,
  STORAGE_KEYS,
  SPEED_SPM_MIN,
  SPEED_SPM_MAX,
  PAUSE_THRESHOLD_MS,
  FILLER_INSTANT,
  FILLER_HABIT,
} from './utils/constants.js';

// ─── 기본값 ────────────────────────────────────────────────────────────────────

const DEFAULT_SCRIPTS = {
  version: STORAGE_VERSION,
  items: [],
};

const DEFAULT_SESSIONS = {
  version: STORAGE_VERSION,
  items: [],
};

const DEFAULT_SETTINGS = {
  version: STORAGE_VERSION,
  theme: 'system',
  hasSeenOnboarding: false,
  speed: { minSpm: SPEED_SPM_MIN, maxSpm: SPEED_SPM_MAX },
  pause: { thresholdMs: PAUSE_THRESHOLD_MS },
  fillers: {
    instant: [...FILLER_INSTANT],
    habit:   [...FILLER_HABIT],
    custom:  [],
  },
  noiseBaseline: null,
  estimatedFiller: { enabled: false },
};

// ─── 내부 헬퍼 ─────────────────────────────────────────────────────────────────

function readRaw(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return migrate(parsed, fallback);
  } catch (e) {
    console.warn(`[store] "${key}" 읽기 실패:`, e);
    return fallback;
  }
}

function writeRaw(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch (e) {
    console.warn(`[store] "${key}" 쓰기 실패 (용량 초과 등):`, e);
    return false;
  }
}

/** 버전 마이그레이션 */
function migrate(data, fallback) {
  if (!data || typeof data.version !== 'number') return fallback;
  // v1 → v2: estimatedFiller 기본값이 true→false로 변경, 기존 사용자도 false로 초기화
  if (data.version < 2) {
    if (data.estimatedFiller !== undefined) {
      data.estimatedFiller = { enabled: false };
    }
    data.version = 2;
  }
  return data;
}

/** 고유 ID 생성 */
export function generateId(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

// ─── 대본 ─────────────────────────────────────────────────────────────────────

export const scripts = {
  getAll() {
    return readRaw(STORAGE_KEYS.SCRIPTS, DEFAULT_SCRIPTS).items;
  },

  getById(id) {
    return this.getAll().find(s => s.id === id) ?? null;
  },

  save(script) {
    const store = readRaw(STORAGE_KEYS.SCRIPTS, DEFAULT_SCRIPTS);
    const idx = store.items.findIndex(s => s.id === script.id);
    if (idx >= 0) {
      store.items[idx] = script;
    } else {
      store.items.push(script);
    }
    return writeRaw(STORAGE_KEYS.SCRIPTS, store);
  },

  delete(id) {
    const store = readRaw(STORAGE_KEYS.SCRIPTS, DEFAULT_SCRIPTS);
    store.items = store.items.filter(s => s.id !== id);
    return writeRaw(STORAGE_KEYS.SCRIPTS, store);
  },
};

// ─── 세션 (연습 기록) ─────────────────────────────────────────────────────────

export const sessions = {
  getAll() {
    return readRaw(STORAGE_KEYS.SESSIONS, DEFAULT_SESSIONS).items;
  },

  getById(id) {
    return this.getAll().find(s => s.id === id) ?? null;
  },

  getByScriptId(scriptId) {
    return this.getAll()
      .filter(s => s.scriptId === scriptId)
      .sort((a, b) => b.startedAt - a.startedAt);
  },

  save(session) {
    const store = readRaw(STORAGE_KEYS.SESSIONS, DEFAULT_SESSIONS);
    const idx = store.items.findIndex(s => s.id === session.id);
    if (idx >= 0) {
      store.items[idx] = session;
    } else {
      store.items.push(session);
    }
    return writeRaw(STORAGE_KEYS.SESSIONS, store);
  },

  delete(id) {
    const store = readRaw(STORAGE_KEYS.SESSIONS, DEFAULT_SESSIONS);
    store.items = store.items.filter(s => s.id !== id);
    return writeRaw(STORAGE_KEYS.SESSIONS, store);
  },

  /** 전체 데이터 JSON 내보내기 */
  exportAll() {
    const store = readRaw(STORAGE_KEYS.SESSIONS, DEFAULT_SESSIONS);
    return JSON.stringify(store, null, 2);
  },

  /** JSON 가져오기 (기존 데이터에 병합) */
  importAll(jsonString) {
    try {
      const incoming = JSON.parse(jsonString);
      if (!incoming.items || !Array.isArray(incoming.items)) throw new Error('잘못된 형식');
      const store = readRaw(STORAGE_KEYS.SESSIONS, DEFAULT_SESSIONS);
      const existingIds = new Set(store.items.map(s => s.id));
      incoming.items.forEach(item => {
        if (!existingIds.has(item.id)) store.items.push(item);
      });
      return writeRaw(STORAGE_KEYS.SESSIONS, store);
    } catch (e) {
      console.warn('[store] 가져오기 실패:', e);
      return false;
    }
  },
};

// ─── 설정 ─────────────────────────────────────────────────────────────────────

export const settings = {
  get() {
    const stored = readRaw(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
    // 기본값과 병합 (새 필드가 추가된 경우 대비)
    return deepMerge(DEFAULT_SETTINGS, stored);
  },

  set(patch) {
    const current = this.get();
    const updated = deepMerge(current, patch);
    return writeRaw(STORAGE_KEYS.SETTINGS, updated);
  },
};

// ─── 임시 저장 (drafts) ───────────────────────────────────────────────────────

export const drafts = {
  save(key, data) {
    writeRaw(`speechcoach_draft_${key}`, { ...data, _savedAt: Date.now() });
  },
  load(key) {
    return readRaw(`speechcoach_draft_${key}`, null);
  },
  delete(key) {
    try { localStorage.removeItem(`speechcoach_draft_${key}`); } catch (e) {}
  },
};

/** 얕은 깊이의 객체 병합 (1단계 중첩까지) */
function deepMerge(base, override) {
  const result = { ...base };
  for (const key of Object.keys(override)) {
    if (
      override[key] !== null &&
      typeof override[key] === 'object' &&
      !Array.isArray(override[key]) &&
      typeof base[key] === 'object' &&
      base[key] !== null
    ) {
      result[key] = { ...base[key], ...override[key] };
    } else {
      result[key] = override[key];
    }
  }
  return result;
}
