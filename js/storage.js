/**
 * storage.js — persistência no localStorage, revisão espaçada e backup JSON.
 *
 * Estrutura salva em localStorage['cq:v1']:
 * {
 *   schema: 1,
 *   editalAtivo: "pge-ba-b02",
 *   progresso: {
 *     "<question_id>": {
 *       tentativas, acertos, sequencia,
 *       ultimoStatus: "errou" | "acertou",
 *       proximaRevisao: "YYYY-MM-DD",
 *       favorita: boolean,
 *       ultimaVez: ISO datetime
 *     }
 *   },
 *   dias: { "YYYY-MM-DD": { respondidas, acertos } },
 *   prefs: { quantidade: 10, tema: "auto" | "claro" | "escuro" }
 * }
 */

const KEY = 'cq:v1';
const SCHEMA = 1;

/** Intervalos (em dias) após acertos consecutivos: 1º, 2º, 3º, 4º, 5º+ acerto. */
export const INTERVALOS = [1, 3, 7, 15, 30];
/** Errou → volta em 1 dia. */
export const INTERVALO_ERRO = 1;
/** Sequência a partir da qual a questão é considerada "dominada". */
export const SEQ_DOMINADA = 3;

function estadoVazio() {
  return {
    schema: SCHEMA,
    editalAtivo: null,
    progresso: {},
    dias: {},
    prefs: { quantidade: 10, tema: 'auto' },
  };
}

let state = null;
let memoryOnly = false;

/* ---------------- Datas (sempre no fuso local) ---------------- */

export function hojeISO(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function somarDias(isoDate, dias) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d + dias);
  return hojeISO(dt);
}

export function diasEntre(isoA, isoB) {
  const [ya, ma, da] = isoA.split('-').map(Number);
  const [yb, mb, db] = isoB.split('-').map(Number);
  const a = Date.UTC(ya, ma - 1, da);
  const b = Date.UTC(yb, mb - 1, db);
  return Math.round((b - a) / 86400000);
}

/* ---------------- Carregar / salvar ---------------- */

function normalizar(raw) {
  const base = estadoVazio();
  if (!raw || typeof raw !== 'object') return base;
  return {
    schema: SCHEMA,
    editalAtivo: typeof raw.editalAtivo === 'string' ? raw.editalAtivo : null,
    progresso: raw.progresso && typeof raw.progresso === 'object' ? raw.progresso : {},
    dias: raw.dias && typeof raw.dias === 'object' ? raw.dias : {},
    prefs: { ...base.prefs, ...(raw.prefs || {}) },
  };
}

export function load() {
  if (state) return state;
  try {
    state = normalizar(JSON.parse(localStorage.getItem(KEY)));
  } catch (e) {
    console.warn('[storage] localStorage indisponível, usando memória.', e);
    memoryOnly = true;
    state = estadoVazio();
  }
  return state;
}

export function save() {
  if (memoryOnly || !state) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('[storage] Falha ao salvar.', e);
  }
}

export function getState() {
  return load();
}

/* ---------------- Preferências ---------------- */

export function getPref(nome) {
  return load().prefs[nome];
}

export function setPref(nome, valor) {
  load().prefs[nome] = valor;
  save();
}

export function getEditalAtivo() {
  return load().editalAtivo;
}

export function setEditalAtivo(id) {
  load().editalAtivo = id;
  save();
}

/* ---------------- Progresso por questão ---------------- */

export function getProgresso(qid) {
  return load().progresso[qid] || null;
}

export function getTodoProgresso() {
  return load().progresso;
}

/**
 * Registra uma resposta e recalcula a próxima revisão.
 * Regra: errou → 1 dia (zera sequência); acertou → 1, 3, 7, 15, 30 dias.
 */
export function registrarResposta(qid, acertou) {
  const s = load();
  const hoje = hojeISO();
  const p = s.progresso[qid] || {
    tentativas: 0,
    acertos: 0,
    sequencia: 0,
    ultimoStatus: null,
    proximaRevisao: null,
    favorita: false,
  };

  p.tentativas += 1;
  if (acertou) {
    p.acertos += 1;
    p.sequencia += 1;
    p.ultimoStatus = 'acertou';
    const idx = Math.min(p.sequencia, INTERVALOS.length) - 1;
    p.proximaRevisao = somarDias(hoje, INTERVALOS[idx]);
  } else {
    p.sequencia = 0;
    p.ultimoStatus = 'errou';
    p.proximaRevisao = somarDias(hoje, INTERVALO_ERRO);
  }
  p.ultimaVez = new Date().toISOString();
  s.progresso[qid] = p;

  const dia = s.dias[hoje] || { respondidas: 0, acertos: 0 };
  dia.respondidas += 1;
  if (acertou) dia.acertos += 1;
  s.dias[hoje] = dia;

  save();
  return p;
}

export function toggleFavorita(qid) {
  const s = load();
  const p = s.progresso[qid] || {
    tentativas: 0,
    acertos: 0,
    sequencia: 0,
    ultimoStatus: null,
    proximaRevisao: null,
    favorita: false,
  };
  p.favorita = !p.favorita;
  s.progresso[qid] = p;
  save();
  return p.favorita;
}

/** Revisão vencida = já respondida e proximaRevisao <= hoje. */
export function isVencida(p, hoje = hojeISO()) {
  return !!(p && p.tentativas > 0 && p.proximaRevisao && p.proximaRevisao <= hoje);
}

export function isDominada(p) {
  return !!(p && p.sequencia >= SEQ_DOMINADA);
}

/* ---------------- Estatísticas ---------------- */

/** Dias seguidos de estudo (conta hoje ou, se hoje ainda não estudou, até ontem). */
export function calcularStreak() {
  const dias = load().dias;
  let cursor = hojeISO();
  if (!dias[cursor] || !dias[cursor].respondidas) cursor = somarDias(cursor, -1);
  let streak = 0;
  while (dias[cursor] && dias[cursor].respondidas > 0) {
    streak += 1;
    cursor = somarDias(cursor, -1);
  }
  return streak;
}

export function getDia(iso = hojeISO()) {
  return load().dias[iso] || { respondidas: 0, acertos: 0 };
}

/** Últimos N dias (mais antigo → mais recente). */
export function historicoDias(n = 14) {
  const hoje = hojeISO();
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const iso = somarDias(hoje, -i);
    out.push({ iso, ...getDia(iso) });
  }
  return out;
}

/* ---------------- Backup ---------------- */

export function exportarBackup() {
  const s = load();
  const payload = {
    app: 'treino-questoes',
    schema: SCHEMA,
    exportadoEm: new Date().toISOString(),
    dados: s,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `backup-questoes-${hojeISO()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Importa um backup (texto JSON). Substitui o progresso atual.
 * Aceita tanto o formato exportado ({app, dados}) quanto o estado puro.
 */
export function importarBackup(texto) {
  let obj;
  try {
    obj = JSON.parse(texto);
  } catch {
    throw new Error('Arquivo não é um JSON válido.');
  }
  const dados = obj && obj.dados ? obj.dados : obj;
  if (!dados || typeof dados !== 'object' || typeof dados.progresso !== 'object') {
    throw new Error('Backup não reconhecido (campo "progresso" ausente).');
  }
  state = normalizar(dados);
  save();
  return Object.keys(state.progresso).length;
}

export function resetarProgresso() {
  const s = load();
  const prefs = s.prefs;
  const edital = s.editalAtivo;
  state = estadoVazio();
  state.prefs = prefs;
  state.editalAtivo = edital;
  save();
}
