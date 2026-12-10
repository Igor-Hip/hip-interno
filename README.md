# Sistema interno da HIP

Aplicação web única da HIP Global: Kanban das equipes com a esteira de aprovação da diretoria, Planilha Mãe de editais, perfis, acompanhamento da liderança, espaços por equipe e manuais.

- **Frontend:** React 18 + Vite + TypeScript estrito + Tailwind + componentes no padrão shadcn/ui + TanStack Query.
- **Backend:** Supabase (Auth, Postgres com RLS). Toda permissão é aplicada no banco.
- **Identidade visual:** [DESIGN.md](DESIGN.md). Decisões e suposições: [DECISIONS.md](DECISIONS.md).

## Situação

| Fase | Conteúdo | Situação |
|---|---|---|
| 0 | Base: login Usuário/Senha + Solicitar acesso, registro de módulos e menu, papéis, hierarquia, níveis por equipe, tela de Acessos, seed do organograma | **pronta** |
| 1 | Kanban portado da referência, esteira, colaborações, eventos, Analytics | **pronta** |
| 2 | Perfis com métricas, organograma e Acompanhamento | **pronta** |
| 3 | Espaços das equipes: avisos, indicadores e metas, quadro, ferramentas montáveis | **pronta** |
| 4 | Manuais (arquivos anexados, versões, favoritos, "Li e entendi") | **pronta** |
| 5 | Planilha Mãe (núcleo): editais, abas, formulário rápido, edição na grade, listas e regras, cores de prazo, situação e job diário | **pronta** |
| 6 | Importação e exportação de CSV, duplicados, desfazer lote, mapeamentos e perfis | **pronta** (mapeamentos marcados como suposição aguardam a plataforma) |
| 7 | Looker como ferramenta do espaço (painéis em janela de navegador) | **pronta** |
| 8 | Carga da planilha atual (`scripts/migrar-planilha.ts`) | **feita** em 03/12 |

## Como rodar

Pré-requisitos: Node 20+ e um projeto no [Supabase](https://supabase.com) (o plano gratuito serve).

```bash
npm install
cp .env.example .env      # preencha as variáveis (abaixo)
npm run dev               # http://localhost:8080
```

### 1. Preparar o Supabase (uma vez)

1. Crie o projeto no painel do Supabase.
2. **Authentication → Sign In / Providers → Email:** desligue **Confirm email**. O sistema usa *usuário* e senha; o e-mail é técnico (`<usuario>@usuarios.hip.local`) e ninguém o recebe.
3. Aplique as migrações e o seed do organograma:

   ```bash
   npx supabase login
   npx supabase link --project-ref <ref-do-projeto>
   npx supabase db push --remote --include-seed
   ```

   O `--remote` é necessário: sem ele, a CLI tenta um Supabase local (Docker).

   Sem a CLI: cole `supabase/migrations/*.sql` e depois `supabase/seed.sql` no SQL Editor, nessa ordem. O seed é idempotente.

### 2. Criar o admin inicial

Preencha no `.env` `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_USERNAME` e `ADMIN_PASSWORD` (mín. 12 caracteres) e rode:

```bash
npm run admin:create
```

O script é idempotente (rodar de novo só atualiza a senha). Com `ADMIN_PESSOA=Igor`, o login é vinculado à pessoa "Igor" do organograma (mantendo o cargo dela) em vez de criar uma pessoa "Administrador".

Depois disso, as outras pessoas usam **Solicitar acesso** no login, e quem concede aprova em **Administração → Acessos**, vinculando o login à pessoa do organograma.

### Variáveis de ambiente

| Variável | Onde | Para quê |
|---|---|---|
| `VITE_SUPABASE_URL` | navegador | URL do projeto |
| `VITE_SUPABASE_ANON_KEY` | navegador | chave pública (anon). A segurança fica na RLS |
| `VITE_USERNAME_EMAIL_DOMAIN` | navegador | domínio técnico do e-mail de login. **Não mude depois que houver usuários** |
| `SUPABASE_SERVICE_ROLE_KEY` | só scripts | chave de serviço. **Nunca** com prefixo `VITE_`, nunca no Git |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_NOME`, `ADMIN_PESSOA` | só scripts | admin inicial |

## Testes

```bash
npm test          # unitários + RLS
npm run typecheck
```

Os testes de RLS (`tests/db/`) sobem um Postgres real em memória com [PGlite](https://pglite.dev), aplicam as migrações e o seed e simulam o `auth.uid()` do Supabase. Não precisam de Docker. Eles cobrem cada papel e cada nível: sem acesso não vê, leitor não escreve, operador de uma equipe não concede em outra, coordenador só age nas equipes que coordena, só liderança acompanha métricas, ninguém escreve direto na auditoria.

`tests/db/paridade.test.ts` garante que a regra de nível usada pela interface (`src/core/permissoes.ts`) dá o mesmo resultado que a do banco (`public.nivel_rank`) para todas as combinações.

## Permissões (resumo)

| Nível na equipe | Efeito |
|---|---|
| 0 · Sem acesso | a aba da equipe nem aparece |
| 1 · Leitor | vê quadro, ferramentas e manuais; comenta |
| 2 · Operador | cria, edita, move, envia para aprovação, solicita colaboração |
| 3 · Gestão | personaliza o quadro, listas e regras, desfaz lotes |

Gestão (3) é implícita: direção, PM e admin em todas as equipes; coordenador nas que coordena; líder da equipe se tiver cargo **Líder de Equipe**. As funções SQL estão em `supabase/migrations/20261202000000_base.sql` (`nivel_rank`, `pode_conceder`, `pode_gerir_pessoa`, `acompanha`).

## Como adicionar uma aba ao menu (manifesto)

Cada aba vive em `src/modules/<nome>/` com um `manifest.ts`. O menu lê todos os manifestos automaticamente (`src/core/modules/registry.ts`). Não é preciso mexer no núcleo.

Exemplo mínimo, `src/modules/relatorios/manifest.ts`:

```ts
import { lazy } from "react";
import { FileBarChart } from "lucide-react";
import type { ModuleManifest } from "@/core/modules/types";

const manifest: ModuleManifest = {
  id: "relatorios",                 // único; igual ao nome da pasta
  label: "Relatórios",
  icone: FileBarChart,
  grupo: "ferramentas",             // geral | ferramentas | equipes | acompanhamento | administracao
  ordem: 30,                        // posição dentro do grupo
  rota: "/relatorios",              // a página atende /relatorios/*
  pagina: lazy(() => import("./Pagina")),
  visivel: { nivelMinimo: { equipe: "dados", nivel: 1 } }, // opcional
};
export default manifest;
```

E `src/modules/relatorios/Pagina.tsx` com `export default function Pagina() { … }`.

Campos de `visivel` (todas as condições informadas precisam valer):

| Campo | Exemplo | Significado |
|---|---|---|
| `cargos` | `["diretor", "pm", "coordenador"]` | só estes cargos |
| `nivelMinimo` | `{ equipe: "dados", nivel: 1 }` | nível mínimo numa equipe (slug), ou `"*"` para qualquer equipe |
| `podeConceder` | `true` | quem concede acesso em alguma equipe |
| `regra` | `(ctx) => ctx.coordena.length > 0` | regra livre |

Outros campos: `subitens` (itens fixos abaixo, como no Kanban), `itensDinamicos(ctx)` (gera itens a partir dos dados, como as abas de equipe) e `oculto` (rota sem item no menu).

**Esconder no menu não é segurança.** Toda tabela nova precisa de RLS e de teste em `tests/db/`.

## Planilha Mãe

- **Abas:** Editais - Geral e Vencidos são a mesma tabela `editais` filtrada por `situacao`; Duplicados, Embaixadas, HUB's, Qualidade e Listas e regras.
- **Situação:** `aberto` enquanto o prazo é hoje ou depois; prazo contínuo e prazo vazio nunca vencem. Recalculada ao salvar (gatilho) e todo dia às 03:00 de São Paulo pelo `pg_cron` (job `editais-situacao-diaria`, função `atualizar_situacao_editais`).
- **Cores do prazo:** vencido `#EA4335`, menos de 7 dias `#FF6D01`, 7 a 30 dias `#FBBC04`, mais de 30 dias ou contínuo `#34A853`; sempre com ícone e texto.
- **Permissões:** nível da pessoa nos espaços onde a ferramenta está montada (`nivel_ferramenta('planilha-mae')`). Leitor vê; operador cria e edita; líder e acima editam linhas protegidas, excluem e mudam listas e regras.
- **Listas e regras:** tabelas `listas` e `regras_preenchimento`. Nada de lista fixa no código. Regras: obrigatório, valor padrão, "precisa ser" e "não deveria ser", com condição opcional e gravidade erro/aviso.
- **Campos tratados:** `trt_maior_valor`, `trt_moeda` e `trt_obs_incentivo` saem do parser de valor (`src/modules/planilha-mae/regras.ts`); `trt_categoria`, `trt_menor_data_deadline` e `trt_deadline_obs` são gerados pelo banco.

### CSV

- **Importar** (Planilha Mãe → Importar CSV, operador e acima): UTF-8 com ou sem BOM (ou Windows-1252), vírgula ou ponto e vírgula. Perfis reconhecidos pelo cabeçalho: "Plataforma HipGlobal" (23 colunas) e "Planilha Mãe" (16 colunas); outros vão para mapeamento manual com sugestão, que pode ser salvo por fonte. Pré-visualização com regras e duplicados antes de gravar; o lote é gravado numa transação (`importar_editais`) e pode ser desfeito por líder e acima (`desfazer_importacao`).
- **Duplicados:** detector por pontuação (0 a 100): título parecido mesmo escrito diferente, site/domínio, PDF, contato, prazo, valor, descrição e hub. Avisa a partir de 40 e marca "muito provável" a partir de 70 (pesos e limites em Listas e regras). Roda no cadastro, na edição, na importação (contra a base e dentro do arquivo) e pelo botão "Varrer a base". Cada aviso tem "Comparar" lado a lado. Ações: Mesclar (o original manda; o candidato preenche vazios e soma listas), "Não é o mesmo" (opcionalmente como outro ciclo, filho do original; o par não volta a ser acusado) e Descartar.
- **Exportar** (líder e acima): perfil "Plataforma HipGlobal" = 23 colunas, UTF-8 com BOM, tudo entre aspas, LF, `|` nos multivalores, datas AAAA-MM-DD, números sem milhar, regiões expandidas em UFs, links do Drive convertidos para download direto. Validação antes de baixar; linhas com erro ficam de fora. Depois do download, pergunta se marca "Subiu no Site = Sim" (`marcar_subiu_no_site`). Lotes em `export_batches`.
- **Mapeamentos** (`mapeamentos_plataforma`): lista interna → vocabulário da plataforma; sem linha, o valor vai como está. Os marcados como suposição precisam ser confirmados com a plataforma.

## Looker Studio

A ferramenta **Painéis (Looker)** é montada no espaço da equipe (Dados já vem com ela) e cria a aba **Painéis**. Operador e acima colam o link do relatório (o da barra do navegador ou o código de incorporação); o sistema converte para o link `/embed/` e só aceita `lookerstudio.google.com`. O relatório abre numa janela de navegador dentro do sistema, com recarregar, tela cheia e abrir em nova aba. No Looker Studio é preciso ativar Arquivo → Incorporar relatório, e quem vê precisa ter acesso ao relatório no Google.

## Definições das métricas

Todas saem da tabela `eventos_atividade` (gravada pelo banco) ou do estado atual das tarefas. Semana: segunda a domingo, fuso `America/Sao_Paulo`. Funções: `metricas_pessoas`, `serie_semanal`, `resumo_esteira`, `indicadores_equipe`, `serie_equipe`.

**Por pessoa** (perfil e Acompanhamento; vê a própria pessoa, direção, PM e os coordenadores das equipes dela):

| Métrica | Definição |
|---|---|
| Tarefas incluídas | Cartões criados pela pessoa no período (evento `tarefa_criada`). Indicador principal. |
| Atribuídas | Vezes em que um cartão passou a ter a pessoa como responsável no período. |
| Concluídas | Cartões que entraram numa coluna marcada como concluída no período e cujo responsável é a pessoa (sem responsável, conta para quem moveu). |
| Em atraso | Agora: cartões com a pessoa como responsável, prazo antes de hoje e não concluídos. |
| Enviadas para aprovação | Solicitações enviadas à esteira pela pessoa no período. |
| Tendência | Tarefas incluídas comparadas ao período anterior de mesma duração (↑ ↓ →). |

**Por equipe** (espaço da equipe; vê quem tem acesso a ela). Contam só os cartões do quadro da equipe:

| Indicador | Definição |
|---|---|
| Criadas | Cartões criados no período. |
| Concluídas | Cartões com data de conclusão no período. |
| Entregues no prazo | Das concluídas que tinham prazo, % concluídas até o dia do prazo. |
| Taxa de conclusão | Concluídas ÷ criadas no período. |
| Em atraso / Em aberto | Agora: não concluídas com prazo vencido / todas as não concluídas. |
| Aprovadas pela diretoria | Aprovações e decisões da esteira no período. |
| Tempo médio na esteira | Média entre envio e decisão das solicitações decididas no período (Acompanhamento). |

**Metas** (coordenação e acima definem no espaço da equipe): escolhem um indicador, um alvo e um período (semana, mês, trimestre ou datas). Metas de quantidade mostram "No ritmo" quando o valor acompanha a fração do período já decorrida; "Em atraso" é meta de máximo.

## Estrutura

```
src/
  core/          autenticação, layout, registro de módulos, permissões, dados da organização
  modules/       uma pasta por aba do menu (manifest.ts + páginas)
  components/ui/ componentes visuais compartilhados
  lib/           cliente Supabase, tipos de domínio, utilitários
supabase/
  migrations/    esquema, funções de autorização e RLS
  seed.sql       organograma aprovado
scripts/         admin inicial
tests/
  unit/          funções puras
  db/            RLS e paridade cliente × banco (PGlite)
public/brand/    logos oficiais
```

## Migração da planilha (fase 8)

Coloque o `.xlsx` da planilha em `reference/csv/` (fora do Git) e rode:

```bash
npx vite-node scripts/migrar-planilha.ts            # simula e grava reference/csv/relatorio-migracao.json
npx vite-node scripts/migrar-planilha.ts --gravar   # grava (entra com ADMIN_USERNAME/ADMIN_PASSWORD do .env)
```

Usa as mesmas regras do importador. Cada bloco vira um lote "Migração inicial · …", que é pulado se já foi gravado e pode ser desfeito na tela de lotes.

## Publicação (Vercel)

No ar em **https://hipglobal-interno.vercel.app** (projeto da conta HIP na Vercel, ligado à `main`).

O `vercel.json` já define build (`npm run build` → `dist`), o redirecionamento das rotas internas para `index.html` e cabeçalhos de segurança.

1. Na Vercel (conta da HIP): importe o repositório `Igor-Hip/hip-interno`. O framework detectado é Vite.
2. Em Settings → Environment Variables, para Production e Preview: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` e `VITE_USERNAME_EMAIL_DOMAIN`, com os mesmos valores do `.env`. **Não** coloque `SUPABASE_SERVICE_ROLE_KEY` nem `ADMIN_PASSWORD`.
3. Faça o deploy. Depois, cada push na `main` publica sozinho.
4. No Supabase → Authentication → URL Configuration: Site URL = endereço da Vercel (ou o domínio próprio).
