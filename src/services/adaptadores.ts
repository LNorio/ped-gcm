/**
 * Adaptadores entre o formato da API PED (chaves em português, com espaço) e os tipos da
 * aplicação (INT-02, INT-03).
 *
 * - Ida (`para<Entidade>`): resposta da API → tipo do domínio. Campos ausentes viram `null`;
 *   listas ausentes viram `[]`.
 * - Volta (`paraCorpo<Acao>`): dados do formulário → corpo da requisição.
 *
 * Este é o único lugar que conhece as chaves da API; componentes e páginas usam só os tipos de
 * `src/types/dominio.ts`.
 */

import {
  type Acesso,
  type AnexoDadoExterno,
  type AjusteMetas,
  type AlertaDashboard,
  type AlertaFaixasDashboard,
  type Apontamento,
  type Auditoria,
  type Calculo,
  type Coleta,
  type ComponenteIndicador,
  type ComposicaoIndicador,
  type DadoExterno,
  type DadosDashboard,
  type Dashboard,
  type DashboardDoIndicador,
  type Faixa,
  type Fechamento,
  type Filial,
  type HistoricoMeta,
  type Indicador,
  type IndicadorDoApontamento,
  type IntegracaoDoIndicador,
  type JanelaRetroativa,
  type MetaDaFilial,
  type MetaPorFilialIndicador,
  type NovaTabelaFaixas,
  type NovoApontamento,
  type NovoDadoExterno,
  type FonteMeta,
  type IntegracaoDoDadoExternoDoIndicador,
  type NovoIndicador,
  type OrigemMeta,
  type OrigemTipo,
  type Perfil,
  type Periodicidade,
  type Periodo,
  type Preenchimento,
  type ProblemaIndicador,
  type Progresso,
  type Referencia,
  type ReferenciaNomeada,
  type Sentido,
  type SentidoCalculo,
  type SistemaOrigem,
  type SituacaoDadoExterno,
  type SituacaoDashboard,
  type SituacaoTabelaFaixas,
  type SituacaoMetaViaApi,
  type SituacaoPeriodo,
  type TabelaFaixas,
  type TipoAlertaFaixas,
  type TarefaBitrix,
  type TipoApontamento,
  type TipoComposicao,
  type TipoValor,
  type TipoVinculo,
  TIPOS_VALOR,
} from '../types/dominio'

// ---------------------------------------------------------------------------
// Formato cru da API (entrada dos adaptadores de ida)
// ---------------------------------------------------------------------------

export interface ReferenciaNomeadaApi {
  id: number
  nome: string
}

export interface FilialApi {
  filial: string
  'nome filial': string
  empresa?: string | number | null
}

export interface AcessoApi {
  'id colaborador': number
  nome: string
  perfil: Perfil | null
  tipos?: ReferenciaNomeadaApi[] | null
  'todas as filiais': boolean
  filiais?: FilialApi[] | null
  'periodo aberto'?: string | null
}

export interface PeriodoApi {
  'mes de referencia': string
  'aberto por'?: string | null
  'aberto em'?: string | null
}

export interface TipoApontamentoApi {
  id: number
  nome: string
  origem: OrigemTipo
  'quantidade usuarios'?: number | null
  'quantidade apontamentos'?: number | null
  /** A-02: grupos do ERP vinculados (Admin/Validador); `null` para o Preenchedor. */
  grupos?: ReferenciaNomeadaApi[] | null
  /**
   * A-02: usuários vinculados diretamente (Admin/Validador); `null` para o Preenchedor.
   * A API real devolve `{ "id colaborador", nome }`; `{ id, nome }` também é aceito.
   */
  usuarios?: UsuarioVinculadoApi[] | null
}

/** Usuário vinculado a um tipo: `"id colaborador"` (formato real) ou `id`; se vierem os dois, vale `"id colaborador"`. */
export type UsuarioVinculadoApi =
  | { 'id colaborador': number; id?: number; nome: string }
  | { id: number; 'id colaborador'?: undefined; nome: string }

/** Campos de auditoria devolvidos pela API em apontamentos, dados externos e indicadores. */
export interface AuditoriaApi {
  'cadastrado em'?: string | null
  'cadastrado por'?: string | null
  'situacao alterada em'?: string | null
  'situacao alterada por'?: string | null
}

/** Indicador de um apontamento como vem da API: o nome (formato real) ou `{ id, nome }`. */
export type IndicadorDoApontamentoApi = string | { id?: number | null; nome: string }

export interface ApontamentoApi extends AuditoriaApi {
  id: number
  nome: string
  descricao?: string | null
  ativo: boolean
  'id tipo': number
  tipo: string
  'tipo de valor': string
  /** Indicadores que o apontamento compõe: a API real devolve só os nomes; `{ id, nome }` também é aceito. */
  indicadores?: IndicadorDoApontamentoApi[] | null
  'vinculado a dashboard'?: boolean | null
  'desativado mas usado em indicador ativo'?: boolean | null
}

export interface TarefaBitrixApi {
  /**
   * `null` enquanto a tarefa só está registrada (ainda não enviada ao Bitrix24). A API real pode mandar
   * o número como texto (ex.: `"328439"`); só texto com dígitos (após `trim()`) é aceito — ver
   * `numeroDaTarefaBitrix`.
   */
  id: number | string | null
  status: string
  titulo: string
}

export interface DadoExternoApi extends AuditoriaApi {
  id: number
  nome: string
  'id tipo': number
  tipo: string
  situacao: SituacaoDadoExterno
  'situacao descricao'?: string | null
  'tarefa bitrix'?: TarefaBitrixApi | null
  'sistema de origem': SistemaOrigem
  identificador?: string | null
  'campo calculo'?: string | null
  referencia: Referencia
  coleta: Coleta
  'dia da coleta'?: number | null
  'coleta descricao'?: string | null
  'sentido do calculo': SentidoCalculo
  'janela retroativa'?: JanelaRetroativa | null
  comentarios?: string | null
  'tipo de valor': string
  'coleta disponivel'?: boolean | null
  /** Nomes dos indicadores que o dado externo compõe (texto na listagem). */
  indicadores?: string[] | null
  // Integração (contrato de 09/11/2026): só o Admin recebe estes campos na listagem.
  url?: string | null
  /** Objeto ou lista JSON gravado. */
  'parametros de saida'?: unknown
  /** Objeto ou lista JSON gravado. */
  'parametros de entrada'?: unknown
  'variaveis usadas'?: string[] | null
  'integracao pendente'?: boolean | null
  'integracao alterada em'?: string | null
  'integracao alterada por'?: string | null
  /** A coleta também traz a meta (10/11/2026; todos os perfis). */
  'fornece meta'?: boolean | null
  // F5.22 (executor, 11/11/2026; só o Admin). Leitura tolerante: fora do formato vira `null`.
  /** Data da última consulta bem-sucedida (`"aaaa-mm-dd hh:mm:ss"`). */
  'ultima consulta em'?: unknown
  /** Erro da última consulta; vazio ou só com espaços vira `null`. */
  'erro da ultima consulta'?: unknown
  /** `soap`/`rest`: aceito com qualquer valor, mas não usado nem enviado pelo front. */
  'tipo de servico'?: unknown
  /**
   * Mapeamento da saída do contrato anterior: o back-end ainda pode devolver, mas desde 11/11/2026 (saída sem
   * mapeamento — `RESPOSTA-FRONT-saida-sem-mapeamento.md`) o front ignora o campo sem rejeitar a listagem.
   */
  'mapeamento da saida'?: unknown
  /**
   * F5.23 (contrato proposto em `docs/propostas-backend/PROPOSTA-anexos-dado-externo.md`): lista de
   * `AnexoDadoExternoApi`. Leitura tolerante (ver `paraAnexosDadoExterno`).
   */
  anexos?: unknown
}

/** Anexo do dado externo na listagem (F5.23). */
export interface AnexoDadoExternoApi {
  id: number
  nome: string
  /** Tamanho em bytes. */
  tamanho?: number | null
  /** Tipo MIME. */
  tipo?: string | null
  'enviado em'?: string | null
  'enviado por'?: string | null
}

export interface ComponenteIndicadorApi {
  id: number
  nome: string
  ativo: boolean
}

export interface ComposicaoIndicadorApi {
  tipo: TipoComposicao
  itens?: ComponenteIndicadorApi[] | null
}

export interface ProblemaIndicadorApi {
  tipo: string
  mensagem: string
}

export interface DashboardDoIndicadorApi {
  id: number
  nome: string
  'pontos base': number
}

/**
 * Item de `"metas por filial"` na listagem (F6.10, contrato proposto): `meta` nula ou ausente = filial
 * pendente. O código da filial pode vir como texto ou número.
 */
export interface MetaPorFilialApi {
  filial: string | number
  'nome filial'?: string | null
  meta?: number | null
}

export interface IndicadorApi extends AuditoriaApi {
  id: number
  nome: string
  descricao?: string | null
  ativo: boolean
  composicao: ComposicaoIndicadorApi
  tipos?: string[] | null
  sentido?: Sentido | null
  calculo?: Calculo | null
  meta?: number | null
  'meta a definir'?: boolean | null
  'origem da meta'?: OrigemMeta | null
  'meta editavel no preenchimento'?: boolean | null
  'criado automaticamente'?: boolean | null
  'componentes desativados'?: boolean | null
  problema?: ProblemaIndicadorApi | null
  dashboards?: DashboardDoIndicadorApi[] | null
  'vinculado a dashboard'?: boolean | null
  /** F6.10 (proposta): todas as filiais, com `meta: null` nas pendentes; `null` com meta única. */
  'metas por filial'?: MetaPorFilialApi[] | null
  /** F6.10 (proposta): códigos das filiais pendentes; ausente → derivada de `"metas por filial"`. */
  'filiais sem meta'?: (string | number)[] | null
  /** F6.10 (contrato real): indica meta por filial; ausente/`null` → derivado de `"metas por filial"` não vazia. */
  'meta por filial'?: boolean | null
  // F6.11 (proposta): integração da meta buscada via API; só o Admin recebe estes campos na listagem.
  identificador?: string | null
  url?: string | null
  /** Objeto ou lista JSON gravado. */
  'parametros de saida'?: unknown
  /** Objeto ou lista JSON gravado. */
  'parametros de entrada'?: unknown
  'variaveis usadas'?: string[] | null
  'integracao pendente'?: boolean | null
  'integracao alterada em'?: string | null
  'integracao alterada por'?: string | null
  // F6.11 (contrato final, RESPOSTA-FINAL-meta-via-api.md): só nos indicadores `terceiro`.
  'fonte da meta'?: FonteMeta | null
  'situacao da meta via api'?: SituacaoMetaViaApi | null
  /** Tarefa do Bitrix da integração da meta (fonte `integracao`). */
  tarefa?: TarefaIndicadorApi | null
  /** Só o Admin, fonte `dado_externo`: integração do dado externo (só leitura). */
  'integracao do dado externo'?: IntegracaoDoDadoExternoApi | null
  // F6.11 (executor, fase 2 — API (27).md): só o Admin, fonte `integracao`.
  /** Data da última consulta bem-sucedida da meta. */
  'ultima consulta em'?: string | null
  /** Erro da última consulta da meta; `null` sem erro. */
  'erro da ultima consulta'?: string | null
  /** Aceito na listagem, mas não usado nem enviado pelo front. */
  'tipo de servico'?: TipoServicoIntegracaoApi | null
  /**
   * Mapeamento da saída do contrato anterior: o back-end ainda pode devolver, mas desde 11/11/2026 (saída sem
   * mapeamento — `RESPOSTA-FRONT-saida-sem-mapeamento.md`) o front ignora o campo sem rejeitar a listagem.
   */
  'mapeamento da saida'?: unknown
}

/** Tipo de serviço da integração informado pelo executor (F6.11, fase 2); não entra no domínio. */
export const TIPOS_SERVICO_INTEGRACAO_API = ['soap', 'rest'] as const
export type TipoServicoIntegracaoApi = (typeof TIPOS_SERVICO_INTEGRACAO_API)[number]

/** Tarefa do Bitrix no indicador (F6.11): `"id bitrix"` `null` = aguardando envio. */
export interface TarefaIndicadorApi {
  titulo: string
  status: string
  'id bitrix'?: number | string | null
}

/** Integração do dado externo no indicador da fonte `dado_externo` (F6.11). */
export interface IntegracaoDoDadoExternoApi {
  identificador?: string | null
  url?: string | null
  'parametros de saida'?: unknown
  'parametros de entrada'?: unknown
}

export interface PontosDashboardApi {
  soma: number
  maximo: number
}

export interface AlertaDashboardApi {
  indicador: string
  motivo: string
  'pontos afetados': number
}

/** F7.14: alerta de faixas do dashboard (proposta "faixa geral e situação", seção 6). */
export interface AlertaFaixasDashboardApi {
  tipo: TipoAlertaFaixas
  mensagem: string
  filial?: string | number | null
}

export interface DashboardApi {
  id: number
  nome: string
  situacao: SituacaoDashboard
  'situacao descricao'?: string | null
  'tarefa bitrix'?: TarefaBitrixApi | null
  'tipo de vinculo': TipoVinculo
  'itens vinculados'?: Array<string | number> | null
  'unidades de imagem'?: number | null
  periodicidade: Periodicidade
  'periodo atual': string
  'quantidade de indicadores'?: number | null
  pontos?: PontosDashboardApi | null
  alertas?: AlertaDashboardApi[] | null
  'alertas de faixas'?: AlertaFaixasDashboardApi[] | null
  /** F7.16 (A-08): código do método de pontuação, até 40 caracteres. */
  'metodo de pontuacao'?: string | null
  /** F7.17 (D-5): dashboard restrito ao admin; ausente em respostas anteriores a 30/11/2026. */
  'acesso restrito'?: boolean | null
  'cadastrado em'?: string | null
  'ultima alteracao'?: string | null
}

export interface FaixaApi {
  de: number
  ate: number
  aliquota: number
}

export interface TabelaFaixasApi {
  id: number
  'id dashboard': number
  dashboard: string
  'dashboard excluido'?: boolean | null
  /** `null` na faixa geral (F8.7). */
  filial: string | number | null
  /** `null` na faixa geral (F8.7). */
  'nome filial': string | null
  /** F8.7: ausente ou `null` = `false` (faixa por filial). */
  geral?: boolean | null
  /** F8.7: ausente ou `null` = `ativa`. */
  situacao?: SituacaoTabelaFaixas | null
  'motivo da situacao'?: string | null
  'data da situacao'?: string | null
  'usuario da situacao'?: string | null
  descricao?: string | null
  'versao vigente': number
  'data da versao'?: string | null
  'autor da versao'?: string | null
  'quantidade de faixas'?: number | null
  faixas?: FaixaApi[] | null
}

export interface HistoricoMetaApi {
  data: string
  filial: string
  'mes de referencia': string
  de?: number | null
  para: number
  usuario: string
  motivo: string
}

export interface ProgressoApi {
  preenchidos: number
  total: number
}

export interface FechamentoApi {
  id: number
  nome: string
  'tipo de vinculo': TipoVinculo
  'itens vinculados'?: Array<string | number> | null
  periodicidade: Periodicidade
  'periodo atual': string
  'situacao do periodo': SituacaoPeriodo
  'unidades de imagem'?: number | null
  'unidades encerradas'?: number | null
  'unidades com pendencias'?: number | null
  progresso?: ProgressoApi | null
  /** Contagem (formato real) ou lista de nomes (formato antigo). */
  'indicadores com problema'?: number | string[] | null
  /** Contagem (formato real) ou lista de códigos de filial (formato antigo). */
  'unidades sem tabela de faixas'?: number | Array<string | number> | null
  /** F7.17 (D-5): dashboard restrito ao admin; ausente em respostas anteriores a 30/11/2026. */
  'acesso restrito'?: boolean | null
}

// ---------------------------------------------------------------------------
// Corpos de requisição (saída dos adaptadores de volta)
// ---------------------------------------------------------------------------

export interface CorpoNovoApontamento {
  nome: string
  'id tipo': number
  'tipo de valor': TipoValor
  descricao: string | null
}

export interface CorpoNovoDadoExterno {
  nome: string
  'id tipo': number
  'sistema de origem': SistemaOrigem
  'tipo de valor': TipoValor
  referencia: Referencia
  coleta: Coleta
  'dia da coleta': number | null
  'sentido do calculo': SentidoCalculo
  'janela retroativa': JanelaRetroativa | null
  comentarios: string | null
  'campo calculo': string | null
  identificador: string | null
  observacao: string | null
}

export interface CorpoNovoIndicador {
  nome: string
  descricao: string | null
  'origem da meta': OrigemMeta
  /** F6.11 (contrato final): só com `"origem da meta": "terceiro"`. */
  'fonte da meta'?: FonteMeta
  /** Meta única (replicada); exclusiva com `"metas por filial"`. */
  meta?: number
  /** F6.10 (proposta): só as filiais preenchidas; exclusiva com `meta`. */
  'metas por filial'?: { filial: string; meta: number }[]
  sentido: Sentido
  'meta editavel': boolean
  calculo?: Calculo
  apontamentos?: number[]
  'dado externo'?: number
}

export interface CorpoIndicadorDoDashboard {
  'id indicador': number
  'pontos base': number
  /** F7.15 (contrato proposto): só em dashboard não mensal e quando o indicador tem o cálculo informado. */
  'calculo do periodo'?: SentidoCalculo
}

export interface CorpoDashboard {
  nome: string
  periodicidade: Periodicidade
  'pontuacao base maxima': number
  'tipo de vinculo': TipoVinculo
  'itens vinculados': Array<string | number>
  indicadores: CorpoIndicadorDoDashboard[]
  'indicador base da faixa': number
  'formula de pontuacao': string
  'observacao para ti': string | null
  /** F7.16: só quando informado. */
  'metodo de pontuacao'?: string
  'enviar tarefa ti'?: boolean
}

export interface CorpoNovaTabelaFaixas {
  dashboard: number
  filial: string
  descricao: string | null
  faixas: FaixaApi[]
}

export interface CorpoItemPreenchimento {
  'id apontamento': number
  valor: number | boolean
  motivo?: string
}

export interface CorpoPreenchimento {
  filial: string
  'mes de referencia': string
  itens: CorpoItemPreenchimento[]
}

export interface CorpoItemAjusteMeta {
  'id indicador': number
  meta: number
  motivo: string
}

export interface CorpoAjusteMetas {
  filial: string
  'mes de referencia': string
  itens: CorpoItemAjusteMeta[]
}

// ---------------------------------------------------------------------------
// Auxiliares de leitura segura
// ---------------------------------------------------------------------------

/** Devolve o valor ou `null` quando ausente (`undefined`/`null`). */
function ouNulo<T>(valor: T | null | undefined): T | null {
  return valor ?? null
}

/** Devolve a lista convertida, ou `[]` quando ausente. */
function lista<T, R>(valores: T[] | null | undefined, converter: (item: T) => R): R[] {
  return Array.isArray(valores) ? valores.map(converter) : []
}

/** Lista de textos (ex.: itens vinculados), normalizando números para string. */
function listaDeTextos(valores: Array<string | number> | null | undefined): string[] {
  return lista(valores, (item) => String(item))
}

function paraReferenciaNomeada(item: ReferenciaNomeadaApi): ReferenciaNomeada {
  return { id: item.id, nome: item.nome }
}

/** Texto vira `{ id: null, nome }`; objeto fica só com `id` (ou `null`, se não for número) e `nome`. */
function paraIndicadorDoApontamento(item: IndicadorDoApontamentoApi): IndicadorDoApontamento {
  if (typeof item === 'string') return { id: null, nome: item }
  return { id: typeof item.id === 'number' ? item.id : null, nome: item.nome }
}

/**
 * Número da tarefa do Bitrix24 vindo da API: número finito ou texto só com dígitos (após `trim()`,
 * ex.: `"328439"`), convertido com `Number(...)`. Qualquer outro valor (inclusive `null`, `''`, `'31a'`,
 * `'31.5'`, `'-31'`) devolve `undefined`; quem chama decide se `null` é aceito.
 */
export function numeroDaTarefaBitrix(valor: unknown): number | undefined {
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : undefined
  if (typeof valor === 'string') {
    const texto = valor.trim()
    return /^\d+$/.test(texto) ? Number(texto) : undefined
  }
  return undefined
}

function paraTarefaBitrix(tarefa: TarefaBitrixApi | null | undefined): TarefaBitrix | null {
  if (!tarefa) return null
  return { id: numeroDaTarefaBitrix(tarefa.id) ?? null, status: tarefa.status, titulo: tarefa.titulo }
}

function paraAuditoria(dado: AuditoriaApi): Auditoria {
  return {
    cadastradoEm: ouNulo(dado['cadastrado em']),
    cadastradoPor: ouNulo(dado['cadastrado por']),
    situacaoAlteradaEm: ouNulo(dado['situacao alterada em']),
    situacaoAlteradaPor: ouNulo(dado['situacao alterada por']),
  }
}

function paraFaixa(faixa: FaixaApi): Faixa {
  return { de: faixa.de, ate: faixa.ate, aliquota: faixa.aliquota }
}

function paraProgresso(progresso: ProgressoApi | null | undefined): Progresso {
  return { preenchidos: progresso?.preenchidos ?? 0, total: progresso?.total ?? 0 }
}

// ---------------------------------------------------------------------------
// Ida: resposta da API → tipo do domínio
// ---------------------------------------------------------------------------

/**
 * Converte o tipo de valor devolvido pela API (`Porcentagem`, `Numeral`, `Booleano`, em qualquer
 * caixa) para o enum da aplicação. Lança erro se o valor não for reconhecido.
 */
export function paraTipoValor(valor: string): TipoValor {
  const normalizado = valor.trim().toLowerCase()
  const encontrado = TIPOS_VALOR.find((tipo) => tipo === normalizado)
  if (!encontrado) throw new Error(`Tipo de valor desconhecido: "${valor}".`)
  return encontrado
}

export function paraFilial(filial: FilialApi): Filial {
  return {
    codigo: String(filial.filial),
    nome: filial['nome filial'],
    empresa: filial.empresa === undefined || filial.empresa === null ? null : String(filial.empresa),
  }
}

export function paraAcesso(acesso: AcessoApi): Acesso {
  return {
    idColaborador: acesso['id colaborador'],
    nome: acesso.nome,
    perfil: ouNulo(acesso.perfil),
    tipos: lista(acesso.tipos, paraReferenciaNomeada),
    todasAsFiliais: acesso['todas as filiais'] === true,
    filiais: lista(acesso.filiais, paraFilial),
    periodoAberto: ouNulo(acesso['periodo aberto']),
  }
}

export function paraPeriodo(periodo: PeriodoApi): Periodo {
  return {
    mesDeReferencia: periodo['mes de referencia'],
    abertoPor: ouNulo(periodo['aberto por']),
    abertoEm: ouNulo(periodo['aberto em']),
  }
}

/**
 * Converte os dados básicos do tipo. Os vínculos (`grupos` e `usuarios`, A-02) são convertidos em
 * `tiposService`, que valida os itens da resposta.
 */
export function paraTipoApontamento(tipo: TipoApontamentoApi): Omit<TipoApontamento, 'grupos' | 'usuarios'> {
  return {
    id: tipo.id,
    nome: tipo.nome,
    origem: tipo.origem,
    quantidadeUsuarios: tipo['quantidade usuarios'] ?? 0,
    quantidadeApontamentos: tipo['quantidade apontamentos'] ?? 0,
  }
}

export function paraApontamento(apontamento: ApontamentoApi): Apontamento {
  return {
    id: apontamento.id,
    nome: apontamento.nome,
    descricao: ouNulo(apontamento.descricao),
    ativo: apontamento.ativo === true,
    idTipo: apontamento['id tipo'],
    tipo: apontamento.tipo,
    tipoValor: paraTipoValor(apontamento['tipo de valor']),
    indicadores: lista(apontamento.indicadores, paraIndicadorDoApontamento),
    vinculadoADashboard: apontamento['vinculado a dashboard'] === true,
    desativadoMasUsadoEmIndicadorAtivo: apontamento['desativado mas usado em indicador ativo'] === true,
    ...paraAuditoria(apontamento),
  }
}

export function paraDadoExterno(dado: DadoExternoApi): DadoExterno {
  return {
    id: dado.id,
    nome: dado.nome,
    idTipo: dado['id tipo'],
    tipo: dado.tipo,
    situacao: dado.situacao,
    situacaoDescricao: dado['situacao descricao'] ?? '',
    tarefaBitrix: paraTarefaBitrix(dado['tarefa bitrix']),
    sistemaOrigem: dado['sistema de origem'],
    identificador: ouNulo(dado.identificador),
    campoCalculo: ouNulo(dado['campo calculo']),
    referencia: dado.referencia,
    coleta: dado.coleta,
    diaDaColeta: ouNulo(dado['dia da coleta']),
    coletaDescricao: ouNulo(dado['coleta descricao']),
    sentidoCalculo: dado['sentido do calculo'],
    janelaRetroativa: ouNulo(dado['janela retroativa']),
    comentarios: ouNulo(dado.comentarios),
    tipoValor: paraTipoValor(dado['tipo de valor']),
    coletaDisponivel: dado['coleta disponivel'] === true,
    indicadores: lista(dado.indicadores, (nome) => nome),
    ...paraAuditoria(dado),
    url: ouNulo(dado.url),
    parametrosSaida: dado['parametros de saida'] ?? null,
    parametrosEntrada: dado['parametros de entrada'] ?? null,
    variaveisUsadas: lista(dado['variaveis usadas'], (nome) => nome),
    integracaoPendente: dado['integracao pendente'] === true,
    integracaoAlteradaEm: ouNulo(dado['integracao alterada em']),
    integracaoAlteradaPor: ouNulo(dado['integracao alterada por']),
    forneceMeta: dado['fornece meta'] === true,
    ultimaConsultaEm: textoPreenchidoOuNulo(dado['ultima consulta em']),
    erroUltimaConsulta: textoPreenchidoOuNulo(dado['erro da ultima consulta']),
    anexos: paraAnexosDadoExterno(dado.anexos),
  }
}

/**
 * Anexos do dado externo (F5.23), lidos de forma tolerante, sem rejeitar a listagem: valor que não é lista
 * → `[]`; item sem `id` numérico ou sem `nome` em texto é descartado; `tamanho` não numérico e
 * `tipo`/`"enviado em"`/`"enviado por"` não textuais viram `null`. Mantém a ordem da API.
 */
export function paraAnexosDadoExterno(valor: unknown): AnexoDadoExterno[] {
  if (!Array.isArray(valor)) return []
  const anexos: AnexoDadoExterno[] = []
  for (const item of valor) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue
    const anexo = item as Record<string, unknown>
    const id = anexo.id
    const nome = anexo.nome
    if (typeof id !== 'number' || !Number.isFinite(id) || typeof nome !== 'string' || nome.trim() === '') continue
    const tamanho = anexo.tamanho
    anexos.push({
      id,
      nome,
      tamanho: typeof tamanho === 'number' && Number.isFinite(tamanho) ? tamanho : null,
      tipo: textoPreenchidoOuNulo(anexo.tipo),
      enviadoEm: textoPreenchidoOuNulo(anexo['enviado em']),
      enviadoPor: textoPreenchidoOuNulo(anexo['enviado por']),
    })
  }
  return anexos
}

/** Texto com conteúdo (após `trim()`), devolvido como veio; qualquer outro valor vira `null`. */
function textoPreenchidoOuNulo(valor: unknown): string | null {
  return typeof valor === 'string' && valor.trim() !== '' ? valor : null
}

function paraComponenteIndicador(item: ComponenteIndicadorApi): ComponenteIndicador {
  return { id: item.id, nome: item.nome, ativo: item.ativo === true }
}

function paraComposicao(composicao: ComposicaoIndicadorApi): ComposicaoIndicador {
  return { tipo: composicao.tipo, itens: lista(composicao.itens, paraComponenteIndicador) }
}

function paraProblema(problema: ProblemaIndicadorApi | null | undefined): ProblemaIndicador | null {
  if (!problema) return null
  return { tipo: problema.tipo, mensagem: problema.mensagem }
}

function paraDashboardDoIndicador(dashboard: DashboardDoIndicadorApi): DashboardDoIndicador {
  return { id: dashboard.id, nome: dashboard.nome, pontosBase: dashboard['pontos base'] }
}

function paraMetaPorFilial(item: MetaPorFilialApi): MetaPorFilialIndicador {
  return { filial: String(item.filial), nomeFilial: ouNulo(item['nome filial']), meta: ouNulo(item.meta) }
}

/**
 * Filiais sem meta: `"filiais sem meta"` quando informada (fonte da pendência); senão, os itens de
 * `"metas por filial"` com meta nula ou ausente, na ordem da lista.
 */
function paraFiliaisSemMeta(informadas: IndicadorApi['filiais sem meta'], metas: MetaPorFilialIndicador[]): string[] {
  if (informadas !== undefined && informadas !== null) return informadas.map((codigo) => String(codigo))
  return metas.filter((item) => item.meta === null).map((item) => item.filial)
}

/**
 * Integração da meta via API (F6.11): só para `origem da meta = terceiro`; nos demais indicadores
 * devolve `undefined`, mesmo que a API traga os campos.
 */
function paraIntegracaoDoIndicador(indicador: IndicadorApi): IntegracaoDoIndicador | undefined {
  if (indicador['origem da meta'] !== 'terceiro') return undefined
  return {
    identificador: ouNulo(indicador.identificador),
    url: ouNulo(indicador.url),
    parametrosSaida: indicador['parametros de saida'] ?? null,
    parametrosEntrada: indicador['parametros de entrada'] ?? null,
    variaveisUsadas: lista(indicador['variaveis usadas'], (nome) => nome),
    pendente: indicador['integracao pendente'] === true,
    alteradaEm: ouNulo(indicador['integracao alterada em']),
    alteradaPor: ouNulo(indicador['integracao alterada por']),
    ultimaConsultaEm: ouNulo(indicador['ultima consulta em']),
    erroUltimaConsulta: ouNulo(indicador['erro da ultima consulta']),
  }
}

/** Tarefa do Bitrix no formato do indicador (F6.11); ausente/`null` → `null`. */
export function paraTarefaDoIndicador(tarefa: TarefaIndicadorApi | null | undefined): TarefaBitrix | null {
  if (!tarefa) return null
  return { id: numeroDaTarefaBitrix(tarefa['id bitrix']) ?? null, status: tarefa.status, titulo: tarefa.titulo }
}

function paraIntegracaoDoDadoExterno(
  integracao: IntegracaoDoDadoExternoApi | null | undefined,
): IntegracaoDoDadoExternoDoIndicador | null {
  if (!integracao) return null
  return {
    identificador: ouNulo(integracao.identificador),
    url: ouNulo(integracao.url),
    parametrosSaida: integracao['parametros de saida'] ?? null,
    parametrosEntrada: integracao['parametros de entrada'] ?? null,
  }
}

/**
 * Campos do contrato final da meta via API (F6.11): só com `origem da meta = terceiro` (nos demais,
 * nenhum campo é devolvido). Fonte ausente → `integracao`; a integração do dado externo só vale na
 * fonte `dado_externo`.
 */
function paraFonteDaMeta(
  indicador: IndicadorApi,
): Pick<Indicador, 'fonteDaMeta' | 'situacaoDaMetaViaApi' | 'tarefaBitrix' | 'integracaoDoDadoExterno'> {
  if (indicador['origem da meta'] !== 'terceiro') return {}
  const fonteDaMeta: FonteMeta = indicador['fonte da meta'] ?? 'integracao'
  return {
    fonteDaMeta,
    situacaoDaMetaViaApi: ouNulo(indicador['situacao da meta via api']),
    tarefaBitrix: paraTarefaDoIndicador(indicador.tarefa),
    integracaoDoDadoExterno:
      fonteDaMeta === 'dado_externo' ? paraIntegracaoDoDadoExterno(indicador['integracao do dado externo']) : null,
  }
}

export function paraIndicador(indicador: IndicadorApi): Indicador {
  const metasPorFilial = lista(indicador['metas por filial'], paraMetaPorFilial)
  const integracao = paraIntegracaoDoIndicador(indicador)
  return {
    id: indicador.id,
    nome: indicador.nome,
    descricao: ouNulo(indicador.descricao),
    ativo: indicador.ativo === true,
    composicao: paraComposicao(indicador.composicao),
    tipos: lista(indicador.tipos, (tipo) => tipo),
    sentido: ouNulo(indicador.sentido),
    calculo: ouNulo(indicador.calculo),
    meta: ouNulo(indicador.meta),
    metaADefinir: indicador['meta a definir'] === true,
    origemDaMeta: ouNulo(indicador['origem da meta']),
    metaEditavel: indicador['meta editavel no preenchimento'] === true,
    criadoAutomaticamente: indicador['criado automaticamente'] === true,
    componentesDesativados: indicador['componentes desativados'] === true,
    problema: paraProblema(indicador.problema),
    dashboards: lista(indicador.dashboards, paraDashboardDoIndicador),
    vinculadoADashboard: indicador['vinculado a dashboard'] === true,
    metasPorFilial,
    metaPorFilial: indicador['meta por filial'] ?? metasPorFilial.length > 0,
    filiaisSemMeta: paraFiliaisSemMeta(indicador['filiais sem meta'], metasPorFilial),
    ...paraAuditoria(indicador),
    ...(integracao ? { integracao } : {}),
    ...paraFonteDaMeta(indicador),
  }
}

function paraAlertaDashboard(alerta: AlertaDashboardApi): AlertaDashboard {
  return { indicador: alerta.indicador, motivo: alerta.motivo, pontosAfetados: alerta['pontos afetados'] }
}

function paraAlertaFaixasDashboard(alerta: AlertaFaixasDashboardApi): AlertaFaixasDashboard {
  return {
    tipo: alerta.tipo,
    mensagem: alerta.mensagem,
    filial: alerta.filial === undefined || alerta.filial === null ? null : String(alerta.filial),
  }
}

export function paraDashboard(dashboard: DashboardApi): Dashboard {
  return {
    id: dashboard.id,
    nome: dashboard.nome,
    situacao: dashboard.situacao,
    situacaoDescricao: dashboard['situacao descricao'] ?? '',
    tarefaBitrix: paraTarefaBitrix(dashboard['tarefa bitrix']),
    tipoVinculo: dashboard['tipo de vinculo'],
    itensVinculados: listaDeTextos(dashboard['itens vinculados']),
    unidadesDeImagem: dashboard['unidades de imagem'] ?? 0,
    periodicidade: dashboard.periodicidade,
    periodoAtual: dashboard['periodo atual'],
    quantidadeDeIndicadores: dashboard['quantidade de indicadores'] ?? 0,
    pontos: { soma: dashboard.pontos?.soma ?? 0, maximo: dashboard.pontos?.maximo ?? 0 },
    alertas: lista(dashboard.alertas, paraAlertaDashboard),
    alertasDeFaixas: lista(dashboard['alertas de faixas'], paraAlertaFaixasDashboard),
    // F7.16: código fora da lista do front é mantido como veio.
    metodoDePontuacao: dashboard['metodo de pontuacao'] ?? null,
    // F7.17: o front não calcula a restrição pelo vínculo, só lê o campo.
    acessoRestrito: dashboard['acesso restrito'] === true,
    cadastradoEm: ouNulo(dashboard['cadastrado em']),
    ultimaAlteracao: ouNulo(dashboard['ultima alteracao']),
  }
}

export function paraTabelaFaixas(tabela: TabelaFaixasApi): TabelaFaixas {
  const faixas = lista(tabela.faixas, paraFaixa)
  return {
    id: tabela.id,
    idDashboard: tabela['id dashboard'],
    dashboard: tabela.dashboard,
    dashboardExcluido: tabela['dashboard excluido'] === true,
    filial: tabela.filial === null ? null : String(tabela.filial),
    nomeFilial: ouNulo(tabela['nome filial']),
    geral: tabela.geral === true,
    situacao: tabela.situacao === 'inativa' ? 'inativa' : 'ativa',
    motivoDaSituacao: ouNulo(tabela['motivo da situacao']),
    dataDaSituacao: ouNulo(tabela['data da situacao']),
    usuarioDaSituacao: ouNulo(tabela['usuario da situacao']),
    descricao: ouNulo(tabela.descricao),
    versaoVigente: tabela['versao vigente'],
    dataDaVersao: ouNulo(tabela['data da versao']),
    autorDaVersao: ouNulo(tabela['autor da versao']),
    quantidadeDeFaixas: tabela['quantidade de faixas'] ?? faixas.length,
    faixas,
  }
}

export function paraHistoricoMeta(historico: HistoricoMetaApi): HistoricoMeta {
  return {
    data: historico.data,
    filial: String(historico.filial),
    mesDeReferencia: historico['mes de referencia'],
    de: ouNulo(historico.de),
    para: historico.para,
    usuario: historico.usuario,
    motivo: historico.motivo,
  }
}

/** Contagem ou lista: número → `{ quantidade, [] }`; lista → `{ tamanho, lista }`; ausente → `{ 0, [] }`. */
function contagemOuLista(valor: number | Array<string | number> | null | undefined): {
  quantidade: number
  itens: string[]
} {
  if (typeof valor === 'number') return { quantidade: valor, itens: [] }
  const itens = listaDeTextos(valor)
  return { quantidade: itens.length, itens }
}

export function paraFechamento(fechamento: FechamentoApi): Fechamento {
  const indicadores = contagemOuLista(fechamento['indicadores com problema'])
  const semFaixas = contagemOuLista(fechamento['unidades sem tabela de faixas'])
  return {
    id: fechamento.id,
    nome: fechamento.nome,
    tipoVinculo: fechamento['tipo de vinculo'],
    itensVinculados: listaDeTextos(fechamento['itens vinculados']),
    periodicidade: fechamento.periodicidade,
    periodoAtual: fechamento['periodo atual'],
    situacaoDoPeriodo: fechamento['situacao do periodo'],
    unidadesDeImagem: fechamento['unidades de imagem'] ?? 0,
    unidadesEncerradas: fechamento['unidades encerradas'] ?? 0,
    unidadesComPendencias: fechamento['unidades com pendencias'] ?? 0,
    progresso: paraProgresso(fechamento.progresso),
    indicadoresComProblema: indicadores.itens,
    quantidadeIndicadoresComProblema: indicadores.quantidade,
    unidadesSemTabelaDeFaixas: semFaixas.itens,
    quantidadeUnidadesSemTabelaDeFaixas: semFaixas.quantidade,
    acessoRestrito: fechamento['acesso restrito'] === true,
  }
}

// ---------------------------------------------------------------------------
// Volta: dados do formulário → corpo da requisição
// ---------------------------------------------------------------------------

/** Texto opcional: `undefined`, `null` ou só espaços viram `null`. */
function textoOuNulo(valor: string | null | undefined): string | null {
  if (valor === undefined || valor === null) return null
  const limpo = valor.trim()
  return limpo === '' ? null : limpo
}

/** Corpo de `POST /api/ped/apontamentos`. */
export function paraCorpoNovoApontamento(dados: NovoApontamento): CorpoNovoApontamento {
  return {
    nome: dados.nome,
    'id tipo': dados.idTipo,
    'tipo de valor': dados.tipoValor,
    descricao: textoOuNulo(dados.descricao),
  }
}

/**
 * Corpo de `POST /api/ped/dados-externos-cadastro`. O identificador é enviado em maiúsculas, como
 * a API grava; `null` quando não informado (pedido de construção à TI).
 */
export function paraCorpoNovoDadoExterno(dados: NovoDadoExterno): CorpoNovoDadoExterno {
  const identificador = textoOuNulo(dados.identificador)
  return {
    nome: dados.nome,
    'id tipo': dados.idTipo,
    'sistema de origem': dados.sistemaOrigem,
    'tipo de valor': dados.tipoValor,
    referencia: dados.referencia,
    coleta: dados.coleta,
    'dia da coleta': dados.diaDaColeta ?? null,
    'sentido do calculo': dados.sentidoCalculo,
    'janela retroativa': dados.janelaRetroativa ?? null,
    comentarios: dados.comentarios ?? null,
    'campo calculo': dados.campoCalculo ?? null,
    identificador: identificador === null ? null : identificador.toUpperCase(),
    observacao: dados.observacao ?? null,
  }
}

/** `"metas por filial"` dos corpos de cadastro e de definição de meta (F6.10), na ordem recebida. */
export function paraCorpoMetasPorFilial(metas: readonly MetaDaFilial[]): { filial: string; meta: number }[] {
  return metas.map((item) => ({ filial: item.filial, meta: item.meta }))
}

/**
 * Corpo de `POST /api/ped/indicadores-cadastro`. A composição é por `apontamentos` (com `calculo`)
 * ou por `dado externo` (sem `calculo` nem `apontamentos`).
 * Meta manual (sem `origemDaMeta`): `"origem da meta": "manual"` e a meta como `meta` (única) ou, com
 * `metasPorFilial`, como `"metas por filial"` (F6.10), nunca os dois.
 * Meta via API (F6.11, `origemDaMeta: 'terceiro'`): `"origem da meta": "terceiro"`, sem `meta` nem
 * `"metas por filial"` (ignorados se informados) e `"meta editavel": false` sempre.
 */
export function paraCorpoNovoIndicador(dados: NovoIndicador): CorpoNovoIndicador {
  const viaApi = dados.origemDaMeta === 'terceiro'
  const corpo: CorpoNovoIndicador = {
    nome: dados.nome,
    descricao: dados.descricao ?? null,
    'origem da meta': viaApi ? 'terceiro' : 'manual',
    ...(viaApi ? { 'fonte da meta': dados.fonteDaMeta ?? 'integracao' } : {}),
    sentido: dados.sentido,
    'meta editavel': viaApi ? false : dados.metaEditavel,
  }
  // Com a meta via API, nenhuma meta digitada vai no corpo.
  if (!viaApi && dados.metasPorFilial !== undefined) {
    corpo['metas por filial'] = paraCorpoMetasPorFilial(dados.metasPorFilial)
  } else if (!viaApi && dados.meta !== undefined) {
    corpo.meta = dados.meta
  }

  if (dados.dadoExterno !== undefined) {
    corpo['dado externo'] = dados.dadoExterno
    return corpo
  }

  corpo.apontamentos = dados.apontamentos ?? []
  if (dados.calculo !== undefined) corpo.calculo = dados.calculo
  return corpo
}

/**
 * Corpo de `POST`/`PUT /api/ped/dashboards`. `enviar tarefa ti` só entra quando informado
 * (edição que gera tarefa de modificação para a TI). `"calculo do periodo"` (F7.15) entra em cada
 * indicador só quando a periodicidade não é `mensal` e o indicador tem o cálculo informado.
 * `"metodo de pontuacao"` (F7.16) só entra quando informado.
 */
export function paraCorpoDashboard(dados: DadosDashboard): CorpoDashboard {
  const corpo: CorpoDashboard = {
    nome: dados.nome,
    periodicidade: dados.periodicidade,
    'pontuacao base maxima': dados.pontuacaoBaseMaxima,
    'tipo de vinculo': dados.tipoVinculo,
    'itens vinculados': [...dados.itensVinculados],
    indicadores: dados.indicadores.map((item) => {
      const indicador: CorpoIndicadorDoDashboard = { 'id indicador': item.idIndicador, 'pontos base': item.pontosBase }
      // F7.15: o cálculo no período só existe em dashboard não mensal.
      if (dados.periodicidade !== 'mensal' && item.calculoNoPeriodo !== undefined) {
        indicador['calculo do periodo'] = item.calculoNoPeriodo
      }
      return indicador
    }),
    'indicador base da faixa': dados.indicadorBaseDaFaixa,
    'formula de pontuacao': dados.formulaDePontuacao,
    'observacao para ti': dados.observacaoParaTi ?? null,
  }

  if (dados.metodoDePontuacao !== undefined) corpo['metodo de pontuacao'] = dados.metodoDePontuacao
  if (dados.enviarTarefaTi !== undefined) corpo['enviar tarefa ti'] = dados.enviarTarefaTi
  return corpo
}

/** Corpo de `POST /api/ped/faixas`. */
export function paraCorpoNovaTabelaFaixas(dados: NovaTabelaFaixas): CorpoNovaTabelaFaixas {
  return {
    dashboard: dados.dashboard,
    filial: dados.filial,
    descricao: dados.descricao ?? null,
    faixas: dados.faixas.map(paraFaixa),
  }
}

/** Corpo de `PUT /api/ped/preenchimento` (lançamento e correção; `motivo` só na correção). */
export function paraCorpoPreenchimento(dados: Preenchimento): CorpoPreenchimento {
  return {
    filial: dados.filial,
    'mes de referencia': dados.mesDeReferencia,
    itens: dados.itens.map((item) => {
      const corpoItem: CorpoItemPreenchimento = { 'id apontamento': item.idApontamento, valor: item.valor }
      if (item.motivo !== undefined) corpoItem.motivo = item.motivo
      return corpoItem
    }),
  }
}

/** Corpo de `PUT /api/ped/metas`. */
export function paraCorpoAjusteMetas(dados: AjusteMetas): CorpoAjusteMetas {
  return {
    filial: dados.filial,
    'mes de referencia': dados.mesDeReferencia,
    itens: dados.itens.map((item) => ({
      'id indicador': item.idIndicador,
      meta: item.meta,
      motivo: item.motivo,
    })),
  }
}
