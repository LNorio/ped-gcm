import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { corpoDaChamada, respostaJson, simularApi } from '../test/apiFalsa'
import { INDICADOR_COBERTURA_VISITAS_API, INDICADOR_DEVOLUCOES_API, INDICADOR_MARGEM_API, INDICADOR_TICKET_MEDIO_API, type IndicadorApiFalso, respostaIndicadorApi, respostaIndicadoresApi, respostaIndicadoresComMetasApi } from '../test/indicadoresFalsos'
import type { NovoIndicador } from '../types/dominio'
import { ApiError, MENSAGEM_RESPOSTA_INVALIDA } from './api'
import { criarIndicador, definirMeta, errosPorFilial, listarIndicadores, ROTULOS_SITUACAO_FILTRO_INDICADOR, SITUACOES_FILTRO_INDICADOR } from './indicadoresService'
import { definirToken, limparToken } from './sessao'
import { paraIndicador } from './adaptadores'

/**
 * F6.10 — Meta por filial no serviço de indicadores (proposta de contrato; ver o topo da seção F6.10
 * em `src/test/indicadoresFalsos.ts`). A API atual não traz os campos novos: a resposta atual continua
 * válida (sem metas por filial e sem pendência).
 */
const ROTA = '/api/ped/indicadores-cadastro'

describe('F6.10 — Meta por filial: serviço de indicadores', () => {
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

  describe('listarIndicadores — metas por filial e alerta "meta pendente por filial"', () => {
    it('converte "metas por filial" e "filiais sem meta" de cada indicador', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () => respostaJson(respostaIndicadoresComMetasApi([INDICADOR_TICKET_MEDIO_API, INDICADOR_MARGEM_API])),
      })

      const { indicadores } = await listarIndicadores()

      expect(indicadores[0]).toMatchObject({
        id: 8,
        meta: null,
        metasPorFilial: [
          { filial: '100', nomeFilial: 'MATRIZ', meta: 1500.5 },
          { filial: '101', nomeFilial: 'CAMPO GRANDE', meta: null },
          { filial: '102', nomeFilial: 'DOURADOS', meta: null },
        ],
        filiaisSemMeta: ['101', '102'],
      })
      expect(indicadores[1]).toMatchObject({ id: 9, filiaisSemMeta: [] })
      expect(indicadores[1].metasPorFilial).toHaveLength(3)
    })

    it('alertas trazem metaPendentePorFilial a partir de "meta pendente por filial"', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () => respostaJson(respostaIndicadoresComMetasApi([INDICADOR_TICKET_MEDIO_API, INDICADOR_MARGEM_API, INDICADOR_DEVOLUCOES_API])),
      })

      const { alertas } = await listarIndicadores()

      expect(alertas).toEqual({ aguardandoMeta: 1, comComponenteDesativado: 0, metaPendentePorFilial: 1 })
    })

    it('resposta atual (sem os campos novos) continua válida: sem metas por filial, sem pendência e metaPendentePorFilial 0', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson(respostaIndicadoresApi([INDICADOR_COBERTURA_VISITAS_API])) })

      const { indicadores, alertas } = await listarIndicadores()

      expect(indicadores[0]).toMatchObject({ meta: 85, metasPorFilial: [], filiaisSemMeta: [] })
      expect(alertas).toEqual({ aguardandoMeta: 0, comComponenteDesativado: 0, metaPendentePorFilial: 0 })
    })

    it('campos novos nulos são aceitos (listas vazias)', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () =>
          respostaJson({
            indicadores: [{ ...INDICADOR_COBERTURA_VISITAS_API, 'metas por filial': null, 'filiais sem meta': null }],
            alertas: { 'aguardando meta': 0, 'com componente desativado': 0, 'meta pendente por filial': null },
          }),
      })

      const { indicadores, alertas } = await listarIndicadores()

      expect(indicadores[0]).toMatchObject({ metasPorFilial: [], filiaisSemMeta: [] })
      expect(alertas.metaPendentePorFilial).toBe(0)
    })

    it('código de filial numérico é aceito e vira texto', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () =>
          respostaJson({
            indicadores: [
              {
                ...INDICADOR_TICKET_MEDIO_API,
                'metas por filial': [
                  { filial: 100, 'nome filial': 'MATRIZ', meta: 1500.5 },
                  { filial: 101, meta: null },
                ],
                'filiais sem meta': [101],
              },
            ],
          }),
      })

      const { indicadores } = await listarIndicadores()

      expect(indicadores[0].metasPorFilial).toEqual([
        { filial: '100', nomeFilial: 'MATRIZ', meta: 1500.5 },
        { filial: '101', nomeFilial: null, meta: null },
      ])
      expect(indicadores[0].filiaisSemMeta).toEqual(['101'])
    })

    it.each([
      ['"metas por filial" que não é lista', { 'metas por filial': 'todas' }],
      ['item de "metas por filial" sem filial', { 'metas por filial': [{ meta: 10 }] }],
      ['item de "metas por filial" com meta em texto', { 'metas por filial': [{ filial: '100', meta: '1.500,50' }] }],
      ['item de "metas por filial" com nome filial numérico', { 'metas por filial': [{ filial: '100', 'nome filial': 100, meta: 10 }] }],
      ['"filiais sem meta" que não é lista', { 'filiais sem meta': '101' }],
      ['"filiais sem meta" com item que não é código', { 'filiais sem meta': [{ filial: '101' }] }],
    ])('%s rejeita a resposta inteira com ApiError(200, MENSAGEM_RESPOSTA_INVALIDA)', async (_caso, campos) => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () => respostaJson({ indicadores: [{ ...INDICADOR_TICKET_MEDIO_API, ...campos }] }),
      })

      const erro = await listarIndicadores().catch((falha: unknown) => falha)

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })

    it('"meta pendente por filial" não numérico rejeita a resposta', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () =>
          respostaJson({
            indicadores: [INDICADOR_TICKET_MEDIO_API],
            alertas: { 'aguardando meta': 0, 'com componente desativado': 0, 'meta pendente por filial': '1' },
          }),
      })

      await expect(listarIndicadores()).rejects.toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })
  })

  describe('criarIndicador — POST com "metas por filial"', () => {
    const BASE: Omit<NovoIndicador, 'meta' | 'metasPorFilial'> = {
      nome: 'Ticket médio por filial',
      descricao: null,
      sentido: 'maior_melhor',
      calculo: 'soma',
      metaEditavel: false,
      apontamentos: [6],
    }

    it('com metasPorFilial: envia "metas por filial" só com as filiais informadas e sem "meta"', async () => {
      const chamadas = simularApi(fetchFalso, {
        [`POST ${ROTA}`]: () => respostaJson(respostaIndicadorApi(INDICADOR_TICKET_MEDIO_API), 201),
      })

      const criado = await criarIndicador({
        ...BASE,
        metasPorFilial: [
          { filial: '100', meta: 1500.5 },
          { filial: '102', meta: 900 },
        ],
      })

      const corpo = corpoDaChamada(chamadas[0])
      expect(corpo).toEqual({
        nome: 'Ticket médio por filial',
        descricao: null,
        'origem da meta': 'manual',
        'metas por filial': [
          { filial: '100', meta: 1500.5 },
          { filial: '102', meta: 900 },
        ],
        sentido: 'maior_melhor',
        'meta editavel': false,
        calculo: 'soma',
        apontamentos: [6],
      })
      expect(corpo).not.toHaveProperty('meta')
      expect(criado).toMatchObject({ id: 8, filiaisSemMeta: ['101', '102'] })
    })

    it('com meta única: o corpo continua com "meta" e sem "metas por filial"', async () => {
      const chamadas = simularApi(fetchFalso, {
        [`POST ${ROTA}`]: () => respostaJson(respostaIndicadorApi(INDICADOR_COBERTURA_VISITAS_API), 201),
      })

      await criarIndicador({ ...BASE, meta: 1500.5 })

      const corpo = corpoDaChamada(chamadas[0])
      expect(corpo).toMatchObject({ meta: 1500.5 })
      expect(corpo).not.toHaveProperty('metas por filial')
    })
  })

  describe('definirMeta — PUT .../{id}/meta com "metas por filial"', () => {
    it('com metasPorFilial: envia { sentido, "meta editavel", "metas por filial" } sem "meta"', async () => {
      const chamadas = simularApi(fetchFalso, {
        [`PUT ${ROTA}/4/meta`]: () => respostaJson(respostaIndicadorApi(INDICADOR_DEVOLUCOES_API)),
      })

      await definirMeta(4, {
        sentido: 'maior_melhor',
        metaEditavel: true,
        metasPorFilial: [{ filial: '101', meta: 2500 }],
      })

      const corpo = corpoDaChamada(chamadas[0])
      expect(corpo).toEqual({ sentido: 'maior_melhor', 'meta editavel': true, 'metas por filial': [{ filial: '101', meta: 2500 }] })
      expect(corpo).not.toHaveProperty('meta')
    })

    it('com meta única: o corpo continua { meta, sentido, "meta editavel" } sem "metas por filial"', async () => {
      const chamadas = simularApi(fetchFalso, {
        [`PUT ${ROTA}/4/meta`]: () => respostaJson(respostaIndicadorApi(INDICADOR_DEVOLUCOES_API)),
      })

      await definirMeta(4, { meta: 2500, sentido: 'menor_melhor', metaEditavel: false })

      expect(corpoDaChamada(chamadas[0])).toEqual({ meta: 2500, sentido: 'menor_melhor', 'meta editavel': false })
    })
  })
})

/**
 * F6.10 — Erros 400 da meta por filial (API (26).md e FRONT-meta-por-filial.md, 2026-11-10).
 *
 * Formato do 400: `{ "mensagem": "<primeiro erro>", "erros": [{ "filial": "101" | null, "mensagem" }] }`,
 * com todos os erros de uma vez. `errosPorFilial(falha)` lê `ApiError.dados.erros` e devolve os itens
 * na ordem recebida, com `filial` em texto (código numérico vira texto) ou `null` (erro que não é de
 * uma filial). Itens sem `mensagem` em texto são ignorados; `filial` ausente ou fora do formato vira
 * `null`. Falha que não é `ApiError`, sem `dados` ou sem a lista `erros` devolve `[]`.
 */
describe('F6.10 — errosPorFilial (erros 400 da meta por filial)', () => {
  it('devolve cada erro com a filial e a mensagem, na ordem da API', () => {
    const falha = new ApiError(400, 'filial 99999 nao encontrada', {
      mensagem: 'filial 99999 nao encontrada',
      erros: [
        { filial: '99999', mensagem: 'filial 99999 nao encontrada' },
        { filial: '101', mensagem: 'a meta da filial 101 deve ser um numero maior que zero' },
      ],
    })

    expect(errosPorFilial(falha)).toEqual([
      { filial: '99999', mensagem: 'filial 99999 nao encontrada' },
      { filial: '101', mensagem: 'a meta da filial 101 deve ser um numero maior que zero' },
    ])
  })

  it('erro que não é de uma filial vem com filial null', () => {
    const mensagem = 'envie a meta (para todas as filiais) ou as metas por filial, nunca as duas juntas'
    const falha = new ApiError(400, mensagem, { mensagem, erros: [{ filial: null, mensagem }] })

    expect(errosPorFilial(falha)).toEqual([{ filial: null, mensagem }])
  })

  it('código de filial numérico vira texto', () => {
    const falha = new ApiError(400, 'x', { mensagem: 'x', erros: [{ filial: 102, mensagem: 'a filial 102 aparece mais de uma vez' }] })

    expect(errosPorFilial(falha)).toEqual([{ filial: '102', mensagem: 'a filial 102 aparece mais de uma vez' }])
  })

  it('filial ausente ou fora do formato vira null; itens sem mensagem em texto são ignorados', () => {
    const falha = new ApiError(400, 'x', {
      mensagem: 'x',
      erros: [
        { mensagem: 'sem filial' },
        { filial: { codigo: '100' }, mensagem: 'filial em objeto' },
        { filial: '100' },
        { filial: '101', mensagem: 42 },
        'texto solto',
        null,
        { filial: '102', mensagem: 'a meta da filial 102 ("1.500") e ambigua' },
      ],
    })

    expect(errosPorFilial(falha)).toEqual([
      { filial: null, mensagem: 'sem filial' },
      { filial: null, mensagem: 'filial em objeto' },
      { filial: '102', mensagem: 'a meta da filial 102 ("1.500") e ambigua' },
    ])
  })

  it.each([
    ['ApiError sem dados', new ApiError(400, 'Falha.')],
    ['ApiError sem a lista erros', new ApiError(400, 'Falha.', { mensagem: 'Falha.' })],
    ['erros que não é lista', new ApiError(400, 'Falha.', { mensagem: 'Falha.', erros: { filial: '101' } })],
    ['dados em texto', new ApiError(400, 'Falha.', 'texto')],
    ['erro que não é ApiError', new Error('rede')],
    ['valor qualquer', 'falhou'],
  ])('%s → []', (_caso, falha) => {
    expect(errosPorFilial(falha)).toEqual([])
  })
})

describe('F6.10 — Serviço de indicadores: contrato real da meta por filial', () => {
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

  describe('filtro "Meta pendente por filial"', () => {
    it('SITUACOES_FILTRO_INDICADOR inclui meta_filial_pendente entre meta e problemas', () => {
      expect(SITUACOES_FILTRO_INDICADOR).toEqual(['todas', 'ativos', 'inativos', 'meta', 'meta_filial_pendente', 'problemas'])
    })

    it('rótulo "Meta pendente por filial"', () => {
      expect(ROTULOS_SITUACAO_FILTRO_INDICADOR).toEqual({
        todas: 'Todas',
        ativos: 'Ativos',
        inativos: 'Inativos',
        meta: 'Aguardando meta',
        meta_filial_pendente: 'Meta pendente por filial',
        problemas: 'Com problemas',
      })
    })

    it('listarIndicadores({ situacao: "meta_filial_pendente" }) envia ?situacao=meta_filial_pendente', async () => {
      const chamadas = simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson(respostaIndicadoresComMetasApi([INDICADOR_TICKET_MEDIO_API])) })

      await listarIndicadores({ situacao: 'meta_filial_pendente' })

      expect(chamadas[0].url.searchParams.get('situacao')).toBe('meta_filial_pendente')
    })
  })

  describe('campo "meta por filial" da listagem', () => {
    function comCampo(indicador: IndicadorApiFalso, valor: unknown): IndicadorApiFalso {
      return { ...indicador, 'meta por filial': valor } as IndicadorApiFalso
    }

    it('"meta por filial": true vira metaPorFilial true', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson(respostaIndicadoresComMetasApi([comCampo(INDICADOR_TICKET_MEDIO_API, true)])) })

      const { indicadores } = await listarIndicadores()

      expect(indicadores[0]).toMatchObject({ id: 8, metaPorFilial: true, meta: null })
    })

    it('"meta por filial": false com meta única vira metaPorFilial false', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () =>
          respostaJson(respostaIndicadoresComMetasApi([{ ...comCampo(INDICADOR_COBERTURA_VISITAS_API, false), 'metas por filial': null } as unknown as IndicadorApiFalso])),
      })

      const { indicadores } = await listarIndicadores()

      expect(indicadores[0]).toMatchObject({ id: 1, metaPorFilial: false, meta: 85, metasPorFilial: [], filiaisSemMeta: [] })
    })

    it('o valor informado pela API prevalece sobre a lista (true mesmo com "metas por filial" vazia)', () => {
      const indicador = paraIndicador({ ...comCampo(INDICADOR_TICKET_MEDIO_API, true), meta: null, 'metas por filial': [], 'filiais sem meta': [] })

      expect(indicador.metaPorFilial).toBe(true)
    })

    it('ausente: derivado de "metas por filial" não vazia', () => {
      expect(paraIndicador(INDICADOR_TICKET_MEDIO_API).metaPorFilial).toBe(true)
      expect(paraIndicador(INDICADOR_MARGEM_API).metaPorFilial).toBe(true)
      expect(paraIndicador(INDICADOR_COBERTURA_VISITAS_API).metaPorFilial).toBe(false)
    })

    it('null é aceito e também é derivado da lista', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () =>
          respostaJson(respostaIndicadoresComMetasApi([comCampo(INDICADOR_TICKET_MEDIO_API, null), comCampo(INDICADOR_COBERTURA_VISITAS_API, null)])),
      })

      const { indicadores } = await listarIndicadores()

      expect(indicadores.map((i) => i.metaPorFilial)).toEqual([true, false])
    })

    it.each([['texto', 'sim'], ['número', 1]])('"meta por filial" em %s rejeita a resposta (ApiError 200, resposta inválida)', async (_caso, valor) => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson(respostaIndicadoresComMetasApi([comCampo(INDICADOR_TICKET_MEDIO_API, valor)])) })

      const falha = await listarIndicadores().catch((erro: unknown) => erro)

      expect(falha).toBeInstanceOf(ApiError)
      expect(falha).toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })
  })

  it('"metas por filial": null (meta única) e "filiais sem meta": [] viram listas vazias', async () => {
    const metaUnica = { ...INDICADOR_COBERTURA_VISITAS_API, 'metas por filial': null, 'filiais sem meta': [], 'meta por filial': false }
    simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson(respostaIndicadoresComMetasApi([metaUnica as unknown as IndicadorApiFalso])) })

    const { indicadores } = await listarIndicadores()

    expect(indicadores[0]).toMatchObject({ meta: 85, metasPorFilial: [], filiaisSemMeta: [], metaPorFilial: false })
  })
})
