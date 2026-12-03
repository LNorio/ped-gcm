import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, MENSAGEM_SEM_CONEXAO } from '../../services/api'
import { definirToken, limparToken } from '../../services/sessao'
import { ProvedorSessaoFalso } from '../../test/ProvedorSessaoFalso'
import { cabecalhoDaChamada, corpoDaChamada, respostaErro, respostaJson, simularApi, type RotaFalsa } from '../../test/apiFalsa'
import { TIPOS_FIXOS_API, tiposApi, type TipoApontamentoApiFalso } from '../../test/tiposFalsos'
import { useTipos } from './useTipos'

const COMERCIAL_API = TIPOS_FIXOS_API[0]

/** Comercial depois do PUT { grupos: [9] }: só os grupos mudam; usuários e demais campos ficam. */
const COMERCIAL_ATUALIZADO_API: TipoApontamentoApiFalso = {
  ...COMERCIAL_API,
  'quantidade usuarios': 2,
  grupos: [{ id: 9, nome: 'DEF_ANALISTA FINANCEIRO' }],
}

describe('F3.5 — useTipos.atualizar(id, dados) (edição dos vínculos de um tipo)', () => {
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

  /**
   * API com estado: o PUT troca o tipo na lista do GET. `rotaPut` substitui a resposta (sem gravar);
   * `respostaPut` grava e troca só o corpo do 2xx (padrão: o tipo na raiz).
   */
  function simularApiComEstado(opcoes: { respostaPut?: () => Response; rotaPut?: RotaFalsa } = {}) {
    let lista: TipoApontamentoApiFalso[] = tiposApi()
    const chamadas = simularApi(fetchFalso, {
      'GET /api/ped/tipos-apontamento': () => respostaJson(lista),
      [`PUT /api/ped/tipos-apontamento/${COMERCIAL_API.id}`]: (init, url) => {
        if (opcoes.rotaPut) return opcoes.rotaPut(init, url)
        lista = lista.map((tipo) => (tipo.id === COMERCIAL_API.id ? { ...COMERCIAL_ATUALIZADO_API } : tipo))
        return opcoes.respostaPut ? opcoes.respostaPut() : respostaJson(COMERCIAL_ATUALIZADO_API)
      },
    })
    const listagens = () => chamadas.filter((c) => c.metodo === 'GET' && c.caminho === '/api/ped/tipos-apontamento')
    const puts = () => chamadas.filter((c) => c.metodo === 'PUT')
    return { listagens, puts }
  }

  function renderizarComSessao(recarregarAcesso: () => Promise<void> = vi.fn().mockResolvedValue(undefined)) {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ProvedorSessaoFalso sessao={{ recarregarAcesso }}>{children}</ProvedorSessaoFalso>
    )
    return renderHook(() => useTipos(), { wrapper })
  }

  it('sem SessaoProvider (hook isolado): PUT /{id} só com as listas informadas e o token; com o tipo na resposta substitui o item na mesma posição, sem novo GET, e resolve sem valor', async () => {
    const { listagens, puts } = simularApiComEstado()
    const { result } = renderHook(() => useTipos())
    await waitFor(() => expect(result.current.tipos).toHaveLength(9))

    let retorno: unknown = 'nao-resolvido'
    await act(async () => {
      retorno = await result.current.atualizar(COMERCIAL_API.id, { grupos: [9] })
    })

    expect(retorno).toBeUndefined()
    expect(puts()).toHaveLength(1)
    expect(puts()[0].caminho).toBe(`/api/ped/tipos-apontamento/${COMERCIAL_API.id}`)
    expect(corpoDaChamada(puts()[0])).toEqual({ grupos: [9] })
    expect(cabecalhoDaChamada(puts()[0], 'Authorization')).toBe('Bearer token-123')
    expect(result.current.tipos).toHaveLength(9)
    expect(result.current.tipos[0]).toMatchObject({
      id: 1,
      nome: 'Comercial',
      grupos: [{ id: 9, nome: 'DEF_ANALISTA FINANCEIRO' }],
      usuarios: [{ id: 12, nome: 'Fulano' }],
    })
    expect(result.current.tipos[1].nome).toBe('Financeiro')
    expect(listagens()).toHaveLength(1)
  })

  it('PUT com o tipo na resposta chama recarregarAcesso() da sessão uma vez, depois do PUT', async () => {
    const { puts } = simularApiComEstado()
    const putsNaChamada: number[] = []
    const recarregarAcesso = vi.fn(async () => {
      putsNaChamada.push(puts().length)
    })
    const { result } = renderizarComSessao(recarregarAcesso)
    await waitFor(() => expect(result.current.carregando).toBe(false))
    expect(recarregarAcesso).not.toHaveBeenCalled()

    await act(async () => {
      await result.current.atualizar(COMERCIAL_API.id, { usuarios: [12, 30] })
    })

    await waitFor(() => expect(recarregarAcesso).toHaveBeenCalledTimes(1))
    expect(putsNaChamada).toEqual([1])
  })

  it('2xx sem tipo reconhecível ("2xx = gravado") recarrega a lista com o tipo gravado no servidor e também relê o acesso', async () => {
    const { listagens } = simularApiComEstado({ respostaPut: () => respostaJson({ mensagem: 'tipo atualizado' }) })
    const recarregarAcesso = vi.fn().mockResolvedValue(undefined)
    const { result } = renderizarComSessao(recarregarAcesso)
    await waitFor(() => expect(result.current.tipos).toHaveLength(9))

    await act(async () => {
      await result.current.atualizar(COMERCIAL_API.id, { grupos: [9] })
    })

    await waitFor(() => expect(listagens()).toHaveLength(2))
    await waitFor(() => expect(result.current.tipos[0].grupos).toEqual([{ id: 9, nome: 'DEF_ANALISTA FINANCEIRO' }]))
    expect(result.current.erro).toBeNull()
    await waitFor(() => expect(recarregarAcesso).toHaveBeenCalledTimes(1))
  })

  it.each([
    ['400 da API', () => respostaErro(400, 'informe ao menos um grupo ou usuario'), { status: 400, mensagem: 'informe ao menos um grupo ou usuario' }],
    ['403 da API', () => respostaErro(403, 'Sem permissão.'), { status: 403, mensagem: 'Sem permissão.' }],
    ['falha de rede', () => Promise.reject(new TypeError('Failed to fetch')), { status: 0, mensagem: MENSAGEM_SEM_CONEXAO }],
  ] as Array<[string, RotaFalsa, { status: number; mensagem: string }]>)(
    '%s no PUT: rejeita com a ApiError original, sem alterar a lista nem o erro de carga e sem chamar recarregarAcesso()',
    async (_caso, falha, esperado) => {
      const { listagens } = simularApiComEstado({ rotaPut: falha })
      const recarregarAcesso = vi.fn().mockResolvedValue(undefined)
      const { result } = renderizarComSessao(recarregarAcesso)
      await waitFor(() => expect(result.current.tipos).toHaveLength(9))
      const antes = result.current.tipos

      let erro: unknown
      await act(async () => {
        erro = await result.current.atualizar(COMERCIAL_API.id, { grupos: [9] }).catch((e: unknown) => e)
      })

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject(esperado)
      expect(result.current.tipos).toEqual(antes)
      expect(result.current.erro).toBeNull()
      expect(listagens()).toHaveLength(1)
      expect(recarregarAcesso).not.toHaveBeenCalled()
    },
  )
})
