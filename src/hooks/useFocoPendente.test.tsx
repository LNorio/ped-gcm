import { render, renderHook, screen } from '@testing-library/react'
import { useRef, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { usuarioRapido } from '../test/usuario'
import { useFocoPendente, type AlvoFoco } from './useFocoPendente'

/**
 * F1.23 (RNF-05, RNF-08) — refatoração: o padrão "alvo pendente de foco" (F12.1, A4), repetido em
 * `SeletorBusca`, `FormularioIndicador`, `SecaoIndicadores`, `SecaoVinculo` e `EditorFaixas`, vira o hook
 * `src/hooks/useFocoPendente.ts`.
 *
 * Interface:
 * - `export type AlvoFoco = () => HTMLElement | null | undefined`;
 * - `export interface FocoPendente { agendar: (alvo: AlvoFoco) => void; cancelar: () => void }`;
 * - `export function useFocoPendente(): FocoPendente`.
 *
 * Regras:
 * - `agendar(alvo)` guarda a função; depois da próxima renderização (commit) do componente que usa o hook,
 *   a função é chamada uma única vez e o elemento devolvido recebe o foco. Ela é chamada só nesse momento
 *   (não ao agendar), para achar elementos que só existem depois da renderização (ex.: o "Remover" do
 *   próximo item, o campo de uma linha nova);
 * - um novo `agendar` antes da renderização substitui o anterior (vale o último);
 * - `cancelar()` descarta o alvo agendado (ex.: clique fora e Esc no `SeletorBusca`);
 * - alvo que devolve `null`/`undefined` não move o foco nem gera erro, e o pedido é descartado;
 * - sem pedido agendado, renderizar não move o foco;
 * - `agendar` e `cancelar` mantêm a mesma identidade entre renderizações.
 *
 * Os usos reais continuam cobertos, sem mudança, pelos testes de foco: `SecoesDashboard.acessibilidade`,
 * `EditorFaixas.foco`, `FormularioIndicador.acessibilidade` e `SeletorBusca.test.tsx`.
 */
describe('F1.23 — useFocoPendente (alvo pendente de foco)', () => {
  /** Lista com "Adicionar" (foca o item novo, que só existe depois da renderização) e "Remover". */
  function Lista({ onAlvo }: { onAlvo?: (alvo: AlvoFoco) => AlvoFoco }) {
    const [itens, setItens] = useState<string[]>(['A'])
    const [contador, setContador] = useState(0)
    const listaRef = useRef<HTMLUListElement>(null)
    const outroRef = useRef<HTMLButtonElement>(null)
    const { agendar, cancelar } = useFocoPendente()
    const embrulhar = onAlvo ?? ((alvo: AlvoFoco) => alvo)

    function adicionar() {
      const novo = String.fromCharCode(65 + itens.length)
      agendar(embrulhar(() => listaRef.current?.querySelector<HTMLButtonElement>(`[aria-label="Item ${novo}"]`)))
      setItens((atual) => [...atual, novo])
    }

    return (
      <div>
        <ul ref={listaRef}>
          {itens.map((item) => (
            <li key={item}>
              <button type="button" aria-label={`Item ${item}`}>
                {item}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={adicionar}>
          Adicionar
        </button>
        <button type="button" ref={outroRef}>
          Outro
        </button>
        <button
          type="button"
          onClick={() => {
            agendar(() => listaRef.current?.querySelector<HTMLButtonElement>('[aria-label="Item A"]'))
            agendar(() => outroRef.current)
            setContador((c) => c + 1)
          }}
        >
          Agendar dois
        </button>
        <button
          type="button"
          onClick={() => {
            agendar(() => outroRef.current)
            cancelar()
            setContador((c) => c + 1)
          }}
        >
          Agendar e cancelar
        </button>
        <button
          type="button"
          onClick={() => {
            agendar(() => null)
            setContador((c) => c + 1)
          }}
        >
          Agendar nulo
        </button>
        <button
          type="button"
          onClick={() => {
            agendar(() => outroRef.current)
          }}
        >
          Agendar sem renderizar
        </button>
        <button type="button" onClick={() => setContador((c) => c + 1)}>
          Renderizar ({contador})
        </button>
      </div>
    )
  }

  const botao = (nome: string | RegExp) => screen.getByRole('button', { name: nome })

  it('depois da renderização, chama a função do alvo uma única vez e foca o elemento (mesmo que só exista após renderizar); renderizações seguintes não puxam o foco de volta', async () => {
    const user = usuarioRapido()
    const chamadas: number[] = []
    let itensNaChamada = -1
    render(
      <Lista
        onAlvo={(alvo) => () => {
          itensNaChamada = screen.getAllByRole('listitem').length
          chamadas.push(1)
          return alvo()
        }}
      />,
    )

    await user.click(botao('Adicionar'))
    expect(chamadas).toHaveLength(1)
    expect(itensNaChamada).toBe(2)
    expect(botao('Item B')).toHaveFocus()

    botao('Outro').focus()
    await user.click(botao(/^Renderizar/))

    expect(chamadas).toHaveLength(1)
    expect(botao('Item B')).not.toHaveFocus()
    expect(botao(/^Renderizar/)).toHaveFocus()
  })

  it('agendar duas vezes antes de renderizar: vale o último alvo', async () => {
    const user = usuarioRapido()
    render(<Lista />)

    await user.click(botao('Agendar dois'))

    expect(botao('Outro')).toHaveFocus()
  })

  it('cancelar descarta o alvo agendado: o foco não se move', async () => {
    const user = usuarioRapido()
    render(<Lista />)

    await user.click(botao('Agendar e cancelar'))

    expect(botao('Agendar e cancelar')).toHaveFocus()
    expect(botao('Outro')).not.toHaveFocus()
  })

  it('alvo que devolve null não move o foco nem gera erro, e o pedido é descartado; sem pedido, renderizar não move o foco', async () => {
    const user = usuarioRapido()
    const erro = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<Lista />)

    await user.click(botao('Agendar nulo'))
    expect(botao('Agendar nulo')).toHaveFocus()

    await user.click(botao(/^Renderizar/))
    await user.click(botao(/^Renderizar/))
    expect(botao(/^Renderizar/)).toHaveFocus()
    expect(erro).not.toHaveBeenCalled()
    erro.mockRestore()
  })

  it('sem renderização, o foco não se move; ele é aplicado na próxima renderização', async () => {
    const user = usuarioRapido()
    render(<Lista />)

    await user.click(botao('Agendar sem renderizar'))
    expect(botao('Agendar sem renderizar')).toHaveFocus()

    await user.click(botao(/^Renderizar/))
    expect(botao('Outro')).toHaveFocus()
  })

  it('agendar e cancelar mantêm a mesma identidade entre renderizações', () => {
    const { result, rerender } = renderHook(() => useFocoPendente())
    const { agendar, cancelar } = result.current

    rerender()

    expect(result.current.agendar).toBe(agendar)
    expect(result.current.cancelar).toBe(cancelar)
  })
})

/**
 * F1.23 (RNF-05, RNF-08) — refatoração: os 5 arquivos que repetiam o padrão "alvo pendente de foco"
 * (ref com o alvo + `useEffect` sem dependências que foca e limpa) passam a usar `useFocoPendente`, de
 * `src/hooks/useFocoPendente.ts`.
 *
 * Teste estático: lê o texto dos arquivos (sem executá-los). O comportamento de cada uso continua coberto,
 * sem mudança, por `SeletorBusca.test.tsx`, `SecoesDashboard.acessibilidade.test.tsx`,
 * `EditorFaixas.foco.test.tsx` e `FormularioIndicador.acessibilidade.test.tsx`.
 */
const FONTES = import.meta.glob<string>(
  [
    '/src/components/SeletorBusca.tsx',
    '/src/pages/indicadores/FormularioIndicador.tsx',
    '/src/pages/dashboards/SecaoIndicadores.tsx',
    '/src/pages/dashboards/SecaoVinculo.tsx',
    '/src/pages/faixas/EditorFaixas.tsx',
  ],
  { query: '?raw', import: 'default', eager: true },
)

const ARQUIVOS = Object.keys(FONTES).sort()

/** Importa `useFocoPendente` de src/hooks/useFocoPendente (caminho relativo a partir do arquivo). */
const IMPORTA_HOOK = /import\s*\{[^}]*\buseFocoPendente\b[^}]*\}\s*from\s*['"](?:\.\.\/)+hooks\/useFocoPendente['"]/

/** Refs do padrão antigo: `focoPendenteRef` e `focoAposRemoverRef`. */
const REF_ANTIGA = /\b(focoPendenteRef|focoAposRemoverRef)\b/

describe('F1.23 — useFocoPendente no lugar do padrão repetido de "alvo pendente de foco"', () => {
  it('a varredura encontra os 5 arquivos', () => {
    expect(ARQUIVOS).toHaveLength(5)
  })

  it.each(ARQUIVOS)('%s importa useFocoPendente de src/hooks/ e não mantém a ref própria do alvo pendente (focoPendenteRef / focoAposRemoverRef)', (arquivo) => {
    expect(IMPORTA_HOOK.test(FONTES[arquivo]), `${arquivo} deve importar { useFocoPendente } de src/hooks/useFocoPendente`).toBe(true)
    const linhas = FONTES[arquivo].split(/\r?\n/).filter((linha) => REF_ANTIGA.test(linha)).map((linha) => linha.trim())
    expect(linhas).toEqual([])
  })
})
