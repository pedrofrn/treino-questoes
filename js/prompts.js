/**
 * prompts.js — geração de prompts estruturados para ChatGPT, Gemini e Claude
 * (100% client-side, funciona inclusive offline para colar depois).
 */

import { hojeISO, diasEntre, calcularStreak, getTodoProgresso, getSimulados, isDominada, isVencida } from './storage.js';
import { statsEdital, statsModulo, statsTopicos } from './engine.js';

const LETRAS = ['A', 'B', 'C', 'D', 'E'];

function formatarAlternativas(alts) {
  return alts.map((t, i) => `${LETRAS[i]}) ${t}`).join('\n');
}

function sugerirProximoId(modulo) {
  const ultimo = modulo && modulo.questoes && modulo.questoes[modulo.questoes.length - 1];
  if (!ultimo || !ultimo.id) return `${modulo ? modulo.id : 'q'}-001`;
  const m = String(ultimo.id).match(/^(.*?)(\d+)$/);
  if (!m) return `${ultimo.id}-novo`;
  const num = String(Number(m[2]) + 1).padStart(m[2].length, '0');
  return `${m[1]}${num}`;
}

/**
 * Prompt de reforço pós-questão (explicação direcionada ao erro + 3 questões inéditas).
 */
export function promptReforco(q, modulo, escolhidaIdx, edital, notaPessoal = '') {
  const banca = q.banca || (edital && edital.banca) || 'FCC';
  const errou = escolhidaIdx != null && escolhidaIdx !== q.correta;
  const fonteReal = q.origem === 'real' && q.orgao ? ` (questão real: ${q.orgao}${q.ano ? ' ' + q.ano : ''})` : '';
  const linhaMarcada =
    escolhidaIdx != null
      ? `Eu marquei a alternativa ${LETRAS[escolhidaIdx]} ("${q.alternativas[escolhidaIdx]}").`
      : 'Quero aprofundar esta questão.';

  const blocoNota = notaPessoal ? `\nMinha anotação pessoal: "${notaPessoal}"\n` : '';
  const blocoTexto = q.textoApoio ? `\nTexto de apoio:\n${q.textoApoio}\n` : '';

  return [
    `Estou me preparando para o concurso ${edital ? edital.nome : 'público'} (banca ${banca}).`,
    errou
      ? `Errei a questão abaixo${fonteReal} e quero consolidar esse assunto para não cair novamente na pegadinha.`
      : `Quero aprofundar o assunto da questão abaixo${fonteReal} e consolidar com novos exercícios.`,
    '',
    `Disciplina: ${q.disciplina}`,
    `Tópico: ${q.topico || (modulo && modulo.nome) || ''}`,
    blocoTexto,
    `Enunciado:\n${q.enunciado}`,
    '',
    `Alternativas:\n${formatarAlternativas(q.alternativas)}`,
    '',
    linhaMarcada,
    `Gabarito correto: ${LETRAS[q.correta]} ("${q.alternativas[q.correta]}").`,
    q.explicacao && q.explicacao.base ? `Resumo da base: ${q.explicacao.base}` : '',
    blocoNota,
    'Por favor, faça o seguinte em português objetivo:',
    errou
      ? `1. Explique claramente por que a alternativa ${LETRAS[escolhidaIdx]} está incorreta (qual foi a pegadinha) e por que a ${LETRAS[q.correta]} é a correta, citando a regra ou dispositivo legal.`
      : `1. Destaque o núcleo jurídico/conceitual da alternativa ${LETRAS[q.correta]} e os erros clássicos cobrados pela banca ${banca}.`,
    '2. Dê um checklist mental curto (3 a 5 bullets) para acertar esse tema em prova.',
    `3. Crie 3 questões inéditas no estilo objetivo da banca ${banca} (5 alternativas A–E) sobre esse mesmo ponto para eu resolver agora. Coloque o gabarito comentado somente ao final.`,
  ]
    .filter((l) => l !== '')
    .join('\n');
}

/**
 * Prompt "Fábrica de Questões" — gera novas questões já no formato JSON exato do app.
 */
export function promptJsonQuestoes({ q, modulo, topico, edital, quantidade = 3 }) {
  const banca = (q && q.banca) || (edital && edital.banca) || 'FCC';
  const disc = (q && q.disciplina) || (modulo && modulo.nome) || 'Geral';
  const eixosValidos = modulo && Array.isArray(modulo.topicos) ? modulo.topicos : [];
  const eixo = topico || (q && q.eixo) || (q && q.topico) || eixosValidos[0] || disc;
  const subtop = (q && q.topico) || eixo;
  const proxId = sugerirProximoId(modulo);
  const arquivo = modulo && modulo.arquivo ? modulo.arquivo : 'banco/...json';

  const contextoErro = q
    ? `\nBaseie-se no mesmo ponto cobrado nesta questão (sem repetir o enunciado):\n"${q.enunciado}"\nBase: ${q.explicacao?.base || ''}\n`
    : '';
  const dicaEixos = !topico && !q && eixosValidos.length > 1
    ? `- Use em "eixo" um destes valores exatos do edital: ${eixosValidos.map((t) => `"${t}"`).join(', ')}.`
    : '';

  return [
    `Atue como elaborador experiente da banca ${banca} para o concurso ${edital ? edital.nome : ''}.`,
    `Gere exatamente ${quantidade} questões inéditas, precisas e atualizadas sobre:`,
    `- Disciplina: ${disc}`,
    `- Eixo/Tópico: ${eixo}`,
    contextoErro,
    `Retorne APENAS um array JSON válido (sem markdown fora do bloco, pronto para colar dentro de "questoes" no arquivo ${arquivo}), seguindo exatamente este esquema:`,
    '```json',
    '[',
    '  {',
    `    "id": "${proxId}",`,
    `    "disciplina": "${disc}",`,
    `    "topico": "${subtop}",`,
    `    "eixo": "${eixo}",`,
    `    "banca": "${banca}",`,
    '    "enunciado": "Enunciado direto e legível em celular (até ~350 caracteres)...",',
    '    "alternativas": ["Texto A sem prefixo de letra", "Texto B", "Texto C", "Texto D", "Texto E"],',
    '    "correta": 0,',
    '    "explicacao": {',
    '      "base": "Fundamento objetivo citando artigo, lei ou conceito.",',
    '      "pegadinha": "Erro clássico presente nos distratores.",',
    '      "resumo": "Regra de bolso em 1 frase curta (máx. 15 palavras)."',
    '    }',
    '  }',
    ']',
    '```',
    'Regras obrigatórias:',
    `- Numere os IDs em sequência a partir de "${proxId}".`,
    dicaEixos,
    '- Exatamente 5 alternativas por questão, SEM prefixos ("A)", "B)" etc.).',
    '- Mantenha as 5 alternativas com tamanhos e grau de detalhe equilibrados (a correta NÃO deve ser sistematicamente a mais longa).',
    '- "correta" é o índice base 0 (0 a 4), bem distribuído entre as questões.',
    '- Não invente números de artigos ou prazos; use apenas dispositivos legais vigentes e verificáveis.',
  ]
    .filter((l) => l !== '')
    .join('\n');
}

/**
 * Gera relatório completo em Markdown para importar/colar em uma conversa de IA (mentoria/review).
 */
export function promptReviewIA(edital) {
  const hoje = hojeISO();
  const st = statsEdital(edital);
  const streak = calcularStreak();
  const progresso = getTodoProgresso();
  const simulados = getSimulados(edital.id);
  const diasProva = edital.dataProva ? diasEntre(hoje, edital.dataProva) : null;

  let dominadas = 0;
  let pendentes = 0;
  let chutes = 0;
  let tempoMsTotal = 0;
  let tentComTempo = 0;
  const anotadas = [];
  const maisErradas = [];

  for (const m of edital.modulos) {
    for (const q of m.questoes) {
      const p = progresso[q.id];
      if (!p) continue;
      if (p.tentativas > 0) {
        if (isDominada(p)) dominadas++;
        if (isVencida(p, hoje)) pendentes++;
        if (p.chutou) chutes++;
        if (p.tempoTotalMs > 0) {
          tempoMsTotal += p.tempoTotalMs;
          tentComTempo += p.tentativas;
        }
        const erros = p.tentativas - p.acertos;
        if (erros > 0) {
          maisErradas.push({ q, m, p, erros });
        }
      }
      if (p.nota && p.nota.trim()) {
        anotadas.push({ q, m, p });
      }
    }
  }

  maisErradas.sort((a, b) => b.erros - a.erros || (a.p.ultimoStatus === 'errou' ? -1 : 1));
  const ritmoSeg = tentComTempo ? Math.round(tempoMsTotal / tentComTempo / 1000) : null;

  const linhas = [
    '# Review de Estudos — Treino de Questões',
    '',
    `Quero que você atue como meu mentor de estudos para o concurso **${edital.nome}** (banca **${edital.banca}**). Analise meu andamento abaixo, revise minhas anotações pessoais (corrigindo qualquer imprecisão conceitual/legal) e monte um plano objetivo para os próximos 7 dias + lista de tópicos prioritários para gerar novas questões.`,
    '',
    '## 1. Panorama Geral',
    `- **Data do relatório:** ${hoje}`,
    diasProva != null ? `- **Prova:** ${edital.dataProva} (${diasProva > 0 ? `faltam ${diasProva} dias` : 'data atingida'})` : '',
    `- **Meta de acerto:** ${edital.notaCorte}%${edital.notaMinima != null && edital.notaMinima < edital.notaCorte ? ` (mínimo eliminatório do edital: ${edital.notaMinima}%)` : ''}`,
    `- **Questões resolvidas:** ${st.respondidas}/${st.total} (${st.tentativas} respostas no total)`,
    `- **Taxa média de acerto:** ${st.taxa == null ? 'sem dados' : st.taxa + '%'}`,
    `- **Sequência atual (streak):** ${streak} ${streak === 1 ? 'dia seguido' : 'dias seguidos'}`,
    `- **Dominadas vs. Pendentes de revisão:** ${dominadas} dominadas · ${pendentes} vencidas${chutes ? ` · ${chutes} marcadas como chute` : ''}`,
    ritmoSeg != null ? `- **Ritmo médio:** ~${ritmoSeg}s por questão` : '',
    '',
    '## 2. Desempenho por Disciplina e Tópico',
  ];

  const temPiso = edital.notaMinima != null && edital.notaMinima < edital.notaCorte;
  for (const m of edital.modulos) {
    const sm = statsModulo(m, hoje);
    const statusMeta = sm.taxa == null
      ? 'sem dados'
      : sm.taxa >= edital.notaCorte
        ? '✅ acima da meta'
        : temPiso && sm.taxa >= edital.notaMinima
          ? '🟡 habilitado, abaixo da meta'
          : temPiso
            ? '⚠️ abaixo do corte eliminatório'
            : '⚠️ abaixo da meta';
    linhas.push(`### ${m.nome} (Prioridade ${m.prioridade} · ${sm.respondidas}/${sm.total} · ${sm.taxa == null ? '—' : sm.taxa + '%'} ${statusMeta})`);
    const tops = statsTopicos(m, hoje);
    for (const t of tops) {
      if (t.respondidas === 0) {
        linhas.push(`- ${t.topico}: 0/${t.total} (ainda não iniciado)`);
      } else {
        linhas.push(`- ${t.topico}: ${t.respondidas}/${t.total} resolvidas · **${t.taxa}%** de acerto (${t.erradas} em erro atual)`);
      }
    }
    linhas.push('');
  }

  if (simulados.length) {
    linhas.push('## 3. Histórico Recente de Simulados');
    for (const sim of simulados.slice(-5).reverse()) {
      const seg = sim.total ? Math.round((sim.tempoTotalMs || 0) / sim.total / 1000) : 0;
      linhas.push(`- **${sim.data.slice(0, 10)}:** ${sim.acertos}/${sim.total} (**${sim.taxa}%**) · ritmo médio ${seg}s/questão`);
    }
    linhas.push('');
  }

  if (maisErradas.length) {
    linhas.push('## 4. Pontos com Mais Erros (Top 10)');
    for (const { q, m, p, erros } of maisErradas.slice(0, 10)) {
      linhas.push(`- **[${q.id}] ${m.nomeCurto} — ${q.topico}** (${erros} erro${erros > 1 ? 's' : ''} em ${p.tentativas} tent.${p.chutou ? ', último acerto no chute' : ''})`);
      linhas.push(`  - *Regra de bolso:* ${q.explicacao.resumo || q.explicacao.base}`);
    }
    linhas.push('');
  }

  if (anotadas.length) {
    linhas.push('## 5. Minhas Anotações Pessoais e Mnemônicos (para revisão)');
    for (const { q, m, p } of anotadas) {
      const status = p.ultimoStatus ? `último: ${p.ultimoStatus}` : 'não respondida';
      linhas.push(`- **[${q.id}] ${m.nomeCurto} — ${q.topico}** (${status})`);
      linhas.push(`  - *Minha nota:* ${p.nota.trim()}`);
      if (q.explicacao.resumo) linhas.push(`  - *Regra oficial:* ${q.explicacao.resumo}`);
    }
    linhas.push('');
  } else {
    linhas.push('## 5. Anotações Pessoais');
    linhas.push('_Nenhuma anotação pessoal registrada ainda._');
    linhas.push('');
  }

  linhas.push('## 6. O que preciso de você agora');
  linhas.push('1. Diagnóstico objetivo dos meus 3 principais gargalos com base nos dados acima.');
  linhas.push('2. Revisão crítica das minhas anotações pessoais (se houver alguma imprecisão jurídica ou conceitual, corrija).');
  linhas.push('3. Plano de foco para os próximos 7 dias (sessões de 15 min/dia) e sugestão de quais tópicos merecem receber novas questões no meu banco.');

  return linhas.filter((l) => l !== '').join('\n').replace(/\n(## )/g, '\n\n$1');
}

/**
 * Prompt de correção de redação discursiva na régua oficial do Edital SAEB nº 06/2026 (FCC).
 */
export function promptCorrigirDiscursiva(tema, textoUsuario, edital) {
  const minimo = (edital && (edital.notaMinima ?? edital.notaCorte)) || 70;
  const meta = (edital && edital.notaCorte) || 70;
  const linhaMeta = meta > minimo
    ? `nota mínima eliminatória: ${minimo}/100 · meta competitiva Top 20: ${meta}/100`
    : `nota mínima eliminatória: ${minimo}/100`;
  return [
    `Atue como examinador rigoroso da banca FCC (Fundação Carlos Chagas) corrigindo uma prova discursiva-redação para o concurso ${edital ? edital.nome : 'PGE-BA — Analista de Procuradoria'}.`,
    '',
    `## Tema proposto (${tema.orgao || 'FCC'}${tema.ano ? ' ' + tema.ano : ''})`,
    `**${tema.titulo}**`,
    tema.textoMotivador ? `Texto motivador:\n${tema.textoMotivador}` : '',
    `Comando: ${tema.comando}`,
    `Extensão exigida: entre ${tema.linhasMin || 20} e ${tema.linhasMax || 30} linhas.`,
    '',
    '## Meu texto para correção',
    textoUsuario.trim() || '(Ainda não escrevi — por favor, monte primeiro um projeto de texto com tese, 2 argumentos de desenvolvimento e proposta de fechamento no estilo FCC.)',
    '',
    `## Critérios oficiais — Edital SAEB nº 06/2026, Cap. 10 (total 100 pontos · ${linhaMeta})`,
    '1. **TEMA (até 70,00 pontos):**',
    '   - a) **Recorte temático (20,00 pts):** consistência do recorte e projeto de texto claro e autoral; penalizar abordagem tangencial, diluída ou excesso de citações de autores consagrados/produtos culturais (item 10.1.1.a).',
    '   - b) **Interpretação crítica do(s) texto(s) de apoio (20,00 pts):** problematização crítica sob perspectiva original; penalizar predomínio de paráfrase ou compreensão superficial (item 10.1.1.b).',
    '   - c) **Progressão textual (30,00 pts):** introdução estratégica, coerência, manutenção temática, nexos de sentido e conclusão articulada aos argumentos — sem se reduzir a propostas de solução desarticuladas (item 10.1.1.c).',
    '2. **DOMÍNIO DA NORMA-PADRÃO FORMAL ESCRITA (até 30,00 pontos):**',
    '   - a) **Propriedade vocabular (8,00 pts):** seleção lexical voltada à clareza e objetividade.',
    '   - b) **Coesão textual (16,00 pts):** uso estratégico de conectivos, referenciação (pronomes, artigos, retomadas), conjunções, substituições e elipses.',
    '   - c) **Morfossintaxe (6,00 pts):** ortografia (Acordo Ortográfico), acentuação, concordância verbal/nominal, regência verbal/nominal, flexão, tempos/modos verbais e crase.',
    '3. **Regras redutoras / eliminatórias do edital:** limite rigoroso de 20 a 30 linhas (item 10.7); proibição de sinais gráficos para indicar recuo de parágrafo (item 10.4); prejuízo em todos os critérios se houver reprodução de trechos do texto motivador (item 10.2.1).',
    '',
    'Por favor, entregue:',
    `- Nota detalhada em cada um dos 6 subcritérios (Recorte /20, Interpretação crítica /20, Progressão /30, Vocabulário /8, Coesão /16, Morfossintaxe /6) e **nota final /100** (indicando se atingiria a habilitação de ${minimo}/100${meta > minimo ? ` e a meta competitiva de ${meta}/100` : ''}).`,
    '- Lista objetiva de desvios gramaticais, vocabulares ou de coesão com a correção exata.',
    '- Pontos fortes e fragilidades argumentativas (incluindo checagem das regras redutoras dos itens 10.1.1, 10.2.1, 10.4 e 10.7).',
    '- Reescrita melhorada do parágrafo mais fraco para eu comparar e aprender.',
  ]
    .filter((l) => l !== '')
    .join('\n');
}

/**
 * Monta URL direta do ChatGPT com o prompt pré-preenchido (com limite seguro de URL).
 */
export function urlChatGPT(prompt) {
  const limpo = prompt.length > 3600 ? prompt.slice(0, 3580) + '\n[...]' : prompt;
  return `https://chatgpt.com/?q=${encodeURIComponent(limpo)}`;
}
