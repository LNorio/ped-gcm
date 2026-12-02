/**
 * Alvo pendente de foco (F1.23; padrão de F12.1, A4).
 *
 * `agendar(alvo)` guarda uma função que localiza o elemento a focar; ela é chamada uma única vez, depois
 * da próxima renderização de quem usa o hook — assim acha elementos que só existem após renderizar (o
 * "Remover" do próximo item, o campo de uma linha nova). Um novo `agendar` antes da renderização substitui
 * o anterior; `cancelar` descarta o pedido. Alvo que devolve `null`/`undefined` não move o foco.
 * `agendar` e `cancelar` mantêm a mesma identidade entre renderizações.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react'

export type AlvoFoco = () => HTMLElement | null | undefined

export interface FocoPendente {
  agendar: (alvo: AlvoFoco) => void
  cancelar: () => void
}

export function useFocoPendente(): FocoPendente {
  const alvoRef = useRef<AlvoFoco | null>(null)

  // Sem dependências: confere o pedido depois de cada renderização (commit).
  useEffect(() => {
    const alvo = alvoRef.current
    if (!alvo) return
    alvoRef.current = null
    alvo()?.focus()
  })

  const agendar = useCallback((alvo: AlvoFoco) => {
    alvoRef.current = alvo
  }, [])

  const cancelar = useCallback(() => {
    alvoRef.current = null
  }, [])

  return useMemo(() => ({ agendar, cancelar }), [agendar, cancelar])
}
