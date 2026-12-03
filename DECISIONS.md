# Decisões e suposições

Registro do que foi decidido sem consulta, para o Igor revisar. Cada item diz o que foi feito e como mudar.

## Pendências do prompt adotadas como padrão

| # | Ponto | Decisão adotada | Onde mudar |
|---|---|---|---|
| 2 | Semana de acompanhamento | Segunda a domingo, `America/Sao_Paulo` | fase 2 |
| 3 | Quem vê métricas de uma pessoa | A própria pessoa, direção, PM e coordenadores das equipes dela. Admin técnico **não** vê. | `public.acompanha()` |
| 4 | Quem concede acesso | Diretor, PM e admin em qualquer equipe; coordenador só nas que coordena | `public.pode_conceder()` |
| 5 | Padrão ao entrar numa equipe | Operador nela, sem acesso nas demais | `aprovar_solicitacao()` e Administração → Equipes |
| 6 | Prazo "hoje" | Continua aberto até o fim do dia | fase 5 |
| 7 | Credenciais | Nenhuma senha no código; admin inicial por `.env` + `npm run admin:create` | `scripts/create-admin.ts` |

## Fase 0

1. **Pessoa ≠ login.** A tabela `pessoas` existe independente do Supabase Auth (`user_id` opcional). Assim o seed carrega o organograma sem e-mails nem senhas, e a aprovação de uma solicitação **vincula** o login a uma pessoa existente (com sugestão pelo nome) ou cria uma nova.
2. **Usuário vira e-mail técnico.** O Supabase Auth exige e-mail; o login usa `<usuario>@usuarios.hip.local` (domínio configurável em `VITE_USERNAME_EMAIL_DOMAIN`). Exige **Confirm email desligado** no Supabase. Usuários são normalizados: minúsculas, sem acento, espaço vira ponto.
3. **Solicitar acesso = cadastro no Auth + solicitação pendente.** Um gatilho em `auth.users` cria a linha em `solicitacoes_acesso`. Enquanto não houver pessoa vinculada, a RLS não deixa o solicitante ver nada além da própria solicitação.
4. **Admin técnico (`admin`) tem acesso total às equipes e à administração, mas não é liderança**: não entra no Acompanhamento nem vê métricas de outras pessoas.
5. **Gestão (nível 3) é derivada, não concedida**: vem do cargo (direção, PM, admin), da coordenação da equipe ou de ser líder da equipe com cargo diferente de Membro. Isso implementa a regra do Kanban atual ("o líder precisa ter o cargo Líder de Equipe para personalizar o quadro"). A matriz de acesso mostra esses casos como "Gestão" e não deixa editar.
6. **Cargos de liderança só por quem tem acesso total.** Coordenador atribui apenas Membro e Líder de Equipe; Coordenador(a), PM, Diretor(a) e Admin só direção, PM ou admin. Ninguém altera o próprio cargo pela interface. Garantido por gatilho no banco (`tg_pessoas_protecao`).
7. **Coordenador gere pessoas das suas equipes e as não alocadas**, para conseguir trazer Eduardo, Amanda, Bruno e Pedro para uma equipe.
8. **Hierarquia em tabela própria** (`hierarquia`: líder direto e coordenador por pessoa), preenchida no seed a partir do organograma: Cristian → Bianca; Igor e Bia → Cristian; líderes → coordenador da equipe; Giovana → Caio (líder direto) e Igor (coordenador). Editável em Acessos → Pessoas.
9. **Líder também é membro da equipe** no seed. Bia é coordenadora e líder de Administração e Comercial e de RH.
10. **Auditoria por gatilho** em pessoas, equipes, membros, coordenação, acessos e hierarquia, mais as decisões de solicitação. Ninguém escreve direto no `audit_log`. Leitura: admin, direção, PM e coordenação.
11. **Cores das equipes** (escolha minha, editáveis em Administração → Equipes): Tech `#234993`, Dados `#26B4D3`, Marketing `#F59E0B`, Adm. e Comercial `#34A853`, RH `#0F766E`. As cores por pessoa da direção vêm do DESIGN.md.
12. **Tipografia:** Sora (títulos) e Manrope (corpo), como no Kanban de referência, empacotadas via `@fontsource` (sem depender do Google Fonts). Corrigido em 03/12 após ler `reference/kanban/src/styles.css`; antes usava Plus Jakarta Sans por suposição.
13. **Testes de RLS com PGlite** em vez de Supabase local, porque não há Docker nesta máquina. O "auth" do Supabase é simulado (`auth.users`, `auth.uid()`, papéis `anon`/`authenticated`).
14. **Ferramentas por equipe:** na fase 0 a montagem é uma constante no código (Dados → Planilha Mãe). Na fase 3 vira a tabela `espaco_ferramentas`.
15. **Notificações:** o sino conta solicitações de acesso pendentes para quem concede. As notificações do Kanban entram na fase 1.

## O que falta da parte do Igor

- `reference/kanban/`: código do Kanban (export do Lovable para o GitHub). Sem ele, a fase 1 seria uma reconstrução a partir da descrição, e os tokens do DESIGN.md não podem ser conferidos.
- `reference/csv/`: CSVs das abas da planilha e o CSV de exemplo da plataforma (fases 5 a 8).
- Vocabulários aceitos pela plataforma (ponto 1 do prompt).
- Acesso ao repositório `Igor-Hip/hip-interno` (o push daqui falhou: veja o resumo da entrega).
