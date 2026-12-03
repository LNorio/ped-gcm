import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, MENSAGEM_ERRO_INESPERADO } from '../services/api'
import { useListagem } from './useListagem'

/**
 * Desde a F1.13 o useListagem é um invólucro do useConsulta (valor inicial `[]` e
 * `recarregarAposMutacao: false`). A semântica comum (corrida por versão, referência de `carregar`,
 * desmontagem, StrictMode, mensagens de erro por tipo) é coberta em `useConsulta.test.tsx`; aqui fica o
 * contrato próprio do invólucro: `itens`/`setItens`, lista vazia inicial, `recarregar` sem rejeição e
 * a mutação local que descarta a carga pendente **sem** recarga automática.
 */

interface Item {
  id: number
  nome: string
}

const LISTA_A: Item[] = [
  { id: 1, nome: 'Comercial' },
  { id: 2, nome: 'Financeiro' },
  { id: 8, nome: 'Logística' },
]
const LISTA_B: Item[] = [
  { id: 1, nome: 'Comercial' },
  { id: 2, nome: 'Financeiro' },
]

/** Promessa controlada pelo teste, para simular respostas lentas. */
function controlavel<T>() {
  let resolver: (valor: T) => void = () => {}
  const promessa = new Promise<T>((res) => {
    resolver = res
  })
  return { promessa, resolver: (valor: T) => resolver(valor) }
}

describe('F1.12 — useListagem (hook genérico de listagem)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('começa carregando, com itens vazios e sem erro, chama carregar uma vez ao montar e expõe a lista quando resolve', async () => {
    const pendente = controlavel<Item[]>()
    const carregar = vi.fn<() => Promise<Item[]>>().mockReturnValue(pendente.promessa)

    const { result } = renderHook(() => useListagem(carregar))

    expect(result.current.carregando).toBe(true)
    expect(result.current.itens).toEqual([])
    expect(result.current.erro).toBeNull()
    expect(carregar).toHaveBeenCalledTimes(1)

    await act(async () => {
      pendente.resolver(LISTA_A)
      await pendente.promessa
    })

    expect(result.current.carregando).toBe(false)
    expect(result.current.itens).toEqual(LISTA_A)
    expect(result.current.erro).toBeNull()
  })

  it.each([
    ['ApiError', new ApiError(500, 'Falha ao consultar.'), 'Falha ao consultar.'],
    ['erro que não é ApiError', new Error('Cannot read properties of undefined'), MENSAGEM_ERRO_INESPERADO],
  ])('falha na carga inicial (%s): erro recebe a mensagem e os itens ficam vazios, sem rejeição não tratada', async (_caso, falha, mensagem) => {
    const consoleErro = vi.spyOn(console, 'error').mockImplementation(() => {})
    const carregar = vi.fn<() => Promise<Item[]>>().mockRejectedValue(falha)

    const { result } = renderHook(() => useListagem(carregar))

    await waitFor(() => expect(result.current.carregando).toBe(false))
    expect(result.current.erro).toBe(mensagem)
    expect(result.current.itens).toEqual([])
    expect(consoleErro).not.toHaveBeenCalled()
  })

  it('recarregar() nunca rejeita: a falha vai para erro, mantido enquanto a nova carga está em andamento e limpo no sucesso', async () => {
    const lenta = controlavel<Item[]>()
    const carregar = vi
      .fn<() => Promise<Item[]>>()
      .mockResolvedValueOnce(LISTA_A)
      .mockRejectedValueOnce(new ApiError(500, 'Falha temporária.'))
      .mockReturnValueOnce(lenta.promessa)
    const { result } = renderHook(() => useListagem(carregar))
    await waitFor(() => expect(result.current.itens).toEqual(LISTA_A))

    await act(async () => {
      await expect(result.current.recarregar()).resolves.toBeUndefined()
    })
    expect(result.current.erro).toBe('Falha temporária.')
    expect(result.current.carregando).toBe(false)

    let promessa: Promise<void> = Promise.resolve()
    act(() => {
      promessa = result.current.recarregar()
    })
    await waitFor(() => expect(result.current.carregando).toBe(true))
    // A tela usa erro + carregando para manter o alerta visível com "Tentar novamente" desabilitado.
    expect(result.current.erro).toBe('Falha temporária.')

    await act(async () => {
      lenta.resolver(LISTA_B)
      await promessa
    })

    expect(carregar).toHaveBeenCalledTimes(3)
    expect(result.current.erro).toBeNull()
    expect(result.current.itens).toEqual(LISTA_B)
    expect(result.current.carregando).toBe(false)
  })

  it('setItens aceita um valor ou uma função atualizadora, sem nova consulta', async () => {
    const carregar = vi.fn<() => Promise<Item[]>>().mockResolvedValue(LISTA_A)
    const { result } = renderHook(() => useListagem(carregar))
    await waitFor(() => expect(result.current.carregando).toBe(false))

    act(() => {
      result.current.setItens((atual) => atual.filter((item) => item.id !== 8))
    })
    expect(result.current.itens).toEqual(LISTA_B)

    act(() => {
      result.current.setItens(LISTA_A)
    })
    expect(result.current.itens).toEqual(LISTA_A)
    expect(result.current.erro).toBeNull()
    expect(result.current.carregando).toBe(false)
    expect(carregar).toHaveBeenCalledTimes(1)
  })

  it('alteração local via setItens durante uma carga em andamento prevalece sobre o resultado antigo, sem recarga automática', async () => {
    const lenta = controlavel<Item[]>()
    const carregar = vi.fn<() => Promise<Item[]>>().mockResolvedValueOnce(LISTA_A).mockReturnValueOnce(lenta.promessa)
    const { result } = renderHook(() => useListagem(carregar))
    await waitFor(() => expect(result.current.itens).toEqual(LISTA_A))

    let promessa: Promise<void> = Promise.resolve()
    act(() => {
      promessa = result.current.recarregar()
    })
    // Ex.: exclusão confirmada pela API enquanto um GET antigo ainda está no ar.
    act(() => {
      result.current.setItens((atual) => atual.filter((item) => item.id !== 8))
    })
    expect(result.current.itens.map((item) => item.id)).toEqual([1, 2])

    await act(async () => {
      lenta.resolver(LISTA_A) // lista antiga, ainda com o id 8
      await promessa
    })

    expect(result.current.itens.map((item) => item.id)).toEqual([1, 2])
    expect(result.current.carregando).toBe(false)
    expect(result.current.erro).toBeNull()
    expect(carregar).toHaveBeenCalledTimes(2)
  })
})
