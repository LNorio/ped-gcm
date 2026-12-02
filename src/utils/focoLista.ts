/**
 * Foco itinerante em listas `listbox`/`option` (F12.9, M12), usado pelo `SeletorBusca` e pela lista de
 * tipo da `SecaoVinculo`.
 */

/** Opções habilitadas de uma lista `listbox`, na ordem exibida. */
function opcoesHabilitadas(lista: HTMLElement | null): HTMLElement[] {
  if (!lista) return []
  return Array.from(lista.querySelectorAll<HTMLElement>('[role="option"]')).filter(
    (opcao) => !opcao.hasAttribute('disabled') && opcao.getAttribute('aria-disabled') !== 'true',
  )
}

/**
 * Foco itinerante numa lista `listbox` (F12.9, M12): move o foco para a opção habilitada vizinha da que tem
 * o foco (`passo` 1 = próxima, -1 = anterior), sem dar a volta. Se o foco não está numa opção da lista, vai
 * para `inicial` (quando habilitada) ou para a primeira opção habilitada. Devolve `false` quando não há
 * para onde ir (ex.: ↑ na primeira opção), para quem chama decidir o que fazer.
 */
export function moverFocoNaLista(lista: HTMLElement | null, passo: 1 | -1, inicial?: HTMLElement | null): boolean {
  const opcoes = opcoesHabilitadas(lista)
  if (opcoes.length === 0) return false
  const atual = opcoes.indexOf(document.activeElement as HTMLElement)
  if (atual < 0) {
    const alvo = inicial && opcoes.includes(inicial) ? inicial : opcoes[0]
    alvo.focus()
    return true
  }
  const proxima = opcoes[atual + passo]
  if (!proxima) return false
  proxima.focus()
  return true
}
