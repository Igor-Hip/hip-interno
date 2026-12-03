# DESIGN.md — Identidade visual do sistema interno da HIP

> **Origem dos valores.** Cores de marca medidas no **logo oficial** (azul `#20519E`, ciano `#29BAD9`). Cores de interface medidas por amostragem de pixels nas telas do Kanban atual (HipGlobal Kanban, Lovable): login e quadro. Tokens sem "(medido)" são escolhas minhas, coerentes com os medidos. **Primeira tarefa do Claude Code:** abrir o Kanban de referência (`reference/kanban/`, se disponível), ler `tailwind.config` e `index.css` e **corrigir os tokens abaixo** onde divergirem. Em conflito, o Kanban de referência vence.

## 1. Princípios

1. **Institucional e claro.** Fundo claro azul-acinzentado para trabalho, azul-marinho profundo para marca e navegação, ciano como destaque.
2. **Um produto só.** Kanban e Planilha Mãe usam os mesmos tokens e componentes. Nenhum módulo cria o próprio estilo.
3. **Funcional antes de decorativo.** Densidade confortável, tipografia legível, pouco ornamento.
4. **Estado nunca só por cor.** Sempre cor + texto ou ícone (prazo, situação, aprovação).

## 2. Logo

- Wordmark **"HIP"** em azul-marinho + **"Global"** em ciano, com o subtítulo **"HUB PARA INCENTIVOS E PARCERIAS"** e um mapa-múndi fino ao fundo.
- Arquivos (PNG com fundo transparente), a copiar para `public/brand/`: `logo-hipglobal.png` (para fundo claro: "HIP" azul `#1F4E9C`, "Global" ciano `#29BAD9`, subtítulo escuro) e `logo-hipglobal-on-dark.png` (para fundo marinho: "HIP" e subtítulo em branco, "Global" em ciano). Se for possível, peça ao Igor o vetor (SVG) para telas de alta densidade.
- O Kanban atual coloca o logo colorido dentro de um cartão branco arredondado no topo do menu escuro. No sistema novo, use a versão `on-dark` direto sobre o menu e a versão clara no login (painel direito) e em documentos.
- A fonte do wordmark lembra uma humanista tipo Ubuntu. Não tente recriar o logo em texto: use sempre o arquivo.
- Área de respiro mínima: a altura do "H". Largura mínima: 120 px. Nunca esticar nem recolorir fora das duas versões.

## 3. Cores (tokens)

Defina como variáveis CSS (HSL no Tailwind/shadcn) e exponha como `--hip-*`.

### Marca

| Token | Valor (aprox.) | Uso |
|---|---|---|
| `--hip-navy-950` | `#06173B` | base do gradiente do menu lateral (medido) |
| `--hip-navy-900` | `#091F49` | topo do menu lateral e do painel de marca (medido) |
| `--hip-navy-800` | `#112A5E` | fundo claro do gradiente do login (medido) |
| `--hip-navy-700` | `#183060` | **item ativo do menu lateral** (medido) |
| `--hip-blue-logo` | `#1F4E9C` | azul do logo e ponto do quadro (medido) |
| `--hip-blue-600` | `#234993` | **primário**: botões, links, foco (medido no botão do login) |
| `--hip-blue-700` | `#1B3B7A` | hover/pressed do primário (derivado) |
| `--hip-cyan-500` | `#29B8D9` | **destaque**: realces de título, indicadores, ícones ativos (logo `#29BAD9`, interface `#29B6D8`) |
| `--hip-cyan-100` | `#CFF2FF` | fundo da opção ativa em seletores segmentados e de selos suaves (medido) |

Gradiente do **menu lateral**: vertical, `#0C2352` no topo para `#051638` embaixo (confirmado no Kanban: `oklch(0.27 0.09 262)` → `oklch(0.21 0.07 262)`; a medição por pixel dava `#091F49` → `#06173B`). Gradiente do **painel de marca do login**: `linear-gradient(160deg, #0A214E 0%, #081C44 55%, #112A5E 100%)`, com brilhos radiais sutis em ciano a 10–15% de opacidade.

### Neutros

| Token | Valor | Uso |
|---|---|---|
| `--hip-bg` | `#F3F7FA` | fundo do app |
| `--hip-surface` | `#FFFFFF` | cartões, painéis, modais |
| `--hip-surface-2` | `#EDF4F8` | **fundo de coluna do Kanban** (medido), barras de abas, cabeçalho de tabela |
| `--hip-border` | `#DCE4EC` | bordas e divisórias |
| `--hip-text` | `#0B1B3A` | texto principal |
| `--hip-text-muted` | `#5B6B82` | texto secundário (contraste AA sobre `--hip-bg`) |

### Semânticas

Reaproveitam o código de cores do prazo da Planilha Mãe atual, para quem usa a planilha reconhecer na hora.

| Token | Valor | Significado |
|---|---|---|
| `--hip-danger` | `#EA4335` | vencido, reprovado, erro |
| `--hip-warning` | `#FF6D01` | prazo em menos de 7 dias, pedido de ajustes |
| `--hip-attention` | `#FBBC04` | prazo de 7 a 30 dias |
| `--hip-success` | `#34A853` | no prazo (>30 dias), prazo contínuo, aprovado |
| `--hip-info` | `#26B4D3` | informativo, em análise |

Chips de estado: fundo = cor a 14% de opacidade, texto = versão escurecida da cor (contraste ≥ 4,5:1), ícone à esquerda.

### Pontos das colunas do Kanban (medidos)

A fazer `#94A3B8` · Em andamento `#29B6D8` · Revisão `#F59E0B` · Concluído com ícone de check. Colunas novas escolhem cor de uma paleta de 8 tons coerente com estes.

### Cores por pessoa na direção (organograma)

Usadas só em avatares e selos da fila de aprovação e do organograma, para identificar rapidamente quem é quem:

Bianca = roxo `#8A67D0` · Cristian = azul `#3F78CC` · Igor = laranja-pêssego `#E58A45` · Bia = rosa `#D4619A`.

## 4. Tipografia

- **Títulos:** **Sora**, peso 500–700, `letter-spacing: -0.02em` (confirmado no `styles.css` do Kanban).
- **Corpo e interface:** **Manrope**, pesos 400–700 (confirmado no Kanban). Fallback: `Inter, system-ui, sans-serif`.
- Escala: 12 / 14 / 16 (base) / 18 / 20 / 24 / 32 / 44. Altura de linha 1,5 no corpo e 1,2 nos títulos.
- Títulos de página em peso 700. A palavra-chave do título pode vir em `--hip-cyan-500`, como em "Cada equipe, **do seu jeito.**".
- Rótulos de seção em caixa alta, `letter-spacing` 0.14em, 12 px, ciano (como "HUB PARA INCENTIVOS E PARCERIAS").
- Números em tabelas e valores monetários com `font-variant-numeric: tabular-nums`.

## 5. Forma, espaço e elevação

- Grade de 4 px. Espaçamentos comuns: 8, 12, 16, 24, 32.
- Raios: campos e botões **10 px**; cartões e painéis **14 px**; chips e avatares **9999 px**.
- Sombra de cartão: `0 1px 2px rgba(10,33,78,.06), 0 4px 12px rgba(10,33,78,.06)`. Modal: `0 20px 50px rgba(10,33,78,.25)`.
- Campos de texto com borda `--hip-border` e sombra interna sutil. Foco: anel de 2 px `--hip-blue-600` + 2 px de afastamento.

## 6. Layout do app

- **Menu lateral** escuro com gradiente `--hip-navy-900` → `--hip-navy-950`, ~240 px de largura. Topo: logo. Corpo: grupos **Geral** (Meu perfil, Manuais), **Ferramentas** (Kanban, Planilha Mãe), **Equipes** (uma entrada por equipe a que a pessoa tem acesso), **Acompanhamento** (só liderança) e **Administração**. Rodapé: avatar redondo ciano com iniciais, nome, cargo e botão sair. Item de menu: ícone de linha + rótulo, altura 40, raio 10; **item ativo** com fundo `--hip-navy-700`, texto branco; item inativo em branco a 72% de opacidade.
- **Barra superior** branca, 56 px, com botão de recolher o menu à esquerda e sino de notificações com contador vermelho à direita.
- Menu recolhível a ícones. Em telas estreitas vira gaveta.
- **Área de conteúdo** sobre `--hip-bg`, com cabeçalho de página (título + ações) e conteúdo em cartões brancos.
- **Tela de login:** duas colunas. Esquerda, painel de marca em gradiente com a frase de efeito. Direita, logo, abas **Entrar | Solicitar acesso**, campos Usuário e Senha, botão primário em largura total.

## 7. Componentes

- **Botão primário:** `--hip-blue-600`, texto branco, raio 10, altura 40. Secundário: borda `--hip-border`, texto `--hip-text`. Destrutivo: `--hip-danger`. Ghost para ações de tabela.
- **Abas (tablist):** barra em `--hip-surface-2` com raio 12, aba ativa branca com sombra leve. Use este mesmo componente nas abas da Planilha Mãe.
- **Tabela/grade (Planilha Mãe):** cabeçalho fixo em `--hip-surface-2`, linhas de 44 px (modo compacto 36 px), zebra muito sutil, coluna de título fixa à esquerda, coluna de Deadline com chip de estado, filtros por coluna, ordenação, seleção em lote, barra de ações flutuante ao selecionar.
- **Formulário rápido (modal):** largura 640 px, duas colunas, obrigatórios primeiro, "Mais detalhes" recolhível, erros inline abaixo do campo, botão primário "Salvar edital" e secundário "Salvar e adicionar outro".
- **Quadro do Kanban:** barra de filtros com seletor de equipe (ponto colorido), busca, selects de prioridade e responsável, seletor segmentado **Progresso | Lista | Oculto** (opção ativa em `--hip-cyan-100` com texto ciano-escuro) e botão "Personalizar quadro" com ícone de ajustes. Colunas largas (~330 px), fundo `--hip-surface-2`, borda fina, raio grande (~24 px), cabeçalho com ponto colorido, título em 600, contador em pílula branca e menu "⋯". Botão **+ Adicionar tarefa** com borda tracejada dentro da coluna.
- **Cartão do Kanban:** fundo branco, raio ~16, sombra suave, título em 500–600, rótulos como chips, avatar do responsável, indicador de prazo com a regra de cores da seção 3, selo **Aprovada** (ícone de check) quando a diretoria aprova, ícone de "enviado à diretoria" quando houver solicitação. **Detalhes finos vêm do Kanban de referência.**
- **Diálogo da tarefa:** modal ~770 px, duas colunas. Esquerda: título, descrição e subtarefas. Direita: seletores (coluna, prioridade, responsável), prazo, etiquetas, e embaixo os botões **Enviar para aprovação** (primário, ícone de avião de papel), **Solicitar colaboração** (secundário) e **Excluir tarefa** (texto, destrutivo).
- **Perfil:** cabeçalho com foto, nome, cargo e equipes; cartões de atividade da semana (o indicador "Tarefas incluídas nesta semana" em destaque, com número grande), mini gráfico das últimas 8 semanas, lista de manuais gerais.
- **Matriz de acessos:** tabela pessoa × equipe com seletor de nível por célula (Sem acesso, Leitor, Operador), chips cinza, azul-claro e azul-escuro respectivamente.
- **Manuais:** cartões com título, resumo, tags e escopo; leitor de texto rico com índice lateral; selo "Li e entendi" quando obrigatório.
- **Selos de aprovação:** Pendente (info), Aprovado (success), Reprovado (danger), Ajustes solicitados (warning), Decidido (blue).
- **Importador de CSV:** passo a passo (Arquivo → Mapeamento → Validação → Resultado) com indicador de progresso; erros em tabela com filtro "só com erro".
- **Vazio, carregando, erro:** todo componente tem os três estados. Esqueletos de carregamento em `--hip-surface-2`.
- **Toasts** no canto inferior direito, 5 s, com ação "Desfazer" quando fizer sentido.

## 8. Movimento

Transições de 150–200 ms (`ease-out`). Arrastar cartão: leve elevação e rotação de 1°. Respeitar `prefers-reduced-motion`.

## 9. Acessibilidade

- Contraste mínimo AA (4,5:1 para texto, 3:1 para componentes).
- Foco sempre visível. Navegação completa por teclado na grade, no Kanban (mover cartão por atalho) e nos modais (foco preso, `Esc` fecha).
- Rótulos e `aria-*` em todos os campos, abas, chips e botões só de ícone.
- Tamanho mínimo de alvo de toque: 40 px.

## 10. Voz e microtexto

Português do Brasil, direto e cordial. Verbos de ação nos botões ("Salvar edital", "Enviar para a diretoria", "Exportar CSV"). Mensagens de erro dizem **o que houve e o que fazer**. Datas `dd/mm/aaaa`, moeda `R$ 1.234,56`.
