/**
 * app.js — ponto de entrada, roteamento, filtro de origem (Reais FCC vs Inéditas),
 * simulados longos (10–100q com regressivo e auto-save), discursiva FCC, flashcards e SW.
 */

import {
  load as loadStorage,
  getPref,
  setPref,
  getEditalAtivo,
  setEditalAtivo,
  getProgresso,
  getNota,
  registrarResposta,
  marcarChute,
  desmarcarChute,
  toggleFavorita,
  salvarNota,
  registrarSimulado,
  salvarSimuladoAtivo,
  lerSimuladoAtivo,
  limparSimuladoAtivo,
  getRascunhoDiscursiva,
  salvarRascunhoDiscursiva,
  exportarBackup,
  importarBackup,
  baixarTexto,
  hojeISO,
  resetarProgresso,
} from './storage.js';
import {
  carregarIndice,
  carregarEdital,
  montarSessao,
  restaurarSessaoSimulado,
  montarFlashcards,
} from './engine.js';
import {
  renderTreinar,
  renderTrilha,
  renderProgresso,
  renderQuestao,
  renderResumo,
  renderFlashcards,
  renderDiscursiva,
  renderErroFatal,
  formatarTempo,
} from './ui.js';
import {
  promptReforco,
  promptJsonQuestoes,
  promptReviewIA,
  promptCorrigirDiscursiva,
  urlChatGPT,
} from './prompts.js';

const viewEl = document.getElementById('view');
const tabbarEl = document.getElementById('tabbar');
const toastEl = document.getElementById('toast');
const importInput = document.getElementById('import-file');

const ABAS = new Set(['treinar', 'trilha', 'progresso']);

const ctx = {
  indice: null,
  edital: null,
  aba: 'treinar',
  sessao: null,
  flashcards: null,
  discursivaIdx: null,
  modulosAbertos: new Set(),
  swAtivo: false,
  toastTimer: null,
  clockTimer: null,
  noteTimer: null,
  longPressTimer: null,
  longPressFired: false,
};

/* ---------------- Tema, Toast e Clipboard ---------------- */

function aplicarTema(tema) {
  const root = document.documentElement;
  if (tema === 'claro' || tema === 'escuro') root.setAttribute('data-theme', tema);
  else root.removeAttribute('data-theme');
}

function toast(msg, ms = 2400) {
  if (!toastEl) return;
  clearTimeout(ctx.toastTimer);
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  ctx.toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

async function copiarTexto(texto, msgSucesso = 'Prompt copiado! Cole na sua IA') {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(texto);
      toast(msgSucesso);
      return true;
    }
  } catch (_) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = texto;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (ok) {
      toast(msgSucesso);
      return true;
    }
  } catch (_) {}
  toast('Não foi possível copiar automaticamente.', 3000);
  return false;
}

/* ---------------- Cronômetro (normal crescente / simulado regressivo) ---------------- */

function pararRelogio() {
  if (ctx.clockTimer) {
    clearInterval(ctx.clockTimer);
    ctx.clockTimer = null;
  }
}

function atualizarRelogio() {
  pararRelogio();
  const s = ctx.sessao;
  if (!s || s.finalizada) return;
  const resp = s.respostas[s.idx];
  if (!s.modoSimulado && resp && !resp.pulada) return;

  ctx.clockTimer = setInterval(() => {
    const el = document.getElementById('qtimer');
    if (!el || !ctx.sessao || ctx.sessao.finalizada) {
      pararRelogio();
      return;
    }
    if (ctx.sessao.modoSimulado && ctx.sessao.limiteMs > 0) {
      const decorrido = (ctx.sessao.tempoDecorridoBaseMs || 0) + (Date.now() - ctx.sessao.inicio);
      const restante = Math.max(0, ctx.sessao.limiteMs - decorrido);
      const limWarn = Math.min(10 * 60 * 1000, Math.round(ctx.sessao.limiteMs * 0.2));
      el.textContent = formatarTempo(restante);
      el.classList.toggle('warn', restante <= limWarn);
      if (restante <= 0 && !ctx.sessao.tempoEsgotadoAvisado) {
        ctx.sessao.tempoEsgotadoAvisado = true;
        const margem = ctx.edital && ctx.edital.simulado && ctx.edital.simulado.margemCartaoMin;
        toast(
          margem
            ? `Tempo esgotado! Hora do cartão-resposta (${margem} min reservados)`
            : 'Tempo do simulado esgotado!',
          5000
        );
      }
    } else {
      el.textContent = formatarTempo(Date.now() - ctx.sessao.questaoInicio);
    }
  }, 1000);
}

function persistirSimuladoSeAtivo() {
  if (ctx.sessao && ctx.sessao.modoSimulado && !ctx.sessao.finalizada && ctx.edital) {
    salvarSimuladoAtivo(ctx.sessao, ctx.edital.id);
  }
}

/* ---------------- Navegação & Render ---------------- */

function lerAbaDoHash() {
  const h = (location.hash || '').replace(/^#\/?/, '').split(/[/?]/)[0];
  return ABAS.has(h) ? h : 'treinar';
}

function atualizarAbasUI() {
  if (!tabbarEl) return;
  for (const a of tabbarEl.querySelectorAll('.tab')) {
    const ativa = a.dataset.tab === ctx.aba;
    a.classList.toggle('active', ativa);
    if (ativa) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

function render({ rolarTopo = false } = {}) {
  if (!ctx.edital) return;

  const emAtividade = !!(ctx.sessao || ctx.flashcards || ctx.discursivaIdx != null);
  document.body.classList.toggle('in-session', emAtividade);
  pararRelogio();

  if (ctx.discursivaIdx != null) {
    viewEl.innerHTML = renderDiscursiva({ edital: ctx.edital, idx: ctx.discursivaIdx });
  } else if (ctx.flashcards) {
    viewEl.innerHTML = renderFlashcards(ctx.flashcards);
  } else if (ctx.sessao) {
    if (ctx.sessao.finalizada) {
      viewEl.innerHTML = renderResumo(ctx.sessao, ctx.edital);
    } else {
      viewEl.innerHTML = renderQuestao(ctx.sessao);
      atualizarRelogio();
    }
  } else {
    atualizarAbasUI();
    if (ctx.aba === 'trilha') {
      viewEl.innerHTML = renderTrilha({ edital: ctx.edital, modulosAbertos: ctx.modulosAbertos });
    } else if (ctx.aba === 'progresso') {
      viewEl.innerHTML = renderProgresso({
        edital: ctx.edital,
        indice: ctx.indice,
        tema: getPref('tema') || 'auto',
        swAtivo: ctx.swAtivo,
      });
    } else {
      viewEl.innerHTML = renderTreinar({
        edital: ctx.edital,
        indice: ctx.indice,
        quantidade: Number(getPref('quantidade')) || 10,
        simuladoQtd: Number(getPref('simuladoQtd')) || 25,
        filtroOrigem: getPref('filtroOrigem') || 'todas',
      });
    }
  }

  if (rolarTopo) window.scrollTo(0, 0);
}

/* ---------------- Sessão (Normal & Simulado) ---------------- */

function iniciarSessao(opts) {
  const isSim = opts.tipo === 'simulado';
  const quantidade = isSim
    ? Number(getPref('simuladoQtd')) || 25
    : Number(getPref('quantidade')) || 10;
  const filtroOrigem = getPref('filtroOrigem') || 'todas';

  if (isSim && lerSimuladoAtivo(ctx.edital.id)) {
    const ok = confirm('Você tem um simulado pausado. Iniciar um novo vai substituir o anterior. Continuar?');
    if (!ok) return;
    limparSimuladoAtivo();
  }

  const sessao = montarSessao(ctx.edital, { quantidade, filtroOrigem, ...opts });
  if (!sessao.itens.length) {
    toast(
      opts.tipo === 'erros'
        ? 'Nenhuma questão errada ou marcada neste filtro.'
        : 'Nenhuma questão disponível neste filtro.'
    );
    return;
  }
  ctx.flashcards = null;
  ctx.discursivaIdx = null;
  ctx.sessao = sessao;
  if (sessao.modoSimulado) persistirSimuladoSeAtivo();
  render({ rolarTopo: true });
}

function retomarSimuladoSalvo() {
  const salvo = lerSimuladoAtivo(ctx.edital.id);
  const sessao = restaurarSessaoSimulado(ctx.edital, salvo);
  if (!sessao) {
    limparSimuladoAtivo();
    toast('Não foi possível restaurar o simulado.');
    render();
    return;
  }
  ctx.flashcards = null;
  ctx.discursivaIdx = null;
  ctx.sessao = sessao;
  render({ rolarTopo: true });
}

function iniciarFlashcards() {
  const fc = montarFlashcards(ctx.edital);
  if (!fc.cards.length) {
    toast('Nenhuma regra de bolso disponível.');
    return;
  }
  ctx.sessao = null;
  ctx.discursivaIdx = null;
  ctx.flashcards = fc;
  render({ rolarTopo: true });
}

function registrarTempoQuestaoAtual() {
  const s = ctx.sessao;
  if (!s) return 0;
  const delta = Math.max(0, Date.now() - s.questaoInicio);
  s.temposMs[s.idx] = (s.temposMs[s.idx] || 0) + delta;
  s.questaoInicio = Date.now();
  return s.temposMs[s.idx];
}

function responderAtual(indiceAlt) {
  const s = ctx.sessao;
  if (!s || s.finalizada || s.modoSimulado || s.respostas[s.idx]) return;
  const { q } = s.itens[s.idx];
  const tempoMs = registrarTempoQuestaoAtual();
  const acertou = indiceAlt === q.correta;
  registrarResposta(q.id, acertou, { tempoMs });
  s.respostas[s.idx] = { qid: q.id, escolhida: indiceAlt, acertou, tempoMs, chutou: false };
  if (!acertou) s.paraRevisao.add(q.id);

  render();

  requestAnimationFrame(() => {
    const verdict = document.getElementById('verdict');
    if (verdict) {
      const rect = verdict.getBoundingClientRect();
      const limite = window.innerHeight - 160;
      if (rect.top > limite || rect.top < 64) {
        verdict.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  });
}

function marcarSimulado(indiceAlt) {
  const s = ctx.sessao;
  if (!s || !s.modoSimulado || s.finalizada) return;
  s.marcacoes[s.idx] = indiceAlt;
  const set = s.riscadas.get(s.idx);
  if (set) set.delete(indiceAlt);
  persistirSimuladoSeAtivo();
  render();
}

function alternarRiscar(indiceAlt) {
  const s = ctx.sessao;
  if (!s || s.finalizada) return;
  if (!s.modoSimulado && s.respostas[s.idx]) return;
  let set = s.riscadas.get(s.idx);
  if (!set) {
    set = new Set();
    s.riscadas.set(s.idx, set);
  }
  if (set.has(indiceAlt)) set.delete(indiceAlt);
  else set.add(indiceAlt);
  persistirSimuladoSeAtivo();
  render();
}

function alternarChute() {
  const s = ctx.sessao;
  if (!s || s.finalizada) return;
  const resp = s.respostas[s.idx];
  if (!resp || !resp.acertou) return;
  const { q } = s.itens[s.idx];
  if (!resp.chutou) {
    resp.chuteAnterior = marcarChute(q.id);
    resp.chutou = true;
    s.paraRevisao.add(q.id);
    toast('Marcado como chute — volta amanhã');
  } else {
    desmarcarChute(q.id, resp.chuteAnterior);
    resp.chutou = false;
    if (!(getProgresso(q.id) || {}).favorita) s.paraRevisao.delete(q.id);
    toast('Chute desmarcado');
  }
  render();
}

function finalizarSimulado() {
  const s = ctx.sessao;
  if (!s || !s.modoSimulado || s.finalizada) return;
  registrarTempoQuestaoAtual();
  const emBranco = s.itens.filter((_, i) => s.marcacoes[i] === undefined).length;
  if (emBranco > 0) {
    const ok = confirm(`Há ${emBranco} ${emBranco === 1 ? 'questão' : 'questões'} em branco. Finalizar simulado e ver o gabarito?`);
    if (!ok) return;
  }

  s.tempoTotalMs = (s.tempoDecorridoBaseMs || 0) + (Date.now() - s.inicio);
  let acertos = 0;
  let respondidas = 0;
  const porModulo = {};

  s.itens.forEach(({ q, m }, i) => {
    const escIdx = s.marcacoes[i];
    const tempoMs = s.temposMs[i] || Math.round(s.tempoTotalMs / s.itens.length);
    if (!porModulo[m.id]) porModulo[m.id] = { acertos: 0, total: 0 };
    porModulo[m.id].total += 1;

    if (escIdx === undefined) {
      s.respostas[i] = { qid: q.id, pulada: true };
      s.paraRevisao.add(q.id);
    } else {
      const acertou = escIdx === q.correta;
      respondidas += 1;
      if (acertou) {
        acertos += 1;
        porModulo[m.id].acertos += 1;
      } else {
        s.paraRevisao.add(q.id);
      }
      registrarResposta(q.id, acertou, { tempoMs });
      s.respostas[i] = { qid: q.id, escolhida: escIdx, acertou, tempoMs };
    }
  });

  const taxa = s.itens.length ? Math.round((acertos / s.itens.length) * 100) : 0;
  registrarSimulado({
    editalId: ctx.edital.id,
    total: s.itens.length,
    respondidas,
    acertos,
    taxa,
    tempoTotalMs: s.tempoTotalMs,
    porModulo,
  });

  limparSimuladoAtivo();
  s.finalizada = true;
  const primeiroErro = s.respostas.findIndex((r) => r && !r.pulada && !r.acertou);
  s.revisandoIdx = primeiroErro >= 0 ? primeiroErro : 0;
  render({ rolarTopo: true });
}

function avancarSessao({ pular = false } = {}) {
  const s = ctx.sessao;
  if (!s || s.finalizada) return;
  registrarTempoQuestaoAtual();

  if (pular && !s.modoSimulado && !s.respostas[s.idx]) {
    const { q } = s.itens[s.idx];
    s.respostas[s.idx] = { qid: q.id, pulada: true };
  }

  if (s.idx + 1 < s.itens.length) {
    s.idx += 1;
    s.questaoInicio = Date.now();
    persistirSimuladoSeAtivo();
  } else if (s.modoSimulado) {
    finalizarSimulado();
    return;
  } else {
    s.tempoTotalMs = Date.now() - s.inicio;
    s.finalizada = true;
  }
  render({ rolarTopo: true });
}

function voltarQuestaoSimulado() {
  const s = ctx.sessao;
  if (!s || !s.modoSimulado || s.finalizada || s.idx <= 0) return;
  registrarTempoQuestaoAtual();
  s.idx -= 1;
  s.questaoInicio = Date.now();
  persistirSimuladoSeAtivo();
  render({ rolarTopo: true });
}

function sairDaAtividade() {
  if (ctx.discursivaIdx != null) {
    ctx.discursivaIdx = null;
    render({ rolarTopo: true });
    return;
  }
  if (ctx.flashcards) {
    ctx.flashcards = null;
    render({ rolarTopo: true });
    return;
  }
  const s = ctx.sessao;
  if (!s) return;
  if (s.modoSimulado && !s.finalizada) {
    registrarTempoQuestaoAtual();
    persistirSimuladoSeAtivo();
    ctx.sessao = null;
    render({ rolarTopo: true });
    toast('Simulado pausado e salvo — retome quando quiser!');
    return;
  }
  const respondidas = s.respostas.filter((r) => r && !r.pulada).length;
  if (!s.finalizada && respondidas > 0) {
    if (!confirm('Sair da sessão agora? Suas respostas até aqui já foram salvas.')) return;
  }
  ctx.sessao = null;
  render({ rolarTopo: true });
}

function alternarFavorita(btn) {
  const s = ctx.sessao;
  if (!s || s.finalizada) return;
  const { q } = s.itens[s.idx];
  const agora = toggleFavorita(q.id);
  const resp = s.respostas[s.idx];
  if (agora) {
    s.paraRevisao.add(q.id);
  } else if (!resp || (resp.acertou && !resp.chutou) || resp.pulada) {
    s.paraRevisao.delete(q.id);
  }
  if (btn) {
    btn.setAttribute('aria-pressed', String(agora));
    btn.setAttribute('aria-label', agora ? 'Remover de Revisar' : 'Marcar como Favorita/Revisar');
  }
  toast(agora ? 'Marcada para revisar ★' : 'Removida de revisar');
}

/* ---------------- Ações de Prompt IA ---------------- */

function obterItemSessao(qIdxAttr) {
  const s = ctx.sessao;
  if (!s) return null;
  const idx = qIdxAttr != null ? Number(qIdxAttr) : s.idx;
  const item = s.itens[idx];
  if (!item) return null;
  const resp = s.respostas[idx];
  return { ...item, resp, idx };
}

function copiarPromptReforco(qIdxAttr, { abrirChat = false } = {}) {
  const info = obterItemSessao(qIdxAttr);
  if (!info) return;
  const escolhida = info.resp && !info.resp.pulada ? info.resp.escolhida : null;
  const texto = promptReforco(info.q, info.m, escolhida, ctx.edital, getNota(info.q.id));
  copiarTexto(texto, abrirChat ? 'Abrindo ChatGPT (prompt também copiado)' : 'Prompt copiado! Cole no ChatGPT ou Gemini');
  if (abrirChat) window.open(urlChatGPT(texto), '_blank', 'noopener,noreferrer');
}

function copiarPromptJsonQuestao(qIdxAttr) {
  const info = obterItemSessao(qIdxAttr);
  if (!info) return;
  const texto = promptJsonQuestoes({ q: info.q, modulo: info.m, edital: ctx.edital, quantidade: 3 });
  copiarTexto(texto, 'Prompt JSON (+3 questões) copiado!');
}

function corrigirDiscursiva({ abrirChat = false } = {}) {
  const temas = (ctx.edital && ctx.edital.discursivas) || [];
  const t = temas[ctx.discursivaIdx || 0];
  if (!t) return;
  const rascunho = getRascunhoDiscursiva(t.id);
  const texto = promptCorrigirDiscursiva(t, rascunho, ctx.edital);
  copiarTexto(texto, abrirChat ? 'Abrindo ChatGPT com régua FCC (prompt copiado)' : 'Prompt de correção FCC copiado!');
  if (abrirChat) window.open(urlChatGPT(texto), '_blank', 'noopener,noreferrer');
}

/* ---------------- Editais ---------------- */

async function selecionarEdital(id) {
  const entrada =
    ctx.indice.editais.find((e) => e.id === id) ||
    ctx.indice.editais.find((e) => e.id === ctx.indice.padrao) ||
    ctx.indice.editais[0];
  if (!entrada) throw new Error('Nenhum edital configurado em editais/index.json.');
  ctx.edital = await carregarEdital(entrada);
  ctx.modulosAbertos.clear();
  setEditalAtivo(ctx.edital.id);
}

/* ---------------- Toque longo para riscar alternativa ---------------- */

viewEl.addEventListener('pointerdown', (ev) => {
  const alt = ev.target.closest('.alt[data-i]');
  if (!alt || alt.disabled) return;
  ctx.longPressFired = false;
  clearTimeout(ctx.longPressTimer);
  const idx = Number(alt.dataset.i);
  ctx.longPressTimer = setTimeout(() => {
    ctx.longPressFired = true;
    alternarRiscar(idx);
    toast('Alternativa riscada/restaurada', 1200);
  }, 450);
});

const cancelarLongPress = () => {
  clearTimeout(ctx.longPressTimer);
  ctx.longPressTimer = null;
};
viewEl.addEventListener('pointerup', cancelarLongPress);
viewEl.addEventListener('pointercancel', cancelarLongPress);
viewEl.addEventListener('pointermove', cancelarLongPress);

/* ---------------- Delegação de cliques ---------------- */

viewEl.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el || el.disabled) return;
  if (ctx.longPressFired && el.classList.contains('alt')) {
    ctx.longPressFired = false;
    return;
  }
  const action = el.dataset.action;

  switch (action) {
    case 'trocar-edital': {
      const novoId = el.dataset.id;
      if (!novoId || (ctx.edital && novoId === ctx.edital.id)) break;
      selecionarEdital(novoId)
        .then(() => {
          render({ rolarTopo: true });
          toast(`Edital ativo: ${ctx.edital.nomeCurto}`);
        })
        .catch((e) => toast('Erro ao trocar de edital: ' + (e.message || e)));
      break;
    }
    case 'filtro-origem': {
      const v = el.dataset.v;
      if (['todas', 'real', 'inedita'].includes(v)) {
        setPref('filtroOrigem', v);
        render();
      }
      break;
    }
    case 'expressa':
      iniciarSessao({ tipo: 'expressa' });
      break;
    case 'erros':
      iniciarSessao({ tipo: 'erros' });
      break;
    case 'viagem':
      iniciarSessao({ tipo: 'viagem' });
      break;
    case 'simulado':
      iniciarSessao({ tipo: 'simulado' });
      break;
    case 'retomar-simulado':
      retomarSimuladoSalvo();
      break;
    case 'descartar-simulado':
      if (confirm('Descartar o simulado pausado?')) {
        limparSimuladoAtivo();
        render();
        toast('Simulado descartado');
      }
      break;
    case 'flashcards':
      iniciarFlashcards();
      break;
    case 'discursiva':
      ctx.sessao = null;
      ctx.flashcards = null;
      ctx.discursivaIdx = 0;
      render({ rolarTopo: true });
      break;
    case 'corrigir-disc':
      corrigirDiscursiva();
      break;
    case 'corrigir-disc-gpt':
      corrigirDiscursiva({ abrirChat: true });
      break;
    case 'modulo':
      iniciarSessao({ tipo: 'modulo', moduloId: el.dataset.id });
      break;
    case 'toggle-modulo': {
      const id = el.dataset.id;
      if (ctx.modulosAbertos.has(id)) ctx.modulosAbertos.delete(id);
      else ctx.modulosAbertos.add(id);
      render();
      break;
    }
    case 'treinar-topico':
      iniciarSessao({ tipo: 'topico', moduloId: el.dataset.id, topico: el.dataset.topico });
      break;
    case 'prompt-topico': {
      const m = ctx.edital.modulos.find((x) => x.id === el.dataset.id);
      if (!m) break;
      const texto = promptJsonQuestoes({ modulo: m, topico: el.dataset.topico, edital: ctx.edital, quantidade: 10 });
      copiarTexto(texto, `Prompt +10 JSON copiado (${el.dataset.topico})`);
      break;
    }
    case 'prompt-modulo': {
      const m = ctx.edital.modulos.find((x) => x.id === el.dataset.id);
      if (!m) break;
      const texto = promptJsonQuestoes({ modulo: m, edital: ctx.edital, quantidade: 10 });
      copiarTexto(texto, `Prompt +10 JSON copiado (${m.nomeCurto})`);
      break;
    }
    case 'qty': {
      const n = Number(el.dataset.n);
      if ([5, 10, 20].includes(n)) {
        setPref('quantidade', n);
        render();
      }
      break;
    }
    case 'sim-qty': {
      const n = Number(el.dataset.n);
      if ([10, 25, 50, 100].includes(n)) {
        setPref('simuladoQtd', n);
        render();
      }
      break;
    }
    case 'responder':
      responderAtual(Number(el.dataset.i));
      break;
    case 'marcar-sim':
      marcarSimulado(Number(el.dataset.i));
      break;
    case 'riscar':
      alternarRiscar(Number(el.dataset.i));
      break;
    case 'chute':
      alternarChute();
      break;
    case 'proxima':
      avancarSessao();
      break;
    case 'anterior':
      voltarQuestaoSimulado();
      break;
    case 'finalizar-sim':
      finalizarSimulado();
      break;
    case 'pular':
      avancarSessao({ pular: true });
      break;
    case 'fav':
      alternarFavorita(el);
      break;
    case 'sair':
      sairDaAtividade();
      break;
    case 'ver-q-sim':
      if (ctx.sessao) {
        const i = Number(el.dataset.idx);
        ctx.sessao.revisandoIdx = ctx.sessao.revisandoIdx === i ? null : i;
        render();
      }
      break;
    case 'prompt-reforco':
      copiarPromptReforco(el.dataset.qidx);
      break;
    case 'abrir-chatgpt':
      copiarPromptReforco(el.dataset.qidx, { abrirChat: true });
      break;
    case 'prompt-json':
      copiarPromptJsonQuestao(el.dataset.qidx);
      break;
    case 'copiar-review': {
      const md = promptReviewIA(ctx.edital);
      copiarTexto(md, 'Review de estudos copiado! Cole na sua IA');
      break;
    }
    case 'baixar-review': {
      const md = promptReviewIA(ctx.edital);
      baixarTexto(md, `review-estudos-${ctx.edital.id}-${hojeISO()}.md`, 'text/markdown; charset=utf-8');
      toast('Review (.md) baixado! Envie na conversa com sua IA');
      break;
    }
    case 'fc-revelar':
      if (ctx.flashcards) {
        ctx.flashcards.revelado = true;
        render();
      }
      break;
    case 'fc-lembrei':
    case 'fc-rever': {
      const fc = ctx.flashcards;
      if (!fc) break;
      const { q } = fc.cards[fc.idx];
      if (action === 'fc-lembrei') {
        fc.lembrados += 1;
      } else {
        fc.revisar += 1;
        if (!(getProgresso(q.id) || {}).favorita) toggleFavorita(q.id);
      }
      if (fc.idx + 1 < fc.cards.length) {
        fc.idx += 1;
        fc.revelado = false;
      } else {
        fc.finalizada = true;
      }
      render({ rolarTopo: true });
      break;
    }
    case 'fc-prompt': {
      const fc = ctx.flashcards;
      if (!fc) break;
      const { q, m } = fc.cards[fc.idx];
      const texto = promptReforco(q, m, null, ctx.edital, getNota(q.id));
      copiarTexto(texto, 'Prompt da regra de bolso copiado!');
      break;
    }
    case 'nova-sessao': {
      const prev = ctx.sessao;
      iniciarSessao(
        prev
          ? { tipo: prev.tipo, moduloId: prev.moduloId || undefined, topico: prev.topico || undefined }
          : { tipo: 'expressa' }
      );
      break;
    }
    case 'inicio':
      ctx.sessao = null;
      ctx.flashcards = null;
      ctx.discursivaIdx = null;
      ctx.aba = 'treinar';
      if (location.hash !== '#/treinar') location.hash = '#/treinar';
      render({ rolarTopo: true });
      break;
    case 'tema': {
      const v = el.dataset.v;
      setPref('tema', v);
      aplicarTema(v);
      render();
      break;
    }
    case 'exportar':
      exportarBackup();
      toast('Backup baixado (.json)');
      break;
    case 'importar':
      importInput.value = '';
      importInput.click();
      break;
    case 'resetar':
      if (confirm('Apagar todo o seu histórico de respostas, simulados, notas e rascunhos? Esta ação não pode ser desfeita.')) {
        resetarProgresso();
        render();
        toast('Progresso zerado');
      }
      break;
    case 'recarregar':
      init();
      break;
  }
});

/* ---------------- Auto-save: nota pessoal & rascunho de discursiva ---------------- */

viewEl.addEventListener('input', (ev) => {
  const elNota = ev.target.closest('[data-input="nota"]');
  if (elNota) {
    const qid = elNota.dataset.qid;
    const statusEl = elNota.closest('.note-collapse')?.querySelector('#note-status');
    if (statusEl) statusEl.textContent = 'salvando…';
    clearTimeout(ctx.noteTimer);
    ctx.noteTimer = setTimeout(() => {
      const salvo = salvarNota(qid, elNota.value);
      if (statusEl) statusEl.textContent = salvo ? 'salva ✓' : 'opcional';
    }, 350);
    return;
  }

  const elDisc = ev.target.closest('[data-input="disc-texto"]');
  if (elDisc) {
    const id = elDisc.dataset.id;
    const palavras = elDisc.value.trim() ? elDisc.value.trim().split(/\s+/).length : 0;
    const countEl = document.getElementById('disc-count');
    if (countEl) countEl.textContent = `${palavras} palavras (~${Math.round(palavras / 10)} linhas)`;
    clearTimeout(ctx.noteTimer);
    ctx.noteTimer = setTimeout(() => salvarRascunhoDiscursiva(id, elDisc.value), 350);
  }
});

viewEl.addEventListener('focusout', (ev) => {
  const elNota = ev.target.closest('[data-input="nota"]');
  if (elNota) {
    clearTimeout(ctx.noteTimer);
    const salvo = salvarNota(elNota.dataset.qid, elNota.value);
    const statusEl = elNota.closest('.note-collapse')?.querySelector('#note-status');
    if (statusEl) statusEl.textContent = salvo ? 'salva ✓' : 'opcional';
    return;
  }
  const elDisc = ev.target.closest('[data-input="disc-texto"]');
  if (elDisc) {
    clearTimeout(ctx.noteTimer);
    salvarRascunhoDiscursiva(elDisc.dataset.id, elDisc.value);
  }
});

viewEl.addEventListener('change', async (ev) => {
  const el = ev.target.closest('[data-change]');
  if (!el) return;
  if (el.dataset.change === 'edital') {
    try {
      await selecionarEdital(el.value);
      render();
      toast(`Edital ativo: ${ctx.edital.nomeCurto}`);
    } catch (e) {
      toast('Erro ao trocar de edital: ' + (e.message || e));
    }
  } else if (el.dataset.change === 'disc-tema') {
    ctx.discursivaIdx = Number(el.value) || 0;
    render({ rolarTopo: true });
  }
});

importInput.addEventListener('change', async () => {
  const file = importInput.files && importInput.files[0];
  if (!file) return;
  try {
    const texto = await file.text();
    const qtd = importarBackup(texto);
    aplicarTema(getPref('tema') || 'auto');
    const ativo = getEditalAtivo();
    if (ativo && ctx.edital && ativo !== ctx.edital.id) {
      await selecionarEdital(ativo);
    }
    render();
    toast(`Backup importado (${qtd} questões)`);
  } catch (e) {
    toast(e.message || 'Falha ao importar backup.', 3400);
  }
});

window.addEventListener('hashchange', () => {
  const novaAba = lerAbaDoHash();
  persistirSimuladoSeAtivo();
  ctx.sessao = null;
  ctx.flashcards = null;
  ctx.discursivaIdx = null;
  ctx.aba = novaAba;
  render({ rolarTopo: true });
});

window.addEventListener('beforeunload', () => persistirSimuladoSeAtivo());

window.addEventListener('keydown', (ev) => {
  if (ev.target && ['TEXTAREA', 'INPUT', 'SELECT'].includes(ev.target.tagName)) return;
  const s = ctx.sessao;
  if (!s || s.finalizada || s.modoSimulado) return;
  const resp = s.respostas[s.idx];
  if (resp && !resp.pulada && (ev.key === 'Enter' || ev.key === 'ArrowRight')) {
    ev.preventDefault();
    avancarSessao();
  }
});

window.addEventListener('offline', () => toast('Sem internet — continuando offline'));
window.addEventListener('online', () => toast('Conexão restabelecida'));

/* ---------------- Service Worker ---------------- */

function registrarSW() {
  if (!('serviceWorker' in navigator)) return;
  if (!['http:', 'https:'].includes(location.protocol)) return;

  ctx.swAtivo = !!navigator.serviceWorker.controller;
  navigator.serviceWorker
    .register('./sw.js', { scope: './' })
    .then((reg) => {
      if (reg.active) {
        ctx.swAtivo = true;
        if (!ctx.sessao && !ctx.flashcards && ctx.discursivaIdx == null && ctx.aba === 'progresso') render();
      }
      reg.addEventListener('updatefound', () => {
        const novo = reg.installing;
        if (!novo) return;
        novo.addEventListener('statechange', () => {
          if (novo.state === 'activated') {
            ctx.swAtivo = true;
            if (!ctx.sessao && !ctx.flashcards && ctx.discursivaIdx == null && ctx.aba === 'progresso') render();
          }
        });
      });
    })
    .catch((e) => console.warn('[sw] Falha no registro:', e));
}

/* ---------------- Boot ---------------- */

async function init() {
  loadStorage();
  aplicarTema(getPref('tema') || 'auto');
  ctx.aba = lerAbaDoHash();
  if (!location.hash) {
    history.replaceState(null, '', '#/treinar');
  }

  try {
    ctx.indice = await carregarIndice();
    await selecionarEdital(getEditalAtivo() || ctx.indice.padrao);
    render({ rolarTopo: true });
    registrarSW();
  } catch (e) {
    console.error('[app] Erro na inicialização:', e);
    viewEl.innerHTML = renderErroFatal(e.message || String(e));
  }
}

init();
