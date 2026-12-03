import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cabecalhoDaChamada, corpoDaChamada, respostaErro, respostaJson, simularApi } from '../test/apiFalsa'
import { alertasApi, alertasComFonteDaMetaApi, alertasComIntegracaoPendenteApi, ENTRADA_META_VIA_API, ERRO_ULTIMA_CONSULTA_META, INDICADOR_COBERTURA_VISITAS_API, INDICADOR_DEVOLUCOES_API, INDICADOR_META_AGUARDANDO_API, INDICADOR_META_API_CONFIGURADO_API, INDICADOR_META_API_PENDENTE_API, INDICADOR_META_COM_COMPETENCIA_API, INDICADOR_META_CONSULTADO_API, INDICADOR_META_DADO_EXTERNO_API, INDICADOR_META_ERRO_CONSULTA_API, INDICADOR_META_SAIDA_ANTIGA_API, type IndicadorApiFalso, MAPEAMENTO_META_VIA_API, META_VIA_API_COMPLETA, META_VIA_API_FASE_1, respostaIndicadorApi, SAIDA_META_COM_COMPETENCIA, SAIDA_META_VIA_API, SAIDA_META_VIA_API_ANTIGA, tarefaMetaApi, ULTIMA_CONSULTA_META_EM, URL_META_VIA_API } from '../test/indicadoresFalsos'
import type { IntegracaoDadoExterno } from '../types/dominio'
import { ApiError, MENSAGEM_RESPOSTA_INVALIDA, MENSAGEM_SEM_CONEXAO, mensagemPadraoPorStatus } from './api'
import { errosDaIntegracao } from './dadosExternosService'
import { atualizarIntegracaoIndicador, criarIndicador, definirMeta, listarIndicadores, ROTULOS_SITUACAO_FILTRO_INDICADOR, ROTULOS_SITUACAO_FILTRO_INDICADOR_ADMIN, SITUACOES_FILTRO_INDICADOR, SITUACOES_FILTRO_INDICADOR_ADMIN } from './indicadoresService'
import { definirToken, limparToken } from './sessao'

/**
 * F6.11 — Meta buscada via API no serviço de indicadores (proposta de contrato, seção 5 de
 * `docs/propostas-backend/PROPOSTA-meta-por-filial.md`; o back-end implementa depois):
 * - POST e `PUT .../{id}/meta` com `origemDaMeta: 'terceiro'` → `"origem da meta": "terceiro"`, sem `meta`
 *   nem `metas por filial`, `"meta editavel": false` e, no contrato final (10/11/2026), `"fonte da meta"`
 *   (sem `fonteDaMeta` → `integracao`; ver `indicadoresService.fonteDaMeta.test.ts`);
 * - `atualizarIntegracaoIndicador(id, integracao)` → `PUT /api/ped/indicadores-cadastro/{id}/integracao`,
 *   mesmo corpo da integração do dado externo — só os quatro campos, sem mapeamento da saída (11/11/2026,
 *   saída sem mapeamento; ver `indicadoresService.saidaTipos.test.ts`); 2xx = gravado (resolve sem valor);
 * - listagem: campos da integração em `Indicador.integracao` (só com origem `terceiro`) e o alerta
 *   opcional `alertas["integracao pendente"]` → `alertas.integracaoPendente` (ausente → `undefined`,
 *   tratado como 0 pela tela).
 */
const ROTA = '/api/ped/indicadores-cadastro'
const SAIDA = JSON.stringify(SAIDA_META_VIA_API, null, 2)
const ENTRADA = JSON.stringify(ENTRADA_META_VIA_API, null, 2)

function integracao(sobrescrever: Partial<IntegracaoDadoExterno> = {}): IntegracaoDadoExterno {
  return {
    identificador: 'META_MARGEM',
    url: URL_META_VIA_API,
    parametrosSaida: SAIDA,
    parametrosEntrada: ENTRADA,
    ...sobrescrever,
  }
}

describe('F6.11 — Meta via API: serviço de indicadores', () => {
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

  function listar(lista: unknown[], alertas: unknown = alertasApi(lista as IndicadorApiFalso[])) {
    simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson({ indicadores: lista, alertas }) })
    return listarIndicadores()
  }

  describe('listarIndicadores — campos da integração da meta', () => {
    it('converte a integração do indicador com meta via API (configurada e pendente)', async () => {
      const { indicadores } = await listar([INDICADOR_META_API_CONFIGURADO_API, INDICADOR_META_API_PENDENTE_API])

      expect(indicadores[0]).toMatchObject({
        id: 11,
        origemDaMeta: 'terceiro',
        meta: null,
        integracao: {
          identificador: 'META_MARGEM',
          url: URL_META_VIA_API,
          parametrosSaida: SAIDA_META_VIA_API,
          parametrosEntrada: ENTRADA_META_VIA_API,
          variaveisUsadas: ['competencia', 'empresas'],
          pendente: false,
          alteradaEm: '2026-11-10 09:00:00',
          alteradaPor: 'Equipe TI',
        },
      })
      expect(indicadores[1]).toMatchObject({ id: 10, integracao: { url: null, pendente: true } })
    })

    it('indicador de meta manual (API atual) continua válido e sem integracao', async () => {
      const { indicadores } = await listar([INDICADOR_COBERTURA_VISITAS_API])

      expect(indicadores[0].integracao).toBeUndefined()
    })

    it.each<[string, Partial<Record<string, unknown>>]>([
      ['url não textual', { url: 10 }],
      ['identificador não textual', { identificador: 5 }],
      ['"integracao pendente" não booleano', { 'integracao pendente': 'sim' }],
      ['"variaveis usadas" que não é lista', { 'variaveis usadas': 'filial' }],
      ['"variaveis usadas" com item não textual', { 'variaveis usadas': ['filial', 3] }],
      ['"integracao alterada em" não textual', { 'integracao alterada em': 20261110 }],
      ['"integracao alterada por" não textual', { 'integracao alterada por': { nome: 'TI' } }],
    ])('%s rejeita a lista com ApiError(200, resposta inválida)', async (_nome, campos) => {
      const erro = await listar([{ ...INDICADOR_META_API_CONFIGURADO_API, ...campos }]).catch((e: unknown) => e)

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })

    it('alertas trazem integracaoPendente a partir de "integracao pendente"', async () => {
      const lista = [INDICADOR_META_API_PENDENTE_API, INDICADOR_META_API_CONFIGURADO_API]

      const { alertas } = await listar(lista, alertasComIntegracaoPendenteApi(lista))

      expect(alertas.integracaoPendente).toBe(1)
    })

    it('alertas sem "integracao pendente" (API atual): integracaoPendente fica undefined (a tela trata como 0)', async () => {
      const { alertas } = await listar([INDICADOR_COBERTURA_VISITAS_API])

      expect(alertas.integracaoPendente).toBeUndefined()
    })

    it('"integracao pendente" null nos alertas também fica undefined', async () => {
      const { alertas } = await listar([INDICADOR_COBERTURA_VISITAS_API], {
        ...alertasApi([INDICADOR_COBERTURA_VISITAS_API]),
        'integracao pendente': null,
      })

      expect(alertas.integracaoPendente).toBeUndefined()
    })

    it('"integracao pendente" não numérico nos alertas rejeita a resposta', async () => {
      const erro = await listar([INDICADOR_COBERTURA_VISITAS_API], {
        ...alertasApi([INDICADOR_COBERTURA_VISITAS_API]),
        'integracao pendente': '1',
      }).catch((e: unknown) => e)

      expect(erro).toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })
  })

  describe('criarIndicador com origemDaMeta "terceiro"', () => {
    it('POST com "origem da meta" terceiro, sem meta nem metas por filial e "meta editavel" false', async () => {
      const chamadas = simularApi(fetchFalso, {
        [`POST ${ROTA}`]: () => respostaJson(respostaIndicadorApi(INDICADOR_META_API_PENDENTE_API), 201),
      })

      const criado = await criarIndicador({
        nome: 'Atingimento de faturamento',
        descricao: null,
        origemDaMeta: 'terceiro',
        sentido: 'maior_melhor',
        metaEditavel: false,
        dadoExterno: 42,
      })

      const corpo = corpoDaChamada(chamadas[0])
      expect(corpo).toEqual({
        nome: 'Atingimento de faturamento',
        descricao: null,
        'origem da meta': 'terceiro',
        'fonte da meta': 'integracao',
        sentido: 'maior_melhor',
        'meta editavel': false,
        'dado externo': 42,
      })
      expect(corpo).not.toHaveProperty('meta')
      expect(corpo).not.toHaveProperty('metas por filial')
      expect(criado).toMatchObject({ id: 10, origemDaMeta: 'terceiro', integracao: { pendente: true } })
    })
  })

  describe('definirMeta com origemDaMeta "terceiro"', () => {
    it('PUT .../{id}/meta com { "origem da meta": "terceiro", sentido, "meta editavel": false }, sem meta nem metas por filial', async () => {
      const atualizado: IndicadorApiFalso = { ...INDICADOR_DEVOLUCOES_API, ...INDICADOR_META_API_PENDENTE_API, id: 4 }
      const chamadas = simularApi(fetchFalso, {
        [`PUT ${ROTA}/4/meta`]: () => respostaJson(respostaIndicadorApi(atualizado)),
      })

      await definirMeta(4, { origemDaMeta: 'terceiro', sentido: 'maior_melhor', metaEditavel: false })

      expect(chamadas[0].metodo).toBe('PUT')
      expect(chamadas[0].caminho).toBe(`${ROTA}/4/meta`)
      expect(corpoDaChamada(chamadas[0])).toEqual({ 'origem da meta': 'terceiro', 'fonte da meta': 'integracao', sentido: 'maior_melhor', 'meta editavel': false })
    })

    it('com origemDaMeta "terceiro", "meta editavel" vai false mesmo que metaEditavel venha true, e meta é ignorada', async () => {
      const chamadas = simularApi(fetchFalso, { [`PUT ${ROTA}/4/meta`]: () => new Response(null, { status: 204 }) })

      await definirMeta(4, { origemDaMeta: 'terceiro', meta: 10, sentido: 'menor_melhor', metaEditavel: true })

      expect(corpoDaChamada(chamadas[0])).toEqual({ 'origem da meta': 'terceiro', 'fonte da meta': 'integracao', sentido: 'menor_melhor', 'meta editavel': false })
    })
  })

  describe('atualizarIntegracaoIndicador(id, integracao)', () => {
    const RESPOSTA_OK = { mensagem: 'integracao atualizada', 'variaveis usadas': ['competencia', 'empresas'] }

    it('PUT /api/ped/indicadores-cadastro/{id}/integracao com o token, os quatro campos (identificador em maiúsculas e sem espaços nas pontas, url sem espaços nas pontas, JSONs como digitados), sem mapeamento da saída', async () => {
      const chamadas = simularApi(fetchFalso, { [`PUT ${ROTA}/11/integracao`]: () => respostaJson(RESPOSTA_OK) })

      await atualizarIntegracaoIndicador(11, integracao({ identificador: ' meta_margem ', url: `  ${URL_META_VIA_API} ` }))

      expect(chamadas).toHaveLength(1)
      expect(chamadas[0].metodo).toBe('PUT')
      expect(chamadas[0].caminho).toBe(`${ROTA}/11/integracao`)
      expect(cabecalhoDaChamada(chamadas[0], 'Authorization')).toBe('Bearer token-123')
      expect(corpoDaChamada(chamadas[0])).toStrictEqual({
        identificador: 'META_MARGEM',
        url: URL_META_VIA_API,
        'parametros de saida': SAIDA,
        'parametros de entrada': ENTRADA,
      })
    })

    it('não usa a rota de integração do dado externo', async () => {
      const chamadas = simularApi(fetchFalso, { [`PUT ${ROTA}/11/integracao`]: () => respostaJson(RESPOSTA_OK) })

      await atualizarIntegracaoIndicador(11, integracao())

      expect(chamadas.map((c) => c.caminho)).toEqual([`${ROTA}/11/integracao`])
    })

    it.each<[string, () => Response]>([
      ['resposta documentada { mensagem, "variaveis usadas" }', () => respostaJson(RESPOSTA_OK)],
      ['só { mensagem }', () => respostaJson({ mensagem: 'integracao atualizada' })],
      ['200 vazio', () => new Response('', { status: 200 })],
      ['204 sem corpo', () => new Response(null, { status: 204 })],
      ['corpo fora do formato (lista)', () => respostaJson([1, 2])],
    ])('2xx (%s) resolve sem valor e sem erro: a integração foi gravada', async (_nome, resposta) => {
      simularApi(fetchFalso, { [`PUT ${ROTA}/11/integracao`]: resposta })

      await expect(atualizarIntegracaoIndicador(11, integracao())).resolves.toBeUndefined()
    })

    it('400 { mensagem, erros } rejeita com ApiError(400) e errosDaIntegracao lê os erros por campo', async () => {
      const corpo = {
        mensagem: 'integracao invalida: URL ...',
        erros: [
          { campo: 'url', mensagem: 'a URL precisa comecar com http:// ou https://, sem espacos (ate 500 caracteres)' },
          { campo: 'parametros de entrada', caminho: 'competencia', expressao: '5 / 0', mensagem: 'divisao por zero' },
        ],
      }
      simularApi(fetchFalso, { [`PUT ${ROTA}/11/integracao`]: () => respostaJson(corpo, 400) })

      const erro = await atualizarIntegracaoIndicador(11, integracao({ url: 'ti.exemplo.com.br' })).catch((e: unknown) => e)

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject({ status: 400, mensagem: 'integracao invalida: URL ...' })
      expect(errosDaIntegracao(erro).map((e) => [e.campo, e.mensagem])).toEqual([
        ['url', 'a URL precisa comecar com http:// ou https://, sem espacos (ate 500 caracteres)'],
        ['parametros de entrada', 'divisao por zero'],
      ])
    })

    it('400 de indicador com meta manual (só a mensagem) rejeita com a mensagem da API', async () => {
      simularApi(fetchFalso, {
        [`PUT ${ROTA}/1/integracao`]: () => respostaErro(400, 'indicador nao busca a meta via API'),
      })

      await expect(atualizarIntegracaoIndicador(1, integracao())).rejects.toMatchObject({
        status: 400,
        mensagem: 'indicador nao busca a meta via API',
      })
    })

    it('403, 404 e 500 são propagados como ApiError', async () => {
      simularApi(fetchFalso, { [`PUT ${ROTA}/11/integracao`]: () => respostaErro(403, 'Acesso negado.') })
      await expect(atualizarIntegracaoIndicador(11, integracao())).rejects.toMatchObject({ status: 403, mensagem: 'Acesso negado.' })

      simularApi(fetchFalso, {})
      await expect(atualizarIntegracaoIndicador(11, integracao())).rejects.toMatchObject({ status: 404 })

      simularApi(fetchFalso, { [`PUT ${ROTA}/11/integracao`]: () => respostaErro(500) })
      await expect(atualizarIntegracaoIndicador(11, integracao())).rejects.toMatchObject({
        status: 500,
        mensagem: mensagemPadraoPorStatus(500),
      })
    })

    it('falha de rede rejeita com ApiError status 0', async () => {
      fetchFalso.mockRejectedValue(new TypeError('Failed to fetch'))

      await expect(atualizarIntegracaoIndicador(11, integracao())).rejects.toMatchObject({ status: 0, mensagem: MENSAGEM_SEM_CONEXAO })
    })
  })
})

describe('F6.11 — Meta via API, contrato final: serviço de indicadores', () => {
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

  function listarCom(corpo: unknown) {
    simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson(corpo) })
    return listarIndicadores()
  }

  const listar = (lista: unknown[], extras: Record<string, unknown> = {}) =>
    listarCom({ indicadores: lista, alertas: alertasApi(lista as IndicadorApiFalso[]), ...extras })

  describe('listarIndicadores — fonte, situação, tarefa e integração do dado externo', () => {
    it('converte os campos do contrato final', async () => {
      const { indicadores } = await listar([INDICADOR_META_DADO_EXTERNO_API, INDICADOR_META_AGUARDANDO_API])

      expect(indicadores[0]).toMatchObject({
        id: 12,
        fonteDaMeta: 'dado_externo',
        situacaoDaMetaViaApi: 'ok',
        tarefaBitrix: null,
        integracaoDoDadoExterno: { identificador: 'FATURAMENTO' },
      })
      expect(indicadores[1]).toMatchObject({
        id: 14,
        fonteDaMeta: 'integracao',
        situacaoDaMetaViaApi: 'aguardando_consulta',
        tarefaBitrix: { id: 4521, titulo: '[PED] Integração da meta: Novos clientes com meta da TI' },
        integracaoDoDadoExterno: null,
      })
    })

    it.each<[string, Partial<Record<string, unknown>>]>([
      ['"fonte da meta" desconhecida', { 'fonte da meta': 'erp' }],
      ['"fonte da meta" não textual', { 'fonte da meta': 1 }],
      ['"situacao da meta via api" desconhecida', { 'situacao da meta via api': 'pendente' }],
      ['"situacao da meta via api" não textual', { 'situacao da meta via api': true }],
      ['tarefa que não é objeto', { tarefa: 'tarefa 31' }],
      ['tarefa sem titulo', { tarefa: { status: 'aberta', 'id bitrix': 31 } }],
      ['tarefa com "id bitrix" inválido', { tarefa: { titulo: 'T', status: 'aberta', 'id bitrix': '31a' } }],
      ['"integracao do dado externo" que não é objeto', { 'integracao do dado externo': 'FATURAMENTO' }],
      ['"integracao do dado externo" com url não textual', { 'integracao do dado externo': { identificador: 'X', url: 5 } }],
    ])('%s rejeita a lista com ApiError(200, resposta inválida)', async (_nome, campos) => {
      const erro = await listar([{ ...INDICADOR_META_DADO_EXTERNO_API, ...campos }]).catch((e: unknown) => e)

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })

    it('tarefa null e "integracao do dado externo" null são aceitas', async () => {
      const { indicadores } = await listar([{ ...INDICADOR_META_DADO_EXTERNO_API, tarefa: null, 'integracao do dado externo': null }])

      expect(indicadores[0].tarefaBitrix).toBeNull()
      expect(indicadores[0].integracaoDoDadoExterno).toBeNull()
    })
  })

  describe('listarIndicadores — "meta via api" no topo da resposta', () => {
    it('{ "dado externo": true, integracao: false } → metaViaApi { dadoExterno: true, integracao: false }', async () => {
      const resultado = await listar([INDICADOR_COBERTURA_VISITAS_API], { 'meta via api': META_VIA_API_FASE_1 })

      expect(resultado.metaViaApi).toEqual({ dadoExterno: true, integracao: false })
    })

    it('sem o campo (API anterior): metaViaApi undefined', async () => {
      const resultado = await listar([INDICADOR_COBERTURA_VISITAS_API])

      expect(resultado.metaViaApi).toBeUndefined()
    })

    it('null: metaViaApi undefined', async () => {
      const resultado = await listar([INDICADOR_COBERTURA_VISITAS_API], { 'meta via api': null })

      expect(resultado.metaViaApi).toBeUndefined()
    })

    it('campo interno ausente vira null', async () => {
      const resultado = await listar([INDICADOR_COBERTURA_VISITAS_API], { 'meta via api': { 'dado externo': true } })

      expect(resultado.metaViaApi).toEqual({ dadoExterno: true, integracao: null })
    })

    it.each<[string, unknown]>([
      ['texto', 'sim'],
      ['lista', [true, false]],
      ['integracao não booleana', { 'dado externo': true, integracao: 'false' }],
      ['"dado externo" não booleano', { 'dado externo': 1, integracao: false }],
    ])('fora do formato (%s) rejeita a resposta', async (_nome, valor) => {
      const erro = await listar([INDICADOR_COBERTURA_VISITAS_API], { 'meta via api': valor }).catch((e: unknown) => e)

      expect(erro).toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })

    it('os alertas continuam lidos como antes ("integracao pendente" da fonte integracao)', async () => {
      const lista = [INDICADOR_META_API_PENDENTE_API, INDICADOR_META_DADO_EXTERNO_API]

      const { alertas } = await listarCom({ indicadores: lista, alertas: alertasComFonteDaMetaApi(lista), 'meta via api': META_VIA_API_FASE_1 })

      expect(alertas.integracaoPendente).toBe(1)
    })
  })

  describe('filtro "Integração pendente (TI)" (só Admin)', () => {
    it('SITUACOES_FILTRO_INDICADOR_ADMIN = as situações padrão + integracao_pendente, no fim', () => {
      expect(SITUACOES_FILTRO_INDICADOR_ADMIN).toEqual([...SITUACOES_FILTRO_INDICADOR, 'integracao_pendente'])
    })

    it('as situações padrão não incluem integracao_pendente', () => {
      expect(SITUACOES_FILTRO_INDICADOR).not.toContain('integracao_pendente')
    })

    it('ROTULOS_SITUACAO_FILTRO_INDICADOR_ADMIN: os rótulos padrão + "Integração pendente (TI)"', () => {
      expect(ROTULOS_SITUACAO_FILTRO_INDICADOR_ADMIN).toEqual({
        ...ROTULOS_SITUACAO_FILTRO_INDICADOR,
        integracao_pendente: 'Integração pendente (TI)',
      })
    })

    it('listarIndicadores({ situacao: "integracao_pendente" }) envia situacao=integracao_pendente', async () => {
      const chamadas = simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () => respostaJson({ indicadores: [INDICADOR_META_API_PENDENTE_API], alertas: alertasApi([]) }),
      })

      await listarIndicadores({ situacao: 'integracao_pendente' })

      expect(chamadas[0].url.searchParams.get('situacao')).toBe('integracao_pendente')
    })
  })

  describe('criarIndicador com a fonte da meta', () => {
    const NOVO = {
      nome: 'Faturamento com meta do ERP',
      descricao: null,
      origemDaMeta: 'terceiro' as const,
      sentido: 'maior_melhor' as const,
      metaEditavel: false,
      dadoExterno: 1,
    }

    it('fonte dado_externo: POST com "fonte da meta" dado_externo', async () => {
      const chamadas = simularApi(fetchFalso, {
        [`POST ${ROTA}`]: () => respostaJson(respostaIndicadorApi(INDICADOR_META_DADO_EXTERNO_API), 201),
      })

      const criado = await criarIndicador({ ...NOVO, fonteDaMeta: 'dado_externo' })

      expect(corpoDaChamada(chamadas[0])).toEqual({
        nome: 'Faturamento com meta do ERP',
        descricao: null,
        'origem da meta': 'terceiro',
        'fonte da meta': 'dado_externo',
        sentido: 'maior_melhor',
        'meta editavel': false,
        'dado externo': 1,
      })
      expect(criado).toMatchObject({ id: 12, fonteDaMeta: 'dado_externo', tarefaBitrix: null })
    })

    it('fonte integracao (Validador): a tarefa dentro do indicador vira tarefaBitrix', async () => {
      simularApi(fetchFalso, {
        [`POST ${ROTA}`]: () =>
          respostaJson(
            respostaIndicadorApi({ ...INDICADOR_META_API_PENDENTE_API, tarefa: tarefaMetaApi('[PED] Integração da meta: X', 4600) }),
            201,
          ),
      })

      const criado = await criarIndicador({ ...NOVO, fonteDaMeta: 'integracao' })

      expect(criado?.tarefaBitrix).toEqual({ id: 4600, status: 'aberta', titulo: '[PED] Integração da meta: X' })
    })

    it('fonte integracao: a tarefa na raiz da resposta ({ indicador, tarefa }) também vira tarefaBitrix', async () => {
      const semTarefa: IndicadorApiFalso = { ...INDICADOR_META_API_PENDENTE_API }
      delete semTarefa.tarefa
      simularApi(fetchFalso, {
        [`POST ${ROTA}`]: () => respostaJson({ indicador: semTarefa, tarefa: tarefaMetaApi('[PED] Integração da meta: Y', '4601') }, 201),
      })

      const criado = await criarIndicador({ ...NOVO, fonteDaMeta: 'integracao' })

      expect(criado?.tarefaBitrix).toEqual({ id: 4601, status: 'aberta', titulo: '[PED] Integração da meta: Y' })
    })

    it('tarefa fora do formato na resposta do POST: indicador devolvido com tarefaBitrix null, sem erro', async () => {
      const semTarefa: IndicadorApiFalso = { ...INDICADOR_META_API_PENDENTE_API }
      delete semTarefa.tarefa
      simularApi(fetchFalso, {
        [`POST ${ROTA}`]: () => respostaJson({ indicador: semTarefa, tarefa: { status: 'aberta' } }, 201),
      })

      const criado = await criarIndicador({ ...NOVO, fonteDaMeta: 'integracao' })

      expect(criado).toMatchObject({ id: 10, tarefaBitrix: null })
    })

    it('400 com a mensagem do back-end é propagado como ApiError', async () => {
      simularApi(fetchFalso, {
        [`POST ${ROTA}`]: () => respostaErro(400, 'o dado externo Cobertura de clientes nao fornece meta; informe a meta manualmente'),
      })

      await expect(criarIndicador({ ...NOVO, fonteDaMeta: 'dado_externo', dadoExterno: 2 })).rejects.toMatchObject({
        status: 400,
        mensagem: 'o dado externo Cobertura de clientes nao fornece meta; informe a meta manualmente',
      })
    })
  })

  describe('definirMeta com a fonte da meta', () => {
    it.each(['dado_externo', 'integracao'] as const)(
      'fonteDaMeta %s: PUT .../{id}/meta com { "origem da meta": "terceiro", "fonte da meta", sentido, "meta editavel": false }',
      async (fonte) => {
        const chamadas = simularApi(fetchFalso, {
          [`PUT ${ROTA}/${INDICADOR_DEVOLUCOES_API.id}/meta`]: () => new Response(null, { status: 204 }),
        })

        await definirMeta(INDICADOR_DEVOLUCOES_API.id, { origemDaMeta: 'terceiro', fonteDaMeta: fonte, sentido: 'maior_melhor', metaEditavel: false })

        expect(corpoDaChamada(chamadas[0])).toEqual({
          'origem da meta': 'terceiro',
          'fonte da meta': fonte,
          sentido: 'maior_melhor',
          'meta editavel': false,
        })
      },
    )

    it('meta manual: o corpo não leva "fonte da meta"', async () => {
      const chamadas = simularApi(fetchFalso, {
        [`PUT ${ROTA}/${INDICADOR_DEVOLUCOES_API.id}/meta`]: () => new Response(null, { status: 204 }),
      })

      await definirMeta(INDICADOR_DEVOLUCOES_API.id, { meta: 10, sentido: 'maior_melhor', metaEditavel: true, fonteDaMeta: 'dado_externo' })

      expect(corpoDaChamada(chamadas[0])).not.toHaveProperty('fonte da meta')
    })
  })
})

describe('F6.11 — Meta via API, executor: serviço de indicadores', () => {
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

  function listar(lista: IndicadorApiFalso[] | Record<string, unknown>[], extras: Record<string, unknown> = {}) {
    simularApi(fetchFalso, {
      [`GET ${ROTA}`]: () =>
        respostaJson({ indicadores: lista, alertas: alertasComFonteDaMetaApi(lista as IndicadorApiFalso[]), ...extras }),
    })
    return listarIndicadores()
  }

  describe('listarIndicadores — última consulta e erro', () => {
    it('converte "ultima consulta em" e "erro da ultima consulta" (consultado e com erro)', async () => {
      const { indicadores } = await listar([INDICADOR_META_CONSULTADO_API, INDICADOR_META_ERRO_CONSULTA_API])

      expect(indicadores[0]).toMatchObject({
        id: 16,
        situacaoDaMetaViaApi: 'ok',
        filiaisSemMeta: ['101', '102'],
        integracao: { ultimaConsultaEm: ULTIMA_CONSULTA_META_EM, erroUltimaConsulta: null },
      })
      expect(indicadores[1]).toMatchObject({
        id: 17,
        situacaoDaMetaViaApi: 'erro',
        integracao: { erroUltimaConsulta: ERRO_ULTIMA_CONSULTA_META },
      })
    })

    it.each<[string, Record<string, unknown>]>([
      ['"ultima consulta em" não textual', { 'ultima consulta em': 20261111 }],
      ['"erro da ultima consulta" não textual', { 'erro da ultima consulta': { mensagem: 'falhou' } }],
    ])('%s rejeita a lista com ApiError(200, resposta inválida)', async (_nome, campos) => {
      const erro = await listar([{ ...INDICADOR_META_ERRO_CONSULTA_API, ...campos }]).catch((e: unknown) => e)

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })
  })

  describe('listarIndicadores — "tipo de servico"', () => {
    it.each<[string, Record<string, unknown>]>([
      ['soap', { 'tipo de servico': 'soap' }],
      ['rest', { 'tipo de servico': 'rest' }],
      ['null', { 'tipo de servico': null }],
    ])('"tipo de servico" %s não rejeita a lista', async (_nome, campos) => {
      const { indicadores } = await listar([{ ...INDICADOR_META_CONSULTADO_API, ...campos }])

      expect(indicadores).toHaveLength(1)
      expect(indicadores[0].id).toBe(16)
    })

    it('"tipo de servico" ausente não rejeita a lista', async () => {
      const semTipo: IndicadorApiFalso = { ...INDICADOR_META_CONSULTADO_API }
      delete semTipo['tipo de servico']

      const { indicadores } = await listar([semTipo])

      expect(indicadores).toHaveLength(1)
    })
  })

  it('topo "meta via api" com o executor ligado: metaViaApi { dadoExterno: true, integracao: true }', async () => {
    const resultado = await listar([INDICADOR_META_CONSULTADO_API], { 'meta via api': { ...META_VIA_API_COMPLETA } })

    expect(resultado.metaViaApi).toEqual({ dadoExterno: true, integracao: true })
  })

  it('atualizarIntegracaoIndicador não envia "tipo de servico" (só os quatro campos da integração, sem mapeamento da saída)', async () => {
    const chamadas = simularApi(fetchFalso, {
      [`PUT ${ROTA}/16/integracao`]: () => respostaJson({ mensagem: 'integracao atualizada', 'variaveis usadas': [] }),
    })

    await atualizarIntegracaoIndicador(16, {
      identificador: 'META_TICKET',
      url: URL_META_VIA_API,
      parametrosSaida: JSON.stringify(SAIDA_META_VIA_API),
      parametrosEntrada: JSON.stringify(ENTRADA_META_VIA_API),
    })

    const corpo = corpoDaChamada(chamadas[0]) as Record<string, unknown>
    expect(corpo).not.toHaveProperty('tipo de servico')
    expect(Object.keys(corpo).sort()).toEqual([
      'identificador',
      'parametros de entrada',
      'parametros de saida',
      'url',
    ])
  })
})
const RESPOSTA_OK = { mensagem: 'integracao atualizada', 'variaveis usadas': ['competencia', 'empresas'] }


describe('F6.11 — Saída "chave: tipo": serviço de indicadores (sem mapeamento)', () => {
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

  describe('atualizarIntegracaoIndicador — corpo só com os quatro campos', () => {
    async function enviar(dados: IntegracaoDadoExterno) {
      const chamadas = simularApi(fetchFalso, { [`PUT ${ROTA}/11/integracao`]: () => respostaJson(RESPOSTA_OK) })
      await atualizarIntegracaoIndicador(11, dados)
      expect(chamadas).toHaveLength(1)
      return corpoDaChamada(chamadas[0]) as Record<string, unknown>
    }

    it('envia identificador, url e os dois JSONs, e nada mais', async () => {
      const corpo = await enviar(integracao())

      expect(corpo).toStrictEqual({
        identificador: 'META_MARGEM',
        url: URL_META_VIA_API,
        'parametros de saida': SAIDA,
        'parametros de entrada': ENTRADA,
      })
    })

    it('saída com o campo de competência: vai só o texto da saída, sem "campo da competencia"', async () => {
      const saida = JSON.stringify(SAIDA_META_COM_COMPETENCIA, null, 2)

      const corpo = await enviar(integracao({ parametrosSaida: saida }))

      expect(corpo).toStrictEqual({
        identificador: 'META_MARGEM',
        url: URL_META_VIA_API,
        'parametros de saida': saida,
        'parametros de entrada': ENTRADA,
      })
    })

    it('mapeamento informado por um chamador antigo não vai no corpo', async () => {
      const comMapeamento = {
        ...integracao(),
        mapeamento: { campoFilial: 'codfil', campoMeta: 'metVlr', campoValor: 'metVlr', campoCompetencia: 'data' },
      } as IntegracaoDadoExterno

      const corpo = await enviar(comMapeamento)

      for (const chave of ['campo da filial', 'campo da meta', 'campo do valor', 'campo da competencia', 'mapeamento']) {
        expect(corpo).not.toHaveProperty([chave])
      }
    })

    it('"parametros de saida" vai como o texto digitado (não como objeto)', async () => {
      const digitado = '{ "codfil": "string", "metVlr": "number" }'

      const corpo = await enviar(integracao({ parametrosSaida: digitado }))

      expect(corpo['parametros de saida']).toBe(digitado)
    })
  })

  describe('listarIndicadores — "parametros de saida" como veio e "mapeamento da saida" ignorado', () => {
    function listar(lista: IndicadorApiFalso[]) {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson({ indicadores: lista, alertas: alertasApi(lista) }) })
      return listarIndicadores()
    }

    it('formato novo e antigo na mesma lista: saída objeto ou lista, sem mapeamentoSaida', async () => {
      const { indicadores } = await listar([INDICADOR_META_API_CONFIGURADO_API, INDICADOR_META_SAIDA_ANTIGA_API, INDICADOR_META_COM_COMPETENCIA_API])

      expect(indicadores.map((i) => i.integracao?.parametrosSaida)).toEqual([
        SAIDA_META_VIA_API,
        SAIDA_META_VIA_API_ANTIGA,
        SAIDA_META_COM_COMPETENCIA,
      ])
      for (const indicador of indicadores) expect(indicador.integracao).not.toHaveProperty('mapeamentoSaida')
    })

    it.each<[string, unknown]>([
      ['null', null],
      ['texto', 'codfil'],
      ['lista', ['codfil', 'metVlr']],
      ['sem "campo da filial"', { 'campo da meta': 'metVlr' }],
      ['"campo da filial" não textual', { ...MAPEAMENTO_META_VIA_API, 'campo da filial': 10 }],
    ])('"mapeamento da saida" %s não rejeita a lista', async (_nome, mapeamento) => {
      const { indicadores } = await listar([
        { ...INDICADOR_META_API_CONFIGURADO_API, 'mapeamento da saida': mapeamento as IndicadorApiFalso['mapeamento da saida'] },
      ])

      expect(indicadores).toHaveLength(1)
      expect(indicadores[0].integracao?.parametrosSaida).toEqual(SAIDA_META_VIA_API)
      expect(indicadores[0].integracao).not.toHaveProperty('mapeamentoSaida')
    })
  })
})
