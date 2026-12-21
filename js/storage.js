/**
 * storage.js — persistência no localStorage, revisão espaçada, notas pessoais,
 * histórico e auto-save de simulados, rascunhos de discursiva e backup JSON.
 */

const KEY = 'cq:v1';
const SIM_ATIVO_KEY = 'cq:simulado-ativo';
const SCHEMA = 1;
const MAX_TEMPO_Q_MS = 5 * 60 * 1000;

export const INTERVALOS = [1, 3, 7, 15, 30];
export const INTERVALO_ERRO = 1;
export const SEQ_DOMINADA = 3;

function estadoVazio() {
  return {
    schema: SCHEMA,
    editalAtivo: null,
    progresso: {},
    dias: {},
    simulados: [],
    discursivas: {},
    prefs: {
      quantidade: 10,
      simuladoQtd: 25,
      filtroOrigem: 'todas',
      tema: 'auto',
    },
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
    simulados: Array.isArray(raw.simulados) ? raw.simulados.slice(-20) : [],
    discursivas: raw.discursivas && typeof raw.discursivas === 'object' ? raw.discursivas : {},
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

function garantirRegistro(qid) {
  const s = load();
  if (!s.progresso[qid]) {
    s.progresso[qid] = {
      tentativas: 0,
      acertos: 0,
      sequencia: 0,
      ultimoStatus: null,
      proximaRevisao: null,
      favorita: false,
      chutou: false,
      nota: '',
      tempoTotalMs: 0,
    };
  }
  return s.progresso[qid];
}

export function getProgresso(qid) {
  return load().progresso[qid] || null;
}

export function getTodoProgresso() {
  return load().progresso;
}

export function registrarResposta(qid, acertou, { tempoMs = 0 } = {}) {
  const s = load();
  const hoje = hojeISO();
  const p = garantirRegistro(qid);

  p.tentativas += 1;
  p.chutou = false;
  if (tempoMs > 0) {
    p.tempoTotalMs = (p.tempoTotalMs || 0) + Math.min(Math.round(tempoMs), MAX_TEMPO_Q_MS);
  }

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

  const dia = s.dias[hoje] || { respondidas: 0, acertos: 0 };
  dia.respondidas += 1;
  if (acertou) dia.acertos += 1;
  s.dias[hoje] = dia;

  save();
  return p;
}

export function marcarChute(qid) {
  const p = garantirRegistro(qid);
  const anterior = { sequencia: p.sequencia, proximaRevisao: p.proximaRevisao };
  p.chutou = true;
  p.sequencia = 0;
  p.proximaRevisao = somarDias(hojeISO(), INTERVALO_ERRO);
  save();
  return anterior;
}

export function desmarcarChute(qid, anterior) {
  const p = getProgresso(qid);
  if (!p) return;
  p.chutou = false;
  if (anterior) {
    p.sequencia = anterior.sequencia;
    p.proximaRevisao = anterior.proximaRevisao;
  }
  save();
}

export function toggleFavorita(qid) {
  const p = garantirRegistro(qid);
  p.favorita = !p.favorita;
  save();
  return p.favorita;
}

export function getNota(qid) {
  const p = getProgresso(qid);
  return (p && p.nota) || '';
}

export function salvarNota(qid, texto) {
  const limpo = String(texto || '').trim();
  const existente = getProgresso(qid);
  if (!limpo && !existente) return '';
  const p = garantirRegistro(qid);
  p.nota = limpo;
  save();
  return limpo;
}

export function isVencida(p, hoje = hojeISO()) {
  return !!(p && p.tentativas > 0 && p.proximaRevisao && p.proximaRevisao <= hoje);
}

export function isDominada(p) {
  return !!(p && p.sequencia >= SEQ_DOMINADA);
}

/* ---------------- Simulados (histórico + auto-save em andamento) ---------------- */

export function registrarSimulado(resumo) {
  const s = load();
  s.simulados.push({
    data: hojeISO(),
    criadoEm: new Date().toISOString(),
    ...resumo,
  });
  if (s.simulados.length > 20) s.simulados = s.simulados.slice(-20);
  save();
}

export function getSimulados(editalId) {
  const lista = load().simulados || [];
  return editalId ? lista.filter((x) => x.editalId === editalId) : lista;
}

export function salvarSimuladoAtivo(sessao, editalId) {
  if (memoryOnly || !sessao || !sessao.modoSimulado || sessao.finalizada) return;
  try {
    const riscadasObj = {};
    for (const [k, set] of sessao.riscadas.entries()) {
      if (set && set.size) riscadasObj[k] = [...set];
    }
    const payload = {
      editalId,
      titulo: sessao.titulo,
      quantidade: sessao.quantidade,
      filtroOrigem: sessao.filtroOrigem || 'todas',
      ids: sessao.itens.map((it) => it.q.id),
      idx: sessao.idx,
      marcacoes: sessao.marcacoes,
      temposMs: sessao.temposMs,
      riscadas: riscadasObj,
      limiteMs: sessao.limiteMs || 0,
      decorridoMs: (sessao.tempoDecorridoBaseMs || 0) + (Date.now() - sessao.inicio),
      salvoEm: new Date().toISOString(),
    };
    localStorage.setItem(SIM_ATIVO_KEY, JSON.stringify(payload));
  } catch (e) {
    console.warn('[storage] Falha ao auto-salvar simulado.', e);
  }
}

export function lerSimuladoAtivo(editalId) {
  if (memoryOnly) return null;
  try {
    const raw = JSON.parse(localStorage.getItem(SIM_ATIVO_KEY));
    if (!raw || !Array.isArray(raw.ids) || !raw.ids.length) return null;
    if (editalId && raw.editalId !== editalId) return null;
    return raw;
  } catch {
    return null;
  }
}

export function limparSimuladoAtivo() {
  if (memoryOnly) return;
  try {
    localStorage.removeItem(SIM_ATIVO_KEY);
  } catch {}
}

/* ---------------- Rascunhos de Discursiva ---------------- */

export function getRascunhoDiscursiva(id) {
  return (load().discursivas && load().discursivas[id]) || '';
}

export function salvarRascunhoDiscursiva(id, texto) {
  const s = load();
  if (!s.discursivas) s.discursivas = {};
  const val = String(texto || '');
  if (!val.trim()) delete s.discursivas[id];
  else s.discursivas[id] = val;
  save();
}

/* ---------------- Estatísticas ---------------- */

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

export function historicoDias(n = 14) {
  const hoje = hojeISO();
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const iso = somarDias(hoje, -i);
    out.push({ iso, ...getDia(iso) });
  }
  return out;
}

/* ---------------- Backup e Downloads ---------------- */

export function baixarTexto(conteudo, nomeArquivo, mime = 'text/plain; charset=utf-8') {
  const blob = new Blob([conteudo], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function exportarBackup() {
  const s = load();
  const payload = {
    app: 'treino-questoes',
    schema: SCHEMA,
    exportadoEm: new Date().toISOString(),
    dados: s,
  };
  baixarTexto(
    JSON.stringify(payload, null, 2),
    `backup-questoes-${hojeISO()}.json`,
    'application/json'
  );
}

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
  limparSimuladoAtivo();
  save();
}
