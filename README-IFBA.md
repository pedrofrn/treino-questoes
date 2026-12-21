# Cartucho IFBA — Assistente em Administração (TAE)

Pacote pronto para integração direta no app **`pedrofrn/treino-questoes`**, estruturado no padrão exato de `js/engine.js` e `editais/`.

## Conteúdo do pacote (90 questões inéditas comentadas)

| Módulo | Arquivo | Grupo | Prioridade | Questões |
| :--- | :--- | :--- | :---: | :---: |
| Língua Portuguesa | `banco/especificos/ifba-portugues.json` | Conhecimentos Gerais | 1 | 15 |
| Legislação e Ética na Adm. Pública | `banco/especificos/ifba-legislacao-etica.json` | Conhecimentos Gerais | 1 | 15 |
| Noções de Informática Básica | `banco/especificos/ifba-informatica.json` | Conhecimentos Gerais | 2 | 15 |
| Administração Geral, OSM e Gestão Pública | `banco/especificos/ifba-adm-geral-publica.json` | Conhecimentos Específicos | 1 | 15 |
| Materiais, Compras Públicas e Orçamento | `banco/especificos/ifba-materiais-compras-afo.json` | Conhecimentos Específicos | 1 | 15 |
| Arquivologia, Redação Oficial e Atendimento | `banco/especificos/ifba-arquivo-redacao-atendimento.json` | Conhecimentos Específicos | 1 | 15 |

## Como instalar no repositório `treino-questoes`

1. Copie `editais/ifba-assistente-adm.json` para a pasta `editais/` do seu repositório.
2. Copie os 6 arquivos de `banco/especificos/` para `banco/especificos/` do seu repositório (os nomes e IDs usam o prefixo `ifba-`, evitando qualquer conflito com os bancos existentes).
3. Abra `editais/index.json` e adicione o objeto contido em `editais/index-snippet.json` dentro do array `"editais"`.
4. (Opcional) Preencha `"dataProva": "YYYY-MM-DD"` em `editais/ifba-assistente-adm.json` assim que a data da prova for publicada, e altere `"padrao"` em `editais/index.json` para `"ifba-assistente-adm"` se desejar abrir direto neste edital.
5. Teste localmente com `npx serve .` e faça commit/push normalmente.
