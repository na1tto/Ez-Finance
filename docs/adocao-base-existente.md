# Adoção de base existente

## Dois caminhos, não um reset

**Clone novo / banco descartável:** usar o Supabase do próprio clone, `project_id = "ez-finance-go"`, CLI 2.120.0 e portas 55321/55322/55323. Seguir o início rápido do README. O banco antigo `ez-finance` permanece independente.

**Base existente com dados:** interromper antes de `migrate-up`. A existência de tabelas com os mesmos nomes não prova compatibilidade, e uma baseline não é um procedimento automático de upgrade. Não executar reset, drop, recriação de volumes, `db push` remoto ou cópia de dados para o Git. Esta etapa documenta um roteiro de adoção, não afirma que uma base tenha sido migrada.

## Checklist antes de qualquer alteração

1. Identificar explicitamente projeto, instância, portas, responsável e se a base é descartável. Confirmar que nenhum comando atingirá o projeto remoto ou o Supabase externo antigo por diretório/ambiente herdado.
2. Obter backup com procedimento do responsável, incluindo os componentes necessários de Auth e dados financeiros, e demonstrar restauração em ambiente isolado. Guardar backup fora do repositório e controlar acesso; não anexar dumps ao PR.
3. Comparar em uma cópia isolada o histórico em `supabase/migrations/` com o schema real: tipos, colunas, defaults, checks, FKs, índices, funções, triggers, grants, papéis e políticas RLS. Incluir `auth.uid()` e vínculo dos lançamentos aos usuários, não apenas `public` sem Auth.
4. Verificar invariantes do produto: centavos inteiros, datas civis, categorias aceitas, chaves/UUIDs e semântica de criação/replay. Preservar contratos e dados existentes; qualquer divergência precisa de decisão e migration revisada.
5. Inspecionar o histórico de migrations da instância. Se a base já equivale exatamente à baseline, decidir com o responsável como registrar a versão como aplicada sem reaplicar DDL. Não fornecer/aplicar `migration repair` de forma cega: ele muda histórico, não demonstra equivalência de schema.
6. Se houver divergência, escrever migration incremental e prova de preservação dos dados. Reproduzir na cópia restaurada; não editar retroativamente migrations já aplicadas. Não manter um segundo histórico golang-migrate junto ao Supabase.
7. Validar login dedicado, `NOINHERIT`, membership apenas em `authenticated`, sem superuser/BYPASSRLS/grants diretos financeiros. A API continua definindo papel/claims locais dentro da transação. Credencial administrativa só serve ao provisionamento controlado, nunca à execução da aplicação.
8. Executar provas com duas contas fictícias em ambiente isolado: visibilidade própria, isolamento cruzado, validações financeiras, replay de criação, edição/exclusão e reconciliação de comprovantes. Confirmar ausência de fixtures residuais e que o upgrade repetido não altera o banco.
9. Registrar comandos sanitizados, versões, resultados reais, diferenças aprovadas, backup/restauração, plano de recuperação e responsável. Consulte o [relatório histórico da fundação](historico/prova-fundacao-engenharia.md) como referência. Somente então autorize a janela de adoção.

## Segurança e recuperação

Uma migration parcialmente aplicada ou um histórico divergente exige diagnóstico antes de repetir. Não apagar linhas do histórico para forçar sucesso. Se a estratégia falhar, usar o plano de restauração previamente testado; não assumir que um SQL `down` recupera dados destruídos. Tokens, senhas, URLs com credenciais, dados financeiros reais e saídas completas de status não entram no relatório.

Não há comando de adoção automática neste documento. A decisão de executar em qualquer base com dados pertence ao responsável e exige aprovação específica. A base externa não recebeu gravações nesta tarefa; somente contagens agregadas e versões de migrations foram consultadas para confirmar sua preservação, sem ler dados de contas ou lançamentos.
