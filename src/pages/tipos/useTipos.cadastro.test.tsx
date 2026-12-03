import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, MENSAGEM_SEM_CONEXAO } from '../../services/api'
import { definirToken, limparToken } from '../../services/sessao'
import { ProvedorSessaoFalso } from '../../test/ProvedorSessaoFalso'
import { cabecalhoDaChamada, corpoDaChamada, respostaErro, respostaJson, simularApi, type RotaFalsa } from '../../test/apiFalsa'
import { tiposApi, type TipoApontamentoApiFalso } from '../../test/tiposFalsos'
import { useTipos } from './useTipos'

/** Tipo que a API "grava" no POST. */
const COMPRAS_API: TipoApontamentoApiFalso = {
  id: 10,
  nome: 'Compras',
  origem: 'Personalizado',
  'quantidade usuarios': 37,
  'quantidade apontamentos': 0,
  grupos: [{ id: 4, nome: 'DEF_OPERADOR DE CAIXA' }],
  usuarios: [],
}

describe('F3.4 — useTipos.criar(dados) (cadastro de tipo personalizado)', () => {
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
   * API com estado: o POST acrescenta o tipo à lista devolvida pelo GET. `rotaPost` substitui a resposta
   * do POST (sem gravar); `respostaPost` grava e troca só o corpo do 2xx (padrão: o tipo na raiz).
   */
  function simularApiComEstado(opcoes: { respostaPost?: () => Response; rotaPost?: RotaFalsa } = {}) {
    let lista: TipoApontamentoApiFalso[] = tiposApi()
    const chamadas = simularApi(fetchFalso, {
      'GET /api/ped/tipos-apontamento': () => respostaJson(lista),
      'POST /api/ped/tipos-apontamento': (init, url) => {
        if (opcoes.rotaPost) return opcoes.rotaPost(init, url)
        lista = [...lista, { ...COMPRAS_API }]
        return opcoes.respostaPost ? opcoes.respostaPost() : respostaJson(COMPRAS_API, 201)
      },
    })
    const listagens = () => chamadas.filter((c) => c.metodo === 'GET' && c.caminho === '/api/ped/tipos-apontamento')
    const posts = () => chamadas.filter((c) => c.metodo === 'POST')
    return { chamadas, listagens, posts }
  }

  function renderizarComSessao(recarregarAcesso: () => Promise<void> = vi.fn().mockResolvedValue(undefined)) {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ProvedorSessaoFalso sessao={{ recarregarAcesso }}>{children}</ProvedorSessaoFalso>
    )
    return renderHook(() => useTipos(), { wrapper })
  }

  it('sem SessaoProvider (hook isolado): POST com { nome, grupos, usuarios } e o token, recarrega a lista (novo GET) com o tipo criado e resolve sem valor', async () => {
    const { listagens, posts } = simularApiComEstado()
    const { result } = renderHook(() => useTipos())
    await waitFor(() => expect(result.current.tipos).toHaveLength(9))

    let retorno: unknown = 'nao-resolvido'
    await act(async () => {
      retorno = await result.current.criar({ nome: 'Compras', grupos: [4], usuarios: [12] })
    })

    expect(retorno).toBeUndefined()
    expect(posts()).toHaveLength(1)
    expect(corpoDaChamada(posts()[0])).toEqual({ nome: 'Compras', grupos: [4], usuarios: [12] })
    expect(cabecalhoDaChamada(posts()[0], 'Authorization')).toBe('Bearer token-123')
    await waitFor(() => expect(result.current.tipos).toHaveLength(10))
    expect(listagens()).toHaveLength(2)
    expect(result.current.tipos.at(-1)).toMatchObject({ id: 10, nome: 'Compras', grupos: [{ id: 4, nome: 'DEF_OPERADOR DE CAIXA' }] })
    expect(result.current.erro).toBeNull()
  })

  it('POST com sucesso chama recarregarAcesso() da sessão uma vez, depois do POST', async () => {
    const { posts } = simularApiComEstado()
    const postsNaChamada: number[] = []
    const recarregarAcesso = vi.fn(async () => {
      postsNaChamada.push(posts().length)
    })
    const { result } = renderizarComSessao(recarregarAcesso)
    await waitFor(() => expect(result.current.carregando).toBe(false))
    expect(recarregarAcesso).not.toHaveBeenCalled()

    await act(async () => {
      await result.current.criar({ nome: 'Compras', grupos: [4], usuarios: [] })
    })

    await waitFor(() => expect(recarregarAcesso).toHaveBeenCalledTimes(1))
    expect(recarregarAcesso).toHaveBeenCalledWith()
    expect(postsNaChamada).toEqual([1])
  })

  it('2xx só com { mensagem } ("2xx = gravado") também recarrega a lista e relê o acesso, sem erro', async () => {
    const { listagens } = simularApiComEstado({ respostaPost: () => respostaJson({ mensagem: 'tipo cadastrado' }, 201) })
    const recarregarAcesso = vi.fn().mockResolvedValue(undefined)
    const { result } = renderizarComSessao(recarregarAcesso)
    await waitFor(() => expect(result.current.tipos).toHaveLength(9))

    await act(async () => {
      await result.current.criar({ nome: 'Compras', grupos: [4], usuarios: [] })
    })

    await waitFor(() => expect(result.current.tipos).toHaveLength(10))
    expect(listagens()).toHaveLength(2)
    expect(result.current.tipos.map((tipo) => tipo.nome)).toContain('Compras')
    expect(result.current.erro).toBeNull()
    await waitFor(() => expect(recarregarAcesso).toHaveBeenCalledTimes(1))
  })

  it.each([
    ['400 da API', () => respostaErro(400, 'informe ao menos um grupo ou usuario'), { status: 400, mensagem: 'informe ao menos um grupo ou usuario' }],
    ['403 da API', () => respostaErro(403, 'Sem permissão.'), { status: 403, mensagem: 'Sem permissão.' }],
    ['falha de rede', () => Promise.reject(new TypeError('Failed to fetch')), { status: 0, mensagem: MENSAGEM_SEM_CONEXAO }],
  ] as Array<[string, RotaFalsa, { status: number; mensagem: string }]>)(
    '%s no POST: rejeita com a ApiError original, sem recarregar, sem alterar tipos/erro e sem chamar recarregarAcesso()',
    async (_caso, falha, esperado) => {
      const { listagens } = simularApiComEstado({ rotaPost: falha })
      const recarregarAcesso = vi.fn().mockResolvedValue(undefined)
      const { result } = renderizarComSessao(recarregarAcesso)
      await waitFor(() => expect(result.current.tipos).toHaveLength(9))

      let erro: unknown
      await act(async () => {
        erro = await result.current.criar({ nome: 'Compras', grupos: [4], usuarios: [] }).catch((e: unknown) => e)
      })

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject(esperado)
      expect(result.current.tipos).toHaveLength(9)
      expect(result.current.erro).toBeNull()
      expect(listagens()).toHaveLength(1)
      expect(recarregarAcesso).not.toHaveBeenCalled()
    },
  )
})
