/**
 * Errors are thrown with an i18n key as message (e.g. 'err.nameExists'), translated by the UI.
 *
 * Persistence layer — everything is stored locally in the browser (localStorage).
 * No server, no account: data never leaves the device unless the user exports it.
 *
 * Keys (prefix kept as "oche." after the rename to OUT, so existing players/history are preserved):
 *   oche.players  : [{ id, name, color, createdAt }]
 *   oche.history  : [{ id, type, config, label, startedAt, finishedAt, players, winnerId, summary }]
 *   oche.current  : { state, undo: [json snapshots], startedAt } — game in progress (survives reloads)
 *   oche.prefs    : last used game settings
 */
import { uid } from './games/common.js';

const K = { players: 'oche.players', history: 'oche.history', current: 'oche.current', prefs: 'oche.prefs' };
const MAX_UNDO = 300; // snapshots kept for the game in progress

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn('Storage failed', e); // private mode / quota exceeded: the app keeps working in memory
  }
}

const PALETTE = ['#e63946', '#2a9d8f', '#f4a261', '#4cc9f0', '#b5179e', '#90be6d', '#f9c74f', '#adb5bd'];

// ---- Players ---------------------------------------------------------------
export const getPlayers = () => read(K.players, []);

export function addPlayer(name) {
  const players = getPlayers();
  const clean = name.trim().slice(0, 24);
  if (!clean) throw new Error('err.nameRequired');
  if (players.some((p) => p.name.toLowerCase() === clean.toLowerCase())) throw new Error('err.nameExists');
  const p = { id: uid(), name: clean, color: PALETTE[players.length % PALETTE.length], createdAt: Date.now() };
  write(K.players, [...players, p]);
  return p;
}

export function renamePlayer(id, name) {
  const clean = name.trim().slice(0, 24);
  if (!clean) return;
  write(K.players, getPlayers().map((p) => (p.id === id ? { ...p, name: clean } : p)));
}

/** Deleting a player keeps their past games in the history (names are stored in each game). */
export function deletePlayer(id) {
  write(K.players, getPlayers().filter((p) => p.id !== id));
}

// ---- History ---------------------------------------------------------------
export const getHistory = () => read(K.history, []);

export function saveGame(entry) {
  write(K.history, [entry, ...getHistory()]);
}

export function deleteGame(id) {
  write(K.history, getHistory().filter((g) => g.id !== id));
}

// ---- Game in progress --------------------------------------------------------
export const getCurrent = () => read(K.current, null);

export function setCurrent(cur) {
  if (!cur) { localStorage.removeItem(K.current); return; }
  write(K.current, { ...cur, undo: cur.undo.slice(-MAX_UNDO) });
}

// ---- Preferences -------------------------------------------------------------
export const getPrefs = () => read(K.prefs, {});
export const setPrefs = (p) => write(K.prefs, { ...getPrefs(), ...p });

// ---- Backup ------------------------------------------------------------------
export function exportAll() {
  return JSON.stringify({ app: 'out', version: 1, exportedAt: new Date().toISOString(), players: getPlayers(), history: getHistory() }, null, 2);
}

/** Merge an export file into the local data (players by id, games by id). */
export function importAll(text) {
  const data = JSON.parse(text);
  if (!['out', 'oche'].includes(data.app) || !Array.isArray(data.players) || !Array.isArray(data.history)) throw new Error('err.badBackup');
  const players = getPlayers();
  const ids = new Set(players.map((p) => p.id));
  data.players.forEach((p) => { if (p && p.id && p.name && !ids.has(p.id)) players.push(p); });
  const history = getHistory();
  const gids = new Set(history.map((g) => g.id));
  data.history.forEach((g) => { if (g && g.id && !gids.has(g.id)) history.push(g); });
  history.sort((a, b) => (b.finishedAt || 0) - (a.finishedAt || 0));
  write(K.players, players);
  write(K.history, history);
  return { players: players.length, games: history.length };
}

export function wipeAll() {
  Object.values(K).forEach((k) => localStorage.removeItem(k));
}
