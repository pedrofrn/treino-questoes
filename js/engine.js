/**
 * engine.js — carregamento dos "cartuchos" (editais + bancos), estatísticas
 * por módulo/tópico, montagem de sessões (incluindo Simulado) e Caderno Relâmpago.
 */

import { getProgresso, hojeISO, isVencida, isDominada } from './storage.js';

const cacheJSON = new Map();

function resolver(caminho) {
  const limpo = String(caminho).replace(/^\.?\//, '');
  return new URL('./' + limpo, document.baseURI).href;
}

async function getJSON(caminho) {
  const url = resolver(caminho);
  if (cacheJSON.has(url)) return cacheJSON.get(url);
  const p = fetch(url).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status} em ${caminho}`);
    return r.json();
  });
  cacheJSON.set(url, p);
  try {
    return await p;
  } catch (e) {
    cacheJSON.delete(url);
    throw e;
  }
}

/* ---------------- Validação ---------------- */

function validarQuestao(q) {
  if (!q || typeof q !== 'object') return 'objeto inválido';
  if (!q.id || typeof q.id !== 'string') return 'id ausente';
  if (!q.enunciado || typeof q.enunciado !== 'string') return 'enunciado ausente';
  if (!Array.isArray(q.alternativas) || q.alternativas.length < 2) return 'alternativas inválidas';
  if (!Number.isInteger(q.correta) || q.correta < 0 || q.correta >= q.alternativas.length) return 'índice "correta" inválido';
  return null;
}

function normalizarQuestao(q, modulo) {
  const ex = q.explicacao || {};
  return {
    id: q.id,
    disciplina: q.disciplina || modulo.nome,
    topico: q.topico || modulo.nomeCurto,
    banca: q.banca || '',
    enunciado: q.enunciado,
    alternativas: q.alternativas.map(String),
    correta: q.correta,
    explicacao: {
      base: ex.base || '',
      pegadinha: ex.pegadinha || '',
      resumo: ex.resumo || '',
    },
    moduloId: modulo.id,
  };
}

/* ---------------- Carregamento ---------------- */

export async function carregarIndice() {
  const idx = await getJSON('editais/index.json');
  const lista = Array.isArray(idx) ? idx : idx.editais || [];
  return {
    padrao: idx.padrao || (lista[0] && lista[0].id) || null,
    editais: lista,
  };
}

export async function carregarEdital(entrada) {
  const perfil = await getJSON(entrada.arquivo || `editais/${entrada.id}.json`);
  const vistos = new Set();

  const modulos = await Promise.all(
    (perfil.modulos || []).map(async (m, ordem) => {
      const modulo = {
        id: m.id,
        nome: m.nome || m.id,
        nomeCurto: m.nomeCurto || m.nome || m.id,
        arquivo: m.arquivo,
        grupo: m.grupo || 'Conhecimentos Gerais',
        prioridade: Number(m.prioridade) || 3,
        modo: m.modo === 'mesa' ? 'mesa' : 'celular',
        topicos: m.topicos || [],
        ordem,
        questoes: [],
        erro: null,
      };
      try {
        const dados = await getJSON(m.arquivo);
        const lista = Array.isArray(dados) ? dados : dados.questoes || [];
        for (const q of lista) {
          const problema = validarQuestao(q);
          if (problema) {
            console.warn(`[engine] Questão ignorada em ${m.arquivo}: ${problema}`, q && q.id);
            continue;
          }
          if (vistos.has(q.id)) {
            console.warn(`[engine] ID duplicado ignorado: ${q.id}`);
            continue;
          }
          vistos.add(q.id);
          modulo.questoes.push(normalizarQuestao(q, modulo));
        }
      } catch (e) {
        console.warn(`[engine] Falha ao carregar ${m.arquivo}`, e);
        modulo.erro = e.message || String(e);
      }
      return modulo;
    })
  );

  const porId = new Map();
  for (const m of modulos) for (const q of m.questoes) porId.set(q.id, { q, m });

  return {
    id: perfil.id || entrada.id,
    nome: perfil.nome || entrada.nome,
    nomeCurto: perfil.nomeCurto || entrada.nomeCurto || perfil.nome,
    banca: perfil.banca || '',
    dataProva: perfil.dataProva || null,
    notaCorte: Number(perfil.notaCorte) || 70,
    grupos: perfil.grupos || [...new Set(modulos.map((m) => m.grupo))],
    modulos,
    porId,
  };
}

/* ---------------- Estatísticas ---------------- */

export function statsModulo(modulo, hoje = hojeISO()) {
  const s = { total: modulo.questoes.length, respondidas: 0, tentativas: 0, acertos: 0, vencidas: 0, erradas: 0, dominadas: 0, taxa: null };
  for (const q of modulo.questoes) {
    const p = getProgresso(q.id);
    if (!p || !p.tentativas) continue;
    s.respondidas += 1;
    s.tentativas += p.tentativas;
    s.acertos += p.acertos;
    if (isVencida(p, hoje)) s.vencidas += 1;
    if (p.ultimoStatus === 'errou' || p.chutou) s.erradas += 1;
    if (isDominada(p)) s.dominadas += 1;
  }
  s.taxa = s.tentativas ? Math.round((s.acertos / s.tentativas) * 100) : null;
  return s;
}

/** Raio-X por tópico dentro de um módulo. */
export function statsTopicos(modulo, hoje = hojeISO()) {
  const mapa = new Map();
  for (const q of modulo.questoes) {
    const chave = q.topico || modulo.nomeCurto;
    if (!mapa.has(chave)) {
      mapa.set(chave, { topico: chave, total: 0, respondidas: 0, tentativas: 0, acertos: 0, vencidas: 0, erradas: 0, taxa: null });
    }
    const t = mapa.get(chave);
    t.total += 1;
    const p = getProgresso(q.id);
    if (!p || !p.tentativas) continue;
    t.respondidas += 1;
    t.tentativas += p.tentativas;
    t.acertos += p.acertos;
    if (isVencida(p, hoje)) t.vencidas += 1;
    if (p.ultimoStatus === 'errou' || p.chutou) t.erradas += 1;
  }
  const lista = [...mapa.values()].map((t) => ({
    ...t,
    taxa: t.tentativas ? Math.round((t.acertos / t.tentativas) * 100) : null,
  }));
  // Ordena: tópicos com menor taxa primeiro, depois os ainda não iniciados
  lista.sort((a, b) => {
    const ta = a.taxa == null ? 999 : a.taxa;
    const tb = b.taxa == null ? 999 : b.taxa;
    return ta - tb || b.total - a.total;
  });
  return lista;
}

export function statsEdital(edital) {
  const hoje = hojeISO();
  const t = {
    total: 0,
    respondidas: 0,
    tentativas: 0,
    acertos: 0,
    vencidas: 0,
    erradas: 0,
    dominadas: 0,
    favoritas: 0,
    novasP1: 0,
    notas: 0,
    tempoTotalMs: 0,
    tentComTempo: 0,
    ritmoSeg: null,
    taxa: null,
  };
  for (const m of edital.modulos) {
    const s = statsModulo(m, hoje);
    t.total += s.total;
    t.respondidas += s.respondidas;
    t.tentativas += s.tentativas;
    t.acertos += s.acertos;
    t.vencidas += s.vencidas;
    t.erradas += s.erradas;
    t.dominadas += s.dominadas;
    for (const q of m.questoes) {
      const p = getProgresso(q.id);
      if (p && p.favorita) t.favoritas += 1;
      if (p && p.nota && p.nota.trim()) t.notas += 1;
      if (p && p.tempoTotalMs > 0 && p.tentativas > 0) {
        t.tempoTotalMs += p.tempoTotalMs;
        t.tentComTempo += p.tentativas;
      }
      if (m.prioridade === 1 && (!p || !p.tentativas)) t.novasP1 += 1;
    }
  }
  t.taxa = t.tentativas ? Math.round((t.acertos / t.tentativas) * 100) : null;
  t.ritmoSeg = t.tentComTempo ? Math.round(t.tempoTotalMs / t.tentComTempo / 1000) : null;
  return t;
}

/* ---------------- Montagem de sessões ---------------- */

function embaralhar(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function intercalar(itens) {
  const porModulo = new Map();
  for (const it of embaralhar(itens)) {
    if (!porModulo.has(it.m.id)) porModulo.set(it.m.id, []);
    porModulo.get(it.m.id).push(it);
  }
  const filas = embaralhar([...porModulo.values()]);
  const out = [];
  let resta = true;
  while (resta) {
    resta = false;
    for (const f of filas) {
      if (f.length) {
        out.push(f.shift());
        resta = true;
      }
    }
  }
  return out;
}

function nova(p) {
  return !p || !p.tentativas;
}

function minutosDesde(iso) {
  if (!iso) return Infinity;
  return (Date.now() - new Date(iso).getTime()) / 60000;
}

function preencher(camadas, quantidade) {
  const usados = new Set();
  const out = [];
  for (const camada of camadas) {
    for (const it of camada) {
      if (out.length >= quantidade) return out;
      if (usados.has(it.q.id)) continue;
      usados.add(it.q.id);
      out.push(it);
    }
  }
  return out;
}

function itensDe(modulos) {
  const out = [];
  for (const m of modulos) for (const q of m.questoes) out.push({ q, m, p: getProgresso(q.id) });
  return out;
}

const porVencimento = (a, b) =>
  (a.p.proximaRevisao || '').localeCompare(b.p.proximaRevisao || '') ||
  (a.p.ultimoStatus === 'errou' ? -1 : 0) - (b.p.ultimoStatus === 'errou' ? -1 : 0);

const porUltimaVez = (a, b) => (a.p.ultimaVez || '').localeCompare(b.p.ultimaVez || '');

function camadasPadrao(itens, { novasTodasPrioridades = false } = {}) {
  const hoje = hojeISO();
  const vencidas = itens.filter((it) => isVencida(it.p, hoje)).sort(porVencimento);
  const erradas = itens
    .filter((it) => it.p && (it.p.ultimoStatus === 'errou' || it.p.chutou) && !isVencida(it.p, hoje) && minutosDesde(it.p.ultimaVez) > 20)
    .sort(porUltimaVez);
  const novas = itens.filter((it) => nova(it.p));
  const novasP1 = intercalar(novas.filter((it) => it.m.prioridade === 1));
  const novasResto = [2, 3].flatMap((pr) => intercalar(novas.filter((it) => it.m.prioridade === pr)));
  const novasTodas = [1, 2, 3].flatMap((pr) => intercalar(novas.filter((it) => it.m.prioridade === pr)));
  const vistas = itens
    .filter((it) => !nova(it.p))
    .sort((a, b) => (a.p.proximaRevisao || '').localeCompare(b.p.proximaRevisao || ''));

  return novasTodasPrioridades
    ? [vencidas, erradas, novasTodas, vistas]
    : [vencidas, erradas, novasP1, novasResto, vistas];
}

/**
 * Monta uma sessão de questões (normal ou simulado).
 */
export function montarSessao(edital, { tipo, quantidade = 10, moduloId, topico } = {}) {
  let itens;
  let titulo;
  let camadas;
  let modoSimulado = false;

  switch (tipo) {
    case 'erros': {
      itens = itensDe(edital.modulos);
      const hoje = hojeISO();
      const erradas = itens.filter((it) => it.p && (it.p.ultimoStatus === 'errou' || it.p.chutou));
      const venc = erradas.filter((it) => isVencida(it.p, hoje)).sort(porVencimento);
      const resto = erradas.filter((it) => !isVencida(it.p, hoje)).sort(porUltimaVez);
      const favs = embaralhar(itens.filter((it) => it.p && it.p.favorita));
      camadas = [venc, resto, favs];
      titulo = 'Revisar meus erros';
      break;
    }
    case 'viagem': {
      const mods = edital.modulos.filter((m) => m.modo === 'celular');
      itens = itensDe(mods);
      camadas = camadasPadrao(itens, { novasTodasPrioridades: true });
      titulo = 'Modo Viagem';
      break;
    }
    case 'modulo': {
      const m = edital.modulos.find((x) => x.id === moduloId);
      itens = m ? itensDe([m]) : [];
      camadas = camadasPadrao(itens, { novasTodasPrioridades: true });
      titulo = m ? m.nomeCurto : 'Módulo';
      break;
    }
    case 'topico': {
      const m = edital.modulos.find((x) => x.id === moduloId);
      itens = m ? itensDe([m]).filter((it) => it.q.topico === topico) : [];
      camadas = camadasPadrao(itens, { novasTodasPrioridades: true });
      titulo = topico || (m ? m.nomeCurto : 'Tópico');
      break;
    }
    case 'simulado': {
      modoSimulado = true;
      itens = itensDe(edital.modulos);
      // Simulado mistura todas as disciplinas de forma equilibrada (como uma prova real)
      camadas = [intercalar(itens)];
      titulo = `Simulado (${quantidade}q)`;
      break;
    }
    case 'expressa':
    default: {
      itens = itensDe(edital.modulos);
      camadas = camadasPadrao(itens);
      titulo = 'Sessão Expressa';
      tipo = 'expressa';
    }
  }

  const selecionados = preencher(camadas, quantidade).map(({ q, m }) => ({ q, m }));

  return {
    tipo,
    titulo,
    moduloId: moduloId || null,
    topico: topico || null,
    modoSimulado,
    quantidade,
    itens: selecionados,
    idx: 0,
    respostas: [],      // modo normal: { qid, escolhida, acertou, tempoMs, chuteAnterior? } | { qid, pulada: true }
    marcacoes: [],      // modo simulado: índice escolhido (number | undefined)
    temposMs: [],       // tempo gasto por índice de questão
    riscadas: new Map(),// idx -> Set(altIdx)
    paraRevisao: new Set(),
    finalizada: false,
    revisandoIdx: null, // no resumo do simulado, questão expandida
    inicio: Date.now(),
    questaoInicio: Date.now(),
    tempoTotalMs: 0,
  };
}

/** Monta baralho do Caderno Relâmpago (Flashcards de Regras de Bolso). */
export function montarFlashcards(edital) {
  const hoje = hojeISO();
  const todos = itensDe(edital.modulos).filter((it) => it.q.explicacao && (it.q.explicacao.resumo || it.q.explicacao.base));

  const prioritarios = todos.filter(
    (it) =>
      it.p &&
      (it.p.ultimoStatus === 'errou' ||
        it.p.chutou ||
        it.p.favorita ||
        isVencida(it.p, hoje) ||
        (it.p.nota && it.p.nota.trim()))
  );

  let origem = 'revisao';
  let escolhidos = embaralhar(prioritarios);

  if (escolhidos.length === 0) {
    origem = 'geral';
    const vistas = todos.filter((it) => it.p && it.p.tentativas > 0);
    const base = vistas.length ? vistas : todos.filter((it) => it.m.prioridade === 1);
    escolhidos = embaralhar(base.length ? base : todos).slice(0, 15);
  } else {
    escolhidos = escolhidos.slice(0, 20);
  }

  return {
    tipo: 'flashcards',
    titulo: 'Caderno Relâmpago',
    origem,
    cards: escolhidos.map(({ q, m }) => ({ q, m })),
    idx: 0,
    revelado: false,
    lembrados: 0,
    revisar: 0,
    finalizada: false,
  };
}

export function contarFlashcardsRevisao(edital) {
  const hoje = hojeISO();
  let c = 0;
  for (const m of edital.modulos) {
    for (const q of m.questoes) {
      const p = getProgresso(q.id);
      if (p && (p.ultimoStatus === 'errou' || p.chutou || p.favorita || isVencida(p, hoje) || (p.nota && p.nota.trim()))) {
        c++;
      }
    }
  }
  return c;
}

export function previaExpressa(edital, quantidade) {
  const itens = itensDe(edital.modulos);
  const hoje = hojeISO();
  const [venc, err, novasP1] = camadasPadrao(itens);
  const sel = preencher(camadasPadrao(itens), quantidade);
  const ids = (arr) => new Set(arr.map((x) => x.q.id));
  const sv = ids(venc), se = ids(err), sn = ids(novasP1);
  let v = 0, e = 0, n = 0, o = 0;
  for (const it of sel) {
    if (sv.has(it.q.id)) v++;
    else if (se.has(it.q.id)) e++;
    else if (sn.has(it.q.id)) n++;
    else o++;
  }
  return { total: sel.length, vencidas: v, erradas: e, novasP1: n, outras: o, hoje };
}

export function contarViagem(edital) {
  return edital.modulos.filter((m) => m.modo === 'celular').reduce((acc, m) => acc + m.questoes.length, 0);
}
