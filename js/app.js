/**
 * app.js — ponto de entrada, roteamento por hash, eventos e registro do PWA.
 */

import {
  load as loadStorage,
  getPref,
  setPref,
  getEditalAtivo,
  setEditalAtivo,
  registrarResposta,
  toggleFavorita,
  exportarBackup,
  importarBackup,
  resetarProgresso,
} from './storage.js';
import { carregarIndice, carregarEdital, montarSessao } from './engine.js';
import {
  renderTreinar,
  renderTrilha,
  renderProgresso,
  renderQuestao,
  renderResumo,
  renderErroFatal,
} from './ui.js';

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
  swAtivo: false,
  toastTimer: null,
};

/* ---------------- Tema & Toast ---------------- */

function aplicarTema(tema) {
  const root = document.documentElement;
  if (tema === 'claro' || tema === 'escuro') {
    root.setAttribute('data-theme', tema);
  } else {
    root.removeAttribute('data-theme');
  }
}

function toast(msg, ms = 2400) {
  if (!toastEl) return;
  clearTimeout(ctx.toastTimer);
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  ctx.toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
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

  const emSessao = !!ctx.sessao;
  document.body.classList.toggle('in-session', emSessao);

  if (emSessao) {
    if (ctx.sessao.finalizada) {
      viewEl.innerHTML = renderResumo(ctx.sessao, ctx.edital);
    } else {
      viewEl.innerHTML = renderQuestao(ctx.sessao);
    }
  } else {
    atualizarAbasUI();
    if (ctx.aba === 'trilha') {
      viewEl.innerHTML = renderTrilha({ edital: ctx.edital });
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
        quantidade: Number(getPref('quantidade')) || 10,
      });
    }
  }

  if (rolarTopo) window.scrollTo(0, 0);
}

/* ---------------- Sessão ---------------- */

function iniciarSessao(opts) {
  const quantidade = Number(getPref('quantidade')) || 10;
  const sessao = montarSessao(ctx.edital, { quantidade, ...opts });
  if (!sessao.itens.length) {
    toast(
      opts.tipo === 'erros'
        ? 'Nenhuma questão errada ou marcada para revisar.'
        : 'Nenhuma questão disponível neste filtro.'
    );
    return;
  }
  ctx.sessao = sessao;
  render({ rolarTopo: true });
}

function responderAtual(indiceAlt) {
  const s = ctx.sessao;
  if (!s || s.finalizada || s.respostas[s.idx]) return;
  const { q } = s.itens[s.idx];
  const acertou = indiceAlt === q.correta;
  registrarResposta(q.id, acertou);
  s.respostas[s.idx] = { qid: q.id, escolhida: indiceAlt, acertou };
  if (!acertou) s.paraRevisao.add(q.id);

  render();

  // Mostra o veredito + início da explicação confortavelmente acima do rodapé fixo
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

function avancarSessao({ pular = false } = {}) {
  const s = ctx.sessao;
  if (!s || s.finalizada) return;
  if (pular && !s.respostas[s.idx]) {
    const { q } = s.itens[s.idx];
    s.respostas[s.idx] = { qid: q.id, pulada: true };
  }
  if (s.idx + 1 < s.itens.length) {
    s.idx += 1;
  } else {
    s.finalizada = true;
  }
  render({ rolarTopo: true });
}

function sairDaSessao() {
  const s = ctx.sessao;
  if (!s) return;
  const respondidas = s.respostas.filter((r) => r && !r.pulada).length;
  if (!s.finalizada && respondidas > 0) {
    const ok = confirm('Sair da sessão agora? Suas respostas até aqui já foram salvas.');
    if (!ok) return;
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
  } else if (!resp || resp.acertou || resp.pulada) {
    s.paraRevisao.delete(q.id);
  }
  if (btn) {
    btn.setAttribute('aria-pressed', String(agora));
    btn.setAttribute('aria-label', agora ? 'Remover de Revisar' : 'Marcar como Favorita/Revisar');
  }
  toast(agora ? 'Marcada para revisar ★' : 'Removida de revisar');
}

/* ---------------- Editais ---------------- */

async function selecionarEdital(id) {
  const entrada =
    ctx.indice.editais.find((e) => e.id === id) ||
    ctx.indice.editais.find((e) => e.id === ctx.indice.padrao) ||
    ctx.indice.editais[0];
  if (!entrada) throw new Error('Nenhum edital configurado em editais/index.json.');
  ctx.edital = await carregarEdital(entrada);
  setEditalAtivo(ctx.edital.id);
}

/* ---------------- Delegação de eventos ---------------- */

viewEl.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const action = el.dataset.action;

  switch (action) {
    case 'expressa':
      iniciarSessao({ tipo: 'expressa' });
      break;
    case 'erros':
      iniciarSessao({ tipo: 'erros' });
      break;
    case 'viagem':
      iniciarSessao({ tipo: 'viagem' });
      break;
    case 'modulo':
      iniciarSessao({ tipo: 'modulo', moduloId: el.dataset.id });
      break;
    case 'qty': {
      const n = Number(el.dataset.n);
      if ([5, 10, 20].includes(n)) {
        setPref('quantidade', n);
        render();
      }
      break;
    }
    case 'responder':
      responderAtual(Number(el.dataset.i));
      break;
    case 'proxima':
      avancarSessao();
      break;
    case 'pular':
      avancarSessao({ pular: true });
      break;
    case 'fav':
      alternarFavorita(el);
      break;
    case 'sair':
      sairDaSessao();
      break;
    case 'nova-sessao': {
      const prev = ctx.sessao;
      iniciarSessao(
        prev ? { tipo: prev.tipo, moduloId: prev.moduloId || undefined } : { tipo: 'expressa' }
      );
      break;
    }
    case 'inicio':
      ctx.sessao = null;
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
      if (confirm('Apagar todo o seu histórico de respostas e revisões? Esta ação não pode ser desfeita.')) {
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

viewEl.addEventListener('change', async (ev) => {
  const el = ev.target.closest('[data-change]');
  if (!el) return;
  if (el.dataset.change === 'edital') {
    const novoId = el.value;
    try {
      await selecionarEdital(novoId);
      render();
      toast(`Edital ativo: ${ctx.edital.nomeCurto}`);
    } catch (e) {
      toast('Erro ao trocar de edital: ' + (e.message || e));
    }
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
  if (ctx.sessao) {
    // Se usuário apertar Voltar do navegador durante sessão, sai sem perder respostas salvas
    ctx.sessao = null;
  }
  ctx.aba = novaAba;
  render({ rolarTopo: true });
});

window.addEventListener('keydown', (ev) => {
  const s = ctx.sessao;
  if (!s || s.finalizada) return;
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
        if (!ctx.sessao && ctx.aba === 'progresso') render();
      }
      reg.addEventListener('updatefound', () => {
        const novo = reg.installing;
        if (!novo) return;
        novo.addEventListener('statechange', () => {
          if (novo.state === 'activated') {
            ctx.swAtivo = true;
            if (!ctx.sessao && ctx.aba === 'progresso') render();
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
