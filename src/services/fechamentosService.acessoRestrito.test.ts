import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { respostaErro, respostaJson, simularApi } from '../test/apiFalsa'
import { FECHAMENTO_COMERCIAL_API, FECHAMENTO_GERENTES_API, IMAGEM_COMERCIAL_100_API } from '../test/fechamentosFalsos'
import { ApiError, MENSAGEM_RESPOSTA_INVALIDA } from './api'
import { encerrarFechamento, listarFechamentos, obterPdfPrevia, obterPreviaFechamento, obterZipPrevia } from './fechamentosService'
import { obterImagem, obterPdfImagem, obterZipImagens } from './imagensService'
import { definirToken, limparToken } from './sessao'

const ROTA = '/api/ped/fechamentos'
const MENSAGEM_API = 'acesso restrito ao administrador'
const MENSAGEM_TELA = 'Acesso restrito ao administrador'

/**
 * F7.17 — Fechamentos e imagens de dashboards por filiais restritos ao administrador (D-5, Swagger de produção
 * 2026-11-30d).
 *
 * - `GET /ped/fechamentos`: cada linha pode trazer `"acesso restrito"` (booleano; só o admin recebe linhas
 *   restritas). Vira `Fechamento.acessoRestrito`; ausente ou `null` → `false`; outro tipo → resposta inválida.
 * - `403` `"acesso restrito ao administrador"` na prévia, no PDF/ZIP da prévia, no encerramento, no detalhe e
 *   no PDF da imagem e no ZIP com `dashboard=<id>`: `ApiError(403, "Acesso restrito ao administrador")`.
 */
describe('F7.17 — Serviços de fechamentos e imagens: acesso restrito ao administrador', () => {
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

  describe('listarFechamentos — "acesso restrito"', () => {
    it('true, false e ausente viram acessoRestrito (ausente → false)', async () => {
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () =>
          respostaJson([
            { ...FECHAMENTO_COMERCIAL_API, 'acesso restrito': true },
            { ...FECHAMENTO_GERENTES_API, 'acesso restrito': false },
            { ...FECHAMENTO_GERENTES_API, id: 9, nome: 'PED Antigo' },
          ]),
      })

      const fechamentos = await listarFechamentos()

      expect(fechamentos.map((f) => [f.nome, f.acessoRestrito])).toEqual([
        ['PED Comercial', true],
        ['PED Gerentes', false],
        ['PED Antigo', false],
      ])
    })

    it('null vira false', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson([{ ...FECHAMENTO_COMERCIAL_API, 'acesso restrito': null }]) })

      expect((await listarFechamentos())[0].acessoRestrito).toBe(false)
    })

    it.each<[string, unknown]>([
      ['texto', 'true'],
      ['número', 0],
    ])('valor que não é booleano (%s) → "Resposta inválida do servidor."', async (_caso, valor) => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson([{ ...FECHAMENTO_COMERCIAL_API, 'acesso restrito': valor }]) })

      const erro = await listarFechamentos().catch((falha: unknown) => falha)

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject({ status: 200, message: MENSAGEM_RESPOSTA_INVALIDA })
    })
  })

  describe('403 "acesso restrito ao administrador"', () => {
    const casos: Array<[string, string, () => Promise<unknown>]> = [
      ['prévia', `GET ${ROTA}/1/previa`, () => obterPreviaFechamento(1)],
      ['PDF da prévia', `GET ${ROTA}/1/previa/pdf`, () => obterPdfPrevia(1, 'filial:100')],
      ['ZIP da prévia', `GET ${ROTA}/1/previa/zip`, () => obterZipPrevia(1)],
      ['encerramento', `POST ${ROTA}/1/encerrar`, () => encerrarFechamento(1)],
      ['detalhe da imagem', `GET /api/ped/imagens/${IMAGEM_COMERCIAL_100_API.id}`, () => obterImagem(IMAGEM_COMERCIAL_100_API.id)],
      ['PDF da imagem', `GET /api/ped/imagens/${IMAGEM_COMERCIAL_100_API.id}/pdf`, () => obterPdfImagem(IMAGEM_COMERCIAL_100_API.id)],
      ['ZIP com dashboard=<id>', 'GET /api/ped/imagens/zip', () => obterZipImagens({ dashboard: 1 })],
    ]

    it.each(casos)('%s → ApiError(403, "Acesso restrito ao administrador")', async (_caso, rota, chamar) => {
      simularApi(fetchFalso, { [rota]: () => respostaErro(403, MENSAGEM_API) })

      const erro = await chamar().catch((falha: unknown) => falha)

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject({ status: 403, mensagem: MENSAGEM_TELA })
    })
  })
})
