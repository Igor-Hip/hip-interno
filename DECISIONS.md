# Decisões e suposições

Registro do que foi decidido sem consulta, para o Igor revisar. Cada item diz o que foi feito e como mudar.

## Pendências do prompt adotadas como padrão

| # | Ponto | Decisão adotada | Onde mudar |
|---|---|---|---|
| 2 | Semana de acompanhamento | Segunda a domingo, `America/Sao_Paulo` | `src/lib/periodos.ts` e funções SQL de métricas |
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
14. **Ferramentas por equipe:** viraram a tabela `espaco_ferramentas` na fase 3.
15. **Notificações:** o sino mostra as notificações do Kanban (tabela `notificacoes`, só as próprias) e, para quem concede acesso, as solicitações pendentes.

## O que falta da parte do Igor

- `reference/csv/`: CSVs das abas da planilha e o CSV de exemplo da plataforma (fases 5 a 8).
- Vocabulários aceitos pela plataforma (ponto 1 do prompt).

## Fase 1 — Kanban

Decidido com o Igor em 03/12: na esteira decidem **direção (Bianca) e PM (Cristian)**; coordenadores **veem a fila toda** sem decidir; os demais (inclusive admin) veem só o que enviaram. Analytics: direção e PM veem todas as equipes, coordenador só as que coordena, admin técnico não vê. O Kanban de referência não tinha tarefas reais, então os quadros começam vazios.

1. **Quadro padrão por gatilho.** Toda equipe (inclusive as criadas depois) nasce com as colunas A fazer, Em andamento, Revisão e Concluído (esta marcada como concluída) e as prioridades Baixa, Média, Alta e Urgente, com as cores do Kanban de referência.
2. **Quem faz o quê no quadro** segue o nível na equipe: leitor vê e comenta; operador cria, edita, move e exclui tarefas; gestão (líder com cargo de líder, coordenação, direção, PM, admin) também personaliza colunas, prioridades e "mover para concluída ao aprovar". Nome e cor da equipe só mudam por quem concede acesso nela (o líder vê o aviso na aba Equipe do "Personalizar quadro").
3. **Campos protegidos.** Situação de aprovação, autor, equipe e colaboração só mudam pelas funções do banco (`decidir_aprovacao`, `decidir_colaboracao`). A coluna precisa ser do quadro da própria equipe. Entrar numa coluna concluída grava `concluida_em`; sair dela apaga.
4. **Excluir coluna** leva as tarefas para a primeira coluna não concluída restante; o quadro nunca fica sem coluna. (No Kanban antigo as tarefas ficavam "sem coluna".)
5. **Esteira com dois tipos:** *Aprovação* (aprovar, reprovar ou pedir ajustes) e *Decisão* (escolher uma de 2 a 6 opções). O envio tem contexto, urgência, "precisa até" e anexos (bucket privado `anexos`, até 20 MB por arquivo, aberto por link temporário de 5 min). Reprovar e pedir ajustes exigem parecer. Nada é apagado: decisões viram histórico. Uma tarefa só pode ter uma solicitação pendente por vez.
6. **Ordem da fila:** urgência (urgente → baixa) e, dentro dela, a mais antiga primeiro. O Kanban antigo usava só a ordem de chegada.
7. **Retrato da tarefa na solicitação.** Aprovações e colaborações guardam o título (e a equipe) no envio, porque quem vê a esteira ou recebe um pedido nem sempre tem acesso à equipe da tarefa. O link "abrir tarefa" só aparece para quem tem acesso.
8. **Colaboração:** quem decide é o líder ou a coordenação da equipe convidada (nível gestão nela). Aceita, a tarefa aparece no quadro convidado, onde operadores editam tudo menos a coluna, a prioridade e a exclusão (são do quadro dono). No quadro convidado o cartão fica na coluna de mesmo nome, ou na concluída se já estiver concluída, ou na primeira.
9. **Eventos de atividade** são gravados pelo banco (criação, atribuição, movimento, conclusão, edição, subtarefas, comentários, esteira, colaborações) e ninguém escreve direto. A pessoa vê os próprios; direção e PM veem todos; coordenador vê os das equipes que coordena. Admin não vê os dos outros. O evento de uma tarefa colaborativa conta para a equipe dona.
10. **Notificações** (gravadas pelo banco, nunca pelo cliente): tarefa atribuída, comentário (para responsável e autor), nova solicitação na esteira (direção e PM), decisão (para quem enviou), pedido e resposta de colaboração. Ninguém é notificado da própria ação.
11. **Prazo no cartão** usa as cores da Planilha Mãe com texto e ícone: vencido vermelho, menos de 7 dias laranja, 7 a 30 amarelo, mais de 30 verde; "hoje" ainda está no prazo. Tarefa concluída fica neutra.
12. **Mover por teclado:** com o cartão focado, Alt + ← / → muda de coluna; Enter abre.
13. **Comentários** na tarefa (novidade em relação ao Kanban antigo). Cada um apaga só os próprios.
14. **Analytics** usa os eventos (não o estado atual das tarefas), filtrável por equipe e por 7, 30 ou 90 dias, com tabela por equipe e por pessoa ao lado dos gráficos. O pacote de gráficos (recharts) só é baixado por quem abre o Analytics.
15. **Tempo real:** o quadro, as subtarefas e as notificações se atualizam sozinhos (Supabase Realtime, com a RLS filtrando).

## Fases 2 a 4 — Perfis, Acompanhamento, espaços e manuais

Pedido do Igor em 03/12: seguir direto até o fim da fase 4 ("vamos lapidando os espaços"); manuais só por **arquivo anexado** (a HIP já tem os arquivos), por **coordenação em diante**; equipes com **indicadores de entrega do Kanban e metas** definidas pela coordenação em diante.

**Perfis e Acompanhamento (fase 2)**

1. **Métricas calculadas no banco** por funções que só devolvem quem a pessoa logada acompanha (`acompanha()`): a própria pessoa, direção e PM (todos), coordenador (membros das equipes que coordena). Admin vê só as próprias. Definições no README.
2. **"Concluídas" conta para o responsável** do cartão (sem responsável, para quem moveu). "Em atraso" é uma foto de agora, não do período.
3. **Foto de perfil por envio de arquivo** (bucket público `fotos`, até 5 MB, PNG/JPG/WebP, cada pessoa só grava na própria pasta; coordenação pode trocar a de quem gere). O link fica público para o `<img>` funcionar sem login extra; não há dado sensível na foto.
4. **Organograma** em Geral → Organograma, gerado do "líder direto" de cada pessoa; quem não tem líder aparece num bloco à parte.
5. **Acompanhamento**: filtros de equipe, pessoa e período (semana atual, passada, 30 dias, personalizado); tendência compara com o período anterior de mesma duração; exporta CSV (UTF-8 com BOM). Cada abertura grava uma linha no `audit_log`. Os gráficos por equipe usam azul e ciano (paleta validada para daltonismo) em vez das cores das equipes, que falham nesse teste.

**Espaços das equipes (fase 3)**

6. Abas do espaço: **Visão geral** (avisos, membros, responsáveis), **Indicadores e metas**, **Quadro**, **Ferramentas**, **Manuais**.
7. **Avisos**: líder e acima publicam, fixam e apagam; quem tem acesso lê.
8. **Indicadores de entrega** vêm do quadro da equipe: criadas, concluídas, entregues no prazo, taxa de conclusão, em atraso, em aberto e aprovadas pela diretoria, com período escolhido e gráfico das últimas 8 semanas. Qualquer pessoa com acesso à equipe vê (são números da equipe, não por pessoa).
9. **Metas**: coordenação da equipe, direção, PM e admin criam, editam, arquivam e excluem (mesma regra de quem concede acesso). Cada meta escolhe um indicador, um alvo e um período (semanal, mensal, trimestral ou datas fixas) e mostra "Atingida", "No ritmo", "Abaixo do ritmo", "Não atingida" ou, para atraso, "Acima do limite".
10. **Ferramentas montáveis**: o registro fica no código (`src/core/ferramentas.ts`); a coordenação monta e desmonta no espaço. Dados começa com Planilha Mãe e Importador de CSV. O menu da Planilha Mãe ainda usa o nível em Dados; passa a seguir as montagens quando a ferramenta existir (fase 5).

**Manuais (fase 4)**

11. **Manual = arquivo anexado** (PDF, Word, planilha etc., até 50 MB, bucket privado `manuais`, aberto por link temporário). Sem editor de texto rico nem link externo, conforme o pedido. Também não gerei os manuais-exemplo sobre o sistema que o prompt sugeria: vocês já têm os arquivos.
12. **Quem anexa e edita**: coordenação, PM, direção e admin. Coordenador só põe manual no espaço das equipes que coordena.
13. **Escopos** (um manual pode ter vários): geral (todos, e aparece em "Meu perfil"), equipe (quem tem acesso à equipe) e ferramenta (quem tem acesso a um espaço que monta a ferramenta).
14. **Situação**: rascunho e arquivado só aparecem para quem edita manuais.
15. **Versões**: trocar o arquivo cria nova versão; as anteriores ficam no histórico e podem ser restauradas (vira uma versão nova).
16. **Favoritos** por pessoa; **"Li e entendi"** para manuais obrigatórios, por versão (arquivo novo pede nova confirmação). Quem edita manuais vê quem confirmou.

## Ajustes pós-fase 4 (feedback do Igor, 03/12)

- **Manuais em grupos.** A página Manuais mostra os grupos "Geral" e um por equipe (e, se houver, por ferramenta). Quem anexa (coordenação em diante) organiza arrastando o manual entre grupos ou pelo botão de grupos do cartão; um manual pode ficar em mais de um grupo. Coordenador só usa os grupos das equipes que coordena (a RLS de `manual_escopos` já garantia). Sem migração nova.
- **Organograma.** Visível para todos. Cada pessoa fica abaixo do líder direto; sem líder direto, abaixo do coordenador (ex.: Caio abaixo de Igor, Giovana abaixo de Caio). Cada nó recolhe e abre; o estado fica no navegador, por pessoa logada, e só muda a visão de quem recolheu.
- **Edição pelo perfil.** Clicar no nome abre o perfil. Para coordenação em diante, cada nó tem os botões "Abrir perfil" e "Editar", que abre no perfil o diálogo "Cargo e hierarquia" (cargo, situação, líder direto, coordenador). A permissão continua no banco (`pode_gerir_pessoa`). Equipes da pessoa seguem em Administração → Equipes.

## Fase 5 — Planilha Mãe (núcleo)

- **Não depende dos CSVs.** A fase 5 usa só as definições do prompt (5.2 a 5.7). Os CSVs de `reference/csv/` e os vocabulários da plataforma ficam para importação/exportação (fase 6) e migração (fase 8).
- **Categoria, Estado e Leis guardam vários valores** (`text[]`). A planilha usa um valor por célula, mas a plataforma aceita vários (`industrias`, `estados_uf`, `leis_incentivo`); assim a importação não perde nada. Na grade aparecem separados por vírgula.
- **Regiões** ("REGIÃO SUL" etc.) ficam como valor da lista Estado; a expansão para UFs acontece só na exportação (fase 6).
- **Situação**: gatilho ao salvar + `pg_cron` diário às 03:00 de São Paulo (06:00 UTC). Prazo igual a hoje continua aberto (ponto 6 do aviso inicial). Prazo vazio conta como aberto e aparece no painel de qualidade.
- **Linhas protegidas**: líder e acima (nível 3 na ferramenta) editam, conforme 5.11. O gatilho barra o resto mesmo que a RLS deixe passar a atualização. A flag é definida pela migração da fase 8.
- **Regras de preenchimento** são avaliadas no navegador (formulário, edição na grade e, na fase 6, importador). O banco garante o essencial: título e site obrigatórios, prazo contínuo sem data, mínimo ≤ máximo, título sem espaços sobrando.
- **Parser de valor** roda no navegador ao salvar e preenche `trt_maior_valor`, `trt_moeda` e `trt_obs_incentivo`. Os campos da plataforma (`moeda`, `valor_minimo`, `valor_maximo`) são completados pelo parser só quando estão vazios. Moeda "$" sem prefixo é lida como USD. "mil", "milhão" e "bilhão" multiplicam o número.
- **CONVERT BRL** (cotação do dia) fica para a fase 7, junto com a `vw_clean_db`, porque depende de uma API de câmbio e só alimenta o Looker.
- **Listas iniciais**: as da seção 5.2. "Tipo de Incentivo" ganhou sugestões genéricas (Bolsas, Subvenção, Patrocínio, Prêmio, Financiamento) **(suposição)**; "Países" começa só com Brasil e aceita novos valores no campo. "Categoria (Plataforma)" entra desativada (valor legado).
- **Fonte** vem preenchida com o nome de quem cadastra quando ele está na lista.
- **Menu**: Planilha Mãe e Listas e regras agora seguem o nível nas ferramentas montadas (não mais o nível na equipe Dados). Montar a ferramenta em outro espaço dá acesso a quem tem nível lá.
- **Duplicados**: aba criada, detecção e ações na fase 6.

## Fase 6 — CSV, duplicados e desfazer lote

- **Feita sem o CSV de exemplo em `reference/csv/`.** O formato veio inteiro do prompt (5.9: colunas, ordem, BOM, aspas, `|`, datas, linha de exemplo). O teste `tests/unit/csv.test.ts` gera exatamente a linha de exemplo do prompt e reimporta o arquivo. Quando o arquivo real chegar, vale rodar uma importação de conferência.
- **Vocabulários da plataforma** continuam em aberto. Ficaram como mapeamentos editáveis, marcados como **suposição**: `PF → pf`, `PJ → pj`, `continuo → continuous` (tipo_prazo) e `vencido → expired` (status). Confirmados pelo exemplo: `Ambos → pf_pj`, `data → date`, `aberto → active`, `Rouanet → Lei Rouanet`. Sem mapeamento, o valor vai como está (Categoria → industrias com os mesmos nomes, Tipo de Incentivo → categorias). A exportação avisa quando há suposições.
- **Validação da exportação**: erro tira a linha do arquivo (título vazio, site ou PDF sem http/https, mínimo > máximo, PJ/PF ou situação sem mapeamento, valor contendo `|`); "sem prazo" é só aviso. Cada problema tem atalho para corrigir.
- **Candidato a duplicado não entra na tabela de editais**: fica em `editais_duplicados.dados` até a decisão, então nunca aparece em Geral/Vencidos nem na exportação. "Manter os dois" cria o edital como filho do original (`parent_id`, equivalente ao trt_ID_Pai).
- **Mesclar**: o original manda; o candidato só preenche campos vazios, e listas viram a união. Data de Add, Subiu no Site e proteção não mudam.
- **Duplicados no próprio arquivo** (mesmo site em duas linhas) também vão para a aba Duplicados, sem original.
- **Importação da plataforma**: `paises` decide Nacional/Internacional/Ambos (só Brasil = Nacional); UFs que formam uma região inteira voltam a ser a região; `status` é ignorado (a situação vem do prazo); como a plataforma não tem o texto livre de valor, o importador monta "BRL 10.000 a 50.000" na coluna Valor do incentivo. Hub e Fonte podem ter um padrão por arquivo.
- **Desfazer lote** apaga os editais do lote (inclusive edições feitas depois neles e os "mantidos" vindos dos duplicados do lote) e os candidatos pendentes. O lote continua no histórico como "desfeito".
- **Codificação**: UTF-8 com ou sem BOM; se o arquivo não for UTF-8 válido, lemos como Windows-1252 (Excel antigo) e avisamos na tela.
- **Teste no banco remoto** deixou um lote "zz.csv" desfeito no histórico (oculto por padrão) e um lote de exportação de teste. Não há editais de teste sobrando.

## Detector de duplicados por pontuação (pedido do Igor, 03/12)

- **Pontuação de 0 a 100 somando sinais**, igual no banco (`pontuar_duplicidade`) e no navegador (`pontuarPar`); um teste confere que os dois dão o mesmo número. Pesos padrão: título parecido 45, mesmo site 55 (ou só o mesmo domínio 10), mesmo PDF 50, contato 15, prazo igual 15 (até 3 dias, ou os dois contínuos, vale metade), mesmo valor 15, descrição parecida 15 e hub 5. Título e descrição pontuam conforme a semelhança: título de 50% a 90% parecido, descrição de 40% a 80%. Antes de comparar, o título perde acentos, maiúsculas e pontuação, então "Prêmio Cultura Viva - 2026" e "premio cultura viva 2026" ficam iguais.
- **Limites**: a partir de 40 pontos o sistema avisa ("possível duplicado"); a partir de 70 é "muito provável". Pesos e limites ficam em Listas e regras → Detector de duplicados (líder e acima editam).
- **Onde roda**:
  - No cadastro.
  - Na edição, quando muda título, site ou PDF.
  - Na importação, contra a base e dentro do próprio arquivo.
  - Pelo botão "Varrer a base" na aba Duplicados, que acha duplicatas que já estão na planilha, como as da carga inicial.
- **Revisão**: o aviso mostra até 3 candidatos com a pontuação e o motivo, e um botão "Comparar" abre os dois lado a lado (verde = igual, azul = parecido). As opções são:
  - Enviar para revisão (aba Duplicados).
  - "Não é o mesmo", que grava o par em `pares_distintos` para não voltar a acusar.
  - Voltar e revisar.
- **Pontuação alta (≥ 70)**: operador não pode ignorar, só enviar para revisão; líder e acima confirmam que não é o mesmo. Isso é uma trava de tela, não de RLS. Duplicidade é qualidade de dado, não permissão, e o operador já pode inserir editais.
- **Na aba Duplicados**:
  - "Mesclar" no par vindo da varredura preenche o original e exclui o candidato.
  - "Não é o mesmo" pode marcar "outro ciclo do mesmo edital", que liga o candidato ao original como filho. Antes, "manter os dois" sempre ligava; agora só liga quando essa opção é marcada.
  - Candidato protegido só é excluído por líder e acima.
- **Repetidos dentro do arquivo** ficam ligados à linha que entrou no mesmo lote, para aparecerem na comparação. Para não comparar tudo com tudo, só são pontuadas linhas que dividem o domínio do site ou 2 ou mais palavras do título; palavras comuns como "edital", "programa" e "prêmio" não contam.

## Fase 7 — Looker como ferramenta (decisão do Igor, 03/12)

- **O Looker virou uma ferramenta do espaço**, a `paineis-looker`, montável como as outras. A equipe de Dados já vem com ela. Montada, ela cria a aba **Painéis** no espaço, onde ficam os relatórios do Looker Studio.
- **Janela de navegador**: cada painel abre numa moldura no estilo de portfólio (bolinhas, barra de endereço com cadeado), com recarregar, tela cheia e abrir em nova aba. Os painéis aparecem como abas no topo.
- **Permissões (RLS em `paineis_looker`)**: quem tem acesso à equipe vê os painéis; operador e acima adicionam, editam e removem. Só funciona em espaço que montou a ferramenta. O banco só aceita links `https://lookerstudio.google.com/embed/...`, para não virar uma janela para qualquer site. A tela converte o link normal do relatório, ou o código `<iframe>`, para esse formato.
- **Ficou de fora, por ora**: `vw_clean_db`, CONVERT BRL e o papel somente leitura para o Looker ler o banco direto. Os painéis podem usar as fontes que a equipe de Dados já usa (por exemplo, Planilhas Google). Se quiserem o Looker lendo os editais do sistema, isso volta como tarefa à parte. O papel de banco exige uma senha que o Igor cria no painel do Supabase.
- **`reference/csv/` fica fora do Git** (tem contatos). A carga inicial (fase 8) será feita a partir de lá, com relatório de simulação antes de gravar.

## Ferramentas por link no espaço da equipe (pedido do Igor, 03/12)

- Líder e acima (nível gestão na equipe) cadastram ferramentas com nome, link e descrição em `ferramentas_link`; todos com acesso à equipe veem. "Abrir" leva ao link numa nova aba (muitos sites não deixam abrir dentro de outro site). Link sem `https://` é completado.
- As ferramentas do sistema (Planilha Mãe, Importador, Painéis) continuam montáveis por quem concede acesso na equipe.

## Fase 8 — Carga da planilha (03/12)

- **Fonte**: `reference/csv/Editais - Geral_2026.xlsx`, lido direto (sem exportar CSV por aba), com `scripts/migrar-planilha.ts`. Os valores passam pelas mesmas funções do importador: conversão, regras, valor tratado e pontuação de duplicados. "-" conta como vazio.
- **Resultado gravado**:
  - 2.883 editais: 1.112 abertos e 1.771 vencidos. A situação vem do prazo, o que corrige os vencidos que nunca saíram do Geral.
  - 453 protegidos (linhas 2 a 454 do Geral).
  - 21 embaixadas e 115 HUBs.
  - 777 pares pendentes na aba Duplicados, 299 com pontuação alta.
  - 14 lotes "Migração inicial".
- **Aba Vencidos com dois formatos**: o antigo de 13 colunas (5.5) e linhas coladas no formato do Geral com "Área de abrangência" na frente (17 colunas). O formato é detectado linha a linha, pela coluna onde está o site.
- **2.067 linhas de Vencidos eram cópias idênticas de linhas do Geral** (mesmo título normalizado, mesmo site e mesmo prazo). Não foram importadas, porque no sistema Vencidos é só um filtro do prazo. Elas estão listadas em `reference/csv/relatorio-migracao.json`. Das demais, entraram 96.
- **Rejeitadas: 60 linhas** sem título ou sem site (2 do Geral, 58 de Vencidos). Estão nos lotes e podem ser baixadas na tela de lotes do importador.
- **Repetidos dentro da planilha não foram resolvidos automaticamente**: viraram pares na aba Duplicados, para a equipe decidir (Mesclar ou "Não é o mesmo"). A única exceção são as cópias da aba Vencidos, explicada acima.
- **Avisos relatados e não corrigidos**:
  - "Internacional exige país": cerca de 3.100 linhas. A planilha não tinha a coluna País.
  - Fonte fora da lista: cerca de 3.500 linhas. Os nomes de Fonte da planilha não batem com a lista de Fonte.
  - Categoria, Estado ou Lei fora da lista: cerca de 240 linhas.
  - Os números completos estão no relatório.
- **HUBs**: "Data de verificação" era `00/00/0000` em todas as linhas e ficou vazia.
- **Ajuste no detector**: sem semelhança de conteúdo (título, descrição ou PDF), a pontuação para em "possível". Mesmo site de listagem, mesmo contato e mesmo prazo davam "muito provável" para editais diferentes, como os vários editais de um mesmo portal.
- **Desempenho**:
  - As políticas de `editais` agora calculam o nível uma vez por consulta, e não uma vez por linha.
  - O detector busca candidatos só pelos índices (site, título e contato).
  - Com a base real, o detector levava mais de 8 s e estourava o tempo limite. Agora leva cerca de 0,3 s.

## Usuários e logins (pedido do Igor, 11/12)

- **Admin do sistema separado do cargo** (`pessoas.admin_sistema`): dá acesso total, ou seja, todas as equipes com nível gestão, Acessos, Administração e gestão de logins. A posição no organograma não muda. O Igor é admin do sistema e continua **Coordenador**. A marcação só é dada ou tirada por outro admin do sistema, nunca na própria pessoa. O cargo "Admin" continua existindo, mas não é mais necessário para isso.
- **Logins criados pela administração**:
  - Usuário = nome normalizado (por exemplo, "Ítalo" vira `italo`). A senha inicial é passada à pessoa. No primeiro acesso o sistema sugere criar uma senha própria (`user_metadata.trocar_senha`), mas a pessoa pode continuar com a atual (ajuste pedido pelo Igor em 11/12).
  - Pela tela: Acessos → Pessoas → coluna Ações → Criar login ou Redefinir senha. Isso passa pela função `api/usuarios` da Vercel, que usa a chave `service_role` guardada só no servidor e confere `acesso_total()` com o token de quem chama.
  - Pelo script: `SENHA_INICIAL=... npx vite-node scripts/criar-logins.ts --gravar` cria o login de quem ainda não tem.
  - Em 11/12, o script criou os logins das 11 pessoas do organograma.
- **Desligar quem saiu** (`desligar_pessoa`, só acesso total): a pessoa passa a "desligado", sai de equipes, coordenação e acessos, e o login é apagado. O cadastro continua para o histórico.
- **Solicitações**: o gatilho de "Solicitar acesso" também criava solicitação para logins feitos por script (o `origem` chega depois do insert). Agora, quando um login é ligado a uma pessoa, a solicitação pendente dele é apagada. As 12 solicitações sobrando, incluindo a do Igor, foram removidas.
- **Trocar senha a qualquer momento**: botão de chave no rodapé do menu. **Admin redefine a senha** de qualquer pessoa (inclusive de volta para a padrão) em Acessos → Pessoas → Ações, escolhendo se sugere a troca no próximo acesso.

## Metas individuais e interações (pedido do Igor, 11/12)

- **Metas por categoria, no perfil da pessoa** (cartão "Metas do mês"). Categorias iniciais: Editais, Submissões, Posts, Relatórios (tabela `categorias_meta`; quem tem acesso total pode incluir outras direto na tabela). A meta é mensal: vale a partir do mês em que foi definida e se repete até ser alterada.
- **Realizado**: Editais conta sozinho (editais criados à mão no sistema, sem importação). As demais categorias somam os lançamentos do botão **Adicionar progresso** (quantidade, dia e observação; número negativo corrige; o lançamento pode ser excluído).
- **Quem mexe**: definir meta e lançar progresso é do líder de equipe em diante (nível 3 numa equipe da pessoa; direção, PM e admin do sistema em todas), nunca nas próprias metas, salvo acesso total (`lidera_pessoa`). Quem vê segue a regra das métricas (a pessoa e a liderança que a acompanha).
- **Acompanhamento**: novas colunas e KPIs "Editais manuais" e "Interações", no CSV também; novo período "Mês atual", em que aparece a meta de editais ao lado do realizado.
- **Interações** = eventos de tarefa + ações registradas na auditoria (editais, cadastros, listas, metas...), sem contar linhas importadas por planilha. **Tempo de uso foi descartado** a pedido do Igor: nada de rastrear tempo ou tela.
