"use strict";

/* ===== scripts/storage.js ===== */

const STORAGE_KEY = "dunchland-web-state-v4";
const LEGACY_STORAGE_KEYS = ["dunchland-web-state-v3"];
const SAVE_SLOTS_KEY = "dunchland-web-save-slots-v1";
const SUPABASE_STATE_TABLE = "dunchland_state";
const SUPABASE_STATE_ID = "current";

let saveTimer = null;
let isRemoteReady = false;
let lastSavePayload = "";
let lastSaveErrorMessage = "";

function loadLegacyState() {
  try {
    const raw = [STORAGE_KEY, ...LEGACY_STORAGE_KEYS]
      .map((key) => localStorage.getItem(key))
      .find(Boolean);
    return raw ? normalizeState(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}
function saveState(state) {
  if (state) queueRemoteSave();
}
function loadLegacySaveSlots() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SAVE_SLOTS_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
function persistSaveSlots(saveSlots) {
  if (Array.isArray(saveSlots)) queueRemoteSave();
}
function createSaveSlot(state, name) {
  return {
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    name,
    createdAt: new Date().toISOString(),
    state: clone(state),
  };
}

async function loadGameData() {
  let loadFailed = false;
  try {
    const remote = await fetchSupabaseState();
    isRemoteReady = true;
    if (remote) {
      lastSavePayload = JSON.stringify({
        state: remote.state || null,
        saveSlots: Array.isArray(remote.save_slots) ? remote.save_slots : [],
      });
      return {
        state: remote.state ? normalizeState(remote.state) : null,
        saveSlots: Array.isArray(remote.save_slots) ? remote.save_slots : [],
      };
    }
  } catch (error) {
    console.warn("Supabase load failed", error);
    loadFailed = true;
  }

  const legacyState = loadLegacyState();
  const legacySaveSlots = loadLegacySaveSlots();
  return { state: legacyState, saveSlots: legacySaveSlots, loadFailed };
}

function queueRemoteSave() {
  // Без завантаженого стану не зберігаємо, щоб не затерти гру в базі.
  if (!isRemoteReady || !store.state || !store.isAuthorized) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    persistGameData().catch((error) => {
      console.warn("Supabase save failed", error);
      const message = getSaveErrorMessage(error);
      if (store.state && message !== lastSaveErrorMessage) {
        addLog(store.state, "error", message);
        lastSaveErrorMessage = message;
      }
    });
  }, 450);
}

async function persistGameData() {
  const payload = {
    state: store.state,
    saveSlots: Array.isArray(store.saveSlots) ? store.saveSlots : [],
  };
  const serialized = JSON.stringify(payload);
  if (serialized === lastSavePayload) return;

  await upsertSupabaseState({
    id: SUPABASE_STATE_ID,
    state: payload.state,
    save_slots: payload.saveSlots,
    updated_at: new Date().toISOString(),
  });
  lastSavePayload = serialized;
  lastSaveErrorMessage = "";
}

async function fetchSupabaseState() {
  const rows = await DB.read(`${SUPABASE_STATE_TABLE}?id=eq.${SUPABASE_STATE_ID}&select=state,save_slots`);
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

function upsertSupabaseState(payload) {
  return DB.write("POST", SUPABASE_STATE_TABLE, payload, "resolution=merge-duplicates,return=minimal");
}

function getSaveErrorMessage(error) {
  return `Прогрес не збережено. ${DB.describeError(error)}`;
}
