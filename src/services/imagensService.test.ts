import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cabecalhoDaChamada, respostaErro, respostaJson, simularApi } from '../test/apiFalsa'
import { imagemDaListaAntigaApi, imagemDaListaComUnidadeApi } from '../test/consultaImagensFalsos'
import {
  IMAGEM_COMERCIAL_100_API,
  IMAGEM_COMERCIAL_101_SEM_FAIXA_API,
  IMAGEM_GERENTES_ANA_API,
  MOTIVO_SEM_FAIXA,
  copiarImagem,
  imagemDaListaApi,
  imagensApi,
} from '../test/fechamentosFalsos'
import type { ImagemCongelada, ImagemDaConsulta, PontuacaoDaImagem } from '../types/dominio'
import { MENSAGEM_RESPOSTA_INVALIDA, MENSAGEM_SEM_CONEXAO } from './api'
import { listarImagens, obterImagem } from './imagensService'
import { definirToken, limparToken } from './sessao'

const ROTA = '/api/ped/imagens'

const ITEM_ANA: ImagemDaConsulta = {
  id: 3,
  codigo: 'IMG-000003',
  lote: 'ENC-000002',
  tipo: 'colaborador',
  idColaborador: 11,
  idDashboard: null,
  dashboard: 'PED Gerentes',
  periodo: '10/2026',
  filial: '100',
  nomeFilial: null,
  colaborador: 'Ana Souza',
  cargo: null,
  geradoEm: '2026-11-01 09:00:00-04:00',
  usuario: 'admin',
  pedPercentual: 20,
  pontuacao: 150,
}

const ITEM_ANA_API = imagemDaListaApi(IMAGEM_GERENTES_ANA_API)

/** Lista com um único item (para testar a conversão de uma linha). */
function listaCom(item: Record<string, unknown>): unknown[] {
  return [item]
}

/**
 * F10.1 — Serviço das imagens congeladas (`src/services/imagensService.ts`), contrato de
 * `docs/backend/API (28).md` ("fase 7") e `docs/backend/FRONT-PED-mudancas (1).md`, item 8:
 * - `listarImagens(filtros?)` → `GET /api/ped/imagens?filial=&periodo=&dashboard=&tipo=&id_colaborador=&busca=`
 *   (lista pura ou `{ imagens }`) → `ImagemDaConsulta[]` (RF-84);
 * - `obterImagem(id)` → `GET /api/ped/imagens/{id}` (na raiz ou em `{ imagem }`) → `ImagemCongelada`
 *   (RF-83; conteúdo detalhado mais abaixo, neste arquivo).
 * Não existe rota para alterar ou excluir imagem (RN-18): o serviço só lê.
 */
describe('F10.1 — Serviço das imagens congeladas: consulta retroativa e detalhe (RF-83, RF-84, RN-18)', () => {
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

  describe('listarImagens(filtros?) — GET /api/ped/imagens (RF-84)', () => {
    it('sem filtros faz GET sem query, com o token, e devolve as linhas convertidas na ordem da API', async () => {
      const chamadas = simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson(imagensApi()) })

      const imagens = await listarImagens()

      expect(chamadas).toHaveLength(1)
      expect(chamadas[0].metodo).toBe('GET')
      expect(chamadas[0].caminho).toBe(ROTA)
      expect([...chamadas[0].url.searchParams.keys()]).toEqual([])
      expect(cabecalhoDaChamada(chamadas[0], 'Authorization')).toBe('Bearer token-123')
      expect(imagens.map((i) => i.codigo)).toEqual(['IMG-000004', 'IMG-000003', 'IMG-000002', 'IMG-000001'])
      expect(imagens[1]).toEqual(ITEM_ANA)
    })

    it('imagem de filial: tipo "filial", sem colaborador, e pontuação null quando não foi calculada', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson([imagemDaListaApi(IMAGEM_COMERCIAL_101_SEM_FAIXA_API)]) })

      await expect(listarImagens()).resolves.toEqual<ImagemDaConsulta[]>([
        {
          id: 2,
          codigo: 'IMG-000002',
          lote: 'ENC-000001',
          tipo: 'filial',
          idColaborador: null,
          idDashboard: null,
          dashboard: 'PED Comercial',
          periodo: '3º tri/2026',
          filial: '101',
          nomeFilial: null,
          colaborador: null,
          cargo: null,
          geradoEm: '2026-09-30 18:00:00-04:00',
          usuario: 'Ana Costa',
          pedPercentual: 0,
          pontuacao: null,
        },
      ])
    })

    it('aceita a lista envolvida em { imagens }', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson({ imagens: [ITEM_ANA_API] }) })

      await expect(listarImagens()).resolves.toEqual([ITEM_ANA])
    })

    it('envia filial, periodo, dashboard, tipo, id_colaborador e busca na query', async () => {
      const chamadas = simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson([]) })

      await listarImagens({ filial: '101', periodo: '4º tri/2026', dashboard: 2, tipo: 'colaborador', idColaborador: 11, busca: 'ana' })

      const parametros = chamadas[0].url.searchParams
      expect([...parametros.keys()].sort()).toEqual(['busca', 'dashboard', 'filial', 'id_colaborador', 'periodo', 'tipo'])
      expect(parametros.get('filial')).toBe('101')
      expect(parametros.get('periodo')).toBe('4º tri/2026')
      expect(parametros.get('dashboard')).toBe('2')
      expect(parametros.get('tipo')).toBe('colaborador')
      expect(parametros.get('id_colaborador')).toBe('11')
      expect(parametros.get('busca')).toBe('ana')
    })

    it('filial "todas" ou vazia, tipo "todas" e período/busca vazios ou só com espaços não entram na query', async () => {
      const chamadas = simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson([]) })

      await listarImagens({ filial: 'todas', tipo: 'todas', periodo: '', busca: '' })
      await listarImagens({ filial: '  ', periodo: '   ', busca: '   ' })

      for (const chamada of chamadas) expect([...chamada.url.searchParams.keys()]).toEqual([])
    })

    it('lista vazia resolve []', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson([]) })

      await expect(listarImagens()).resolves.toEqual([])
    })

    it('dashboard como { id, nome } ou com "id dashboard"; período como { codigo }; filial numérica ou { filial, "nome filial" }', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () =>
          respostaJson([
            { ...ITEM_ANA_API, dashboard: { id: 2, nome: 'PED Gerentes' }, periodo: { codigo: '10/2026' }, filial: 100 },
            { ...ITEM_ANA_API, 'id dashboard': 2, filial: { filial: '100', 'nome filial': 'MATRIZ' } },
          ]),
      })

      const [primeira, segunda] = await listarImagens()

      expect(primeira).toMatchObject({ idDashboard: 2, dashboard: 'PED Gerentes', periodo: '10/2026', filial: '100', nomeFilial: null })
      expect(segunda).toMatchObject({ idDashboard: 2, dashboard: 'PED Gerentes', filial: '100', nomeFilial: 'MATRIZ' })
    })

    it('dashboard excluído: sem "dashboard", o nome vem de "dashboard_nome" (RN-18); sem nenhum dos dois, null', async () => {
      const { dashboard: _dashboard, ...semDashboard } = ITEM_ANA_API
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () => respostaJson([{ ...semDashboard, dashboard_nome: 'PED Antigo' }, semDashboard]),
      })

      const imagens = await listarImagens()

      expect(imagens.map((i) => i.dashboard)).toEqual(['PED Antigo', null])
    })

    it('colaborador como { "id colaborador", nome, cargo } e "nome filial"/cargo na linha também são lidos (RF-84)', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () =>
          respostaJson([
            { ...ITEM_ANA_API, 'id colaborador': undefined, colaborador: { 'id colaborador': 11, nome: 'Ana Souza', cargo: 'Gerente de Loja' } },
            { ...ITEM_ANA_API, 'nome filial': 'MATRIZ', cargo: 'Gerente de Loja' },
          ]),
      })

      const [primeira, segunda] = await listarImagens()

      expect(primeira).toMatchObject({ idColaborador: 11, colaborador: 'Ana Souza', cargo: 'Gerente de Loja' })
      expect(segunda).toMatchObject({ nomeFilial: 'MATRIZ', colaborador: 'Ana Souza', cargo: 'Gerente de Loja' })
    })

    it('filial em { codigo, nome } e colaborador em { id, nome, cargo } (formato real da prévia) também são lidos', async () => {
      const { 'id colaborador': _id, ...semId } = ITEM_ANA_API
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () =>
          respostaJson([
            {
              ...semId,
              filial: { codigo: '403', nome: 'Filial 403' },
              colaborador: { id: 242, nome: 'Alexandre dos Santos Sousa', cargo: 'Gerente' },
            },
            { ...semId, tipo: undefined, filial: { codigo: 101, nome: 'Filial 101' }, colaborador: { id: '250', nome: 'Andre' } },
          ]),
      })

      const [primeira, segunda] = await listarImagens()

      expect(primeira).toMatchObject({
        tipo: 'colaborador',
        idColaborador: 242,
        filial: '403',
        nomeFilial: 'Filial 403',
        colaborador: 'Alexandre dos Santos Sousa',
        cargo: 'Gerente',
      })
      expect(segunda).toMatchObject({ tipo: 'colaborador', idColaborador: 250, filial: '101', nomeFilial: 'Filial 101', colaborador: 'Andre' })
    })

    it('"ped percentual" e pontuação em texto decimal ("99.99") viram número; pontuação { valor } ou { calculada: false } também', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () =>
          respostaJson([
            { ...ITEM_ANA_API, 'ped percentual': '99.99', pontuacao: '8839.12' },
            { ...ITEM_ANA_API, pontuacao: { calculada: true, valor: 150 } },
            { ...ITEM_ANA_API, pontuacao: { calculada: false, motivo: 'unidade sem tabela de faixas' } },
          ]),
      })

      const imagens = await listarImagens()

      expect(imagens.map((i) => [i.pedPercentual, i.pontuacao])).toEqual([
        [99.99, 8839.12],
        [20, 150],
        [20, null],
      ])
    })

    it('sem "tipo": "colaborador" quando há "id colaborador", senão "filial"; opcionais ausentes viram null', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () => respostaJson([{ id: 3, codigo: 'IMG-000003', 'id colaborador': 11 }, { id: 2, codigo: 'IMG-000002' }]),
      })

      await expect(listarImagens()).resolves.toEqual<ImagemDaConsulta[]>([
        {
          id: 3,
          codigo: 'IMG-000003',
          lote: null,
          tipo: 'colaborador',
          idColaborador: 11,
          idDashboard: null,
          dashboard: null,
          periodo: null,
          filial: null,
          nomeFilial: null,
          colaborador: null,
          cargo: null,
          geradoEm: null,
          usuario: null,
          pedPercentual: null,
          pontuacao: null,
        },
        expect.objectContaining({ id: 2, tipo: 'filial', idColaborador: null }) as ImagemDaConsulta,
      ])
    })

    it.each([
      ['um objeto sem a lista', { total: 1 }],
      ['um texto', 'nada'],
      ['uma linha sem id', listaCom({ ...ITEM_ANA_API, id: undefined })],
      ['uma linha sem código', listaCom({ ...ITEM_ANA_API, codigo: undefined })],
      ['tipo desconhecido', listaCom({ ...ITEM_ANA_API, tipo: 'zona' })],
      ['"id colaborador" em texto', listaCom({ ...ITEM_ANA_API, 'id colaborador': 'onze' })],
      ['"ped percentual" em formato pt-BR', listaCom({ ...ITEM_ANA_API, 'ped percentual': '99,99' })],
      ['pontuação booleana', listaCom({ ...ITEM_ANA_API, pontuacao: true })],
    ])('resposta 2xx com %s vira ApiError "resposta inválida" (um item inválido rejeita a lista)', async (_caso, corpo) => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson(corpo) })

      await expect(listarImagens()).rejects.toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })

    it('403 chega como ApiError com a mensagem da API; falha de rede vira ApiError de conexão', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaErro(403, 'voce nao tem acesso a esta filial') })
      await expect(listarImagens({ filial: '102' })).rejects.toMatchObject({ status: 403, mensagem: 'voce nao tem acesso a esta filial' })

      fetchFalso.mockRejectedValue(new TypeError('Failed to fetch'))
      await expect(listarImagens()).rejects.toMatchObject({ status: 0, mensagem: MENSAGEM_SEM_CONEXAO })
    })
  })

  describe('obterImagem(id) — GET /api/ped/imagens/{id} (RF-83)', () => {
    it('faz GET da imagem, com o token, e devolve a imagem gravada (código, lote, data e usuário)', async () => {
      const chamadas = simularApi(fetchFalso, { [`GET ${ROTA}/3`]: () => respostaJson(IMAGEM_GERENTES_ANA_API) })

      const imagem = await obterImagem(3)

      expect(chamadas).toHaveLength(1)
      expect(chamadas[0].metodo).toBe('GET')
      expect(chamadas[0].caminho).toBe(`${ROTA}/3`)
      expect(cabecalhoDaChamada(chamadas[0], 'Authorization')).toBe('Bearer token-123')
      expect(imagem).toMatchObject({
        id: 3,
        codigo: 'IMG-000003',
        lote: 'ENC-000002',
        chave: null,
        tipo: 'colaborador',
        idColaborador: 11,
        geradoEm: '2026-11-01 09:00:00-04:00',
        usuario: 'admin',
      })
    })

    it('aceita a imagem envolvida em { imagem }', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}/3`]: () => respostaJson(IMAGEM_GERENTES_ANA_API),
        [`GET ${ROTA}/30`]: () => respostaJson({ imagem: IMAGEM_GERENTES_ANA_API }),
      })

      await expect(obterImagem(30)).resolves.toEqual(await obterImagem(3))
    })

    it.each([
      ['uma lista', [IMAGEM_GERENTES_ANA_API]],
      ['um texto', 'nada'],
      ['{ imagem } que não é objeto', { imagem: 'IMG-000003' }],
    ])('resposta 2xx com %s vira ApiError "resposta inválida"', async (_caso, corpo) => {
      simularApi(fetchFalso, { [`GET ${ROTA}/3`]: () => respostaJson(corpo) })

      await expect(obterImagem(3)).rejects.toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })

    it('404 e 403 chegam como ApiError com a mensagem da API; falha de rede vira ApiError de conexão', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}/99`]: () => respostaErro(404, 'recurso nao encontrado'),
        [`GET ${ROTA}/4`]: () => respostaErro(403, 'voce nao tem acesso a esta filial'),
      })
      await expect(obterImagem(99)).rejects.toMatchObject({ status: 404, mensagem: 'recurso nao encontrado' })
      await expect(obterImagem(4)).rejects.toMatchObject({ status: 403, mensagem: 'voce nao tem acesso a esta filial' })

      fetchFalso.mockRejectedValue(new TypeError('Failed to fetch'))
      await expect(obterImagem(3)).rejects.toMatchObject({ status: 0, mensagem: MENSAGEM_SEM_CONEXAO })
    })
  })
})

const ROTA_DETALHE = '/api/ped/imagens/3'

/** IMG-000003 (colaborador Ana Souza, PED Gerentes, 10/2026) no formato do domínio. */
const IMAGEM_ANA: ImagemCongelada = {
  id: 3,
  codigo: 'IMG-000003',
  lote: 'ENC-000002',
  chave: null,
  tipo: 'colaborador',
  idColaborador: 11,
  dashboard: {
    id: 2,
    nome: 'PED Gerentes',
    periodicidade: 'mensal',
    pontuacaoMaxima: 50,
    tipoVinculo: 'cargos',
    formulaDePontuacao: null,
  },
  periodo: { codigo: '10/2026', inicio: '2026-10-01', fim: '2026-10-31' },
  unidade: { filial: '100', nomeFilial: 'MATRIZ', colaborador: 'Ana Souza', cargo: 'Gerente de Loja' },
  resultadoOperacional: { indicador: 'Faturamento', valor: 150000, observacao: null },
  pedPercentual: 20,
  pontosBaseTotal: 50,
  indicadores: [
    {
      indicador: 'Custo de frete por entrega',
      meta: 12,
      realizado: 10,
      coletaDisponivel: true,
      atingimento: 120,
      pontosBase: 20,
      pontosRealizados: 20,
      observacao: 'Menor é melhor',
    },
    {
      indicador: 'Vendas por colaborador',
      meta: 50000,
      realizado: null,
      coletaDisponivel: false,
      atingimento: null,
      pontosBase: 30,
      pontosRealizados: null,
      observacao: 'Sem coleta ainda',
    },
  ],
  pontuacao: {
    calculada: true,
    motivo: null,
    faixaAtual: { de: 0, ate: 3000, aliquota: 0.5 },
    faixaAnterior: null,
    aliquotaAnterior: 0,
    aliquotaAtual: 0.5,
    pisoDaFaixa: 0,
    opcaoA: 0,
    opcaoB: 750,
    opcaoSelecionada: 'B',
    baseDeCalculo: 750,
    valor: 150,
  },
  faixas: { nome: null, versao: 1, linhas: [{ de: 0, ate: 3000, aliquota: 0.5 }] },
  pendencias: [],
  avisos: ['Vendas por colaborador: sem coleta ainda'],
  geradoEm: '2026-11-01 09:00:00-04:00',
  usuario: 'admin',
}

const PONTUACAO_NAO_CALCULADA: PontuacaoDaImagem = {
  calculada: false,
  motivo: null,
  faixaAtual: null,
  faixaAnterior: null,
  aliquotaAnterior: null,
  aliquotaAtual: null,
  pisoDaFaixa: null,
  opcaoA: null,
  opcaoB: null,
  opcaoSelecionada: null,
  baseDeCalculo: null,
  valor: null,
}

type ImagemApiEditavel = Record<string, unknown> & {
  dashboard: Record<string, unknown>
  unidade: Record<string, unknown>
  indicadores: Array<Record<string, unknown>>
  pontuacao: Record<string, unknown>
  faixas: (Record<string, unknown> & { linhas: Array<Record<string, unknown>> }) | null
}

/** Cópia editável da imagem da Ana (formato da API). */
function ana(): ImagemApiEditavel {
  return copiarImagem(IMAGEM_GERENTES_ANA_API) as unknown as ImagemApiEditavel
}

/**
 * F10.1 — Conteúdo da imagem congelada (RF-83, RN-01 a RN-10, A-07), lido por `obterImagem` e pelo
 * mesmo conversor usado nas imagens da prévia (`obterPreviaFechamento`). Contrato de
 * `docs/backend/API (28).md` ("Conteúdo da imagem"): `dashboard`, `periodo`, `unidade`,
 * "resultado operacional", "ped percentual", "pontos base total", `indicadores`, `pontuacao` (os
 * passos ou `calculada: false` com o `motivo`), `faixas` (`versao` e `linhas`), `pendencias`, `avisos`,
 * `codigo`, `lote`, "gerado em" e `usuario`, mais `tipo` e "id colaborador".
 *
 * Regras de leitura: números aceitam número ou texto decimal canônico ("451590.62"); texto em pt-BR
 * ("451.590,62") ou outro tipo é resposta inválida. `meta: null` é "sem meta" (nunca 0 — F6.10* e F6.11);
 * realizado `null` é lançamento pendente (RN-09) ou dado externo sem coleta (`"coleta disponivel":
 * false` — F10.8), sem erro. Campos informativos ausentes viram `null` ou `[]`.
 */
describe('F10.1 — Conteúdo da imagem congelada (RF-83)', () => {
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

  function responder(corpo: unknown) {
    simularApi(fetchFalso, { [`GET ${ROTA_DETALHE}`]: () => respostaJson(corpo) })
  }

  it('imagem de colaborador: dashboard, período, unidade com colaborador e cargo, indicadores, pontuação (opção B), faixas, avisos, data e usuário', async () => {
    responder(IMAGEM_GERENTES_ANA_API)

    await expect(obterImagem(3)).resolves.toEqual(IMAGEM_ANA)
  })

  it('imagem de filial com o exemplo do negócio (P-10): A = 8.840,00, B = 8.806,02, opção A, base 8.840,00 e pontuação 8.839,12', async () => {
    responder(IMAGEM_COMERCIAL_100_API)

    const imagem = await obterImagem(3)

    expect(imagem).toMatchObject({
      tipo: 'filial',
      idColaborador: null,
      unidade: { filial: '100', nomeFilial: 'MATRIZ', colaborador: null, cargo: null },
      resultadoOperacional: { indicador: 'Faturamento', valor: 451590.62 },
      pedPercentual: 99.99,
      pontosBaseTotal: 100,
      faixas: { nome: 'Resultado operacional', versao: 2 },
    })
    expect(imagem.pontuacao).toEqual<PontuacaoDaImagem>({
      calculada: true,
      motivo: null,
      faixaAtual: { de: 400000, ate: 600000, aliquota: 1.95 },
      faixaAnterior: { de: 0, ate: 399999.99, aliquota: 2.21 },
      aliquotaAnterior: 2.21,
      aliquotaAtual: 1.95,
      pisoDaFaixa: 400000,
      opcaoA: 8840,
      opcaoB: 8806.02,
      opcaoSelecionada: 'A',
      baseDeCalculo: 8840,
      valor: 8839.12,
    })
    expect(imagem.faixas?.linhas).toHaveLength(3)
  })

  it('unidade sem tabela de faixas: calculada false com o motivo e faixas null; sem meta (null, não 0) e lançamento pendente sem valor', async () => {
    responder(IMAGEM_COMERCIAL_101_SEM_FAIXA_API)

    const imagem = await obterImagem(3)

    expect(imagem.pontuacao).toEqual<PontuacaoDaImagem>({ ...PONTUACAO_NAO_CALCULADA, motivo: MOTIVO_SEM_FAIXA })
    expect(imagem.faixas).toBeNull()
    expect(imagem.indicadores[0]).toMatchObject({ indicador: 'Faturamento', meta: null, realizado: 320000, atingimento: null, pontosRealizados: null })
    expect(imagem.indicadores[1]).toMatchObject({ indicador: 'Cobertura de clientes', meta: 80, realizado: null, coletaDisponivel: true })
    expect(imagem.pendencias).toEqual(['Visitas a clientes (3º tri/2026): sem lançamento'])
    expect(imagem.avisos).toEqual(['Filial 101 sem tabela de faixas: sem pontuação'])
  })

  it('números em texto decimal canônico viram número (indicadores, pontuação, faixas, PED e resultado operacional)', async () => {
    const api = ana()
    api['ped percentual'] = '20.00'
    api['pontos base total'] = '50'
    ;(api['resultado operacional'] as Record<string, unknown>).valor = '150000.00'
    api.indicadores[0].meta = '12.00'
    api.indicadores[0].realizado = '10'
    api.indicadores[0].atingimento = '120.00'
    api.pontuacao['opcao b'] = '750.00'
    api.pontuacao.valor = '150.00'
    api.faixas!.linhas[0].ate = '3000.00'
    responder(api)

    await expect(obterImagem(3)).resolves.toEqual(IMAGEM_ANA)
  })

  it.each([
    ['"pontuacao base maxima", "vinculo" e "formula"', { 'pontuacao base maxima': 50, vinculo: 'cargos', formula: 'Base × PED ÷ 100' }],
    [
      '"pontuacao base maxima", "tipo de vinculo" e "formula de pontuacao"',
      { 'pontuacao base maxima': 50, 'tipo de vinculo': 'cargos', 'formula de pontuacao': 'Base × PED ÷ 100' },
    ],
  ])('dashboard da imagem com as chaves %s', async (_caso, chaves) => {
    const api = ana()
    const { 'pontuacao maxima': _maxima, 'tipo de vinculo': _vinculo, 'formula de pontuacao': _formula, ...resto } = api.dashboard
    api.dashboard = { ...resto, ...chaves }
    responder(api)

    await expect(obterImagem(3)).resolves.toMatchObject({
      dashboard: { ...IMAGEM_ANA.dashboard, formulaDePontuacao: 'Base × PED ÷ 100' },
    })
  })

  it('dashboard em texto vira só o nome; dashboard excluído (sem "dashboard") usa "dashboard_nome"; sem nenhum, null (RN-18)', async () => {
    const emTexto = { ...ana(), dashboard: 'PED Gerentes' }
    const { dashboard: _dashboard, ...semDashboard } = ana()
    simularApi(fetchFalso, {
      [`GET ${ROTA_DETALHE}`]: () => respostaJson(emTexto),
      'GET /api/ped/imagens/4': () => respostaJson({ ...semDashboard, dashboard_nome: 'PED Antigo' }),
      'GET /api/ped/imagens/5': () => respostaJson(semDashboard),
    })

    await expect(obterImagem(3)).resolves.toMatchObject({
      dashboard: { id: null, nome: 'PED Gerentes', periodicidade: null, pontuacaoMaxima: null, tipoVinculo: null, formulaDePontuacao: null },
    })
    await expect(obterImagem(4)).resolves.toMatchObject({ dashboard: { id: null, nome: 'PED Antigo' } })
    await expect(obterImagem(5)).resolves.toMatchObject({ dashboard: null })
  })

  it('período em texto vira { codigo, inicio: null, fim: null }; ausente, null', async () => {
    const { periodo: _periodo, ...semPeriodo } = ana()
    simularApi(fetchFalso, {
      [`GET ${ROTA_DETALHE}`]: () => respostaJson({ ...ana(), periodo: '10/2026' }),
      'GET /api/ped/imagens/4': () => respostaJson(semPeriodo),
    })

    await expect(obterImagem(3)).resolves.toMatchObject({ periodo: { codigo: '10/2026', inicio: null, fim: null } })
    await expect(obterImagem(4)).resolves.toMatchObject({ periodo: null })
  })

  it('unidade com filial e colaborador em texto (filial numérica vira texto); cargo na unidade', async () => {
    const api = ana()
    api.unidade = { tipo: 'colaborador', filial: 100, colaborador: 'Ana Souza', cargo: 'Gerente de Loja' }
    responder(api)

    await expect(obterImagem(3)).resolves.toMatchObject({
      unidade: { filial: '100', nomeFilial: null, colaborador: 'Ana Souza', cargo: 'Gerente de Loja' },
    })
  })

  it('sem "unidade": usa filial, "nome filial", colaborador e cargo da raiz (formato do item 8 do FRONT-PED-mudancas)', async () => {
    const { unidade: _unidade, ...api } = ana()
    responder({ ...api, filial: '101', 'nome filial': 'CAMPO GRANDE', colaborador: 'Fulano', cargo: 'Vendedor' })

    await expect(obterImagem(3)).resolves.toMatchObject({
      unidade: { filial: '101', nomeFilial: 'CAMPO GRANDE', colaborador: 'Fulano', cargo: 'Vendedor' },
    })
  })

  it('tipo: da raiz; senão de unidade.tipo; senão "colaborador" com "id colaborador" e "filial" sem. "id colaborador" também vem de unidade.colaborador', async () => {
    const { tipo: _tipo, 'id colaborador': _id, ...semTipoNemId } = ana()
    const { tipo: _tipoFilial, ...filialSemTipo } = copiarImagem(IMAGEM_COMERCIAL_100_API) as unknown as Record<string, unknown>
    const unidadeSemTipo = { ...(semTipoNemId.unidade as Record<string, unknown>), tipo: undefined }
    simularApi(fetchFalso, {
      [`GET ${ROTA_DETALHE}`]: () => respostaJson(semTipoNemId),
      'GET /api/ped/imagens/4': () => respostaJson({ ...semTipoNemId, unidade: unidadeSemTipo, 'id colaborador': 11 }),
      'GET /api/ped/imagens/5': () => respostaJson({ ...filialSemTipo, unidade: { filial: { filial: '100', 'nome filial': 'MATRIZ' } } }),
    })

    await expect(obterImagem(3)).resolves.toMatchObject({ tipo: 'colaborador', idColaborador: 11 })
    await expect(obterImagem(4)).resolves.toMatchObject({ tipo: 'colaborador', idColaborador: 11 })
    await expect(obterImagem(5)).resolves.toMatchObject({ tipo: 'filial', idColaborador: null })
  })

  it('indicador: nome em "nome" quando falta "indicador"; realizado como { valor, "coleta disponivel" } (F10.8: sem coleta não é erro)', async () => {
    const api = ana()
    const { indicador: _indicador, ...semNome } = api.indicadores[0]
    const { 'coleta disponivel': _coleta, ...vendas } = api.indicadores[1]
    api.indicadores = [
      { ...semNome, nome: 'Custo de frete por entrega', realizado: { valor: 10 } },
      { ...vendas, realizado: { valor: null, 'coleta disponivel': false } },
    ]
    responder(api)

    const imagem = await obterImagem(3)

    expect(imagem.indicadores).toEqual(IMAGEM_ANA.indicadores)
  })

  it.each([
    ['"a"', 'a', 'A'],
    ['"B"', 'B', 'B'],
    ['"opcao a"', 'opcao a', 'A'],
    ['"Opção B"', 'Opção B', 'B'],
    ['desconhecida', 'c', null],
    ['ausente', undefined, null],
  ])('opção selecionada %s vira %s', async (_caso, valor, esperado) => {
    const api = ana()
    api.pontuacao['opcao selecionada'] = valor
    responder(api)

    await expect(obterImagem(3)).resolves.toMatchObject({ pontuacao: { opcaoSelecionada: esperado } })
  })

  it('pontuação sem "calculada" mas com os passos é calculada; pontuação ausente ou null não é calculada (sem motivo)', async () => {
    const comPassos = ana()
    delete comPassos.pontuacao.calculada
    const { pontuacao: _pontuacao, ...semPontuacao } = ana()
    simularApi(fetchFalso, {
      [`GET ${ROTA_DETALHE}`]: () => respostaJson(comPassos),
      'GET /api/ped/imagens/4': () => respostaJson(semPontuacao),
      'GET /api/ped/imagens/5': () => respostaJson({ ...semPontuacao, pontuacao: null }),
    })

    await expect(obterImagem(3)).resolves.toMatchObject({ pontuacao: IMAGEM_ANA.pontuacao })
    await expect(obterImagem(4)).resolves.toMatchObject({ pontuacao: PONTUACAO_NAO_CALCULADA })
    await expect(obterImagem(5)).resolves.toMatchObject({ pontuacao: PONTUACAO_NAO_CALCULADA })
  })

  it('faixas: nome em "nome" ou "descricao"; sem "linhas" = []; ausentes = null', async () => {
    const comNome = ana()
    comNome.faixas = { versao: 3, nome: 'Régua única' } as unknown as ImagemApiEditavel['faixas']
    const { faixas: _faixas, ...semFaixas } = ana()
    simularApi(fetchFalso, {
      [`GET ${ROTA_DETALHE}`]: () => respostaJson(comNome),
      'GET /api/ped/imagens/4': () => respostaJson(semFaixas),
    })

    await expect(obterImagem(3)).resolves.toMatchObject({ faixas: { nome: 'Régua única', versao: 3, linhas: [] } })
    await expect(obterImagem(4)).resolves.toMatchObject({ faixas: null })
  })

  it('pendências e avisos: textos e { mensagem } são lidos, outros itens ignorados; ausentes = []; resultado operacional ausente = null', async () => {
    const api = ana()
    api.pendencias = ['Visitas (10/2026): sem lançamento', { mensagem: 'Vitrine (10/2026): sem lançamento' }, 7, null]
    delete api.avisos
    delete api['resultado operacional']
    responder(api)

    await expect(obterImagem(3)).resolves.toMatchObject({
      pendencias: ['Visitas (10/2026): sem lançamento', 'Vitrine (10/2026): sem lançamento'],
      avisos: [],
      resultadoOperacional: null,
    })
  })

  it('resultado operacional com o indicador em { nome } e sem observação', async () => {
    const api = ana()
    api['resultado operacional'] = { indicador: { id: 20, nome: 'Faturamento' }, valor: 150000 }
    responder(api)

    await expect(obterImagem(3)).resolves.toMatchObject({ resultadoOperacional: { indicador: 'Faturamento', valor: 150000, observacao: null } })
  })

  it('imagem mínima (só o código): listas vazias, pontuação não calculada e os demais campos null', async () => {
    responder({ id: 3, codigo: 'IMG-000003' })

    await expect(obterImagem(3)).resolves.toEqual<ImagemCongelada>({
      id: 3,
      codigo: 'IMG-000003',
      lote: null,
      chave: null,
      tipo: 'filial',
      idColaborador: null,
      dashboard: null,
      periodo: null,
      unidade: { filial: null, nomeFilial: null, colaborador: null, cargo: null },
      resultadoOperacional: null,
      pedPercentual: null,
      pontosBaseTotal: null,
      indicadores: [],
      pontuacao: PONTUACAO_NAO_CALCULADA,
      faixas: null,
      pendencias: [],
      avisos: [],
      geradoEm: null,
      usuario: null,
    })
  })

  it.each<[string, (api: ImagemApiEditavel) => void]>([
    ['tipo desconhecido', (api) => (api.tipo = 'zona')],
    ['"indicadores" que não é lista', (api) => (api.indicadores = { indicador: 'Faturamento' } as never)],
    ['indicador sem nome', (api) => delete api.indicadores[0].indicador],
    ['meta em formato pt-BR', (api) => (api.indicadores[0].meta = '1.234,56')],
    ['"pontos base" booleano', (api) => (api.indicadores[0]['pontos base'] = true)],
    ['"ped percentual" em formato pt-BR', (api) => (api['ped percentual'] = '20,00')],
    ['valor da pontuação em texto não numérico', (api) => (api.pontuacao.valor = 'cento e cinquenta')],
    ['linha de faixa com "de" em formato pt-BR', (api) => (api.faixas!.linhas[0].de = '1.000,00')],
  ])('resposta 2xx com %s vira ApiError "resposta inválida"', async (_caso, alterar) => {
    const api = ana()
    alterar(api)
    responder(api)

    await expect(obterImagem(3)).rejects.toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
  })
})

/**
 * F10.1 — Formato real do conteúdo da imagem (`docs/backend/exemplos-reais/previa.json`, 24/11/2026):
 * `unidade.filial` em `{ codigo, nome }`, `unidade.colaborador` em `{ id, nome, cargo }` e as faixas em
 * `pontuacao.faixas`. Os formatos anteriores (`{ filial, "nome filial" }`, texto, número, campos na raiz,
 * "id colaborador" na raiz ou no colaborador, `faixas` na raiz) continuam aceitos. Motivo: contra o
 * servidor real, a pré-visualização agrupava todas as imagens em "Filial · 60 imagens", sem o código.
 */
describe('F10.1 — Conteúdo da imagem congelada: formato real da unidade e das faixas', () => {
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

  function responder(corpo: unknown) {
    simularApi(fetchFalso, { [`GET ${ROTA_DETALHE}`]: () => respostaJson(corpo) })
  }

  /** Imagem da Ana sem "id colaborador" na raiz (o id vem só da unidade). */
  function anaSemIdNaRaiz(): ImagemApiEditavel {
    const { 'id colaborador': _id, ...api } = ana()
    return api as ImagemApiEditavel
  }

  describe('filial', () => {
    it('filial em { codigo, nome } (formato real) vira filial e nomeFilial', async () => {
      const api = ana()
      api.unidade.filial = { codigo: '403', nome: 'Filial 403' }
      responder(api)

      await expect(obterImagem(3)).resolves.toMatchObject({
        unidade: { filial: '403', nomeFilial: 'Filial 403', colaborador: 'Ana Souza', cargo: 'Gerente de Loja' },
      })
    })

    it('código numérico em { codigo, nome } vira texto', async () => {
      const api = ana()
      api.unidade.filial = { codigo: 403, nome: 'Filial 403' }
      responder(api)

      await expect(obterImagem(3)).resolves.toMatchObject({ unidade: { filial: '403', nomeFilial: 'Filial 403' } })
    })

    it('{ codigo } sem nome: nomeFilial null (o código continua lido)', async () => {
      const api = ana()
      api.unidade.filial = { codigo: '403' }
      responder(api)

      await expect(obterImagem(3)).resolves.toMatchObject({ unidade: { filial: '403', nomeFilial: null } })
    })

    it('regressão: filial em { filial, "nome filial" } continua aceita', async () => {
      const api = ana()
      api.unidade.filial = { filial: '100', 'nome filial': 'MATRIZ' }
      responder(api)

      await expect(obterImagem(3)).resolves.toMatchObject({ unidade: { filial: '100', nomeFilial: 'MATRIZ' } })
    })

    it('código da filial em { codigo } fora do formato (booleano) vira ApiError "resposta inválida"', async () => {
      const api = ana()
      api.unidade.filial = { codigo: true, nome: 'Filial 403' }
      responder(api)

      await expect(obterImagem(3)).rejects.toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })
  })

  describe('colaborador', () => {
    it('colaborador em { id, nome, cargo } (formato real): idColaborador do "id", nome e cargo', async () => {
      const api = anaSemIdNaRaiz()
      api.unidade.colaborador = { id: 242, nome: 'Alexandre dos Santos Sousa', cargo: 'Gerente' }
      responder(api)

      await expect(obterImagem(3)).resolves.toMatchObject({
        tipo: 'colaborador',
        idColaborador: 242,
        unidade: { colaborador: 'Alexandre dos Santos Sousa', cargo: 'Gerente' },
      })
    })

    it('sem "tipo" (raiz e unidade), o "id" do colaborador basta para o tipo "colaborador"', async () => {
      const { tipo: _tipo, ...api } = anaSemIdNaRaiz()
      const { tipo: _tipoUnidade, ...unidade } = api.unidade
      responder({ ...api, unidade: { ...unidade, colaborador: { id: 242, nome: 'Alexandre dos Santos Sousa', cargo: 'Gerente' } } })

      await expect(obterImagem(3)).resolves.toMatchObject({ tipo: 'colaborador', idColaborador: 242 })
    })

    it('"id" do colaborador em texto só com dígitos vira número', async () => {
      const api = anaSemIdNaRaiz()
      api.unidade.colaborador = { id: '242', nome: 'Alexandre dos Santos Sousa', cargo: 'Gerente' }
      responder(api)

      await expect(obterImagem(3)).resolves.toMatchObject({ idColaborador: 242 })
    })

    it('"id" do colaborador em texto não numérico vira ApiError "resposta inválida"', async () => {
      const api = anaSemIdNaRaiz()
      api.unidade.colaborador = { id: 'duzentos', nome: 'Alexandre dos Santos Sousa', cargo: 'Gerente' }
      responder(api)

      await expect(obterImagem(3)).rejects.toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })

    it('regressão: "id colaborador" na raiz e dentro do colaborador continuam aceitos', async () => {
      const naRaiz = ana()
      naRaiz.unidade.colaborador = { nome: 'Ana Souza', cargo: 'Gerente de Loja' }
      const noColaborador = anaSemIdNaRaiz()
      simularApi(fetchFalso, {
        [`GET ${ROTA_DETALHE}`]: () => respostaJson(naRaiz),
        'GET /api/ped/imagens/4': () => respostaJson(noColaborador),
      })

      await expect(obterImagem(3)).resolves.toMatchObject({ tipo: 'colaborador', idColaborador: 11 })
      await expect(obterImagem(4)).resolves.toMatchObject({ tipo: 'colaborador', idColaborador: 11 })
    })
  })

  describe('faixas', () => {
    const FAIXAS_REAIS = {
      versao: 2,
      linhas: [
        { de: 0, ate: 200000, aliquota: 2.75 },
        { de: 200000.01, ate: 300000, aliquota: 2.22 },
      ],
    }

    it('sem "faixas" na raiz, as faixas vêm de "pontuacao.faixas" (formato real)', async () => {
      const { faixas: _faixas, ...api } = ana()
      responder({ ...api, pontuacao: { ...api.pontuacao, faixas: FAIXAS_REAIS } })

      await expect(obterImagem(3)).resolves.toMatchObject({ faixas: { nome: null, ...FAIXAS_REAIS } })
    })

    it('"faixas" na raiz têm prioridade sobre "pontuacao.faixas" (regressão do formato antigo)', async () => {
      const api = ana()
      api.pontuacao.faixas = FAIXAS_REAIS
      responder(api)

      await expect(obterImagem(3)).resolves.toMatchObject({ faixas: IMAGEM_ANA.faixas })
    })

    it('sem "faixas" na raiz e com "pontuacao.faixas" null ou ausente: faixas null', async () => {
      const { faixas: _faixas, ...api } = ana()
      simularApi(fetchFalso, {
        [`GET ${ROTA_DETALHE}`]: () => respostaJson({ ...api, pontuacao: { ...api.pontuacao, faixas: null } }),
        'GET /api/ped/imagens/4': () => respostaJson(api),
      })

      await expect(obterImagem(3)).resolves.toMatchObject({ faixas: null })
      await expect(obterImagem(4)).resolves.toMatchObject({ faixas: null })
    })

    it('"pontuacao.faixas" com linha em formato pt-BR vira ApiError "resposta inválida"', async () => {
      const { faixas: _faixas, ...api } = ana()
      const faixas = { versao: 2, linhas: [{ de: '1.000,00', ate: 200000, aliquota: 2.75 }] }
      responder({ ...api, pontuacao: { ...api.pontuacao, faixas } })

      await expect(obterImagem(3)).rejects.toMatchObject({ status: 200, mensagem: MENSAGEM_RESPOSTA_INVALIDA })
    })

    it('a pontuação continua com os passos quando traz "faixas" e "ped percentual" dentro dela', async () => {
      const { faixas: _faixas, ...api } = ana()
      responder({ ...api, pontuacao: { ...api.pontuacao, faixas: FAIXAS_REAIS, 'ped percentual': 20 } })

      await expect(obterImagem(3)).resolves.toMatchObject({ pontuacao: IMAGEM_ANA.pontuacao })
    })
  })

  it('campos extras do formato real são tolerados: "composicao do resultado" null, "id indicador" e "sentido" nos indicadores', async () => {
    const api = ana()
    api['composicao do resultado'] = null
    api.indicadores = api.indicadores.map((indicador, posicao) => ({ ...indicador, 'id indicador': posicao + 1, sentido: 'maior_melhor' }))
    responder(api)

    const imagem = await obterImagem(3)

    expect(imagem.indicadores).toEqual(IMAGEM_ANA.indicadores)
    expect(imagem.unidade).toEqual(IMAGEM_ANA.unidade)
  })
})

/**
 * F10.1 — Bloco `unidade` nas linhas de `GET /api/ped/imagens` (Swagger de 25/11/2026, l. 5119–5148;
 * resposta do back-end de 25/11/2026, `docs/backend/FRONT-resposta-verificacao-swagger-2026-11-25.md`,
 * seção 5, item 7).
 *
 * Cada linha traz `unidade { tipo, filial { codigo, nome }, colaborador { id, nome, cargo } | null }`;
 * `filial` na raiz é o **código** (texto) e `colaborador` na raiz é o **nome** (texto). Em imagem antiga,
 * `unidade.filial.nome` e `unidade.colaborador` vêm nulos.
 *
 * Regra (interface `ImagemDaConsulta`, sem campos novos):
 * - `nomeFilial` ← `unidade.filial.nome`; `cargo` ← `unidade.colaborador.cargo` (quando houver);
 * - `filial` (código) e `colaborador` (nome) continuam vindo da raiz, mesmo que `unidade` traga outro texto;
 * - sem o bloco (ou com os nulos da imagem antiga), `nomeFilial` e `cargo` ficam `null`, como hoje.
 */
describe('F10.1 — Serviço das imagens: bloco "unidade" na consulta retroativa', () => {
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

  function responder(linhas: unknown[]) {
    simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson(linhas) })
  }

  it('contrato (exemplo do Swagger de 25/11/2026): imagem de filial com unidade.filial.nome "Filial 101"', async () => {
    responder([
      {
        id: 15,
        codigo: 'IMG-000015',
        lote: 'ENC-000006',
        dashboard: 'PED Exemplo',
        periodo: '10/2026',
        filial: '101',
        tipo: 'filial',
        'id colaborador': null,
        colaborador: null,
        unidade: { tipo: 'filial', filial: { codigo: '101', nome: 'Filial 101' }, colaborador: null },
        'gerado em': '2026-11-02 09:00:00-04:00',
        usuario: 'Fulano de Tal',
        'ped percentual': 100,
        pontuacao: 8806.02,
      },
    ])

    await expect(listarImagens()).resolves.toEqual<ImagemDaConsulta[]>([
      {
        id: 15,
        codigo: 'IMG-000015',
        lote: 'ENC-000006',
        tipo: 'filial',
        idColaborador: null,
        idDashboard: null,
        dashboard: 'PED Exemplo',
        periodo: '10/2026',
        filial: '101',
        nomeFilial: 'Filial 101',
        colaborador: null,
        cargo: null,
        geradoEm: '2026-11-02 09:00:00-04:00',
        usuario: 'Fulano de Tal',
        pedPercentual: 100,
        pontuacao: 8806.02,
      },
    ])
  })

  it('imagem de colaborador: nome e código da raiz, nome da filial e cargo de unidade', async () => {
    responder([imagemDaListaComUnidadeApi(IMAGEM_GERENTES_ANA_API)])

    const [ana] = await listarImagens()

    expect(ana).toEqual<ImagemDaConsulta>({
      id: 3,
      codigo: 'IMG-000003',
      lote: 'ENC-000002',
      tipo: 'colaborador',
      idColaborador: 11,
      idDashboard: null,
      dashboard: 'PED Gerentes',
      periodo: '10/2026',
      filial: '100',
      nomeFilial: 'MATRIZ',
      colaborador: 'Ana Souza',
      cargo: 'Gerente de Loja',
      geradoEm: '2026-11-01 09:00:00-04:00',
      usuario: 'admin',
      pedPercentual: 20,
      pontuacao: 150,
    })
  })

  it('imagem de filial (formato com unidade): nome da filial de unidade, sem colaborador nem cargo', async () => {
    responder([imagemDaListaComUnidadeApi(IMAGEM_COMERCIAL_100_API)])

    const [imagem] = await listarImagens()

    expect(imagem).toMatchObject({ tipo: 'filial', filial: '100', nomeFilial: 'MATRIZ', colaborador: null, cargo: null })
  })

  it('o código da filial e o nome do colaborador continuam vindo da raiz, mesmo com outro texto em unidade', async () => {
    const linha = imagemDaListaComUnidadeApi(IMAGEM_GERENTES_ANA_API)
    responder([
      {
        ...linha,
        unidade: { tipo: 'colaborador', filial: { codigo: '999', nome: 'MATRIZ' }, colaborador: { id: 11, nome: 'Ana S.', cargo: 'Gerente de Loja' } },
      },
    ])

    const [ana] = await listarImagens()

    expect(ana).toMatchObject({ filial: '100', nomeFilial: 'MATRIZ', colaborador: 'Ana Souza', cargo: 'Gerente de Loja' })
  })

  it('imagem antiga (unidade com filial.nome e colaborador nulos): nomeFilial e cargo null; código e nome da raiz', async () => {
    responder([imagemDaListaAntigaApi(IMAGEM_GERENTES_ANA_API)])

    const [ana] = await listarImagens()

    expect(ana).toMatchObject({
      tipo: 'colaborador',
      idColaborador: 11,
      filial: '100',
      nomeFilial: null,
      colaborador: 'Ana Souza',
      cargo: null,
    })
  })

  it('cargo null em unidade.colaborador vira cargo null, sem rejeitar a linha', async () => {
    const linha = imagemDaListaComUnidadeApi(IMAGEM_GERENTES_ANA_API)
    responder([{ ...linha, unidade: { tipo: 'colaborador', filial: { codigo: '100', nome: 'MATRIZ' }, colaborador: { id: 11, nome: 'Ana Souza', cargo: null } } }])

    const [ana] = await listarImagens()

    expect(ana).toMatchObject({ colaborador: 'Ana Souza', cargo: null, nomeFilial: 'MATRIZ' })
  })
})
