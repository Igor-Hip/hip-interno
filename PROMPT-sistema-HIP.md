# Prompt para o Claude Code — Sistema interno da HIP

> **Rascunho v2. Apague este bloco antes de colar no Claude Code.**
>
> **Já resolvido nesta versão:** logo recebida (arquivos em `public/brand/`, ver `DESIGN.md`); CSV de exemplo da plataforma recebido (seção 5.9); Kanban inspecionado por dentro (seção 4); scripts do Apps Script dispensados pelo Igor (se algum fizer algo além do descrito aqui, o Claude Code avisa).
>
> **Ainda em aberto. Cada ponto muda o resultado:**
>
> 1. **Vocabulários aceitos pela plataforma.** O CSV de exemplo mostra o formato, mas não as listas válidas de `industrias`, `categorias`, `paises`, `leis_incentivo`, `proponente`, `tipo_prazo` e `status`. A seção 5.9 traz uma tabela de mapeamento editável com suposições marcadas como **(suposição)**. Mande as listas para eu fechar.
> 2. **Semana de acompanhamento.** Assumi segunda a domingo, fuso `America/Sao_Paulo`.
> 3. **Quem vê as métricas semanais de uma pessoa.** Assumi: a própria pessoa, direção, PM e os coordenadores das equipes dela. Membros comuns não veem as métricas dos colegas.
> 4. **Quem concede acesso às abas de equipe.** Assumi: diretor e PM concedem para qualquer equipe, e cada coordenador concede só nas equipes que coordena.
> 5. **Padrão de acesso de quem entra numa equipe.** Assumi: operador na própria equipe e sem acesso às demais.
> 6. **Prazo "hoje".** Edital com prazo igual a hoje continua aberto até o fim do dia (a fórmula atual do clean_db trata como vencido, o formato condicional não).
> 7. **Credenciais.** Não coloquei nenhuma senha de teste aqui. O usuário admin inicial nasce por variável de ambiente no seed.
>
> O Kanban de referência: se possível, exporte o projeto Lovable para o GitHub e clone em `reference/kanban/`. Com o código, a fidelidade dos detalhes que não consegui abrir (diálogo "Personalizar quadro", visões Lista e Oculto, tela de aprovação com itens) fica garantida.

---

## 1. Contexto e objetivo

A HIP Global é uma plataforma que agrega editais, fomentos e oportunidades de parceria. A equipe interna hoje trabalha em ferramentas separadas:

- um Kanban (protótipo em Lovable) para as equipes;
- a "**Planilha Mãe**" no Google Sheets, alimentada por pessoas e por scrapers, que alimenta o Looker Studio e gera o material enviado à plataforma oficial.

Construa o **sistema interno da HIP**: uma aplicação web única, em português do Brasil, com menu lateral. O sistema nasce com estes blocos, e vão aparecer outros ao longo do tempo:

1. **Kanban** das equipes, com a esteira de aprovação da diretoria (seção 4).
2. **Planilha Mãe**, versão nativa da planilha atual, com cadastro por formulário, importação e exportação de CSV, automações e alimentação do Looker Studio (seção 5).
3. **Perfis** detalhados e **Acompanhamento** restrito à liderança (seção 6).
4. **Abas por equipe**, com acesso por nível e as ferramentas de cada equipe (seção 7).
5. **Manuais** (seção 8).

O menu lateral é um **registro de módulos**. Adicionar uma aba nova não pode exigir mexer no núcleo (seção 3.2).

## 2. Stack e arquitetura

Padrão sugerido. O Igor pode trocar, e qualquer troca deve ser dita em voz alta.

- **Frontend:** React + Vite + TypeScript + Tailwind + shadcn/ui, com TanStack Table (grades) e TanStack Query. É a base de um app Lovable, o que facilita portar o Kanban existente.
- **Backend e dados:** Supabase (Auth, Postgres, Row Level Security, Storage, Edge Functions, `pg_cron`).
- **Datas e moeda:** `America/Sao_Paulo`; datas `dd/mm/aaaa` na interface; valores em BRL formatados em pt-BR.
- **Login:** campo **Usuário** + **Senha** (não e-mail), mais a aba **Solicitar acesso**, como no Kanban atual. Solicitações ficam pendentes até um responsável aprovar.
- **Segredos:** nunca versionar. Tudo por `.env`, com `.env.example`.
- **Autorização no banco:** toda regra de permissão é aplicada por RLS, e não só na interface.

## 3. Organização, papéis e estrutura do menu

### 3.1 Estrutura da HIP (organograma aprovado)

- **Direção:** Bianca (Diretora).
- **PM:** Cristian.
- **Coordenação:** Igor (Tech, Dados, Marketing) e Bia (Administração e Comercial, Recursos Humanos).
- **Equipes (5):** Tech, Dados, Marketing, Administração e Comercial, Recursos Humanos. Em cada uma o primeiro nome é o **líder** (quem tem mais intimidade com as funções).
  - Tech: Thiago (líder).
  - Dados: Ítalo (líder).
  - Marketing: Caio (líder), Giovana.
  - Administração e Comercial: Bia (líder, a princípio).
  - Recursos Humanos: Bia (líder).
- **Não alocados:** Eduardo, Amanda, Bruno, Pedro.

Equipes, líderes e membros são **editáveis na tela de administração**, porque o organograma vai mudar. O seed carrega os nomes acima, sem e-mails nem senhas. Ele **substitui** as equipes do Kanban de teste ("Comercial", "Operações").

**Papéis** (campo `cargo` do usuário): `diretor`, `pm`, `coordenador`, `lider` ("Líder de Equipe"), `membro` e `admin` (técnico). Direção, PM e coordenadores formam a **liderança**.

### 3.2 Menu lateral como registro de módulos

Cada aba vive em `src/modules/<nome>/` com um **manifesto**: `id`, `label`, ícone, rota, grupo do menu, regra de visibilidade (papéis e nível de acesso mínimo). O menu lê os manifestos e mostra só o que a pessoa pode ver.

Grupos iniciais:

- **Geral:** Meu perfil, Manuais.
- **Ferramentas:** Kanban (Quadro, Colaborações, Aprovações, Analytics) e Planilha Mãe.
- **Equipes:** uma entrada por equipe, visível conforme o nível de acesso (seção 7).
- **Acompanhamento:** só para a liderança (seção 6.3).
- **Administração:** Acessos, Listas e regras, Equipes. Visível para admin, direção, PM e coordenadores, conforme a ação.

O Igor vai criar abas novas com o tempo: deixe o contrato do manifesto documentado no README, com um exemplo mínimo.

## 4. Módulo A — Kanban

Fonte da verdade: o Kanban de referência (`reference/kanban/`, se disponível) e a estrutura abaixo, observada no app em produção de teste. Se algo divergir, avise o Igor.

### 4.1 Estrutura observada

Menu do Kanban atual: **Quadro, Colaborações, Aprovações, Acessos, Analytics**. No sistema novo, Acessos passa para a Administração e Analytics é complementado pelo Acompanhamento (seção 6).

**Quadro**

- Barra superior: seletor de **equipe/quadro** (com ponto colorido), busca "Buscar tarefa", filtros "Todas prioridades" e "Todos responsáveis", alternador de visão **Progresso | Lista | Oculto** e botão **Personalizar quadro**.
- Colunas padrão: **A fazer** (ponto cinza), **Em andamento** (ponto ciano), **Revisão** (ponto âmbar) e **Concluído** (ícone de check; os cartões ali mostram o selo **Aprovada** quando a diretoria aprova). Botão **Nova coluna**.
- Cada coluna: título, contador, menu "⋯" e botão tracejado **+ Adicionar tarefa**. Cartão novo nasce com o título "Nova tarefa", editável. Mover cartões entre colunas por arrastar e soltar é o comportamento esperado (não testei o gesto).
- **Personalizar quadro**: só para quem tem cargo **Líder de Equipe** ou superior (regra mostrada na tela Acessos). Não abri o diálogo; presumo renomear, adicionar e ordenar colunas. Confira no código de referência.

**Diálogo da tarefa:** título editável, **Descrição**, **Subtarefas (n/m)** com campo "Nova subtarefa", **Coluna**, **Prioridade**, **Responsável**, **Prazo** (data), **Etiquetas** (separadas por vírgula). Ações: **Enviar para aprovação** (botão primário), **Solicitar colaboração** e **Excluir tarefa**.

**Colaborações:** "Tarefas compartilhadas entre equipes. Ao aceitar, a tarefa aparece no quadro das duas equipes." Lista de pedidos, com estado vazio "Nenhum pedido."

**Aprovações ("Esteira de aprovações"):** "Revise e aprove as tarefas enviadas pelas equipes." Abas **Pendentes (n)** e **Histórico**, estado vazio "Nada na esteira." É aqui que **Bianca** recebe o que precisa de aprovação ou decisão. **Mantenha isso intacto.**

**Acessos:** "Aprove logins, defina cargos e as equipes que cada pessoa visualiza." Abas **Solicitações (n)**, **Usuários (n)** (cargo por seletor e botão "Equipes visíveis") e **Equipes (n)** (criar equipe, editar dois campos de texto por equipe, escolher líder; regra: o líder precisa ter o cargo "Líder de Equipe" para personalizar o quadro da equipe).

**Analytics:** "Tarefas atribuídas, concluídas e interações com os quadros." Filtros de equipe e período (padrão: últimos 30 dias). Indicadores: **Tarefas criadas, Atribuídas, Concluídas, Taxa de conclusão, Interações com o quadro**. Gráficos **Por equipe** (barras de atribuídas e concluídas) e **Interações por dia**. Tabela **Por pessoa** (Pessoa, Atribuídas, Concluídas, Interações).

Sino de **notificações** com contador na barra superior.

### 4.2 Regras de negócio a preservar

- **Enviar para aprovação** cria uma solicitação com tipo (`aprovação` ou `decisão`), contexto, opções (no caso de decisão), urgência e prazo desejado. O cartão ganha selo de situação.
- A fila da diretoria permite **Aprovar**, **Reprovar**, **Pedir ajustes** e **Decidir** (escolher uma opção), com comentário opcional. A decisão atualiza o cartão (selo "Aprovada" e movimento para Concluído, se configurado), notifica o solicitante e fica no **Histórico**. Nada se apaga.
- **Solicitar colaboração** envia o cartão para outra equipe. Ao aceitar, ele aparece nos dois quadros.
- Toda criação, movimentação, atribuição, comentário e decisão grava um **evento de atividade** (quem, quando, o quê, cartão, quadro). Essa tabela alimenta Analytics, perfis e Acompanhamento (seção 6).
- **Níveis de acesso dentro do quadro** (seção 7): Leitor vê e comenta; Operador cria, edita, move, envia para aprovação e solicita colaboração; Líder e acima personalizam o quadro; só direção decide na esteira.

## 5. Módulo B — Planilha Mãe

### 5.1 O que é hoje

Planilha **"Editais - Geral_2026"** no Google Sheets. Abas atuais:

| Aba | Função |
|---|---|
| **Editais - Geral** | Base principal, 1 linha por edital, 16 colunas (5.2). Linhas antigas (editais anteriores) são protegidas contra edição. |
| **Editais Vencidos - Geral** | Editais com prazo vencido. Usa um esquema antigo de 13 colunas (5.5). |
| **Editais Duplicados** | Mesmo esquema do Geral, mais uma coluna "Indústria" no início. |
| **Embaixadas** | País/Organização, Site Oficial, Foco Principal, Programas de Cooperação, Potencial para Editais, Prioridade (estrelas), Pesquisador. |
| **HUB's** | Fontes monitoradas: Nome, Site, Contato, Extração (ex.: Manual), Resumo, Data de Verificação, Quantos Extraídos. |
| **clean_db** | Camada tratada que alimenta o **Looker Studio** (5.6 e 5.10). |
| **clean_due_proposals** | Aba protegida ("Bloquear acesso"), aparentemente sem uso. Não migrar sem confirmar com o Igor. |

O novo módulo terá **a mesma estrutura de abas**, em forma de abas na interface, mas sobre tabelas relacionais (sem copiar dados entre abas). Ele mora no **espaço da equipe Dados** (seção 7) e também aparece em **Ferramentas**.

### 5.2 Colunas da planilha (Editais - Geral)

Mantenha estes nomes e esta ordem na grade:

| # | Coluna | Tipo | Regra |
|---|---|---|---|
| 1 | Categoria (a coluna A tem cabeçalho "1" na planilha; tratar como **Categoria/Área**) | lista | Agricultura, Comércio Eletrônico, Cultura, Educação, Esportes, Fabricação, Saúde, Sustentabilidade, Tecnologia e Inovação, Óleo & Gás (e "Categoria (Plataforma)" como valor legado) |
| 2 | Título | texto | obrigatório |
| 3 | Tipo de Incentivo | texto livre com sugestões | |
| 4 | Deadline | data **ou** "Prazo contínuo" | ver 5.4 |
| 5 | Valor do incentivo | texto livre | ex.: `U$4.690,96`, `US 180.000`, `Até £200.000`, `Variante por projeto`; ver 5.6 |
| 6 | PJ ou PF | lista | PF, PJ, Ambos |
| 7 | Descrição | texto longo | |
| 8 | Nacional/Inter | lista | Nacional, Internacional, Ambos |
| 9 | Estado | lista | as 27 UFs, REGIÃO SUL / SUDESTE / NORTE / NORDESTE / CENTROESTE e "-" |
| 10 | Leis de Incentivo | lista | ICMS, ISS, IR, Rouanet, Lei do Audiovisual, Lei do Esporte, FIA, Lei do Bem, Lei de TIC, FSA, PRONAC, ProAC, LIC, PRONAS, FUMCAD, Inovação, PNAB, Outro, "-" |
| 11 | Site | URL | obrigatório |
| 12 | Contato | texto | e-mail ou URL |
| 13 | Hub | texto/lista | origem do edital (ex.: Prosas, Propel, FGV) |
| 14 | Fonte | lista | **pessoa que cadastrou**: Igor, Eduardo, Beatriz, Giovanna, Thiago, Italo, Pedro, Amanda, Bruno, "Planilha Hubs" |
| 15 | Data de Add | data | automática |
| 16 | Subiu no Site? | lista | Sim / Não |

**O sistema guarda a união dos dois esquemas:** estas 16 colunas **mais** os campos que a plataforma exige no CSV (5.3). A grade padrão mostra as 16 colunas, com os campos extras em "Mais detalhes" e como colunas opcionais.

**Todas as listas são dados, não código.** Crie a tela "Listas e regras" para editar categorias, leis, estados, pessoas, hubs e os mapeamentos para a plataforma (5.9). O formulário, a grade e o importador leem essas listas em tempo de execução. Não coloque listas fixas no código (já houve rejeições silenciosas por causa disso).

### 5.3 Modelo de dados sugerido

- `editais`: `id` (uuid), `parent_id` (uuid, nulo), as 16 colunas acima (Deadline como `date` mais `prazo_continuo boolean`) e os **campos da plataforma**: `paises` (multi), `valor_minimo`, `valor_maximo`, `valor_maximo_por_projeto`, `moeda`, `proponente`, `restricao_especifica`, `data_abertura`, `requisitos`, `criterios_elegibilidade`, `processo_participacao`, `pdf_urls` (multi). Mais os campos tratados da 5.6, `situacao` (`aberto` | `vencido`), `protegido`, `created_by`, `created_at`, `updated_at`, `import_batch_id`.
- `editais_duplicados`: referência ao original, motivo da detecção, decisão.
- `embaixadas`, `hubs`, `listas`, `mapeamentos_plataforma`, `regras_preenchimento`, `import_batches`, `export_batches`, `audit_log`.
- Uma **view** `vw_clean_db` com os mesmos nomes de coluna da aba clean_db (5.10).

### 5.4 Automações e regras de negócio

Deduzidas da estrutura da planilha e do que o Igor descreveu.

1. **Vencidos.** Quando o prazo passa, o edital sai da aba Geral e aparece em **Editais Vencidos**. Implemente com `situacao`, recalculada por um job diário (`pg_cron` ou Edge Function, 03:00 no fuso de São Paulo). Não duplique linhas: as abas são **filtros** da mesma tabela. Se o prazo for editado para o futuro, o edital volta a Aberto.
2. **Prazo contínuo** nunca vence.
3. **Código de cores do prazo**, igual ao da planilha:
   - vencido: vermelho `#EA4335`;
   - faltam menos de 7 dias: laranja `#FF6D01`;
   - de 7 a 30 dias: amarelo `#FBBC04`;
   - mais de 30 dias ou prazo contínuo: verde `#34A853`;
   - vazio: sem cor.

   Mostre como chip com fundo translúcido e texto legível. Não use apenas a cor.
4. **Linhas antigas protegidas.** Os editais até a linha 454 da planilha atual só podem ser editados por admin e coordenação. Crie a flag `protegido`, definida na migração.
5. **Duplicados.** Ao criar ou importar, detecte duplicidade por URL normalizada (sem `utm_*`, sem `www`, sem barra final, sem protocolo) ou por título muito parecido (similaridade de trigramas ≥ 0,9) no mesmo hub. Candidatos vão para **Editais Duplicados**, com ações **Mesclar**, **Manter os dois** e **Descartar**.
6. **Consistência de IDs.** A aba clean_db tem `check_ids` (`ID_Pai = ID_Filho`). Replique como indicador de consistência em um painel de qualidade (por exemplo, "filho aponta para pai inexistente").

### 5.5 Esquema antigo da aba Vencidos (para migração)

Colunas: Área de abrangência, Categoria (Plataforma), Nome, Tipo de incentivo, Deadline Inscrição, Valor do incentivo, PJ ou PF, Resumo, Nacional/Inter, Site, Contato, Hub, Fonte. Mapeie para o esquema novo (Nome→Título, Resumo→Descrição, Deadline Inscrição→Deadline, Categoria (Plataforma)→Categoria). Guarde "Área de abrangência" em `legacy_area`.

### 5.6 Campos tratados (camada clean_db)

A aba clean_db estende as 16 colunas com estes campos. Gere-os automaticamente ao salvar:

- `trt_categoria`: categoria normalizada.
- `trt_maior_valor_incentivo`: **número**, o maior valor extraído do texto de "Valor do incentivo" (equivale a `valor_maximo` da plataforma).
- `trt_moeda`: ISO (`USD`, `BRL`, `EUR`, `GBP`...), equivale a `moeda`.
- `trt_obs_incentivo`: observação textual (ex.: "variante por projeto", "até").
- `trt_menor_data_deadline`: a menor data entre os prazos encontrados; `trt_deadline_obs`: observação ("contínuo", "várias fases").
- `trt_ID_Pai` / `trt_ID_Filho`: agrupamento de registros do mesmo edital (ciclos ou duplicatas); no modelo novo, `id` e `parent_id`.
- `trt_aberto_ou_vencido`: "Aberto" ou "Vencido" (ver o ponto 6 do aviso inicial sobre o dia do prazo).
- `CONVERT BRL`: valor convertido para reais pela cotação do dia (a planilha usa GOOGLEFINANCE). Use uma API de câmbio com cache diário e guarde a cotação usada. Se falhar, deixe o campo vazio e sinalize, sem quebrar o salvamento.

**Parser de valor** (função pura, testada): reconhece `R$`, `U$`, `US$`, `US`, `$`, `€`, `£`; separador brasileiro (`4.690,96`) e internacional (`180,000.00`); faixas ("de X a Y": mínimo e máximo); prefixos como "até"; e textos sem número ("Variante por projeto") vão para a observação, com valor nulo. Sempre preserve o texto original.

### 5.7 Cadastro, regras de preenchimento e formulário rápido

- **Novo edital** por **pop-up com formulário rápido** (não por digitação direta na linha). Campos obrigatórios primeiro, o resto em "Mais detalhes" (inclui os campos da plataforma). Selects alimentados pelas listas. A grade permite edição inline para correções pontuais, com as mesmas regras.
- **Regras de preenchimento** configuráveis por admin e coordenação (tela "Listas e regras"):
  - campos obrigatórios por situação (ex.: Internacional exige Site e País);
  - valores padrão: Data de Add = hoje, Subiu no Site? = Não, Estado = "-" quando Internacional;
  - normalizações: URL sem `utm_*`, datas para `dd/mm/aaaa`, remoção de espaços extras nos títulos (a planilha tem títulos com espaço no fim);
  - validação cruzada (ex.: Nacional + Estado "-" gera aviso, Internacional + UF gera erro).
- Todo cadastro e toda edição gravam no `audit_log` (quem, quando, o quê).

### 5.8 Importação de CSV (scrapers → sistema)

Os scrapers da equipe de dados geram CSVs de editais. Provavelmente já saem no formato da plataforma (5.9), mas aceite os dois formatos:

1. Upload do arquivo. Detecte codificação (UTF-8 com ou sem BOM), delimitador (`,` ou `;`) e quebras de linha.
2. **Perfis de importação reconhecidos pelo cabeçalho:** "Plataforma HipGlobal" (23 colunas, 5.9) e "Planilha Mãe" (16 colunas, 5.2). Para qualquer outro, mapeamento manual com sugestão automática e perfil salvo por fonte.
3. **Pré-visualização com validação linha a linha** (dry-run). Erros e avisos por linha, com correção no navegador. Nada é gravado antes da confirmação.
4. Aplicação das **regras de preenchimento** e do **detector de duplicados** (5.4). Valores do perfil "Plataforma" são traduzidos para as listas internas pelo mapeamento inverso (5.9).
5. **Relatório final:** importadas, enviadas para Duplicados, rejeitadas (com motivo, baixável em CSV). O lote fica em `import_batches` e pode ser **desfeito** inteiro.

**Campos multivalor** usam `|` como separador interno (como no CSV da plataforma). Nunca use o mesmo caractere do delimitador do CSV como separador interno (explode a contagem de colunas).

### 5.9 Exportação de CSV para a plataforma HipGlobal

O CSV de exemplo da plataforma (`reference/csv/hipglobal-incentivos-exemplo.csv`) define o formato.

**Formato observado:** UTF-8 **com BOM**, delimitador vírgula, **todos os campos entre aspas duplas**, quebra de linha LF, uma linha de cabeçalho, multivalor separado por `|`, datas `AAAA-MM-DD`, números sem separador de milhar (`10000`, `50000`).

**23 colunas, nesta ordem:**

`titulo, descricao, industrias, categorias, paises, estados_uf, moeda, valor_minimo, valor_maximo, valor_maximo_por_projeto, leis_incentivo, proponente, restricao_especifica, tipo_prazo, data_abertura, data_encerramento, requisitos, criterios_elegibilidade, processo_participacao, contato, website, pdf_urls, status`

Exemplo de linha: `"Edital de exemplo","Descrição do incentivo","Cultura|Esportes","Bolsas","Brasil","RJ|SP","BRL","10000","50000","20000","Lei Rouanet","pf_pj","","date","2026-09-01","2026-12-31","…","…","…","contato@example.com","https://example.com/edital","https://example.com/edital.pdf","active"`

**Mapeamento planilha → plataforma** (tudo editável na tela "Listas e regras", tabela `mapeamentos_plataforma`). Onde a regra depende de uma lista que a plataforma ainda não mandou, está marcada **(suposição)**:

| Coluna CSV | Origem no sistema | Regra |
|---|---|---|
| `titulo` | Título | sem espaços nas pontas |
| `descricao` | Descrição | texto puro, quebras de linha preservadas |
| `industrias` | Categoria | multi, `\|`; nomes iguais aos da planilha (Cultura, Esportes…) **(suposição)** |
| `categorias` | Tipo de Incentivo | traduzir o texto livre para o vocabulário da plataforma (o exemplo usa "Bolsas") via tabela de mapeamento |
| `paises` | Nacional/Inter + país | Nacional → `Brasil`; Internacional → países do campo `paises`; Ambos → os dois |
| `estados_uf` | Estado | UFs separadas por `\|`; `-` vira vazio; **região** expande para as UFs (Sul: PR\|SC\|RS; Sudeste: ES\|MG\|RJ\|SP; Norte: AC\|AP\|AM\|PA\|RO\|RR\|TO; Nordeste: AL\|BA\|CE\|MA\|PB\|PE\|PI\|RN\|SE; Centro-Oeste: DF\|GO\|MT\|MS) |
| `moeda` | `trt_moeda` | ISO |
| `valor_minimo` / `valor_maximo` | parser de valor (5.6) | número puro |
| `valor_maximo_por_projeto` | campo novo | número puro, opcional |
| `leis_incentivo` | Leis de Incentivo | multi, `\|`; `-` vira vazio; traduzir nomes via mapeamento (o exemplo usa "Lei Rouanet", a planilha usa "Rouanet") |
| `proponente` | PJ ou PF | PF → `pf`, PJ → `pj`, Ambos → `pf_pj` **(suposição)** |
| `restricao_especifica` | campo novo | texto livre, opcional |
| `tipo_prazo` | Deadline | data → `date`; "Prazo contínuo" → valor da plataforma **(suposição: confirmar o termo)** |
| `data_abertura` | campo novo | `AAAA-MM-DD`, opcional |
| `data_encerramento` | Deadline | `AAAA-MM-DD`; vazio se contínuo |
| `requisitos`, `criterios_elegibilidade`, `processo_participacao` | campos novos | texto livre |
| `contato` | Contato | |
| `website` | Site | URL limpa |
| `pdf_urls` | campo novo | multi, `\|`. Se o PDF estiver no Google Drive, converter o link de visualização (`/file/d/{ID}/view`) para o link de download direto `https://drive.usercontent.google.com/download?id={ID}&export=download&authuser=0`, que é o que a plataforma aceita |
| `status` | `situacao` | Aberto → `active`; Vencido → valor da plataforma **(suposição: confirmar)** |

Campos internos que **não** vão no CSV: Hub, Fonte, Data de Add e Subiu no Site?.

**Fluxo de exportação**

- Exporta as linhas selecionadas ou o filtro atual. **Padrão:** situação Aberto e "Subiu no Site?" = Não.
- **Perfis de exportação** (nome, colunas, ordem, delimitador, codificação, formato de data). O perfil padrão é "Plataforma HipGlobal", com o formato acima. A tela permite criar outros perfis (por exemplo, "Planilha Mãe, 16 colunas").
- **Validação antes de baixar:** obrigatórios do perfil, URLs válidas, valores dentro dos vocabulários mapeados, `valor_minimo ≤ valor_maximo`. Mostre o resumo e liste as linhas com problema, com atalho para corrigir.
- Gere o CSV com escape correto de aspas (`""`) e quebras de linha dentro de campos.
- Depois do download, pergunte: **"Marcar estes N editais como Subiu no Site = Sim?"** Nunca marque automaticamente. Registre o lote em `export_batches` (quem, perfil, filtros, arquivo).

### 5.10 Looker Studio

Hoje a aba clean_db alimenta o Looker. O novo sistema deve permitir **alimentar o mesmo painel depois**, sem reconstruí-lo:

- Exponha a view `vw_clean_db` com os mesmos nomes de coluna da aba clean_db, na mesma ordem.
- Crie um papel de banco **somente leitura** para o Looker Studio (conector PostgreSQL) e documente a conexão no README (host, banco, usuário, SSL).
- Opcional, para a transição: um job que espelha `vw_clean_db` numa planilha do Google Sheets com a mesma estrutura, para o painel atual seguir funcionando enquanto a troca não acontece.
- Não exponha nada fora da view.

### 5.11 Permissões da Planilha Mãe

Usam os níveis da seção 7 no espaço da equipe Dados (a ferramenta pode ser montada em outros espaços):

- **Leitor:** vê todas as abas e baixa relatórios de leitura.
- **Operador:** cria e edita editais, importa CSV, trata duplicados.
- **Líder e acima:** exporta CSV para a plataforma, edita linhas protegidas, listas e regras, perfis de exportação e desfaz lotes.
- Aplicado por RLS no banco.

### 5.12 Migração inicial

Script único e idempotente que lê CSVs exportados de cada aba (`reference/csv/`) e popula o banco: Geral, Vencidos (com o mapeamento da 5.5), Duplicados, Embaixadas e HUB's. Aplique a flag `protegido` às linhas até a 454, gere os campos tratados e relate inconsistências, sem corrigir em silêncio. Datas chegam como `dd/mm/aaaa` e como números de série do Sheets (por exemplo 45982). Trate os dois formatos.

## 6. Módulo C — Perfis e Acompanhamento

A estrutura de perfil precisa ser **muito bem feita**: outras abas vão se apoiar nela.

### 6.1 Perfil (aba "Meu perfil" e página de cada pessoa)

Dados do perfil:

- **Identificação:** foto, nome, usuário, e-mail e telefone de contato (opcionais), data de entrada.
- **Papel e posição:** cargo (papel), equipe ou equipes, líder direto, coordenador responsável, situação (ativo, ausente, desligado).
- **Funções:** texto curto com o que a pessoa faz, áreas de atuação, ferramentas com acesso (nível efetivo em cada espaço, seção 7).
- **Atividade da semana**, em cartões no topo:
  - **Tarefas incluídas nesta semana** (cartões criados pela pessoa). Este é o indicador pedido pelo Igor e fica em destaque;
  - atribuídas a ela, concluídas, em atraso e enviadas para aprovação;
  - editais cadastrados na Planilha Mãe (quando houver acesso).
- **Histórico semanal:** mini gráfico das últimas 8 semanas do indicador principal.
- **Manuais gerais:** lista dos manuais de escopo "geral" (seção 8), para qualquer funcionário.

**Semana:** segunda a domingo, `America/Sao_Paulo`. Toda métrica sai da tabela de **eventos de atividade** (seção 4.2), com definição escrita no README (o que conta como "incluída", "atribuída", "concluída", "atraso").

**Visibilidade:**

- Dados básicos (nome, foto, equipe, papel, contato, funções) são visíveis para todos os usuários ativos.
- **Métricas e atividade** são visíveis para a própria pessoa e para a liderança que a acompanha (ponto 3 do aviso inicial).
- Edição: a própria pessoa edita foto, contatos e funções; papel, equipe e líder só quem concede acesso (seção 7).

### 6.2 Cargos e hierarquia

Modele a hierarquia (quem responde a quem) em uma tabela própria, para que "líder direto" e "coordenador responsável" não dependam de texto livre. Ela alimenta permissões, perfis, filtros do Acompanhamento e o organograma exibido no sistema, que também deve ficar disponível numa página, gerado a partir dos dados.

### 6.3 Acompanhamento (somente para a liderança)

Aba no menu **visível apenas para direção, PM e coordenadores**, protegida por RLS. Coordenadores veem suas equipes. Direção e PM veem todas.

- Filtros: equipe, pessoa, período (semana atual, semana passada, 30 dias, personalizado).
- **Visão geral:** tarefas criadas, atribuídas, concluídas, taxa de conclusão, em atraso, aprovações pendentes e tempo médio na esteira.
- **Por equipe:** barras comparativas e evolução semanal.
- **Por pessoa:** tabela com *tarefas incluídas na semana*, atribuídas, concluídas, em atraso, enviadas para aprovação, última atividade e tendência (↑ ↓ →). Clique abre o perfil da pessoa.
- Exportação CSV do que está na tela.
- Esta visão reaproveita e amplia o Analytics do Kanban (que continua existindo dentro do módulo, por equipe).

**Transparência e limites:** cada pessoa vê as próprias métricas no seu perfil. Os acessos ao Acompanhamento ficam no `audit_log`. Não monitore nada além de eventos de tarefa e de uso das ferramentas já descritas (nada de rastreamento de tempo, teclas ou tela).

## 7. Módulo D — Abas por equipe e níveis de acesso

### 7.1 Uma aba por equipe

Cada equipe (Tech, Dados, Marketing, Administração e Comercial, Recursos Humanos) tem seu **espaço** no menu, com:

- **Visão geral:** líder, membros, avisos da equipe.
- **Quadro da equipe** (o Kanban já filtrado nela).
- **Ferramentas da equipe:** as ferramentas que a equipe usa, montadas dentro do espaço. Começa assim: Dados → Planilha Mãe e importador de CSV; as demais equipes começam só com o Quadro, e o Igor vai acrescentando.
- **Manuais da equipe:** atalho para os manuais com escopo naquela equipe (seção 8).

Uma ferramenta é **registrada uma vez** (manifesto) e **montada** em um ou mais espaços (`espaco_ferramentas`). Quem acessa a ferramenta herda o nível que tem no espaço que a monta.

### 7.2 Níveis de acesso

Para cada par (pessoa, equipe) existe um nível:

| Nível | Efeito |
|---|---|
| **Sem acesso** | A aba da equipe **nem aparece** no menu. |
| **Leitor** | Vê quadro, ferramentas e manuais da equipe, sem criar nem editar. Pode comentar nos cartões. |
| **Operador** | Usa as ferramentas: cria, edita e move; envia para aprovação; solicita colaboração. |

Direção e PM acessam tudo (nível máximo implícito). Cargos acima de operador (líder, coordenador) ganham as ações de gestão da equipe: personalizar quadro, regras e listas da equipe, desfazer lotes.

**Quem concede:** diretor, PM e coordenadores (coordenador só nas equipes que coordena, ponto 4 do aviso inicial). Tela em Administração → Acessos:

- matriz pessoa × equipe com o nível em cada célula, filtros e edição em lote;
- fila de **solicitações de acesso** (aba "Solicitar acesso" do login), com aprovação, escolha de cargo, equipe e nível inicial;
- histórico de quem concedeu, mudou ou revogou, e quando (`audit_log`).

Padrão ao aprovar alguém numa equipe: **operador** nela e **sem acesso** nas outras (ponto 5 do aviso inicial).

## 8. Módulo E — Manuais

Aba **Manuais** no menu (grupo Geral).

- **Escopos:** `geral` (qualquer funcionário; também listado em "Meu perfil"), `equipe` (aparece no espaço da equipe e para quem tem pelo menos leitor nela) e `ferramenta` (aparece na ferramenta e no espaço que a monta). Um manual pode ter mais de um escopo.
- **Tipos de conteúdo:** texto rico (editor com títulos, listas, imagens, trechos de código, tabelas), PDF enviado, link externo e vídeo por link.
- **Metadados:** título, resumo, tags, responsável, versão, data da última atualização e situação (rascunho, publicado, arquivado).
- **Recursos:** busca por texto e tag, filtro por escopo e equipe, favoritos, histórico de versões com restauração, e confirmação opcional "Li e entendi" para manuais obrigatórios (a liderança vê quem confirmou).
- **Quem edita:** manuais de equipe, os líderes da equipe e acima. Manuais gerais, coordenação, PM, direção e admin.
- **Manuais iniciais:** gere rascunhos sobre o próprio sistema ("Como usar o Quadro", "Como enviar uma tarefa para aprovação", "Como cadastrar um edital", "Como importar e exportar CSV", "Como pedir acesso a uma equipe"), como exemplo de formato. Marque-os como rascunho para a liderança revisar.

## 9. Design

Siga o `DESIGN.md` na raiz do projeto: identidade visual da HipGlobal, extraída do logo oficial e do Kanban atual, com tokens, componentes e acessibilidade. Reaproveite o visual do Kanban de referência para todo o sistema. Kanban, Planilha Mãe, perfis, equipes e manuais devem parecer o mesmo produto.

## 10. Qualidade e entrega

- TypeScript estrito. Testes unitários para o parser de valor, a normalização de URL, o detector de duplicados, o cálculo de situação, o cálculo semanal das métricas e o gerador de CSV (inclusive escape de aspas, BOM e expansão de região em UFs). Testes de integração para importar e exportar.
- Testes de RLS para **cada papel e cada nível de acesso**, incluindo: quem sem acesso não vê a aba nem os dados; leitor não escreve; operador de uma equipe não escreve em outra; só a liderança lê o Acompanhamento; coordenador só vê as próprias equipes.
- Acessibilidade: contraste AA, navegação por teclado na grade, no Kanban e nas matrizes de acesso, rótulos em formulários.
- Dados de seed realistas (sem dados reais em fixtures de teste).
- `README` com: como rodar, variáveis de ambiente, como criar o admin inicial, como conectar o Looker Studio, como adicionar um módulo ao menu (manifesto), definições das métricas.

**Plano por fases.** Termine uma fase, rode os testes, mostre o resultado ao Igor e só então siga:

0. Base: projeto, autenticação (Usuário/Senha + Solicitar acesso), registro de módulos e menu lateral, tabelas de papéis, hierarquia e acesso por equipe (7.2), tela de Acessos, seed do organograma.
1. Kanban portado da referência, com esteira de aprovação, colaborações, eventos de atividade e Analytics.
2. Perfis e Acompanhamento (seção 6).
3. Abas por equipe com ferramentas montáveis (seção 7).
4. Manuais (seção 8).
5. Planilha Mãe, núcleo: tabelas, grade, abas, formulário rápido, listas e regras, cores de prazo, situação e job diário.
6. Importação e exportação de CSV da plataforma, duplicados e desfazer lote.
7. `vw_clean_db`, papel de leitura para o Looker, espelho opcional para Sheets, painel de qualidade, auditoria.
8. Migração dos dados atuais.

**Critérios de aceite gerais:**

- Uma pessoa sem acesso a uma equipe não vê a aba dela. Com leitor, vê e não edita. Com operador, edita.
- Um cartão enviado à diretoria aparece na fila da Bianca e a decisão volta ao cartão.
- Na página de uma pessoa, "Tarefas incluídas nesta semana" bate com os cartões criados por ela de segunda a domingo. O Acompanhamento só abre para direção, PM e coordenadores.
- Um edital com prazo vencido sai de Geral e aparece em Vencidos no job diário, e volta se o prazo for movido para o futuro.
- Importar um CSV com 200 linhas mostra o dry-run, aplica as regras, separa duplicados e permite desfazer o lote.
- O CSV exportado tem exatamente as 23 colunas na ordem da plataforma, UTF-8 com BOM, campos entre aspas, multivalor com `|`, datas ISO, e abre corretamente no Excel e no Google Sheets, com acentos e descrições com quebra de linha intactos.
- A view `vw_clean_db` tem as mesmas colunas da aba clean_db.
- O manual de um tema aparece na aba da equipe certa, e os manuais gerais aparecem em "Meu perfil".

## 11. Como trabalhar

- Leia `reference/` primeiro e resuma em poucas linhas o que encontrou antes de escrever código. Sinalize o que faltar.
- Pergunte ao Igor só o que bloqueia. Para o resto, escolha o padrão mais seguro e registre em `DECISIONS.md`.
- Comece pequeno e valide com poucos registros (2 a 3 linhas) antes de rodar em volume. Deixe o rollback fácil.
- O Igor prefere explicações em português e uma interface funcional antes de polida.
