# Sistema interno da HIP

Aplicação web única da HIP Global: Kanban das equipes com a esteira de aprovação da diretoria, Planilha Mãe de editais, perfis, acompanhamento da liderança, espaços por equipe e manuais.

- **Frontend:** React 18 + Vite + TypeScript estrito + Tailwind + componentes no padrão shadcn/ui + TanStack Query.
- **Backend:** Supabase (Auth, Postgres com RLS). Toda permissão é aplicada no banco.
- **Identidade visual:** [DESIGN.md](DESIGN.md). Decisões e suposições: [DECISIONS.md](DECISIONS.md).

## Situação

| Fase | Conteúdo | Situação |
|---|---|---|
| 0 | Base: login Usuário/Senha + Solicitar acesso, registro de módulos e menu, papéis, hierarquia, níveis por equipe, tela de Acessos, seed do organograma | **pronta** |
| 1 | Kanban portado da referência, esteira, colaborações, eventos, Analytics | aguarda `reference/kanban/` |
| 2 | Perfis com métricas e Acompanhamento | — |
| 3 | Abas por equipe com ferramentas montáveis | base pronta na fase 0 |
| 4 | Manuais | — |
| 5–8 | Planilha Mãe, CSV, Looker, migração | aguarda `reference/csv/` |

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

## Looker Studio

Chega na fase 7 (view `vw_clean_db` e papel somente leitura). A conexão será documentada aqui.

## Definições das métricas

Chegam com o Kanban (fase 1) e o Acompanhamento (fase 2). Semana: segunda a domingo, fuso `America/Sao_Paulo`.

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
