import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cabecalhoDaChamada, respostaErro, respostaJson, simularApi } from '../test/apiFalsa'
import type { OpcaoMetodoPontuacao } from '../types/dominio'
import { ApiError, MENSAGEM_RESPOSTA_INVALIDA, MENSAGEM_SEM_CONEXAO } from './api'
import { listarMetodosPontuacao } from './dashboardsService'
import { definirToken, limparToken } from './sessao'

const ROTA = '/api/ped/metodos-pontuacao'

/** Resposta real (Swagger de produção 2026-11-30d): lista pura `[{ codigo, nome, disponivel }]`. */
const RESPOSTA_REAL = [{ codigo: 'padrao', nome: 'Padrão', disponivel: true }]

/**
 * F7.16 (alterado em 30/11/2026) — `listarMetodosPontuacao()`: `GET /api/ped/metodos-pontuacao` (admin e
 * validador). O back-end pede para não fixar a lista no front.
 *
 * - Resposta: lista pura de `{ codigo: string, nome: string, disponivel: boolean }`, devolvida na ordem da API
 *   como `OpcaoMetodoPontuacao[]` (inclusive itens com `disponivel: false`; quem filtra é o formulário).
 * - Fora do formato (não é lista, item sem `codigo`/`nome` em texto ou sem `disponivel` booleano) →
 *   `ApiError(200, "Resposta inválida do servidor.")`; um item inválido rejeita a resposta inteira.
 * - Erros HTTP e de rede chegam como `ApiError` (a página usa a lista alternativa nesses casos).
 */
describe('F7.16 — listarMetodosPontuacao (GET /api/ped/metodos-pontuacao)', () => {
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

  it('faz GET com o token e devolve a lista do formato real', async () => {
    const chamadas = simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson(RESPOSTA_REAL) })

    await expect(listarMetodosPontuacao()).resolves.toEqual<OpcaoMetodoPontuacao[]>([{ codigo: 'padrao', nome: 'Padrão', disponivel: true }])

    expect(chamadas).toHaveLength(1)
    expect(chamadas[0].metodo).toBe('GET')
    expect(cabecalhoDaChamada(chamadas[0], 'Authorization')).toBe('Bearer token-123')
  })

  it('mantém a ordem da API e os itens indisponíveis', async () => {
    simularApi(fetchFalso, {
      [`GET ${ROTA}`]: () =>
        respostaJson([
          { codigo: 'ponderado', nome: 'Ponderado', disponivel: true },
          { codigo: 'padrao', nome: 'Padrão', disponivel: true },
          { codigo: 'antigo', nome: 'Antigo', disponivel: false },
        ]),
    })

    await expect(listarMetodosPontuacao()).resolves.toEqual([
      { codigo: 'ponderado', nome: 'Ponderado', disponivel: true },
      { codigo: 'padrao', nome: 'Padrão', disponivel: true },
      { codigo: 'antigo', nome: 'Antigo', disponivel: false },
    ])
  })

  it('lista vazia é aceita', async () => {
    simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson([]) })

    await expect(listarMetodosPontuacao()).resolves.toEqual([])
  })

  it.each<[string, unknown]>([
    ['objeto em vez de lista', { codigo: 'padrao', nome: 'Padrão', disponivel: true }],
    ['texto', 'padrao'],
    ['item sem codigo', [{ nome: 'Padrão', disponivel: true }]],
    ['codigo numérico', [{ codigo: 1, nome: 'Padrão', disponivel: true }]],
    ['item sem nome', [{ codigo: 'padrao', disponivel: true }]],
    ['disponivel ausente', [{ codigo: 'padrao', nome: 'Padrão' }]],
    ['disponivel em texto', [{ codigo: 'padrao', nome: 'Padrão', disponivel: 'sim' }]],
    ['um item inválido entre válidos', [...RESPOSTA_REAL, null]],
  ])('resposta fora do formato (%s) → "Resposta inválida do servidor."', async (_caso, corpo) => {
    simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson(corpo) })

    const erro = await listarMetodosPontuacao().catch((falha: unknown) => falha)

    expect(erro).toBeInstanceOf(ApiError)
    expect(erro).toMatchObject({ status: 200, message: MENSAGEM_RESPOSTA_INVALIDA })
  })

  it('404 (rota ainda não publicada) e 403 propagam ApiError', async () => {
    simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaErro(404, 'recurso nao encontrado') })
    await expect(listarMetodosPontuacao()).rejects.toMatchObject({ status: 404 })

    vi.restoreAllMocks()
    fetchFalso = vi.spyOn(globalThis, 'fetch')
    simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaErro(403, 'perfil sem permissao para esta acao no PED') })
    await expect(listarMetodosPontuacao()).rejects.toMatchObject({ status: 403 })
  })

  it('falha de rede propaga ApiError de conexão', async () => {
    fetchFalso.mockRejectedValue(new TypeError('Failed to fetch'))

    await expect(listarMetodosPontuacao()).rejects.toMatchObject({ status: 0, mensagem: MENSAGEM_SEM_CONEXAO })
  })
})
