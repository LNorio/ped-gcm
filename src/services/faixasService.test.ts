import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cabecalhoDaChamada, corpoDaChamada, respostaErro, respostaJson, simularApi } from '../test/apiFalsa'
import {
  FAIXAS_V1_COMERCIAL_101,
  historicoComAcaoFaixasApi,
  historicoComNulosFaixasApi,
  historicoFaixasApi,
  MENSAGEM_CONFLITO_CORRIDA,
  MENSAGEM_CONFLITO_FAIXAS_ATIVAS,
  MENSAGEM_CONFLITO_GERAL_ATIVA,
  MENSAGEM_SITUACAO_DASHBOARD_EXCLUIDO,
  respostaAlteracaoFaixasApi,
  respostaCadastroFaixasApi,
  respostaGravacaoFaixasApi,
  respostaSituacaoFaixasApi,
  TABELA_COMERCIAL_101_API,
  TABELA_EXCLUIDO_101_API,
  TABELA_GERAL_GERENTES_INATIVA_API,
  TABELA_GERENTES_100_API,
  tabelasFaixasApi,
  versaoFaixasApi,
} from '../test/faixasFalsos'
import { type NovaTabelaFaixas, type TabelaFaixas } from '../types/dominio'
import { ApiError, MENSAGEM_RESPOSTA_INVALIDA, MENSAGEM_SEM_CONEXAO, mensagemPadraoPorStatus } from './api'
import {
  type AlteracaoFaixas,
  alterarFaixas,
  alterarSituacaoTabelaFaixas,
  type ConflitoFaixas,
  conflitosDoErro,
  criarTabelaFaixas,
  excluirTabelaFaixas,
  listarHistoricoFaixas,
  listarTabelasFaixas,
  obterFaixasDaVersao,
  obterTabelaFaixas,
  type VersaoFaixas,
} from './faixasService'
import { definirToken, limparToken } from './sessao'

const ROTA = '/api/ped/faixas'

/**
 * Tabela 1 (PED Comercial · Filial 101) convertida para o domínio. A resposta não traz os campos da
 * F8.7 (formato atual da API): a tabela é lida como faixa por filial (`geral: false`) e `ativa`.
 */
const COMERCIAL_101: TabelaFaixas = {
  id: 1,
  idDashboard: 1,
  dashboard: 'PED Comercial',
  dashboardExcluido: false,
  filial: '101',
  nomeFilial: 'CAMPO GRANDE',
  geral: false,
  situacao: 'ativa',
  motivoDaSituacao: null,
  dataDaSituacao: null,
  usuarioDaSituacao: null,
  descricao: 'Resultado operacional',
  versaoVigente: 2,
  dataDaVersao: '2026-10-20 15:30:00',
  autorDaVersao: 'Ana Costa',
  quantidadeDeFaixas: 3,
  faixas: [
    { de: 0, ate: 1000, aliquota: 0 },
    { de: 1000.01, ate: 2000, aliquota: 1.5 },
    { de: 2000.01, ate: 5000, aliquota: 3 },
  ],
}

const NOVA: NovaTabelaFaixas = {
  dashboard: 2,
  filial: '101',
  descricao: 'Resultado operacional',
  faixas: [
    { de: 0, ate: 1000, aliquota: 0 },
    { de: 1000.01, ate: 2000, aliquota: 1.5 },
  ],
}

const ALTERACAO: AlteracaoFaixas = {
  motivo: 'Reajuste do trimestre',
  faixas: [
    { de: 0, ate: 1000, aliquota: 0 },
    { de: 1000.01, ate: 2000, aliquota: 1.5 },
    { de: 2000.01, ate: 5000, aliquota: 3.5 },
  ],
}

describe('F8.1 — Serviço de faixas: listagem, detalhe, cadastro e alteração (RF-41 a RF-44)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    definirToken('token-123')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    limparToken()
  })

  describe('listarTabelasFaixas(filtros?) — RF-41', () => {
    it('sem filtros faz GET /api/ped/faixas sem query, com JSON e o token da sessão', async () => {
      const chamadas = simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson(tabelasFaixasApi()) })

      await listarTabelasFaixas()

      expect(chamadas).toHaveLength(1)
      expect(chamadas[0].metodo).toBe('GET')
      expect(chamadas[0].caminho).toBe(ROTA)
      expect(chamadas[0].url.search).toBe('')
      expect(cabecalhoDaChamada(chamadas[0], 'Accept')).toBe('application/json')
      expect(cabecalhoDaChamada(chamadas[0], 'Authorization')).toBe('Bearer token-123')
    })

    it('envia filial e dashboard na query quando informados', async () => {
      const chamadas = simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson([]) })

      await listarTabelasFaixas({ filial: '101', dashboard: 3 })

      const parametros = chamadas[0].url.searchParams
      expect(parametros.get('filial')).toBe('101')
      expect(parametros.get('dashboard')).toBe('3')
      expect([...parametros.keys()].sort()).toEqual(['dashboard', 'filial'])
    })

    it('filial "todas", vazia ou undefined e dashboard undefined não entram na query', async () => {
      const chamadas = simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson([]) })

      await listarTabelasFaixas({ filial: 'todas' })
      await listarTabelasFaixas({ filial: '' })
      await listarTabelasFaixas({ filial: undefined, dashboard: undefined })

      for (const chamada of chamadas) expect(chamada.url.search).toBe('')
    })

    it('lista pura: devolve cada tabela convertida para o domínio (camelCase), na ordem da API', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson(tabelasFaixasApi()) })

      const tabelas = await listarTabelasFaixas()

      expect(tabelas.map((t) => t.id)).toEqual([1, 2, 3, 4])
      expect(tabelas[0]).toEqual(COMERCIAL_101)
      expect(tabelas[3]).toMatchObject({ dashboard: 'PED Antigo', dashboardExcluido: true, versaoVigente: 3, descricao: 'Régua 2025' })
      expect(tabelas[1]).toMatchObject({ descricao: null, quantidadeDeFaixas: 2 })
    })

    it('aceita também a lista dentro de { tabelas }', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson({ tabelas: [TABELA_GERENTES_100_API] }) })

      const tabelas = await listarTabelasFaixas()

      expect(tabelas).toHaveLength(1)
      expect(tabelas[0]).toMatchObject({ id: 3, dashboard: 'PED Gerentes', filial: '100', nomeFilial: 'MATRIZ' })
    })

    it('filial numérica vira texto; valores das faixas em texto decimal ("1000.00") viram número', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () =>
          respostaJson([
            {
              ...TABELA_GERENTES_100_API,
              filial: 100,
              faixas: [
                { de: '0.00', ate: '1000.00', aliquota: '0.50' },
                { de: '1000.01', ate: '3000', aliquota: '1' },
              ],
            },
          ]),
      })

      const [tabela] = await listarTabelasFaixas()

      expect(tabela.filial).toBe('100')
      expect(tabela.faixas).toEqual([
        { de: 0, ate: 1000, aliquota: 0.5 },
        { de: 1000.01, ate: 3000, aliquota: 1 },
      ])
    })

    it('campos opcionais ausentes: descrição, data e autor null, "dashboard excluido" false, faixas [] e quantidade da lista; sem os campos da F8.7, faixa por filial ativa', async () => {
      const minimo = {
        id: 9,
        'id dashboard': 2,
        dashboard: 'PED Gerentes',
        filial: '102',
        'nome filial': 'DOURADOS',
        'versao vigente': 1,
      }
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson([minimo]) })

      const [tabela] = await listarTabelasFaixas()

      expect(tabela).toEqual({
        id: 9,
        idDashboard: 2,
        dashboard: 'PED Gerentes',
        dashboardExcluido: false,
        filial: '102',
        nomeFilial: 'DOURADOS',
        geral: false,
        situacao: 'ativa',
        motivoDaSituacao: null,
        dataDaSituacao: null,
        usuarioDaSituacao: null,
        descricao: null,
        versaoVigente: 1,
        dataDaVersao: null,
        autorDaVersao: null,
        quantidadeDeFaixas: 0,
        faixas: [],
      })
    })

    it('lista vazia resolve []', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson([]) })

      await expect(listarTabelasFaixas()).resolves.toEqual([])
    })

    it.each([
      ['um objeto sem a lista', { mensagem: 'ok' }],
      ['um texto', 'nada'],
      ['null', null],
    ])('resposta 2xx com %s vira ApiError "resposta inválida"', async (_caso, corpo) => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson(corpo) })

      const erro = await listarTabelasFaixas().catch((e: unknown) => e)

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })

    it.each([
      ['sem id', { ...TABELA_COMERCIAL_101_API, id: undefined }],
      ['sem "id dashboard"', { ...TABELA_COMERCIAL_101_API, 'id dashboard': undefined }],
      ['sem dashboard', { ...TABELA_COMERCIAL_101_API, dashboard: undefined }],
      ['sem filial', { ...TABELA_COMERCIAL_101_API, filial: undefined }],
      ['sem "nome filial"', { ...TABELA_COMERCIAL_101_API, 'nome filial': undefined }],
      ['sem "versao vigente"', { ...TABELA_COMERCIAL_101_API, 'versao vigente': undefined }],
      ['com "versao vigente" em texto', { ...TABELA_COMERCIAL_101_API, 'versao vigente': 'v2' }],
      ['com faixas fora de lista', { ...TABELA_COMERCIAL_101_API, faixas: 'nenhuma' }],
      ['com faixa sem alíquota', { ...TABELA_COMERCIAL_101_API, faixas: [{ de: 0, ate: 1000 }] }],
      ['com faixa de valor não numérico', { ...TABELA_COMERCIAL_101_API, faixas: [{ de: 'zero', ate: 1000, aliquota: 0 }] }],
      ['com valor no formato pt-BR ("1.000,00")', { ...TABELA_COMERCIAL_101_API, faixas: [{ de: 0, ate: '1.000,00', aliquota: 0 }] }],
      ['com "dashboard excluido" em texto', { ...TABELA_COMERCIAL_101_API, 'dashboard excluido': 'sim' }],
    ])('item %s rejeita a resposta inteira com ApiError "resposta inválida"', async (_caso, item) => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson([TABELA_GERENTES_100_API, item]) })

      await expect(listarTabelasFaixas()).rejects.toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })

    it('403 (Validador fora da própria filial — A-04; Preenchedor) chega como ApiError com a mensagem da API', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaErro(403, 'Acesso negado.') })

      await expect(listarTabelasFaixas({ filial: '102' })).rejects.toMatchObject({ status: 403, mensagem: 'Acesso negado.' })
    })

    it('500 sem mensagem usa a mensagem padrão do status', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaErro(500) })

      await expect(listarTabelasFaixas()).rejects.toMatchObject({ status: 500, mensagem: mensagemPadraoPorStatus(500) })
    })

    it('falha de rede vira ApiError "Não foi possível conectar ao servidor."', async () => {
      fetchFalso.mockRejectedValue(new TypeError('Failed to fetch'))

      await expect(listarTabelasFaixas()).rejects.toMatchObject({ status: 0, mensagem: MENSAGEM_SEM_CONEXAO })
    })
  })

  describe('obterTabelaFaixas(id) — tabela com as faixas vigentes', () => {
    it('GET /api/ped/faixas/{id} com o token e devolve a tabela convertida', async () => {
      const chamadas = simularApi(fetchFalso, { [`GET ${ROTA}/1`]: () => respostaJson(TABELA_COMERCIAL_101_API) })

      const tabela = await obterTabelaFaixas(1)

      expect(chamadas[0].metodo).toBe('GET')
      expect(chamadas[0].caminho).toBe(`${ROTA}/1`)
      expect(cabecalhoDaChamada(chamadas[0], 'Authorization')).toBe('Bearer token-123')
      expect(tabela).toEqual(COMERCIAL_101)
    })

    it.each([
      ['{ tabela }', { tabela: TABELA_EXCLUIDO_101_API }],
      ['{ faixa }', { faixa: TABELA_EXCLUIDO_101_API }],
    ])('aceita a tabela dentro de %s', async (_caso, corpo) => {
      simularApi(fetchFalso, { [`GET ${ROTA}/4`]: () => respostaJson(corpo) })

      await expect(obterTabelaFaixas(4)).resolves.toMatchObject({ id: 4, dashboardExcluido: true })
    })

    it.each([
      ['só { mensagem }', { mensagem: 'ok' }],
      ['tabela incompleta', { tabela: { id: 1 } }],
      ['uma lista', [TABELA_COMERCIAL_101_API]],
    ])('resposta com %s vira ApiError "resposta inválida"', async (_caso, corpo) => {
      simularApi(fetchFalso, { [`GET ${ROTA}/1`]: () => respostaJson(corpo) })

      await expect(obterTabelaFaixas(1)).rejects.toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })

    it('404 chega como ApiError com a mensagem da API', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}/99`]: () => respostaErro(404, 'Tabela de faixas não encontrada.') })

      await expect(obterTabelaFaixas(99)).rejects.toMatchObject({ status: 404, mensagem: 'Tabela de faixas não encontrada.' })
    })
  })

  describe('criarTabelaFaixas(dados) — RF-42; 2xx significa gravado', () => {
    it('POST /api/ped/faixas com dashboard, filial, descrição e faixas numéricas; devolve a tabela gravada', async () => {
      const gravada = { ...TABELA_GERENTES_100_API, id: 7, filial: '101', 'nome filial': 'CAMPO GRANDE', faixas: NOVA.faixas }
      const chamadas = simularApi(fetchFalso, { [`POST ${ROTA}`]: () => respostaJson(respostaGravacaoFaixasApi(gravada), 201) })

      const tabela = await criarTabelaFaixas(NOVA)

      expect(chamadas[0].metodo).toBe('POST')
      expect(chamadas[0].caminho).toBe(ROTA)
      expect(cabecalhoDaChamada(chamadas[0], 'Content-Type')).toBe('application/json')
      expect(cabecalhoDaChamada(chamadas[0], 'Authorization')).toBe('Bearer token-123')
      expect(corpoDaChamada(chamadas[0])).toEqual({
        dashboard: 2,
        filial: '101',
        descricao: 'Resultado operacional',
        faixas: [
          { de: 0, ate: 1000, aliquota: 0 },
          { de: 1000.01, ate: 2000, aliquota: 1.5 },
        ],
      })
      expect(tabela).toMatchObject({ id: 7, filial: '101', versaoVigente: 1, faixas: NOVA.faixas })
    })

    it('descrição ausente vai como null', async () => {
      const chamadas = simularApi(fetchFalso, { [`POST ${ROTA}`]: () => new Response(null, { status: 201 }) })

      await criarTabelaFaixas({ ...NOVA, descricao: null })

      expect(corpoDaChamada(chamadas[0])).toMatchObject({ descricao: null })
    })

    it.each([
      ['a tabela na raiz', () => respostaJson(TABELA_GERENTES_100_API, 201)],
      ['{ faixa }', () => respostaJson({ faixa: TABELA_GERENTES_100_API }, 201)],
      ['{ tabela, mensagem }', () => respostaJson({ tabela: TABELA_GERENTES_100_API, mensagem: 'Tabela cadastrada.' }, 201)],
    ])('aceita %s', async (_caso, resposta) => {
      simularApi(fetchFalso, { [`POST ${ROTA}`]: resposta })

      await expect(criarTabelaFaixas(NOVA)).resolves.toMatchObject({ id: 3, dashboard: 'PED Gerentes' })
    })

    it.each<[string, () => Response]>([
      ['só { mensagem }', () => respostaJson({ mensagem: 'Tabela de faixas cadastrada.' }, 201)],
      ['só { id }', () => respostaJson({ id: 20 }, 201)],
      ['201 com corpo vazio', () => new Response('', { status: 201 })],
      ['204 sem corpo', () => new Response(null, { status: 204 })],
      ['uma lista', () => respostaJson([TABELA_GERENTES_100_API], 201)],
      ['um texto solto', () => respostaJson('ok', 201)],
      ['tabela incompleta', () => respostaJson({ tabela: { id: 20, dashboard: 'X' } }, 201)],
    ])('resposta 2xx com %s resolve null, sem erro (foi gravado)', async (_caso, resposta) => {
      simularApi(fetchFalso, { [`POST ${ROTA}`]: resposta })

      await expect(criarTabelaFaixas(NOVA)).resolves.toBeNull()
    })

    it('400 (tabela já existe, validação das linhas) chega como ApiError com a mensagem da API', async () => {
      simularApi(fetchFalso, {
        [`POST ${ROTA}`]: () => respostaErro(400, 'Já existe uma tabela de faixas para este dashboard nesta filial.'),
      })

      const erro = await criarTabelaFaixas(NOVA).catch((e: unknown) => e)

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject({ status: 400, mensagem: 'Já existe uma tabela de faixas para este dashboard nesta filial.' })
    })

    it('403 e falha de rede chegam como ApiError', async () => {
      simularApi(fetchFalso, { [`POST ${ROTA}`]: () => respostaErro(403, 'Acesso negado.') })
      await expect(criarTabelaFaixas(NOVA)).rejects.toMatchObject({ status: 403, mensagem: 'Acesso negado.' })

      fetchFalso.mockRejectedValue(new TypeError('Failed to fetch'))
      await expect(criarTabelaFaixas(NOVA)).rejects.toMatchObject({ status: 0, mensagem: MENSAGEM_SEM_CONEXAO })
    })
  })

  describe('alterarFaixas(id, { motivo, faixas }) — RF-44 (nova versão); 2xx significa gravado', () => {
    it('PUT /api/ped/faixas/{id} com { motivo, faixas } e devolve a tabela na nova versão', async () => {
      const alterada = { ...TABELA_COMERCIAL_101_API, 'versao vigente': 3, faixas: ALTERACAO.faixas }
      const chamadas = simularApi(fetchFalso, { [`PUT ${ROTA}/1`]: () => respostaJson(respostaGravacaoFaixasApi(alterada)) })

      const tabela = await alterarFaixas(1, ALTERACAO)

      expect(chamadas[0].metodo).toBe('PUT')
      expect(chamadas[0].caminho).toBe(`${ROTA}/1`)
      expect(cabecalhoDaChamada(chamadas[0], 'Authorization')).toBe('Bearer token-123')
      expect(corpoDaChamada(chamadas[0])).toEqual({
        motivo: 'Reajuste do trimestre',
        faixas: [
          { de: 0, ate: 1000, aliquota: 0 },
          { de: 1000.01, ate: 2000, aliquota: 1.5 },
          { de: 2000.01, ate: 5000, aliquota: 3.5 },
        ],
      })
      expect(tabela).toMatchObject({ id: 1, versaoVigente: 3, faixas: ALTERACAO.faixas })
    })

    it('aceita a tabela na raiz ou em { faixa }', async () => {
      simularApi(fetchFalso, { [`PUT ${ROTA}/1`]: () => respostaJson(TABELA_COMERCIAL_101_API) })
      await expect(alterarFaixas(1, ALTERACAO)).resolves.toMatchObject({ id: 1 })

      simularApi(fetchFalso, { [`PUT ${ROTA}/1`]: () => respostaJson({ faixa: TABELA_COMERCIAL_101_API }) })
      await expect(alterarFaixas(1, ALTERACAO)).resolves.toMatchObject({ id: 1 })
    })

    it.each<[string, () => Response]>([
      ['só { mensagem }', () => respostaJson({ mensagem: 'Nova versão gravada.' })],
      ['200 com corpo vazio', () => new Response('', { status: 200 })],
      ['204 sem corpo', () => new Response(null, { status: 204 })],
      ['tabela incompleta', () => respostaJson({ tabela: { id: 1, 'versao vigente': 3 } })],
    ])('resposta 2xx com %s resolve null, sem erro (foi gravado)', async (_caso, resposta) => {
      simularApi(fetchFalso, { [`PUT ${ROTA}/1`]: resposta })

      await expect(alterarFaixas(1, ALTERACAO)).resolves.toBeNull()
    })

    it('400 (motivo ausente, faixas iguais às vigentes) chega como ApiError com a mensagem da API', async () => {
      simularApi(fetchFalso, { [`PUT ${ROTA}/1`]: () => respostaErro(400, 'As faixas são iguais às da versão vigente.') })

      await expect(alterarFaixas(1, ALTERACAO)).rejects.toMatchObject({ status: 400, mensagem: 'As faixas são iguais às da versão vigente.' })
    })

    it('403 (Validador em outra filial — A-04) e falha de rede chegam como ApiError', async () => {
      simularApi(fetchFalso, { [`PUT ${ROTA}/2`]: () => respostaErro(403, 'Acesso negado à filial.') })
      await expect(alterarFaixas(2, ALTERACAO)).rejects.toMatchObject({ status: 403, mensagem: 'Acesso negado à filial.' })

      fetchFalso.mockRejectedValue(new TypeError('Failed to fetch'))
      await expect(alterarFaixas(1, ALTERACAO)).rejects.toMatchObject({ status: 0, mensagem: MENSAGEM_SEM_CONEXAO })
    })
  })
})


/** Histórico no formato atual da API (sem `acao` — F8.5): `acao` é `null`. */
const HISTORICO: VersaoFaixas[] = [
  { versao: 2, vigente: true, motivo: 'Reajuste do trimestre', data: '2026-10-20 15:30:00', usuario: 'Ana Costa', quantidadeDeFaixas: 3, acao: null },
  { versao: 1, vigente: false, motivo: 'Cadastro inicial', data: '2026-09-01 10:00:00', usuario: 'Maria Souza', quantidadeDeFaixas: 2, acao: null },
]

const MOTIVO_EXCLUSAO = 'Dashboard encerrado em 2025'

describe('F8.1 — Serviço de faixas: histórico de versões, faixas de uma versão e exclusão (RF-45, RF-46)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    definirToken('token-123')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    limparToken()
  })

  describe('listarHistoricoFaixas(id) — RF-45', () => {
    it('GET /api/ped/faixas/{id}/historico e devolve as versões convertidas, na ordem da API (mais recente primeiro)', async () => {
      const chamadas = simularApi(fetchFalso, { [`GET ${ROTA}/1/historico`]: () => respostaJson(historicoFaixasApi()) })

      const versoes = await listarHistoricoFaixas(1)

      expect(chamadas[0].metodo).toBe('GET')
      expect(chamadas[0].caminho).toBe(`${ROTA}/1/historico`)
      expect(cabecalhoDaChamada(chamadas[0], 'Authorization')).toBe('Bearer token-123')
      expect(versoes).toEqual(HISTORICO)
    })

    it('aceita a lista dentro de { historico }', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}/1/historico`]: () => respostaJson({ historico: historicoFaixasApi() }) })

      await expect(listarHistoricoFaixas(1)).resolves.toEqual(HISTORICO)
    })

    it('sem "quantidade de faixas", quantidadeDeFaixas é null', async () => {
      const { 'quantidade de faixas': _quantidade, ...semQuantidade } = historicoFaixasApi()[1]
      simularApi(fetchFalso, { [`GET ${ROTA}/1/historico`]: () => respostaJson([semQuantidade]) })

      const [versao] = await listarHistoricoFaixas(1)

      expect(versao.quantidadeDeFaixas).toBeNull()
    })

    it('lista vazia resolve []', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}/1/historico`]: () => respostaJson([]) })

      await expect(listarHistoricoFaixas(1)).resolves.toEqual([])
    })

    it.each([
      ['resposta sem lista', { mensagem: 'ok' }],
      ['versão sem número', [{ ...historicoFaixasApi()[0], versao: undefined }]],
      ['versão sem "vigente"', [{ ...historicoFaixasApi()[0], vigente: undefined }]],
      // Motivo ausente ou null vira null (D2, 25/11/2026 — faixasService.historicoNulos.test.ts); fora de texto continua inválido.
      ['versão com motivo que não é texto', [{ ...historicoFaixasApi()[0], motivo: 123 }]],
      ['versão sem data', [{ ...historicoFaixasApi()[0], data: undefined }]],
      ['versão sem usuário', [{ ...historicoFaixasApi()[0], usuario: undefined }]],
      ['versão com número em texto', [{ ...historicoFaixasApi()[0], versao: 'v2' }]],
    ])('%s vira ApiError "resposta inválida"', async (_caso, corpo) => {
      simularApi(fetchFalso, { [`GET ${ROTA}/1/historico`]: () => respostaJson(corpo) })

      const erro = await listarHistoricoFaixas(1).catch((e: unknown) => e)

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })

    it('404, 403 e falha de rede chegam como ApiError', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}/99/historico`]: () => respostaErro(404, 'Tabela de faixas não encontrada.') })
      await expect(listarHistoricoFaixas(99)).rejects.toMatchObject({ status: 404, mensagem: 'Tabela de faixas não encontrada.' })

      simularApi(fetchFalso, { [`GET ${ROTA}/2/historico`]: () => respostaErro(403, 'Acesso negado.') })
      await expect(listarHistoricoFaixas(2)).rejects.toMatchObject({ status: 403, mensagem: 'Acesso negado.' })

      fetchFalso.mockRejectedValue(new TypeError('Failed to fetch'))
      await expect(listarHistoricoFaixas(1)).rejects.toMatchObject({ status: 0, mensagem: MENSAGEM_SEM_CONEXAO })
    })
  })

  describe('obterFaixasDaVersao(id, versao) — RF-45 ("ver as faixas de cada versão")', () => {
    it('GET /api/ped/faixas/{id}/versoes/{versao} e devolve as faixas daquela versão', async () => {
      const chamadas = simularApi(fetchFalso, { [`GET ${ROTA}/1/versoes/1`]: () => respostaJson(versaoFaixasApi(1)) })

      const faixas = await obterFaixasDaVersao(1, 1)

      expect(chamadas[0].metodo).toBe('GET')
      expect(chamadas[0].caminho).toBe(`${ROTA}/1/versoes/1`)
      expect(cabecalhoDaChamada(chamadas[0], 'Authorization')).toBe('Bearer token-123')
      expect(faixas).toEqual(FAIXAS_V1_COMERCIAL_101)
    })

    it('aceita a lista pura de faixas e valores em texto decimal ("1000.00")', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}/1/versoes/1`]: () => respostaJson([{ de: '0.00', ate: '1000.00', aliquota: '0.00' }, { de: 1000.01, ate: 3000, aliquota: 2 }]),
      })

      await expect(obterFaixasDaVersao(1, 1)).resolves.toEqual(FAIXAS_V1_COMERCIAL_101)
    })

    it.each([
      ['sem faixas', { versao: 1 }],
      ['faixa sem "ate"', { versao: 1, faixas: [{ de: 0, aliquota: 0 }] }],
      ['um texto', 'nada'],
    ])('resposta %s vira ApiError "resposta inválida"', async (_caso, corpo) => {
      simularApi(fetchFalso, { [`GET ${ROTA}/1/versoes/1`]: () => respostaJson(corpo) })

      await expect(obterFaixasDaVersao(1, 1)).rejects.toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })

    it('404 (versão inexistente) chega como ApiError com a mensagem da API', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}/1/versoes/9`]: () => respostaErro(404, 'Versão não encontrada.') })

      await expect(obterFaixasDaVersao(1, 9)).rejects.toMatchObject({ status: 404, mensagem: 'Versão não encontrada.' })
    })
  })

  describe('excluirTabelaFaixas(id, motivo) — RF-46; motivo obrigatório (F8.6, 12/11/2026); 2xx significa excluído', () => {
    it('DELETE /api/ped/faixas/{id} com o token e o corpo { motivo }; 204 resolve sem valor', async () => {
      const chamadas = simularApi(fetchFalso, { [`DELETE ${ROTA}/4`]: () => new Response(null, { status: 204 }) })

      await expect(excluirTabelaFaixas(4, MOTIVO_EXCLUSAO)).resolves.toBeUndefined()

      expect(chamadas).toHaveLength(1)
      expect(chamadas[0].metodo).toBe('DELETE')
      expect(chamadas[0].caminho).toBe(`${ROTA}/4`)
      expect(cabecalhoDaChamada(chamadas[0], 'Authorization')).toBe('Bearer token-123')
      expect(cabecalhoDaChamada(chamadas[0], 'Content-Type')).toBe('application/json')
      expect(corpoDaChamada(chamadas[0])).toEqual({ motivo: MOTIVO_EXCLUSAO })
    })

    it.each<[string, () => Response]>([
      ['200 com { mensagem }', () => respostaJson({ mensagem: 'Tabela de faixas excluída.' })],
      ['200 com corpo vazio', () => new Response('', { status: 200 })],
      ['200 com a tabela excluída', () => respostaJson({ tabela: { id: 4 } })],
    ])('%s também resolve sem valor, sem erro', async (_caso, resposta) => {
      simularApi(fetchFalso, { [`DELETE ${ROTA}/4`]: resposta })

      await expect(excluirTabelaFaixas(4, MOTIVO_EXCLUSAO)).resolves.toBeUndefined()
    })

    it('400 (dashboard ainda existe — RF-46) chega como ApiError com a mensagem da API', async () => {
      simularApi(fetchFalso, {
        [`DELETE ${ROTA}/1`]: () => respostaErro(400, 'A tabela só pode ser excluída depois que o dashboard for excluído.'),
      })

      await expect(excluirTabelaFaixas(1, MOTIVO_EXCLUSAO)).rejects.toMatchObject({
        status: 400,
        mensagem: 'A tabela só pode ser excluída depois que o dashboard for excluído.',
      })
    })

    it('403 e falha de rede chegam como ApiError', async () => {
      simularApi(fetchFalso, { [`DELETE ${ROTA}/4`]: () => respostaErro(403, 'Acesso negado.') })
      await expect(excluirTabelaFaixas(4, MOTIVO_EXCLUSAO)).rejects.toMatchObject({ status: 403, mensagem: 'Acesso negado.' })

      fetchFalso.mockRejectedValue(new TypeError('Failed to fetch'))
      await expect(excluirTabelaFaixas(4, MOTIVO_EXCLUSAO)).rejects.toMatchObject({ status: 0, mensagem: MENSAGEM_SEM_CONEXAO })
    })
  })
})

const NOVA_GERAL = { dashboard: 3, filial: 'todas', descricao: null, faixas: [{ de: 0, ate: 1000, aliquota: 0 }] }

/**
 * F8.12* — contrato final do back-end para a faixa geral e a situação (12/11/2026;
 * `docs/backend/RESPOSTA-faixa-geral-e-situacao.md`, `docs/backend/FRONT-faixa-geral-e-situacao.md`
 * e `docs/backend/API (28).md`, seção "fase 5: faixas"), com as divergências da proposta:
 * - `POST` responde `{ mensagem, id, versao, geral }`, `PUT` `{ mensagem, versao }` e
 *   `PUT .../situacao` `{ mensagem, situacao }`, sem a tabela: o serviço resolve como gravado (`null`);
 * - faixa de dashboard excluído não muda de situação: `400` com a mensagem da API;
 * - o `400` de conflito traz `mensagem` (sem o nome do dashboard) e, se vier, `conflitos`
 *   (`{ id, geral, filial, "nome filial" }`). `conflitosDoErro(erro)` lê essa lista do `ApiError`
 *   (`dados.conflitos`) e devolve `ConflitoFaixas[]` (`{ id, geral, filial, nomeFilial }`), ou `null`
 *   quando não há conflitos a mostrar.
 */
describe('F8.1 — Serviço de faixas: contrato final (respostas sem a tabela, conflitos e dashboard excluído)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    definirToken('token-123')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    limparToken()
  })

  describe('respostas sem a tabela resolvem como gravado (null)', () => {
    it('POST 201 { mensagem, id, versao, geral }', async () => {
      const chamadas = simularApi(fetchFalso, {
        [`POST ${ROTA}`]: () => respostaJson(respostaCadastroFaixasApi({ id: 12, 'versao vigente': 1, geral: true }), 201),
      })

      await expect(criarTabelaFaixas(NOVA_GERAL)).resolves.toBeNull()
      expect(chamadas).toHaveLength(1)
    })

    it('PUT 200 { mensagem, versao } de "Alterar faixas"', async () => {
      simularApi(fetchFalso, { [`PUT ${ROTA}/1`]: () => respostaJson(respostaAlteracaoFaixasApi(3)) })

      await expect(alterarFaixas(1, { motivo: 'reajuste', faixas: [{ de: 0, ate: 1000, aliquota: 1 }] })).resolves.toBeNull()
    })

    it.each([
      ['inativar', false, 'inativa'],
      ['reativar', true, 'ativa'],
    ] as const)('PUT .../situacao 200 { mensagem, situacao } ao %s', async (_caso, ativa, situacao) => {
      simularApi(fetchFalso, { [`PUT ${ROTA}/7/situacao`]: () => respostaJson(respostaSituacaoFaixasApi(situacao)) })

      await expect(alterarSituacaoTabelaFaixas(7, { ativa, motivo: 'motivo' })).resolves.toBeNull()
    })
  })

  it('faixa de dashboard excluído: o 400 da situação chega como ApiError com a mensagem da API, sem conflitos', async () => {
    simularApi(fetchFalso, { [`PUT ${ROTA}/4/situacao`]: () => respostaErro(400, MENSAGEM_SITUACAO_DASHBOARD_EXCLUIDO) })

    const erro = await alterarSituacaoTabelaFaixas(4, { ativa: false, motivo: 'motivo' }).catch((e: unknown) => e)

    expect(erro).toBeInstanceOf(ApiError)
    expect(erro).toMatchObject({ status: 400, mensagem: MENSAGEM_SITUACAO_DASHBOARD_EXCLUIDO })
    expect(conflitosDoErro(erro)).toBeNull()
  })

  it('listagem com "situacao" inválida (400) chega como ApiError com a mensagem da API', async () => {
    simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaErro(400, 'situacao invalida') })

    await expect(listarTabelasFaixas({ situacao: 'ativas' })).rejects.toMatchObject({ status: 400, mensagem: 'situacao invalida' })
  })

  it('a listagem continua enviando situacao=ativas quando pedida (o padrão do back é "todas")', async () => {
    const chamadas = simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson([TABELA_GERAL_GERENTES_INATIVA_API]) })

    await listarTabelasFaixas({ situacao: 'ativas' })

    expect(chamadas[0].url.searchParams.get('situacao')).toBe('ativas')
  })

  describe('conflitosDoErro(erro) — lista "conflitos" do 400 de conflito', () => {
    it('cadastro em conflito: ApiError com a mensagem da API (sem o dashboard) e os conflitos convertidos', async () => {
      simularApi(fetchFalso, {
        [`POST ${ROTA}`]: () =>
          respostaJson(
            {
              mensagem: MENSAGEM_CONFLITO_FAIXAS_ATIVAS,
              conflitos: [
                { id: 1, geral: false, filial: '101', 'nome filial': 'CAMPO GRANDE' },
                { id: 2, geral: false, filial: '102', 'nome filial': 'DOURADOS' },
              ],
            },
            400,
          ),
      })

      const erro = await criarTabelaFaixas(NOVA_GERAL).catch((e: unknown) => e)

      expect(erro).toMatchObject({ status: 400, mensagem: MENSAGEM_CONFLITO_FAIXAS_ATIVAS })
      expect(conflitosDoErro(erro)).toEqual<ConflitoFaixas[]>([
        { id: 1, geral: false, filial: '101', nomeFilial: 'CAMPO GRANDE' },
        { id: 2, geral: false, filial: '102', nomeFilial: 'DOURADOS' },
      ])
    })

    it('reativação em conflito com a faixa geral: geral true, filial e nome da filial null', async () => {
      simularApi(fetchFalso, {
        [`PUT ${ROTA}/6/situacao`]: () =>
          respostaJson({ mensagem: MENSAGEM_CONFLITO_GERAL_ATIVA, conflitos: [{ id: 7, geral: true, filial: null, 'nome filial': null }] }, 400),
      })

      const erro = await alterarSituacaoTabelaFaixas(6, { ativa: true, motivo: 'voltar' }).catch((e: unknown) => e)

      expect(erro).toMatchObject({ status: 400, mensagem: MENSAGEM_CONFLITO_GERAL_ATIVA })
      expect(conflitosDoErro(erro)).toEqual<ConflitoFaixas[]>([{ id: 7, geral: true, filial: null, nomeFilial: null }])
    })

    it('filial numérica no conflito vira texto', () => {
      const erro = new ApiError(400, MENSAGEM_CONFLITO_GERAL_ATIVA, {
        mensagem: MENSAGEM_CONFLITO_GERAL_ATIVA,
        conflitos: [{ id: 3, geral: false, filial: 100, 'nome filial': 'MATRIZ' }],
      })

      expect(conflitosDoErro(erro)).toEqual<ConflitoFaixas[]>([{ id: 3, geral: false, filial: '100', nomeFilial: 'MATRIZ' }])
    })

    it.each<[string, unknown]>([
      ['400 só com mensagem (corrida entre gravações)', { mensagem: MENSAGEM_CONFLITO_CORRIDA }],
      ['"conflitos" vazio', { mensagem: MENSAGEM_CONFLITO_CORRIDA, conflitos: [] }],
      ['"conflitos" null', { mensagem: MENSAGEM_CONFLITO_CORRIDA, conflitos: null }],
      ['"conflitos" fora de lista', { mensagem: MENSAGEM_CONFLITO_CORRIDA, conflitos: { id: 7 } }],
      ['sem corpo', undefined],
    ])('%s: null', (_caso, dados) => {
      expect(conflitosDoErro(new ApiError(400, MENSAGEM_CONFLITO_CORRIDA, dados))).toBeNull()
    })

    it('valores que não são ApiError (erro comum, null, texto) devolvem null', () => {
      expect(conflitosDoErro(new Error('falha'))).toBeNull()
      expect(conflitosDoErro(null)).toBeNull()
      expect(conflitosDoErro('conflito')).toBeNull()
    })

    it('falha de rede: ApiError de conexão, sem conflitos', async () => {
      fetchFalso.mockRejectedValue(new TypeError('Failed to fetch'))

      const erro = await criarTabelaFaixas(NOVA_GERAL).catch((e: unknown) => e)

      expect(erro).toMatchObject({ status: 0, mensagem: MENSAGEM_SEM_CONEXAO })
      expect(conflitosDoErro(erro)).toBeNull()
    })
  })
})


/**
 * D2 — `GET /api/ped/faixas/{id}/historico` com os nulos do contrato real (resposta do back-end de
 * 25/11/2026, `docs/backend/FRONT-resposta-verificacao-swagger-2026-11-25.md`; Swagger de 25/11/2026):
 * - `motivo` pode vir `null` (cadastro da versão 1 sem motivo) — antes o histórico inteiro era rejeitado;
 * - `versao` pode vir `null` (o Swagger aceita, ainda que hoje não ocorra);
 * - `"quantidade de faixas"` vem `null` nas linhas de inativação, reativação e exclusão.
 *
 * Interface esperada: `VersaoFaixas.versao: number | null` e `VersaoFaixas.motivo: string | null`; os
 * nulos chegam como `null` no domínio (sem texto de substituição no serviço).
 */
describe('F8.1 — Serviço de faixas: histórico com motivo, versão e quantidade de faixas nulos (D2)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    definirToken('token-123')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    limparToken()
  })

  it('aceita o histórico com motivo null no cadastro, versao null e "quantidade de faixas" null, na ordem da API', async () => {
    simularApi(fetchFalso, { [`GET ${ROTA}/1/historico`]: () => respostaJson(historicoComNulosFaixasApi()) })

    const versoes = await listarHistoricoFaixas(1)

    expect(versoes).toEqual<VersaoFaixas[]>([
      {
        versao: 1,
        vigente: false,
        motivo: 'Voltou a valer para a filial',
        data: '2026-11-20 10:00:00-04:00',
        usuario: 'Ana Costa',
        quantidadeDeFaixas: null,
        acao: 'reativacao',
      },
      {
        versao: null,
        vigente: false,
        motivo: 'Filial fechada para reforma',
        data: '2026-11-15 09:30:00-04:00',
        usuario: 'Ana Costa',
        quantidadeDeFaixas: null,
        acao: 'inativacao',
      },
      {
        versao: 1,
        vigente: true,
        motivo: null,
        data: '2026-11-01 08:00:00-04:00',
        usuario: 'Maria Souza',
        quantidadeDeFaixas: 2,
        acao: 'cadastro',
      },
    ])
  })

  it('cadastro da versão 1 sem motivo ("motivo": null), sozinho no histórico, não rejeita a resposta', async () => {
    const [, , cadastro] = historicoComNulosFaixasApi()
    simularApi(fetchFalso, { [`GET ${ROTA}/1/historico`]: () => respostaJson([cadastro]) })

    const [versao] = await listarHistoricoFaixas(1)

    expect(versao).toMatchObject({ acao: 'cadastro', versao: 1, motivo: null, quantidadeDeFaixas: 2 })
  })

  it('"motivo" ausente também vira null', async () => {
    const { motivo: _motivo, ...semMotivo } = historicoComNulosFaixasApi()[2]
    simularApi(fetchFalso, { [`GET ${ROTA}/1/historico`]: () => respostaJson([semMotivo]) })

    const [versao] = await listarHistoricoFaixas(1)

    expect(versao.motivo).toBeNull()
  })

  it('"versao" null numa linha de alteração vira versao null, sem rejeitar o histórico', async () => {
    const [, alteracao, cadastro] = historicoComAcaoFaixasApi()
    simularApi(fetchFalso, { [`GET ${ROTA}/6/historico`]: () => respostaJson([{ ...alteracao, versao: null }, cadastro]) })

    const versoes = await listarHistoricoFaixas(6)

    expect(versoes.map((v) => [v.acao, v.versao])).toEqual([
      ['alteracao', null],
      ['cadastro', 1],
    ])
  })

  it.each([['inativacao'], ['reativacao'], ['exclusao']])(
    '"quantidade de faixas" null na linha de %s vira quantidadeDeFaixas null',
    async (acao) => {
      const [linha] = historicoComAcaoFaixasApi()
      simularApi(fetchFalso, {
        [`GET ${ROTA}/6/historico`]: () => respostaJson([{ ...linha, acao, 'quantidade de faixas': null }]),
      })

      const [versao] = await listarHistoricoFaixas(6)

      expect(versao).toMatchObject({ acao, quantidadeDeFaixas: null })
    },
  )

  it.each([
    ['motivo em número', { motivo: 3 }],
    ['versao em texto', { versao: '1' }],
  ])('%s continua fora do formato: ApiError "resposta inválida"', async (_caso, sobrescrever) => {
    const [, , cadastro] = historicoComNulosFaixasApi()
    simularApi(fetchFalso, { [`GET ${ROTA}/1/historico`]: () => respostaJson([{ ...cadastro, ...sobrescrever }]) })

    await expect(listarHistoricoFaixas(1)).rejects.toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
  })
})
