/**
 * ui.js — renderização das abas, questões (reais FCC + texto de apoio + lei seca),
 * simulados longos (10–100q com retomada e regressivo), flashcards e discursiva FCC.
 */

import {
  hojeISO,
  diasEntre,
  calcularStreak,
  getDia,
  historicoDias,
  isDominada,
  isVencida,
  getProgresso,
  getNota,
  getSimulados,
  lerSimuladoAtivo,
  getRascunhoDiscursiva,
} from './storage.js';
import {
  statsModulo,
  statsTopicos,
  statsEdital,
  previaExpressa,
  contarViagem,
  contarFlashcardsRevisao,
  contarOrigens,
  calcularLimiteSimuladoMs,
} from './engine.js';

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
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}

export function formatarTempo(ms) {
  const seg = Math.max(0, Math.floor((ms || 0) / 1000));
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = seg % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function classeTaxa(taxa, meta, notaMinima = null) {
  if (taxa == null) return '';
  const piso = notaMinima != null && notaMinima < meta ? notaMinima : Math.max(0, meta - 20);
  if (taxa >= meta) return 'ok';
  if (taxa >= piso) return 'mid';
  return 'low';
}

function badgeOrigem(q) {
  if (q.origem === 'real') {
    const info = [q.orgao, q.ano].filter(Boolean).join(' ');
    return `<span class="badge real">Prova real${info ? ' · ' + esc(info) : ''}</span>`;
  }
  if (q.origem === 'lei-seca') {
    return `<span class="badge leiseca">Lei Seca</span>`;
  }
  return q.banca ? `<span class="badge">${esc(q.banca)} · Inédita</span>` : '';
}

const ICON = {
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/></svg>',
  redo: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  bus: '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16M8 21v-3M16 21v-3"/><circle cx="8" cy="14.5" r=".6"/><circle cx="16" cy="14.5" r=".6"/></svg>',
  cards: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="14" height="14" rx="2.5"/><path d="M8 3h10a2 2 0 0 1 2 2v10"/></svg>',
  timer: '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/></svg>',
  pen: '<svg viewBox="0 0 24 24"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  chevron: '<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5 10 17 19 7"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  upload: '<svg viewBox="0 0 24 24"><path d="M12 20V9M7 14l5-5 5 5M5 4h14"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  arrow: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  spark: '<svg viewBox="0 0 24 24"><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/></svg>',
  strike: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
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
  return `<div class="warn-box">${falhas.length === 1 ? 'Um módulo não pôde ser carregado' : falhas.length + ' módulos não puderam ser carregados'}
    (${falhas.map((m) => esc(m.nomeCurto)).join(', ')}). Conecte-se à internet uma vez para baixar.</div>`;
}

/* ---------------- Aba Treinar ---------------- */

export function renderTreinar({ edital, indice, quantidade, simuladoQtd = 25, filtroOrigem = 'todas' }) {
  const st = statsEdital(edital);
  const orig = contarOrigens(edital);
  const filtroEfetivo = orig.reais > 0 ? filtroOrigem : 'todas';
  const prev = previaExpressa(edital, quantidade, filtroEfetivo);
  const streak = calcularStreak();
  const hoje = getDia();
  const viagem = contarViagem(edital, filtroEfetivo);
  const cardsRev = contarFlashcardsRevisao(edital);
  const simSalvo = lerSimuladoAtivo(edital.id);

  const editais = (indice && indice.editais) || [];
  const seletorEdital = editais.length > 1
    ? `<div class="edital-pills" role="group" aria-label="Alternar concurso">
        ${editais
          .map((e) => `<button class="edital-pill" data-action="trocar-edital" data-id="${esc(e.id)}" aria-pressed="${e.id === edital.id}">${esc(e.nomeCurto || e.nome)}</button>`)
          .join('')}
      </div>`
    : '';

  const barraOrigem = orig.reais > 0
    ? `<div class="origin-bar" role="group" aria-label="Filtrar origem das questões">
        <button class="origin-pill" data-action="filtro-origem" data-v="todas" aria-pressed="${filtroEfetivo === 'todas'}">Todas (${orig.total})</button>
        <button class="origin-pill" data-action="filtro-origem" data-v="real" aria-pressed="${filtroEfetivo === 'real'}">Reais ${esc(edital.banca || 'FCC')} (${orig.reais})</button>
        <button class="origin-pill" data-action="filtro-origem" data-v="inedita" aria-pressed="${filtroEfetivo === 'inedita'}">Lei Seca / Inéd. (${orig.ineditas})</button>
      </div>`
    : '';

  const bannerRetomar = simSalvo
    ? `<div class="resume-banner">
        <div>
          <strong>Simulado pausado (${simSalvo.marcacoes.filter((x) => x !== undefined).length}/${simSalvo.ids.length} marcadas)</strong>
          <small>${esc(simSalvo.titulo)} · salvo automaticamente</small>
        </div>
        <div class="resume-actions">
          <button class="btn btn-primary btn-sm" data-action="retomar-simulado">▶ Retomar</button>
          <button class="btn btn-sm" data-action="descartar-simulado" aria-label="Descartar simulado">✕</button>
        </div>
      </div>`
    : '';

  const pills = [];
  if (prev.vencidas) pills.push(`<span>${prev.vencidas} ${prev.vencidas > 1 ? 'revisões vencidas' : 'revisão vencida'}</span>`);
  if (prev.erradas) pills.push(`<span>${prev.erradas} erro${prev.erradas > 1 ? 's' : ''} anterior${prev.erradas > 1 ? 'es' : ''}</span>`);
  if (prev.novasP1) pills.push(`<span>${prev.novasP1} nova${prev.novasP1 > 1 ? 's' : ''} prioridade 1</span>`);
  if (prev.outras) pills.push(`<span>${prev.outras} complementar${prev.outras > 1 ? 'es' : ''}</span>`);

  const hint = st.vencidas
    ? 'Começa pelas revisões vencidas, depois seus erros e então questões novas.'
    : st.respondidas === 0
      ? 'Monta a fila sozinha: revisões → erros → novas das matérias prioritárias.'
      : 'Sem revisões vencidas hoje. Bora avançar nas novas!';

  const dispSim = filtroEfetivo === 'real' ? orig.reais : filtroEfetivo === 'inedita' ? orig.ineditas : orig.total;
  const qtdSimEfetiva = Math.min(simuladoQtd, dispSim);
  const minSim = Math.round(calcularLimiteSimuladoMs(edital, qtdSimEfetiva) / 60000);
  const tempoSimTxt = minSim >= 60 ? `${Math.floor(minSim / 60)}h${minSim % 60 ? String(minSim % 60).padStart(2, '0') : ''}` : `${minSim} min`;
  const pctG = Math.round(((edital.simulado && edital.simulado.proporcaoGerais) || 0.4) * 100);
  const pctE = 100 - pctG;
  const margem = edital.simulado && edital.simulado.margemCartaoMin;
  const margemTxt = margem && qtdSimEfetiva >= 100 ? ` (${margem} min livres p/ cartão-resposta)` : '';
  const minDisc = edital.notaMinima ?? edital.notaCorte;
  const discSub = edital.notaMinima != null && edital.notaMinima < edital.notaCorte
    ? `Temas FCC + correção IA na régua oficial (mín. ${minDisc} · meta ${edital.notaCorte}/100)`
    : `Temas FCC + correção IA na régua de corte ${minDisc}/100`;

  return `
  <header class="page-head">
    <div>
      <h1>Treinar</h1>
      <p class="sub">${esc(edital.nomeCurto)} · ${esc(edital.banca)}</p>
    </div>
    ${countdown(edital)}
  </header>

  ${avisosCarga(edital)}
  ${seletorEdital}
  ${bannerRetomar}

  <div class="today" aria-label="Resumo de hoje">
    <span class="chip">Hoje: <b>${hoje.respondidas}</b> ${hoje.respondidas === 1 ? 'questão' : 'questões'}</span>
    <span class="chip"><b>${streak}</b> ${streak === 1 ? 'dia seguido' : 'dias seguidos'}</span>
    ${st.vencidas ? `<span class="chip"><b>${st.vencidas}</b> p/ revisar</span>` : ''}
  </div>

  ${barraOrigem}

  <section class="card hero" aria-labelledby="hero-title">
    <p class="eyebrow">1 toque e pronto${filtroEfetivo === 'real' ? ' · Só provas reais' : filtroEfetivo === 'inedita' ? ' · Lei Seca / Inéditas' : ''}</p>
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

  <h2 class="section-title">Simulado no ritmo da prova</h2>
  <section class="card sim-card">
    <div class="sim-card-top">
      <div>
        <strong>Modo Simulado (${qtdSimEfetiva}q · ${tempoSimTxt})</strong>
        <p class="note">${pctG}% Gerais + ${pctE}% Específicas${margemTxt}, cronômetro regressivo, gabarito só no final e auto-save.</p>
      </div>
    </div>
    <div class="sim-sizes" role="group" aria-label="Tamanho do simulado">
      ${[10, 25, 50, 100]
        .map((n) => `<button data-action="sim-qty" data-n="${n}" aria-pressed="${n === simuladoQtd}">${n}q</button>`)
        .join('')}
    </div>
    <button class="btn btn-primary btn-block" data-action="simulado" ${dispSim ? '' : 'disabled'}>
      ${ICON.timer} Iniciar Simulado (${qtdSimEfetiva} questões)
    </button>
  </section>

  <h2 class="section-title">Outros modos de estudo</h2>
  <div class="shortcuts">
    <button class="shortcut" data-action="erros" ${st.paraRevisar ? '' : 'disabled'}>
      <span class="ico err">${ICON.redo}</span>
      <span class="txt"><strong>Revisar meus erros</strong><small>${st.erradas ? 'Questões erradas e chutes' : 'Nenhum erro registrado ainda'}${st.favoritas ? ' + marcadas' : ''}</small></span>
      <span class="count">${st.paraRevisar}</span>
    </button>
    <button class="shortcut" data-action="viagem" ${viagem ? '' : 'disabled'}>
      <span class="ico info">${ICON.bus}</span>
      <span class="txt"><strong>Modo Viagem</strong><small>Só matérias de leitura rápida, ideais no celular</small></span>
      <span class="count">${viagem}</span>
    </button>
    <button class="shortcut" data-action="flashcards" ${st.total ? '' : 'disabled'}>
      <span class="ico warn">${ICON.cards}</span>
      <span class="txt"><strong>Caderno Relâmpago</strong><small>${cardsRev ? 'Flashcards das regras de bolso que você errou ou marcou' : 'Flashcards rápidos com as regras de bolso do edital'}</small></span>
      <span class="count">${cardsRev || Math.min(15, st.total)}</span>
    </button>
    ${edital.discursivas && edital.discursivas.length ? `
    <button class="shortcut" data-action="discursiva">
      <span class="ico">${ICON.pen}</span>
      <span class="txt"><strong>Treino de Discursiva (Redação FCC)</strong><small>${discSub}</small></span>
      <span class="count">${edital.discursivas.length}</span>
    </button>` : ''}
  </div>

  <p class="footer-note">${st.total} questões no banco${orig.reais ? ` (${orig.reais} reais ${esc(edital.banca || 'FCC')})` : ''} · ${st.respondidas} resolvidas${st.ritmoSeg ? ` · ~${st.ritmoSeg}s/q` : ''}</p>
  `;
}

/* ---------------- Aba Trilha ---------------- */

function drawerTopicos(m, meta, notaMinima = null) {
  const tops = statsTopicos(m);
  const linhas = tops
    .map((t) => {
      const cls = classeTaxa(t.taxa, meta, notaMinima);
      return `
      <div class="topic-item">
        <div class="topic-info">
          <span class="topic-name">${esc(t.topico)}${t.reais ? ` <small class="topic-real">(${t.reais} ${t.reais > 1 ? 'reais' : 'real'})</small>` : ''}</span>
          <span class="topic-stat">${t.respondidas}/${t.total} · <b class="rate ${cls}">${t.taxa == null ? 'sem dados' : t.taxa + '%'}</b></span>
        </div>
        <div class="topic-actions">
          <button class="btn-mini" data-action="treinar-topico" data-id="${esc(m.id)}" data-topico="${esc(t.topico)}">Treinar</button>
          <button class="btn-mini ai" data-action="prompt-topico" data-id="${esc(m.id)}" data-topico="${esc(t.topico)}" title="Copiar prompt para gerar 10 questões em JSON deste tópico">+10 JSON</button>
        </div>
      </div>`;
    })
    .join('');

  return `
  <div class="topic-drawer">
    ${linhas}
    <button class="btn-mini ai full" data-action="prompt-modulo" data-id="${esc(m.id)}">Copiar prompt para criar +10 questões em JSON (${esc(m.nomeCurto)})</button>
  </div>`;
}

function cardModulo(m, meta, aberto, notaMinima = null) {
  const s = statsModulo(m);
  const cls = classeTaxa(s.taxa, meta, notaMinima);
  const cobertura = s.total ? Math.round((s.respondidas / s.total) * 100) : 0;
  const vazio = !s.total;
  const qtdTopicos = statsTopicos(m).length;

  return `
  <div class="module-wrap">
    <button class="module" data-action="modulo" data-id="${esc(m.id)}" ${vazio ? 'disabled' : ''}
      aria-label="Treinar ${esc(m.nome)}">
      <div class="module-top">
        <div>
          <div class="module-name">${esc(m.nome)}</div>
          <div class="module-meta">
            ${m.modo === 'celular' ? '<span class="badge cel">Celular</span>' : '<span class="badge mesa">Mesa</span>'}
            <span class="badge ${m.prioridade === 1 ? 'p1' : ''}">P${m.prioridade}</span>
            ${s.reais ? `<span class="badge real">${s.reais} reais</span>` : ''}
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
    </button>
    ${!vazio ? `
      <button class="module-subbtn" data-action="toggle-modulo" data-id="${esc(m.id)}" aria-expanded="${aberto}">
        <span>Raio-X por tópico (${qtdTopicos}) e gerar lote IA</span>
        <span>${aberto ? '▴' : '▾'}</span>
      </button>
      ${aberto ? drawerTopicos(m, meta, notaMinima) : ''}
    ` : ''}
  </div>`;
}

export function renderTrilha({ edital, modulosAbertos = new Set() }) {
  const meta = edital.notaCorte;
  const notaMinima = edital.notaMinima;
  const grupos = edital.grupos.length ? edital.grupos : ['Conhecimentos Gerais', 'Conhecimentos Específicos'];
  const blocos = grupos
    .map((g) => {
      const mods = edital.modulos.filter((m) => m.grupo === g).sort((a, b) => a.prioridade - b.prioridade || a.ordem - b.ordem);
      if (!mods.length) return '';
      const total = mods.reduce((a, m) => a + m.questoes.length, 0);
      return `
      <div class="group-head"><h2 class="section-title">${esc(g)}</h2><small>${mods.length} módulos · ${total} questões</small></div>
      ${mods.map((m) => cardModulo(m, meta, modulosAbertos.has(m.id), notaMinima)).join('')}`;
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
  <p class="legend"><span><i></i>meta de ${meta}% de acerto${notaMinima != null && notaMinima < meta ? ` (mín. edital ${notaMinima}%)` : ''}</span><span>barra fina = cobertura</span></p>
  ${blocos || '<div class="empty"><strong>Nenhum módulo neste edital</strong>Verifique o arquivo do edital.</div>'}
  `;
}

/* ---------------- Aba Progresso ---------------- */

export function renderProgresso({ edital, indice, tema, swAtivo }) {
  const st = statsEdital(edital);
  const streak = calcularStreak();
  const hoje = hojeISO();
  const simulados = getSimulados(edital.id);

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
  const cls = classeTaxa(st.taxa, edital.notaCorte, edital.notaMinima);
  const temPiso = edital.notaMinima != null && edital.notaMinima < edital.notaCorte;

  const blocoSimulados = simulados.length
    ? `<section class="card">
        <h2 class="section-title" style="margin:0 0 10px">Últimos simulados</h2>
        <div class="sim-list">
          ${simulados
            .slice(-5)
            .reverse()
            .map((sim) => {
              const sCls = classeTaxa(sim.taxa, edital.notaCorte, edital.notaMinima);
              const ritmo = sim.total ? Math.max(1, Math.round((sim.tempoTotalMs || 0) / sim.total / 1000)) : 0;
              return `<div class="sim-row">
                <span><b>${dataBR(sim.data)}</b> · ${sim.acertos}/${sim.total} · ${ritmo}s/q</span>
                <b class="rate ${sCls}">${sim.taxa}%</b>
              </div>`;
            })
            .join('')}
        </div>
      </section>`
    : '';

  return `
  <header class="page-head">
    <div>
      <h1>Progresso</h1>
      <p class="sub">${esc(edital.nomeCurto)}</p>
    </div>
  </header>

  <div class="metrics">
    <div class="metric"><div class="val">${st.respondidas}<small style="font-size:14px;color:var(--muted);font-weight:600"> /${st.total}</small></div><div class="lbl">questões resolvidas<br>${st.tentativas} respostas${st.ritmoSeg ? ` · ~${st.ritmoSeg}s/q` : ''}</div></div>
    <div class="metric"><div class="val ${cls === 'ok' ? 'ok' : cls === 'low' ? 'low' : ''}">${st.taxa == null ? '—' : st.taxa + '%'}</div><div class="lbl">taxa média de acerto<br>meta: ${edital.notaCorte}%${temPiso ? ` (mín. ${edital.notaMinima}%)` : ''}</div></div>
    <div class="metric"><div class="val">${streak}</div><div class="lbl">${streak === 1 ? 'dia seguido' : 'dias seguidos'} de estudo</div></div>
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
    <p class="note" style="margin-top:8px">${st.reais ? `${st.reais} questões reais de provas anteriores + ${st.total - st.reais} inéditas/lei seca. ` : ''}Dominada = acertou 3+ vezes seguidas.</p>
  </section>

  ${blocoSimulados}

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

  <h2 class="section-title">Mentoria & Review com IA</h2>
  <section class="card stack ai-card">
    <p class="note" style="color:var(--text)">Gera um relatório completo em Markdown com seu desempenho por tópico, erros recorrentes, simulados e <b>suas ${st.notas} anotações pessoais</b> — pronto para colar ou anexar no ChatGPT, Gemini ou Claude.</p>
    <div class="row-2">
      <button class="btn btn-primary" data-action="copiar-review">${ICON.copy} Copiar Review</button>
      <button class="btn" data-action="baixar-review">${ICON.download} Baixar (.md)</button>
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
    <p class="note">Banca ${esc(edital.banca)} · ${edital.dataProva ? `prova em ${dataBR(edital.dataProva)}` : 'data da prova a definir'} · meta ${edital.notaCorte}%${temPiso ? ` (mín. edital ${edital.notaMinima}%)` : ''}.</p>
  </section>

  <h2 class="section-title">Aparência</h2>
  <section class="card">
    <div class="qty" style="margin:0">
      <span class="qty-label">Tema</span>
      <div class="seg" role="group" aria-label="Tema">
        ${[['auto', 'Papel'], ['claro', 'Branco'], ['escuro', 'Escuro']]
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
    <p class="note">Inclui progresso, revisões espaçadas, simulados, notas pessoais e rascunhos de discursiva.</p>
    <button class="btn btn-danger btn-block" data-action="resetar">${ICON.trash} Resetar progresso</button>
  </section>

  <p class="footer-note">${swAtivo ? '✓ Pronto para uso offline' : 'Modo offline será ativado após o primeiro carregamento'}</p>
  `;
}

/* ---------------- Blocos reutilizáveis de explicação, IA e nota ---------------- */

function renderBlocoIA({ qIdx, aberto = true, acertou = false }) {
  const botoes = `
    <div class="ai-actions">
      <button class="btn btn-sm" data-action="prompt-reforco" data-qidx="${qIdx}">${ICON.copy} Copiar prompt (+3 exerc.)</button>
      <button class="btn btn-sm" data-action="abrir-chatgpt" data-qidx="${qIdx}">${ICON.spark} Abrir ChatGPT</button>
    </div>
    <button class="btn btn-sm btn-block ai-json-btn" data-action="prompt-json" data-qidx="${qIdx}">Copiar prompt JSON (+3 questões pro app)</button>`;

  if (aberto) {
    return `
    <section class="ai-box" aria-label="Aprofundar com IA">
      <div class="ai-head">
        <h3>Consolidar com IA</h3>
        <span>leva enunciado + sua resposta</span>
      </div>
      ${botoes}
    </section>`;
  }

  return `
  <details class="collapse ai-collapse">
    <summary>${acertou ? 'Aprofundar ou gerar +3 questões com IA' : 'Consolidar com IA'}</summary>
    <div class="collapse-body">${botoes}</div>
  </details>`;
}

function renderBlocoNota(qid) {
  const nota = getNota(qid);
  return `
  <details class="collapse note-collapse" ${nota ? 'open' : ''}>
    <summary>
      <span>Nota pessoal / mnemônico</span>
      <span class="note-status" id="note-status">${nota ? 'salva ✓' : 'opcional'}</span>
    </summary>
    <div class="collapse-body">
      <textarea class="note-input" data-input="nota" data-qid="${esc(qid)}" rows="2"
        placeholder="Anote seu macete, resumo ou dúvida (entra no Review para IA)...">${esc(nota)}</textarea>
    </div>
  </details>`;
}

/* ---------------- Sessão: questão (Normal e Simulado) ---------------- */

export function renderQuestao(sessao) {
  const total = sessao.itens.length;
  const { q, m } = sessao.itens[sessao.idx];
  const sim = sessao.modoSimulado;
  const resp = sessao.respostas[sessao.idx];
  const respondida = !sim && !!(resp && !resp.pulada);
  const marcadaSim = sim ? sessao.marcacoes[sessao.idx] : undefined;
  const riscadas = sessao.riscadas.get(sessao.idx) || new Set();
  const fav = !!(getProgresso(q.id) || {}).favorita;
  const pctBar = sim
    ? (sessao.marcacoes.filter((x) => x !== undefined).length / total) * 100
    : ((sessao.idx + (respondida ? 1 : 0)) / total) * 100;
  const ultima = sessao.idx === total - 1;

  let timerTxt;
  let timerWarn = false;
  if (sim && sessao.limiteMs > 0) {
    const decorrido = (sessao.tempoDecorridoBaseMs || 0) + (Date.now() - sessao.inicio);
    const restante = Math.max(0, sessao.limiteMs - decorrido);
    const limWarn = Math.min(10 * 60 * 1000, Math.round(sessao.limiteMs * 0.2));
    timerTxt = formatarTempo(restante);
    timerWarn = restante <= limWarn;
  } else {
    timerTxt = formatarTempo(Date.now() - sessao.questaoInicio);
  }

  const blocoTextoApoio = q.textoApoio
    ? `<details class="collapse texto-apoio" open>
        <summary>Texto de apoio (toque para recolher)</summary>
        <div class="collapse-body"><p class="texto-apoio-body">${esc(q.textoApoio)}</p></div>
      </details>`
    : '';

  const alts = q.alternativas
    .map((texto, i) => {
      let cls = '';
      let mark = '';
      const elim = riscadas.has(i);
      if (respondida) {
        if (i === q.correta) { cls = 'correct'; mark = '<span class="mark" aria-label="correta">✓</span>'; }
        else if (i === resp.escolhida) { cls = 'wrong'; mark = '<span class="mark" aria-label="sua resposta">✗</span>'; }
        else cls = 'dim';
      } else {
        if (sim && marcadaSim === i) cls = 'selected';
        if (elim) cls += ' eliminated';
      }

      const btnRiscar = !respondida
        ? `<button class="alt-strike ${elim ? 'on' : ''}" data-action="riscar" data-i="${i}"
            aria-pressed="${elim}" aria-label="${elim ? 'Restaurar' : 'Riscar'} alternativa ${LETRAS[i]}"
            title="${elim ? 'Restaurar alternativa' : 'Riscar (eliminar) alternativa'}">${elim ? '↺' : ICON.strike}</button>`
        : '';

      return `<li class="alt-row">
        <button class="alt ${cls.trim()}" data-action="${sim ? 'marcar-sim' : 'responder'}" data-i="${i}" ${respondida ? 'disabled' : ''}
          aria-label="Alternativa ${LETRAS[i]}: ${esc(texto)}">
          <span class="letter" aria-hidden="true">${LETRAS[i]}</span>
          <span class="alt-text">${esc(texto)}</span>${mark}
        </button>${btnRiscar}
      </li>`;
    })
    .join('');

  let feedback = '';
  if (respondida) {
    const ex = q.explicacao;
    const chutou = !!resp.chutou;
    feedback = `
    <div class="verdict ${resp.acertou ? 'ok' : 'err'}" id="verdict" role="status">
      ${resp.acertou ? ICON.check : ICON.x}
      <span>${resp.acertou ? 'Acertou!' : `Errou · gabarito: ${LETRAS[q.correta]}`}</span>
      ${resp.tempoMs ? `<small class="verdict-time">${Math.max(1, Math.round(resp.tempoMs / 1000))}s</small>` : ''}
    </div>
    ${resp.acertou ? `
      <button class="chute-btn ${chutou ? 'on' : ''}" data-action="chute" aria-pressed="${chutou}">
        ${chutou ? 'Marcado como chute · volta amanhã (toque p/ desfazer)' : 'Acertei no chute — revisar amanhã'}
      </button>` : ''}
    <section class="explain" aria-label="Explicação">
      ${ex.base ? `<div class="xblock base"><h3>Base da resposta</h3><p>${esc(ex.base)}</p></div>` : ''}
      ${ex.pegadinha ? `<div class="xblock trap"><h3>Pegadinha da banca</h3><p>${esc(ex.pegadinha)}</p></div>` : ''}
      ${ex.resumo ? `<div class="xblock rule"><h3>Regra de bolso</h3><p>${esc(ex.resumo)}</p></div>` : ''}
    </section>
    ${renderBlocoIA({ qIdx: sessao.idx, aberto: !resp.acertou || chutou, acertou: resp.acertou })}
    ${renderBlocoNota(q.id)}`;
  }

  let rodape;
  if (sim) {
    const respondidasSim = sessao.marcacoes.filter((x) => x !== undefined).length;
    rodape = `
    <footer class="qfoot">
      <div class="qfoot-inner">
        ${sessao.idx > 0
          ? `<button class="btn fav" data-action="anterior" aria-label="Questão anterior">${ICON.back}</button>`
          : ''}
        <button class="btn fav" data-action="fav" aria-pressed="${fav}" aria-label="${fav ? 'Remover de Revisar' : 'Marcar para revisar'}">${ICON.star}</button>
        <button class="btn ${ultima ? 'btn-primary' : ''} btn-lg next" data-action="${ultima ? 'finalizar-sim' : 'proxima'}">
          ${ultima ? `Finalizar (${respondidasSim}/${total})` : 'Próxima'} ${ultima ? ICON.check : ICON.arrow}
        </button>
      </div>
    </footer>`;
  } else {
    rodape = `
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

  return `
  <header class="qhead">
    <div class="qhead-row">
      <span class="qcount" aria-label="Questão ${sessao.idx + 1} de ${total}">${sessao.idx + 1}/${total}</span>
      <span class="qdisc">${sim ? 'Simulado · ' : ''}${esc(m.nomeCurto)}</span>
      <span class="qtimer ${timerWarn ? 'warn' : ''}" id="qtimer" aria-label="Tempo">${timerTxt}</span>
      <button class="icon-btn" data-action="sair" aria-label="${sim ? 'Pausar e sair' : 'Sair da sessão'}" title="${sim ? 'Pausar (salvo automaticamente)' : 'Sair'}">${ICON.close}</button>
    </div>
    <div class="qprogress" aria-hidden="true"><i style="width:${pctBar}%"></i></div>
  </header>

  <article class="qbody">
    <div class="qtopic">
      ${badgeOrigem(q)}
      <span>${esc(q.topico)}</span>
    </div>
    ${blocoTextoApoio}
    <p class="qtext"><span class="qnum">${sessao.idx + 1}.</span>${esc(q.enunciado)}</p>
    ${!respondida ? '<p class="strike-hint">Dica: toque em <b>—</b> (ou pressione a alternativa) para riscar eliminadas.</p>' : ''}
    <ol class="alts" aria-label="Alternativas">${alts}</ol>
    ${feedback}
  </article>

  ${rodape}`;
}

/* ---------------- Sessão: resumo (Normal e Simulado) ---------------- */

function renderDetalheQuestaoSimulado(sessao, idx) {
  const { q, m } = sessao.itens[idx];
  const r = sessao.respostas[idx] || {};
  const escolhida = r.pulada ? null : r.escolhida;
  const acertou = !!(r && !r.pulada && r.acertou);

  return `
  <div class="card sim-detail">
    <div class="qtopic"><span class="badge">Q${idx + 1}</span>${badgeOrigem(q)}<span>${esc(m.nomeCurto)} · ${esc(q.topico)}</span></div>
    ${q.textoApoio ? `<details class="collapse texto-apoio"><summary>Ver texto de apoio</summary><div class="collapse-body"><p class="texto-apoio-body">${esc(q.textoApoio)}</p></div></details>` : ''}
    <p class="sim-enunciado">${esc(q.enunciado)}</p>
    <p class="sim-gabarito ${acertou ? 'ok' : 'err'}">
      ${r.pulada ? 'Em branco' : acertou ? `✓ Você acertou (${LETRAS[q.correta]})` : `✗ Você marcou ${LETRAS[escolhida]} · Gabarito: ${LETRAS[q.correta]}`}
    </p>
    <p class="note" style="margin-top:6px;color:var(--text)"><b>Correta (${LETRAS[q.correta]}):</b> ${esc(q.alternativas[q.correta])}</p>
    <section class="explain" style="margin-top:10px">
      ${q.explicacao.base ? `<div class="xblock base"><h3>Base da resposta</h3><p>${esc(q.explicacao.base)}</p></div>` : ''}
      ${q.explicacao.pegadinha ? `<div class="xblock trap"><h3>Pegadinha da banca</h3><p>${esc(q.explicacao.pegadinha)}</p></div>` : ''}
      ${q.explicacao.resumo ? `<div class="xblock rule"><h3>Regra de bolso</h3><p>${esc(q.explicacao.resumo)}</p></div>` : ''}
    </section>
    ${renderBlocoIA({ qIdx: idx, aberto: !acertou, acertou })}
    ${renderBlocoNota(q.id)}
  </div>`;
}

export function renderResumo(sessao, edital) {
  const respondidas = sessao.respostas.filter((r) => r && !r.pulada);
  const acertos = respondidas.filter((r) => r.acertou).length;
  const denom = sessao.modoSimulado ? sessao.itens.length : respondidas.length;
  const pct = denom ? Math.round((acertos / denom) * 100) : 0;
  const puladas = sessao.respostas.filter((r) => r && r.pulada).length;
  const revisao = sessao.paraRevisao.size;
  const meta = edital.notaCorte;
  const temPiso = edital.notaMinima != null && edital.notaMinima < meta;
  const minima = temPiso ? edital.notaMinima : Math.max(0, meta - 20);
  const cor = !denom ? 'var(--muted)' : pct >= meta ? 'var(--ok-border)' : pct >= minima ? '#eab308' : 'var(--err-border)';
  const titulo = !denom
    ? 'Sessão encerrada'
    : pct >= 90
      ? 'Excelente!'
      : pct >= meta
        ? 'Acima da meta!'
        : pct >= minima
          ? (temPiso ? 'Habilitado, abaixo da meta!' : 'Quase lá!')
          : (temPiso ? 'Abaixo do corte eliminatório!' : 'Bora revisar!');

  const tempoSessao = sessao.tempoTotalMs || ((sessao.tempoDecorridoBaseMs || 0) + (Date.now() - sessao.inicio));
  const segPorQ = respondidas.length ? Math.max(1, Math.round(tempoSessao / respondidas.length / 1000)) : null;

  let blocoSimulado = '';
  if (sessao.modoSimulado) {
    const porMod = new Map();
    sessao.itens.forEach(({ m }, i) => {
      if (!porMod.has(m.id)) porMod.set(m.id, { nome: m.nomeCurto, acertos: 0, total: 0 });
      const b = porMod.get(m.id);
      b.total += 1;
      const r = sessao.respostas[i];
      if (r && !r.pulada && r.acertou) b.acertos += 1;
    });

    const linhasMod = [...porMod.values()]
      .map((b) => {
        const p = Math.round((b.acertos / b.total) * 100);
        const cls = classeTaxa(p, meta, edital.notaMinima);
        return `<div class="sim-row"><span>${esc(b.nome)} (${b.acertos}/${b.total})</span><b class="rate ${cls}">${p}%</b></div>`;
      })
      .join('');

    const chips = sessao.itens
      .map((_, i) => {
        const r = sessao.respostas[i];
        const cls = !r || r.pulada ? '' : r.acertou ? 'ok' : 'err';
        const ativo = sessao.revisandoIdx === i ? 'active' : '';
        return `<button class="qchip ${cls} ${ativo}" data-action="ver-q-sim" data-idx="${i}">${i + 1}</button>`;
      })
      .join('');

    blocoSimulado = `
    <section class="card" style="margin-top:16px;text-align:left">
      <h2 class="section-title" style="margin:0 0 10px">Desempenho por disciplina</h2>
      <div class="sim-list">${linhasMod}</div>
    </section>
    <section class="card" style="margin-top:12px;text-align:left">
      <h2 class="section-title" style="margin:0 0 8px">Revisar gabarito (toque na questão)</h2>
      <div class="qchips">${chips}</div>
    </section>
    ${sessao.revisandoIdx != null ? renderDetalheQuestaoSimulado(sessao, sessao.revisandoIdx) : ''}`;
  }

  const dots = sessao.itens
    .map((_, i) => {
      const r = sessao.respostas[i];
      return `<i class="${r && !r.pulada ? (r.acertou ? 'ok' : 'err') : ''}"></i>`;
    })
    .join('');

  return `
  <section class="summary view-summary">
    <div class="ring" style="--p:${pct};--c:${cor}" role="img" aria-label="${pct}% de acerto">
      <div><strong>${denom ? pct + '%' : '—'}</strong><span>de acerto</span></div>
    </div>
    <h1>${titulo}</h1>
    <p class="sub">${esc(sessao.titulo)} · meta ${meta}%${temPiso ? ` (mín. ${edital.notaMinima}%)` : ''}${segPorQ ? ` · ritmo ~${segPorQ}s/q` : ''}</p>
    ${!sessao.modoSimulado ? `<div class="dots" aria-hidden="true">${dots}</div>` : ''}

    <div class="metrics">
      <div class="metric"><div class="val">${acertos}/${denom}</div><div class="lbl">acertos${puladas ? ` · ${puladas} em branco` : ''}</div></div>
      <div class="metric"><div class="val">${revisao}</div><div class="lbl">${revisao === 1 ? 'entrou' : 'entraram'} para revisão<br>tempo total: ${formatarTempo(tempoSessao)}</div></div>
    </div>

    ${blocoSimulado}

    <div class="actions">
      <button class="btn btn-primary btn-lg btn-block" data-action="nova-sessao">${ICON.bolt} Nova sessão</button>
      ${revisao ? `<button class="btn btn-block" data-action="erros">${ICON.redo} Revisar meus erros</button>` : ''}
      <button class="btn btn-ghost btn-block" data-action="inicio">Voltar ao início</button>
    </div>
  </section>`;
}

/* ---------------- Caderno Relâmpago (Flashcards) ---------------- */

export function renderFlashcards(fc) {
  if (fc.finalizada) {
    return `
    <section class="summary">
      <div class="ring" style="--p:${fc.cards.length ? Math.round((fc.lembrados / fc.cards.length) * 100) : 100};--c:var(--primary)">
        <div><strong>${fc.lembrados}/${fc.cards.length}</strong><span>lembradas</span></div>
      </div>
      <h1>Revisão relâmpago concluída!</h1>
      <p class="sub">${fc.revisar ? `${fc.revisar} marcada${fc.revisar > 1 ? 's' : ''} para continuar na fila de revisão.` : 'Todas as regras de bolso revisadas com sucesso.'}</p>
      <div class="actions">
        <button class="btn btn-primary btn-lg btn-block" data-action="flashcards">${ICON.cards} Revisar outro lote</button>
        <button class="btn btn-ghost btn-block" data-action="inicio">Voltar ao início</button>
      </div>
    </section>`;
  }

  const total = fc.cards.length;
  const { q, m } = fc.cards[fc.idx];
  const nota = getNota(q.id);
  const pct = ((fc.idx + (fc.revelado ? 1 : 0)) / total) * 100;

  return `
  <header class="qhead">
    <div class="qhead-row">
      <span class="qcount">${fc.idx + 1}/${total}</span>
      <span class="qdisc">Caderno Relâmpago · ${esc(m.nomeCurto)}</span>
      <button class="icon-btn" data-action="sair" aria-label="Sair">${ICON.close}</button>
    </div>
    <div class="qprogress" aria-hidden="true"><i style="width:${pct}%"></i></div>
  </header>

  <article class="qbody">
    <div class="qtopic">
      ${badgeOrigem(q)}
      <span>${esc(q.topico)}</span>
    </div>

    <div class="flashcard ${fc.revelado ? 'open' : ''}">
      <div class="fc-front">
        <p class="fc-label">Qual é o gabarito / regra de bolso?</p>
        <p class="qtext">${esc(q.enunciado)}</p>
      </div>
      ${fc.revelado ? `
        <div class="fc-back">
          <div class="xblock rule">
            <h3>Regra de bolso</h3>
            <p>${esc(q.explicacao.resumo || q.explicacao.base)}</p>
          </div>
          ${q.explicacao.base ? `<div class="xblock base"><h3>Base</h3><p>${esc(q.explicacao.base)}</p></div>` : ''}
          ${nota ? `<div class="xblock trap"><h3>Sua nota pessoal</h3><p>${esc(nota)}</p></div>` : ''}
          <button class="btn btn-sm btn-block" style="margin-top:8px" data-action="fc-prompt">${ICON.copy} Copiar prompt IA sobre este ponto</button>
        </div>` : `
        <button class="fc-tap" data-action="fc-revelar">Toque para revelar a regra de bolso</button>`}
    </div>
  </article>

  <footer class="qfoot">
    <div class="qfoot-inner">
      ${fc.revelado
        ? `<button class="btn btn-lg next" data-action="fc-rever">↻ Rever depois</button>
           <button class="btn btn-primary btn-lg next" data-action="fc-lembrei">${ICON.check} Lembrei</button>`
        : `<button class="btn btn-primary btn-lg next" data-action="fc-revelar">Mostrar regra de bolso</button>`}
    </div>
  </footer>`;
}

/* ---------------- Treino de Discursiva (Redação FCC) ---------------- */

export function renderDiscursiva({ edital, idx = 0 }) {
  const temas = edital.discursivas || [];
  if (!temas.length) {
    return `<div class="empty"><strong>Nenhum tema discursivo carregado</strong><button class="btn" data-action="sair" style="margin-top:16px">Voltar</button></div>`;
  }
  const t = temas[Math.min(idx, temas.length - 1)];
  const minimo = edital.notaMinima ?? edital.notaCorte;
  const meta = edital.notaCorte;
  const rascunho = getRascunhoDiscursiva(t.id);
  const palavras = rascunho.trim() ? rascunho.trim().split(/\s+/).length : 0;
  const linhasEst = Math.round(palavras / 10);

  return `
  <header class="qhead">
    <div class="qhead-row">
      <span class="qcount">${idx + 1}/${temas.length}</span>
      <span class="qdisc">Discursiva FCC · ${meta > minimo ? `mín. ${minimo} · meta ${meta}/100` : `corte ${minimo}/100`}</span>
      <button class="icon-btn" data-action="sair" aria-label="Sair">${ICON.close}</button>
    </div>
  </header>

  <article class="qbody">
    <div class="field" style="margin-bottom:14px">
      <label for="disc-select">Tema</label>
      <select id="disc-select" class="select" data-change="disc-tema">
        ${temas.map((x, i) => `<option value="${i}" ${i === idx ? 'selected' : ''}>${esc(x.titulo)} (${esc(x.orgao || 'FCC')}${x.ano ? ' ' + x.ano : ''})</option>`).join('')}
      </select>
    </div>

    <section class="card stack">
      <div class="qtopic">
        ${t.origem === 'real' ? `<span class="badge real">Real · ${esc(t.orgao)} ${t.ano || ''}</span>` : '<span class="badge">Treino PGE-BA</span>'}
        <span class="badge">${t.linhasMin || 20}–${t.linhasMax || 30} linhas</span>
      </div>
      <h2 style="font-size:18px;line-height:1.3">${esc(t.titulo)}</h2>
      ${t.textoMotivador ? `<p class="texto-apoio-body" style="padding:10px 12px;background:var(--surface-2);border-radius:10px">${esc(t.textoMotivador)}</p>` : ''}
      <p style="font-weight:700;font-size:15px">${esc(t.comando)}</p>
      <p class="note">Régua oficial (Edital 06/2026): <b>Tema (70 pts)</b> — Recorte (20) + Interpretação crítica (20) + Progressão (30) · <b>Norma-Padrão (30 pts)</b> — Vocabulário (8) + Coesão (16) + Morfossintaxe (6). Mínimo eliminatório: <b>${minimo}/100</b>${meta > minimo ? ` · Meta Top 20: <b>${meta}/100</b>` : ''}.</p>
    </section>

    <section class="card stack" style="margin-top:12px">
      <div class="meter-row">
        <label for="disc-texto" style="font-weight:700;color:var(--text)">Seu rascunho (salvo automaticamente)</label>
        <span id="disc-count" class="note">${palavras} palavras (~${linhasEst} linhas)</span>
      </div>
      <textarea id="disc-texto" class="note-input disc-area" data-input="disc-texto" data-id="${esc(t.id)}" rows="10"
        placeholder="Escreva aqui sua redação (ou deixe em branco para pedir um esqueleto/projeto de texto à IA)...">${esc(rascunho)}</textarea>
      <div class="ai-actions">
        <button class="btn btn-primary btn-sm" data-action="corrigir-disc">${ICON.copy} Corrigir com IA</button>
        <button class="btn btn-sm" data-action="corrigir-disc-gpt">${ICON.spark} Abrir ChatGPT</button>
      </div>
    </section>
  </article>

  <footer class="qfoot">
    <div class="qfoot-inner">
      <button class="btn btn-block" data-action="sair">Voltar ao início</button>
    </div>
  </footer>`;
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
