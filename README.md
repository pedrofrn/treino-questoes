# Treino de Questões (PWA)

Aplicativo web estático (**mobile-first** e **offline-first**) de treino de questões para concursos públicos, construído em HTML5, CSS3 e JavaScript puro (ES Modules), sem etapa de build e pronto para **GitHub Pages**.

## Funcionalidades

- **Sessão Expressa (1 toque):** prioriza automaticamente (1) revisões vencidas, (2) erros anteriores e (3) questões novas dos módulos de prioridade 1.
- **Revisão Espaçada (localStorage):** errou → volta em 1 dia (zera sequência); acertou → 1, 3, 7, 15 e 30 dias.
- **Modo Viagem:** filtra apenas disciplinas marcadas como `modo: "celular"`.
- **Trilha do Edital:** acompanha cobertura e taxa de acerto por módulo em relação à nota de corte.
- **Backup JSON:** exporte e importe seu progresso em **Progresso → Seus dados**.
- **Offline Real (PWA):** adicione à tela inicial do celular; o Service Worker atualiza os JSONs (*network-first*) quando há internet e mantém o app funcionando offline.

## Como abastecer com novas questões

Adicione novas questões ao array `"questoes"` do arquivo correspondente em `banco/core/` ou `banco/especificos/` seguindo o formato:

```json
{
  "id": "ir-ba-013",
  "disciplina": "Igualdade Racial e de Gênero",
  "topico": "Lei 13.182/2014",
  "banca": "FCC",
  "enunciado": "Enunciado direto no estilo da banca...",
  "alternativas": ["Texto A", "Texto B", "Texto C", "Texto D", "Texto E"],
  "correta": 0,
  "explicacao": {
    "base": "Dispositivo legal ou conceito que fundamenta o gabarito.",
    "pegadinha": "Erro comum nos distratores.",
    "resumo": "Frase curta de memorização."
  }
}
```

> Use `id` único para cada questão e índice `correta` de `0` (A) a `4` (E), sem colocar `"A)"` no texto das alternativas.

## Como adicionar um novo edital ("cartucho")

1. Crie os arquivos de questões novos em `banco/`.
2. Crie o perfil do concurso em `editais/<id-do-edital>.json` (use `editais/pge-ba-b02.json` como modelo).
3. Registre o novo edital em `editais/index.json`.
4. Faça commit e push — o novo concurso aparecerá automaticamente no seletor em **Progresso → Edital ativo** (e será pré-cacheados pelo Service Worker).

## Rodar localmente

Por usar ES Modules e Service Worker, abra via servidor HTTP local (não via `file://`):

```bash
npx serve .
```
