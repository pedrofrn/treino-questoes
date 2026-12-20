/**
 * ui.js — renderização das abas e telas (funções puras que retornam HTML).
 * A interação é tratada por delegação de eventos em app.js via atributos data-action.
 */

import { hojeISO, diasEntre, calcularStreak, getDia, historicoDias, isDominada, isVencida, getProgresso } from './storage.js';
import { statsModulo, statsEdital, previaExpressa, contarViagem } from './engine.js';

const LETRAS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

/* ---------------- Utilidades ---------------- */

export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function dataBR(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function classeTaxa(taxa, meta) {
  if (taxa == null) return '';
  if (taxa >= meta) return 'ok';
  if (taxa >= meta - 20) return 'mid';
  return 'low';
}

const ICON = {
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/></svg>',
  redo: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  bus: '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 21v-3M16 21v-3"/><circle cx="8" cy="14.5" r=".6"/><circle cx="16" cy="14.5" r=".6"/></svg>',
  chevron: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5 10 17 19 7"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  upload: '<svg viewBox="0 0 24 24"><path d="M12 20V9M7 14l5-5 5 5M5 4h14"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  arrow: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
};

function countdown(edital) {
  if (!edital.dataProva) return '';
  const d = diasEntre(hojeISO(), edital.dataProva);
  const val = d > 0 ? d : d === 0 ? 'Hoje' : '—';
  const lbl = d > 0 ? (d === 1 ? 'dia p/ prova' : 'dias p/ prova') : d === 0 ? 'é a prova!' : 'prova realizada';
  return `<div class="countdown" title="Prova em ${dataBR(edital.dataProva)}" aria-label="${d > 0 ? d + ' dias até a prova em ' + dataBR(edital.dataProva) : lbl}">
    <strong>${val}</strong><span>${lbl}</span>
  </div>`;
}

function avisosCarga(edital) {
  const falhas = edital.modulos.filter((m) => m.erro);
  if (!falhas.length) return '';
  return `<div class="warn-box">⚠️ ${falhas.length === 1 ? 'Um módulo não pôde ser carregado' : falhas.length + ' módulos não puderam ser carregados'}
    (${falhas.map((m) => esc(m.nomeCurto)).join(', ')}). Conecte-se à internet uma vez para baixar.</div>`;
}

/* ---------------- Aba Treinar ---------------- */

export function renderTreinar({ edital, quantidade }) {
  const st = statsEdital(edital);
  const prev = previaExpressa(edital, quantidade);
  const streak = calcularStreak();
  const hoje = getDia();
  const viagem = contarViagem(edital);

  const pills = [];
  if (prev.vencidas) pills.push(`<span>${prev.vencidas} revisão${prev.vencidas > 1 ? 'ões' : ''} vencida${prev.vencidas > 1 ? 's' : ''}</span>`);
  if (prev.erradas) pills.push(`<span>${prev.erradas} erro${prev.erradas > 1 ? 's' : ''} anterior${prev.erradas > 1 ? 'es' : ''}</span>`);
  if (prev.novasP1) pills.push(`<span>${prev.novasP1} nova${prev.novasP1 > 1 ? 's' : ''} prioridade 1</span>`);
  if (prev.outras) pills.push(`<span>${prev.outras} complementar${prev.outras > 1 ? 'es' : ''}</span>`);

  const hint = st.vencidas
    ? 'Começa pelas revisões vencidas, depois seus erros e então questões novas.'
    : st.respondidas === 0
      ? 'Monta a fila sozinha: revisões → erros → novas das matérias prioritárias.'
      : 'Sem revisões vencidas hoje. Bora avançar nas novas!';

  return `
  <header class="page-head">
    <div>
      <h1>Treinar</h1>
      <p class="sub">${esc(edital.nomeCurto)} · ${esc(edital.banca)}</p>
    </div>
    ${countdown(edital)}
  </header>

  ${avisosCarga(edital)}

  <div class="today" aria-label="Resumo de hoje">
    <span class="chip">Hoje: <b>${hoje.respondidas}</b> ${hoje.respondidas === 1 ? 'questão' : 'questões'}</span>
    <span class="chip">🔥 <b>${streak}</b> ${streak === 1 ? 'dia seguido' : 'dias seguidos'}</span>
    ${st.vencidas ? `<span class="chip">⏰ <b>${st.vencidas}</b> p/ revisar</span>` : ''}
  </div>

  <section class="card hero" aria-labelledby="hero-title">
    <p class="eyebrow">1 toque e pronto</p>
    <h2 id="hero-title">Sessão Expressa (${quantidade} questões)</h2>
    <p class="hint">${hint}</p>
    ${pills.length ? `<div class="queue-pills">${pills.join('')}</div>` : ''}
    <button class="btn btn-lg btn-block" data-action="expressa" ${prev.total ? '' : 'disabled'}>
      ${ICON.bolt} Começar agora
    </button>
  </section>

  <div class="qty" role="group" aria-label="Quantidade de questões por sessão">
    <span class="qty-label">Questões por sessão</span>
    <div class="seg">
      ${[5, 10, 20].map((n) => `<button data-action="qty" data-n="${n}" aria-pressed="${n === quantidade}">${n}</button>`).join('')}
    </div>
  </div>

  <h2 class="section-title">Atalhos rápidos</h2>
  <div class="shortcuts">
    <button class="shortcut" data-action="erros" ${st.erradas + st.favoritas ? '' : 'disabled'}>
      <span class="ico err">${ICON.redo}</span>
      <span class="txt"><strong>Revisar meus erros</strong><small>${st.erradas ? 'Questões que você errou' : 'Nenhum erro registrado ainda'}${st.favoritas ? ' + marcadas para revisar' : ''}</small></span>
      <span class="count">${st.erradas + st.favoritas}</span>
    </button>
    <button class="shortcut" data-action="viagem" ${viagem ? '' : 'disabled'}>
      <span class="ico info">${ICON.bus}</span>
      <span class="txt"><strong>Modo Viagem</strong><small>Só matérias de leitura rápida, ideais no celular</small></span>
      <span class="count">${viagem}</span>
    </button>
  </div>

  <p class="footer-note">${st.total} questões no banco · ${st.respondidas} já resolvidas</p>
  `;
}

/* ---------------- Aba Trilha ---------------- */

function cardModulo(m, meta) {
  const s = statsModulo(m);
  const cls = classeTaxa(s.taxa, meta);
  const cobertura = s.total ? Math.round((s.respondidas / s.total) * 100) : 0;
  const vazio = !s.total;
  return `
  <button class="module" data-action="modulo" data-id="${esc(m.id)}" ${vazio ? 'disabled' : ''}
    aria-label="Treinar ${esc(m.nome)}">
    <div class="module-top">
      <div>
        <div class="module-name">${esc(m.nome)}</div>
        <div class="module-meta">
          ${m.modo === 'celular' ? '<span class="badge cel">📱 Ideal no celular</span>' : '<span class="badge mesa">📓 Mesa/Caderno</span>'}
          <span class="badge ${m.prioridade === 1 ? 'p1' : ''}">Prioridade ${m.prioridade}</span>
          ${s.vencidas ? `<span class="badge err">${s.vencidas} p/ revisar</span>` : ''}
          ${m.erro ? '<span class="badge err">não carregado</span>' : ''}
        </div>
      </div>
      <span class="module-go" aria-hidden="true">${ICON.chevron}</span>
    </div>
    <div class="meter">
      <div class="meter-row">
        <span><b>${s.respondidas}</b>/${s.total} respondidas</span>
        <span class="rate ${cls}">${s.taxa == null ? 'sem dados' : `<b class="rate ${cls}">${s.taxa}%</b> de acerto`}</span>
      </div>
      <div class="bar" role="img" aria-label="Taxa de acerto ${s.taxa ?? 0}% — meta ${meta}%">
        <i class="${cls}" style="width:${s.taxa ?? 0}%"></i>
        <span class="goal" style="left:${meta}%"></span>
      </div>
      <div class="bar coverage" aria-hidden="true"><i style="width:${cobertura}%"></i></div>
    </div>
  </button>`;
}

export function renderTrilha({ edital }) {
  const meta = edital.notaCorte;
  const grupos = edital.grupos.length ? edital.grupos : ['Conhecimentos Gerais', 'Conhecimentos Específicos'];
  const blocos = grupos
    .map((g) => {
      const mods = edital.modulos.filter((m) => m.grupo === g).sort((a, b) => a.prioridade - b.prioridade || a.ordem - b.ordem);
      if (!mods.length) return '';
      const total = mods.reduce((a, m) => a + m.questoes.length, 0);
      return `
      <div class="group-head"><h2 class="section-title">${esc(g)}</h2><small>${mods.length} módulos · ${total} questões</small></div>
      ${mods.map((m) => cardModulo(m, meta)).join('')}`;
    })
    .join('');

  return `
  <header class="page-head">
    <div>
      <h1>Trilha do Edital</h1>
      <p class="sub">${esc(edital.nome)}</p>
    </div>
  </header>
  ${avisosCarga(edital)}
  <p class="legend"><span><i></i>meta de ${meta}% de acerto</span><span>barra fina = cobertura do módulo</span></p>
  ${blocos || '<div class="empty"><strong>Nenhum módulo neste edital</strong>Verifique o arquivo do edital.</div>'}
  `;
}

/* ---------------- Aba Progresso ---------------- */

export function renderProgresso({ edital, indice, tema, swAtivo }) {
  const st = statsEdital(edital);
  const streak = calcularStreak();
  const hoje = hojeISO();

  let pendentes = 0, dominadas = 0, aprendendo = 0;
  for (const m of edital.modulos) {
    for (const q of m.questoes) {
      const p = getProgresso(q.id);
      if (!p || !p.tentativas) continue;
      if (isVencida(p, hoje)) pendentes++;
      else if (isDominada(p)) dominadas++;
      else aprendendo++;
    }
  }
  const novas = st.total - st.respondidas;
  const pct = (n) => (st.total ? (n / st.total) * 100 : 0);
  const hist = historicoDias(14);
  const max = Math.max(1, ...hist.map((d) => d.respondidas));
  const cls = classeTaxa(st.taxa, edital.notaCorte);

  return `
  <header class="page-head">
    <div>
      <h1>Progresso</h1>
      <p class="sub">${esc(edital.nomeCurto)}</p>
    </div>
  </header>

  <div class="metrics">
    <div class="metric"><div class="val">${st.respondidas}<small style="font-size:14px;color:var(--muted);font-weight:600"> /${st.total}</small></div><div class="lbl">questões resolvidas<br>${st.tentativas} respostas no total</div></div>
    <div class="metric"><div class="val ${cls === 'ok' ? 'ok' : cls === 'low' ? 'low' : ''}">${st.taxa == null ? '—' : st.taxa + '%'}</div><div class="lbl">taxa média de acerto<br>meta: ${edital.notaCorte}%</div></div>
    <div class="metric"><div class="val">🔥 ${streak}</div><div class="lbl">${streak === 1 ? 'dia seguido' : 'dias seguidos'} de estudo</div></div>
    <div class="metric"><div class="val">${dominadas}<small style="font-size:14px;color:var(--muted);font-weight:600"> vs ${pendentes}</small></div><div class="lbl">dominadas vs pendentes de revisão</div></div>
  </div>

  <section class="card" style="margin-top:16px">
    <h2 class="section-title" style="margin:0 0 4px">Situação do banco</h2>
    <div class="split" role="img" aria-label="${dominadas} dominadas, ${pendentes} pendentes, ${aprendendo} em aprendizado, ${novas} novas">
      <i class="dom" style="width:${pct(dominadas)}%"></i>
      <i class="pend" style="width:${pct(pendentes)}%"></i>
      <i class="rest" style="width:${pct(aprendendo)}%"></i>
    </div>
    <div class="split-legend">
      <span class="dom">${dominadas} dominadas</span>
      <span class="pend">${pendentes} p/ revisar</span>
      <span class="rest">${aprendendo} em aprendizado</span>
      <span>${novas} novas</span>
    </div>
    <p class="note" style="margin-top:8px">Dominada = acertou 3+ vezes seguidas (próxima revisão em 7 dias ou mais).</p>
  </section>

  <section class="card">
    <h2 class="section-title" style="margin:0">Últimos 14 dias</h2>
    <div class="activity" role="img" aria-label="Questões respondidas por dia nos últimos 14 dias">
      ${hist
        .map((d) => {
          const h = Math.round((d.respondidas / max) * 56);
          return `<div title="${dataBR(d.iso)}: ${d.respondidas} questões"><i class="${d.respondidas ? '' : 'zero'}" style="height:${Math.max(h, 3)}px"></i><small>${d.iso.slice(8)}</small></div>`;
        })
        .join('')}
    </div>
  </section>

  <h2 class="section-title">Edital ativo</h2>
  <section class="card stack">
    <div class="field">
      <label for="edital-select">Concurso</label>
      <select id="edital-select" class="select" data-change="edital">
        ${indice.editais.map((e) => `<option value="${esc(e.id)}" ${e.id === edital.id ? 'selected' : ''}>${esc(e.nome)}</option>`).join('')}
      </select>
    </div>
    <p class="note">Banca ${esc(edital.banca)} · prova em ${dataBR(edital.dataProva)} · meta ${edital.notaCorte}%. Novos editais aparecem aqui ao serem adicionados em <code>editais/index.json</code>.</p>
  </section>

  <h2 class="section-title">Aparência</h2>
  <section class="card">
    <div class="qty" style="margin:0">
      <span class="qty-label">Tema</span>
      <div class="seg" role="group" aria-label="Tema">
        ${[['auto', 'Auto'], ['claro', 'Claro'], ['escuro', 'Escuro']]
          .map(([v, l]) => `<button data-action="tema" data-v="${v}" aria-pressed="${tema === v}">${l}</button>`)
          .join('')}
      </div>
    </div>
  </section>

  <h2 class="section-title">Seus dados</h2>
  <section class="card stack">
    <div class="row-2">
      <button class="btn" data-action="exportar">${ICON.download} Exportar</button>
      <button class="btn" data-action="importar">${ICON.upload} Importar</button>
    </div>
    <p class="note">O progresso fica salvo só neste aparelho. Exporte um backup (.json) de vez em quando e importe em outro celular para continuar de onde parou.</p>
    <button class="btn btn-danger btn-block" data-action="resetar">${ICON.trash} Resetar progresso</button>
  </section>

  <p class="footer-note">${swAtivo ? '✓ Pronto para uso offline' : 'Modo offline será ativado após o primeiro carregamento'}</p>
  `;
}

/* ---------------- Sessão: questão ---------------- */

export function renderQuestao(sessao) {
  const total = sessao.itens.length;
  const { q, m } = sessao.itens[sessao.idx];
  const resp = sessao.respostas[sessao.idx];
  const respondida = !!(resp && !resp.pulada);
  const fav = !!(getProgresso(q.id) || {}).favorita;
  const pctBar = ((sessao.idx + (respondida ? 1 : 0)) / total) * 100;
  const ultima = sessao.idx === total - 1;

  const alts = q.alternativas
    .map((texto, i) => {
      let cls = '';
      let mark = '';
      if (respondida) {
        if (i === q.correta) { cls = 'correct'; mark = '<span class="mark" aria-label="correta">✓</span>'; }
        else if (i === resp.escolhida) { cls = 'wrong'; mark = '<span class="mark" aria-label="sua resposta">✗</span>'; }
        else cls = 'dim';
      }
      return `<li><button class="alt ${cls}" data-action="responder" data-i="${i}" ${respondida ? 'disabled' : ''}
        aria-label="Alternativa ${LETRAS[i]}: ${esc(texto)}">
        <span class="letter" aria-hidden="true">${LETRAS[i]}</span>
        <span class="alt-text">${esc(texto)}</span>${mark}
      </button></li>`;
    })
    .join('');

  let feedback = '';
  if (respondida) {
    const ex = q.explicacao;
    feedback = `
    <div class="verdict ${resp.acertou ? 'ok' : 'err'}" id="verdict" role="status">
      ${resp.acertou ? ICON.check : ICON.x}
      <span>${resp.acertou ? 'Acertou!' : `Errou · gabarito: ${LETRAS[q.correta]}`}</span>
    </div>
    <section class="explain" aria-label="Explicação">
      ${ex.base ? `<div class="xblock base"><h3>📘 Base da resposta</h3><p>${esc(ex.base)}</p></div>` : ''}
      ${ex.pegadinha ? `<div class="xblock trap"><h3>⚠️ Pegadinha da banca</h3><p>${esc(ex.pegadinha)}</p></div>` : ''}
      ${ex.resumo ? `<div class="xblock rule"><h3>💡 Regra de bolso</h3><p>${esc(ex.resumo)}</p></div>` : ''}
    </section>`;
  }

  return `
  <header class="qhead">
    <div class="qhead-row">
      <span class="qcount" aria-label="Questão ${sessao.idx + 1} de ${total}">${sessao.idx + 1}/${total}</span>
      <span class="qdisc">${esc(m.nomeCurto)}</span>
      <button class="icon-btn" data-action="sair" aria-label="Sair da sessão">${ICON.close}</button>
    </div>
    <div class="qprogress" aria-hidden="true"><i style="width:${pctBar}%"></i></div>
  </header>

  <article class="qbody">
    <div class="qtopic">${q.banca ? `<span class="badge">${esc(q.banca)}</span>` : ''}<span>${esc(q.topico)}</span></div>
    <p class="qtext">${esc(q.enunciado)}</p>
    <ol class="alts" aria-label="Alternativas">${alts}</ol>
    ${feedback}
  </article>

  <footer class="qfoot">
    <div class="qfoot-inner">
      <button class="btn fav" data-action="fav" aria-pressed="${fav}" aria-label="${fav ? 'Remover de Revisar' : 'Marcar como Favorita/Revisar'}">
        ${ICON.star}<span class="fav-lbl">Revisar</span>
      </button>
      ${respondida
        ? `<button class="btn btn-primary btn-lg next" data-action="proxima">${ultima ? 'Ver resultado' : 'Próxima'} ${ICON.arrow}</button>`
        : `<button class="btn btn-lg next" data-action="pular">Pular ${ICON.arrow}</button>`}
    </div>
  </footer>`;
}

/* ---------------- Sessão: resumo ---------------- */

export function renderResumo(sessao, edital) {
  const respondidas = sessao.respostas.filter((r) => r && !r.pulada);
  const acertos = respondidas.filter((r) => r.acertou).length;
  const pct = respondidas.length ? Math.round((acertos / respondidas.length) * 100) : 0;
  const puladas = sessao.respostas.filter((r) => r && r.pulada).length;
  const revisao = sessao.paraRevisao.size;
  const meta = edital.notaCorte;
  const cor = !respondidas.length ? 'var(--muted)' : pct >= meta ? 'var(--ok-border)' : pct >= meta - 20 ? '#eab308' : 'var(--err-border)';
  const titulo = !respondidas.length
    ? 'Sessão encerrada'
    : pct >= 90 ? 'Excelente! 🎯' : pct >= meta ? 'Acima da meta! 👏' : pct >= meta - 20 ? 'Quase lá! 💪' : 'Bora revisar! 📚';

  const dots = sessao.itens
    .map((_, i) => {
      const r = sessao.respostas[i];
      return `<i class="${r && !r.pulada ? (r.acertou ? 'ok' : 'err') : ''}"></i>`;
    })
    .join('');

  return `
  <section class="summary view-summary">
    <div class="ring" style="--p:${pct};--c:${cor}" role="img" aria-label="${pct}% de acerto">
      <div><strong>${respondidas.length ? pct + '%' : '—'}</strong><span>de acerto</span></div>
    </div>
    <h1>${titulo}</h1>
    <p class="sub">${esc(sessao.titulo)} · meta ${meta}%</p>
    <div class="dots" aria-hidden="true">${dots}</div>

    <div class="metrics">
      <div class="metric"><div class="val">${acertos}/${respondidas.length}</div><div class="lbl">acertos${puladas ? ` · ${puladas} pulada${puladas > 1 ? 's' : ''}` : ''}</div></div>
      <div class="metric"><div class="val">${revisao}</div><div class="lbl">${revisao === 1 ? 'entrou' : 'entraram'} para revisão</div></div>
    </div>

    <div class="actions">
      <button class="btn btn-primary btn-lg btn-block" data-action="nova-sessao">${ICON.bolt} Nova sessão</button>
      ${revisao ? `<button class="btn btn-block" data-action="erros">${ICON.redo} Revisar meus erros</button>` : ''}
      <button class="btn btn-ghost btn-block" data-action="inicio">Voltar ao início</button>
    </div>
  </section>`;
}

/* ---------------- Erros ---------------- */

export function renderErroFatal(msg) {
  return `
  <div class="empty" style="padding-top:64px">
    <strong>Não foi possível carregar os dados</strong>
    <p>${esc(msg)}</p>
    <p class="note" style="margin-top:12px">Se for o primeiro acesso, conecte-se à internet. Se estiver abrindo o arquivo direto do computador (file://), use um servidor local ou o GitHub Pages.</p>
    <button class="btn btn-primary" style="margin-top:20px" data-action="recarregar">Tentar novamente</button>
  </div>`;
}
