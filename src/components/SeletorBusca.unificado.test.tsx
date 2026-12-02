import { render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { usuarioRapido } from '../test/usuario'
import { SeletorBusca, type OpcaoSeletor } from './SeletorBusca'

/**
 * F1.22 (RNF-05, RNF-08) — refatoração: o `SeletorComponentes` de `FormularioIndicador.tsx` deixa de
 * existir e a composição do indicador passa a usar o `SeletorBusca` de `src/components/`, que fica como
 * o único dropdown com busca do sistema (Indicadores, Dashboards e Tipos).
 *
 * Interface pública do componente unificado (compatível com a atual; nada é removido):
 * - `OpcaoSeletor<Id extends string | number = string>` → `{ id: Id; nome: string; subtexto?: string | null;
 *   desabilitada?: boolean }`;
 * - `SeletorBuscaProps<Id extends string | number = string>` com `opcoes: OpcaoSeletor<Id>[]` e
 *   `onEscolher: (id: Id) => void` (demais props sem mudança: `textoBotao`, `aberto`, `onAlternar`,
 *   `onFechar?`, `rotuloBusca?`, `placeholderBusca?`, `busca?`, `onBusca?`, `rotuloLista`, `acaoInicial?`,
 *   `mensagemVazia`, `refBotao?`);
 * - `function SeletorBusca<Id extends string | number = string>(props: SeletorBuscaProps<Id>)`.
 *
 * Os ids numéricos dos apontamentos e dados externos chegam a `onEscolher` como números, sem conversão
 * para texto (o `SeletorComponentes` trabalhava com `number`; os dashboards e Tipos, com `string`).
 * Os comportamentos dos dois componentes (clique fora, Esc, Enter na busca, foco após escolher) já são
 * cobertos por `SeletorBusca.test.tsx` e pelos testes de Indicadores, Dashboards e Tipos, que não mudam.
 */
describe('F1.22 — SeletorBusca unificado (SeletorBusca + SeletorComponentes)', () => {
  const OPCOES_NUMERICAS: OpcaoSeletor<number>[] = [
    { id: 7, nome: 'Roteiro cumprido', subtexto: 'Comercial · Percentual' },
    { id: 12, nome: 'Treinamentos realizados', subtexto: 'RH · Número' },
  ]

  function ComIdsNumericos({ onEscolher }: { onEscolher: (id: number) => void }) {
    const [aberto, setAberto] = useState(false)
    const [busca, setBusca] = useState('')
    return (
      <SeletorBusca<number>
        textoBotao="Selecionar apontamento"
        aberto={aberto}
        onAlternar={() => setAberto((atual) => !atual)}
        onFechar={() => setAberto(false)}
        rotuloBusca="Buscar apontamento"
        busca={busca}
        onBusca={setBusca}
        rotuloLista="Apontamentos"
        opcoes={OPCOES_NUMERICAS}
        mensagemVazia={null}
        onEscolher={onEscolher}
      />
    )
  }

  const botao = () => screen.getByRole('button', { name: 'Selecionar apontamento' })
  const lista = () => screen.getByRole('listbox', { name: 'Apontamentos' })
  const opcao = (nome: string) => within(lista()).getByRole('option', { name: (texto) => texto.startsWith(nome) })

  it('com ids numéricos, onEscolher recebe o id como número (sem conversão para texto)', async () => {
    const user = usuarioRapido()
    const onEscolher = vi.fn<(id: number) => void>()
    render(<ComIdsNumericos onEscolher={onEscolher} />)

    await user.click(botao())
    await user.click(opcao('Treinamentos realizados'))

    expect(onEscolher).toHaveBeenCalledTimes(1)
    expect(onEscolher).toHaveBeenCalledWith(12)
    expect(typeof onEscolher.mock.calls[0][0]).toBe('number')
  })

  it('com ids numéricos, as opções mostram nome e subtexto, como no SeletorComponentes', async () => {
    const user = usuarioRapido()
    render(<ComIdsNumericos onEscolher={vi.fn()} />)

    await user.click(botao())

    const opcoes = within(lista()).getAllByRole('option')
    expect(opcoes).toHaveLength(2)
    expect(opcoes[0]).toHaveTextContent('Roteiro cumprido')
    expect(opcoes[0]).toHaveTextContent('Comercial · Percentual')
    expect(opcoes[1]).toHaveTextContent('Treinamentos realizados')
    expect(opcoes[1]).toHaveTextContent('RH · Número')
  })

  it('o botão anuncia a lista suspensa: aria-haspopup="listbox" e aria-expanded conforme o painel', async () => {
    const user = usuarioRapido()
    render(<ComIdsNumericos onEscolher={vi.fn()} />)

    expect(botao()).toHaveAttribute('aria-haspopup', 'listbox')
    expect(botao()).toHaveAttribute('aria-expanded', 'false')

    await user.click(botao())

    expect(botao()).toHaveAttribute('aria-expanded', 'true')
  })

  it('escolher com ids numéricos mantém o painel aberto e leva o foco à busca', async () => {
    const user = usuarioRapido()
    render(<ComIdsNumericos onEscolher={vi.fn()} />)

    await user.click(botao())
    await user.click(opcao('Roteiro cumprido'))

    expect(lista()).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Buscar apontamento' })).toHaveFocus()
  })
})
