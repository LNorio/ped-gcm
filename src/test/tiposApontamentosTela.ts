/**
 * Auxiliares dos testes das telas de Tipos (F3.4 e F3.5) e de Apontamentos (F4.x).
 *
 * - `segurarChamada`: segura chamadas de uma rota do fetch simulado até `liberar()` (ex.: o POST para
 *   verificar o botão desabilitado, ou as recargas do GET para verificar a tabela visível).
 * - `trocarResposta`: troca a resposta de um método depois de a rota original ter sido executada (a
 *   gravação na API com estado acontece; só o corpo devolvido muda).
 * - `aguardarListasDoDialogo` e `escolherVinculo`: abrem e usam os seletores "Grupos vinculados" e
 *   "Usuários vinculados" dos diálogos de tipo.
 */
import { screen, waitFor, within } from '@testing-library/react'
import { expect } from 'vitest'
import type { FetchFalso } from './apiFalsa'
import type { Usuario } from './usuario'

function metodoECaminho(entrada: Parameters<typeof fetch>[0], init: RequestInit | undefined) {
  const metodo = (init?.method ?? 'GET').toUpperCase()
  const texto = typeof entrada === 'string' ? entrada : entrada instanceof URL ? entrada.href : entrada.url
  return `${metodo} ${new URL(texto, 'http://localhost').pathname}`
}

/**
 * Segura as respostas das chamadas `chave` ("MÉTODO /caminho") a partir da `aPartirDa`-ésima (1 = todas)
 * até `liberar()`.
 * Pode ser aplicado mais de uma vez (cada chamada envolve a implementação atual do fetch simulado).
 */
export function segurarChamada(fetchFalso: FetchFalso, chave: string, aPartirDa = 1) {
  const original = fetchFalso.getMockImplementation()!
  let liberar: () => void = () => {}
  const portao = new Promise<void>((resolve) => {
    liberar = resolve
  })
  let feitas = 0
  fetchFalso.mockImplementation(async (entrada, init) => {
    // A rota original roda na hora (a chamada fica registrada e a API com estado grava); só a
    // resposta espera o portão.
    const resposta = original(entrada, init)
    if (metodoECaminho(entrada, init) === chave) {
      feitas += 1
      if (feitas >= aPartirDa) await portao
    }
    return resposta
  })
  return { liberar: () => liberar(), feitas: () => feitas }
}

/** Depois de executar a rota original, devolve `nova()` no lugar da resposta das chamadas `metodo`. */
export function trocarResposta(fetchFalso: FetchFalso, metodo: string, nova: () => Response) {
  const original = fetchFalso.getMockImplementation()!
  fetchFalso.mockImplementation(async (entrada, init) => {
    const resposta = await original(entrada, init)
    return (init?.method ?? 'GET').toUpperCase() === metodo ? nova() : resposta
  })
}

/** Espera o diálogo `titulo` carregar as listas de grupos e usuários e o devolve. */
export async function aguardarListasDoDialogo(titulo: string): Promise<HTMLElement> {
  const dialogo = screen.getByRole('dialog', { name: titulo })
  await within(dialogo).findByRole('button', { name: 'Selecionar grupo' })
  await waitFor(() => expect(within(dialogo).queryByText('Carregando grupos e usuários…')).not.toBeInTheDocument())
  return dialogo
}

/** Escolhe, no seletor `campo`, a opção cujo nome começa por `rotulo` (abre a lista se estiver fechada). */
export async function escolherVinculo(
  user: Usuario,
  dialogo: HTMLElement,
  campo: 'Grupos vinculados' | 'Usuários vinculados',
  rotulo: string,
) {
  const grupo = within(dialogo).getByRole('group', { name: campo })
  const botao = campo === 'Grupos vinculados' ? 'Selecionar grupo' : 'Selecionar usuário'
  if (within(grupo).queryByRole('listbox') === null) await user.click(within(grupo).getByRole('button', { name: botao }))
  await user.click(within(grupo).getByRole('option', { name: (nome) => nome.startsWith(rotulo) }))
}

/** Célula "Grupos vinculados" (3ª coluna) da linha do tipo `nome` na tabela de tipos. */
export function celulaGruposDoTipo(nome: string): HTMLElement {
  return within(screen.getByRole('cell', { name: nome }).closest('tr')!).getAllByRole('cell')[2]
}
