import type { CampaignSummary, GameState } from '../types/game';

const DB_NAME = 'world_nations_db';
const DB_VERSION = 1;
const STORE_NAME = 'campaigns';
const LAST_KEY = 'world_nations_last_campaign_id';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'campaignId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function summarize(state: GameState): CampaignSummary {
  const player = state.countries[state.playerCountryId];
  return {
    campaignId: state.campaignId,
    campaignName: state.campaignName,
    playerCountryId: state.playerCountryId,
    playerCountryNameAr: player?.nameAr ?? state.playerCountryId,
    playerCountryNameEn: player?.nameEn ?? state.playerCountryId,
    flag: player?.flag ?? '🏳️',
    year: state.year,
    month: state.month,
    turn: state.turn,
    gdpB: player?.economy.gdpB ?? 0,
    updatedAt: state.updatedAt,
  };
}

export async function saveCampaign(state: GameState): Promise<void> {
  const updated: GameState = {
    ...state,
    updatedAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(LAST_KEY, updated.campaignId);
  } catch {
    // ignore storage quota errors
  }

  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(updated);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback to localStorage for restricted private browsing contexts
    try {
      localStorage.setItem(`wn_save_${updated.campaignId}`, JSON.stringify(updated));
    } catch {
      throw new Error('Storage full or unavailable');
    }
  }
}

export async function loadCampaign(campaignId: string): Promise<GameState | null> {
  try {
    const db = await openDB();
    const res = await new Promise<GameState | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(campaignId);
      req.onsuccess = () => resolve(req.result as GameState | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (res) return res;
  } catch {
    // fallback below
  }

  try {
    const raw = localStorage.getItem(`wn_save_${campaignId}`);
    return raw ? (JSON.parse(raw) as GameState) : null;
  } catch {
    return null;
  }
}

export async function listCampaigns(): Promise<CampaignSummary[]> {
  const map = new Map<string, CampaignSummary>();

  try {
    const db = await openDB();
    const all = await new Promise<GameState[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as GameState[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    for (const s of all) {
      map.set(s.campaignId, summarize(s));
    }
  } catch {
    // fallback below
  }

  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('wn_save_')) {
        const raw = localStorage.getItem(k);
        if (raw) {
          const parsed = JSON.parse(raw) as GameState;
          map.set(parsed.campaignId, summarize(parsed));
        }
      }
    }
  } catch {
    // ignore
  }

  return Array.from(map.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function deleteCampaign(campaignId: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(campaignId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(`wn_save_${campaignId}`);
    if (localStorage.getItem(LAST_KEY) === campaignId) {
      localStorage.removeItem(LAST_KEY);
    }
  } catch {
    // ignore
  }
}

export async function getLastCampaign(): Promise<GameState | null> {
  try {
    const lastId = localStorage.getItem(LAST_KEY);
    if (lastId) {
      const loaded = await loadCampaign(lastId);
      if (loaded) return loaded;
    }
  } catch {
    // ignore
  }
  const all = await listCampaigns();
  if (all.length > 0) return loadCampaign(all[0].campaignId);
  return null;
}

export function exportSaveToFile(state: GameState): void {
  const json = JSON.stringify(state, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `world-nations-${state.playerCountryId}-${state.year}-${String(state.month).padStart(2, '0')}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function validateImportedSave(raw: string): GameState {
  const parsed = JSON.parse(raw) as Partial<GameState>;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    typeof parsed.playerCountryId !== 'string' ||
    !parsed.countries ||
    typeof parsed.countries !== 'object' ||
    !parsed.countries[parsed.playerCountryId] ||
    typeof parsed.turn !== 'number'
  ) {
    throw new Error('Invalid WORLD NATIONS save file');
  }
  return {
    ...(parsed as GameState),
    campaignId: `cmp_imp_${Date.now()}`,
    updatedAt: new Date().toISOString(),
  };
}
