import { render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { usuarioRapido } from '../test/usuario'
import { SeletorBusca, type AcaoSeletor, type OpcaoSeletor } from './SeletorBusca'

const OPCOES: OpcaoSeletor[] = [
  { id: '1', nome: 'Cobertura de visitas', subtexto: '100% · ainda não usado' },
  { id: '3', nome: 'Vendas por zona', subtexto: 'Indisponível: dado externo por zona', desabilitada: true },
  { id: '2', nome: 'Faturamento líquido mensal', subtexto: 'R$ 1.000,00' },
]

/**
 * F12.9 (RNF-05, item M12 da revisão de acessibilidade de 24/11/2026) — `SeletorBusca` (dropdown próprio
 * com busca usado nos formulários de dashboard e de vínculo) com o padrão `listbox`/`option` completo:
 *
 * - o botão tem `aria-controls` = id do `listbox` enquanto o painel está aberto;
 * - cada opção tem `aria-selected` (as opções listadas são as ainda não escolhidas: `"false"`);
 * - com o foco na busca (ou no botão, quando não há busca), ↓ ativa a primeira opção habilitada
 *   (a opção de ação, como "Selecionar todas as filiais (N)", conta como a primeira); ↓/↑ movem a opção
 *   ativa pulando as desabilitadas;
 * - Enter escolhe a opção ativa (`onEscolher(id)` ou `acaoInicial.onEscolher()`); o Enter na busca
 *   continua sem enviar o formulário em volta;
 * - "opção ativa" = a opção com o foco (foco itinerante) ou a indicada por `aria-activedescendant` do
 *   elemento focado; as duas formas são aceitas.
 *
 * As props do componente não mudam.
 */
describe('F12.9 — SeletorBusca: listbox/option com teclado (M12)', () => {
  function Controlado({
    comBusca = true,
    acaoInicial = null,
    onEscolher,
  }: {
    comBusca?: boolean
    acaoInicial?: AcaoSeletor | null
    onEscolher: (id: string) => void
  }) {
    const [aberto, setAberto] = useState(false)
    const [busca, setBusca] = useState('')
    return (
      <SeletorBusca
        textoBotao="Selecionar indicador"
        aberto={aberto}
        onAlternar={() => setAberto((atual) => !atual)}
        onFechar={() => setAberto(false)}
        rotuloBusca={comBusca ? 'Buscar indicador' : undefined}
        busca={busca}
        onBusca={setBusca}
        rotuloLista="Indicadores"
        opcoes={OPCOES}
        acaoInicial={acaoInicial}
        mensagemVazia={null}
        onEscolher={onEscolher}
      />
    )
  }

  const botao = () => screen.getByRole('button', { name: 'Selecionar indicador' })
  const lista = () => screen.getByRole('listbox', { name: 'Indicadores' })
  const opcao = (rotulo: string) => within(lista()).getByRole('option', { name: (nome) => nome.startsWith(rotulo) })

  function opcaoAtiva(): HTMLElement | null {
    const ativo = document.activeElement as HTMLElement | null
    if (!ativo || ativo === document.body) return null
    if (ativo.getAttribute('role') === 'option') return ativo
    const id = ativo.getAttribute('aria-activedescendant')
    return id ? document.getElementById(id) : null
  }

  it('o botão aponta para a lista aberta por aria-controls', async () => {
    const user = usuarioRapido()
    render(<Controlado onEscolher={vi.fn()} />)

    await user.click(botao())

    const id = lista().getAttribute('id')
    expect(id).toBeTruthy()
    expect(botao()).toHaveAttribute('aria-controls', id)
  })

  it('as opções têm aria-selected', async () => {
    const user = usuarioRapido()
    render(<Controlado onEscolher={vi.fn()} />)

    await user.click(botao())

    for (const item of within(lista()).getAllByRole('option')) {
      expect(item).toHaveAttribute('aria-selected', 'false')
    }
  })

  it('na busca, ↓ ativa a primeira opção e Enter a escolhe', async () => {
    const user = usuarioRapido()
    const onEscolher = vi.fn<(id: string) => void>()
    render(<Controlado onEscolher={onEscolher} />)

    await user.click(botao())
    await user.click(screen.getByRole('searchbox', { name: 'Buscar indicador' }))
    await user.keyboard('{ArrowDown}')

    expect(opcaoAtiva()).toBe(opcao('Cobertura de visitas'))

    await user.keyboard('{Enter}')

    expect(onEscolher).toHaveBeenCalledTimes(1)
    expect(onEscolher).toHaveBeenCalledWith('1')
  })

  it('↓ pula a opção desabilitada e ↑ volta para a anterior habilitada', async () => {
    const user = usuarioRapido()
    const onEscolher = vi.fn<(id: string) => void>()
    render(<Controlado onEscolher={onEscolher} />)

    await user.click(botao())
    await user.click(screen.getByRole('searchbox', { name: 'Buscar indicador' }))
    await user.keyboard('{ArrowDown}')
    await user.keyboard('{ArrowDown}')

    expect(opcaoAtiva()).toBe(opcao('Faturamento líquido mensal'))

    await user.keyboard('{ArrowUp}')

    expect(opcaoAtiva()).toBe(opcao('Cobertura de visitas'))
    expect(onEscolher).not.toHaveBeenCalled()
  })

  it('Enter na opção ativa depois de navegar escolhe a opção certa', async () => {
    const user = usuarioRapido()
    const onEscolher = vi.fn<(id: string) => void>()
    render(<Controlado onEscolher={onEscolher} />)

    await user.click(botao())
    await user.click(screen.getByRole('searchbox', { name: 'Buscar indicador' }))
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')

    expect(onEscolher).toHaveBeenCalledTimes(1)
    expect(onEscolher).toHaveBeenCalledWith('2')
  })

  it('o Enter na busca não envia o formulário em volta', async () => {
    const user = usuarioRapido()
    const onEscolher = vi.fn<(id: string) => void>()
    const onSubmit = vi.fn((evento: { preventDefault: () => void }) => evento.preventDefault())
    render(
      <form onSubmit={onSubmit}>
        <Controlado onEscolher={onEscolher} />
      </form>,
    )

    await user.click(botao())
    await user.click(screen.getByRole('searchbox', { name: 'Buscar indicador' }))
    await user.keyboard('{ArrowDown}{Enter}')

    expect(onEscolher).toHaveBeenCalledWith('1')
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('sem busca: com o foco no botão e a lista aberta, ↓ ativa a primeira opção e Enter a escolhe', async () => {
    const user = usuarioRapido()
    const onEscolher = vi.fn<(id: string) => void>()
    render(<Controlado comBusca={false} onEscolher={onEscolher} />)

    await user.click(botao())
    expect(botao()).toHaveFocus()
    await user.keyboard('{ArrowDown}')

    expect(opcaoAtiva()).toBe(opcao('Cobertura de visitas'))

    await user.keyboard('{Enter}')

    expect(onEscolher).toHaveBeenCalledWith('1')
  })

  it('com opção de ação ("Selecionar todas"), ela é a primeira ativada pelo ↓ e o Enter a executa', async () => {
    const user = usuarioRapido()
    const onEscolher = vi.fn<(id: string) => void>()
    const onAcao = vi.fn()
    render(<Controlado comBusca={false} acaoInicial={{ nome: 'Selecionar todas (2)', onEscolher: onAcao }} onEscolher={onEscolher} />)

    await user.click(botao())
    await user.keyboard('{ArrowDown}')

    expect(opcaoAtiva()).toBe(opcao('Selecionar todas (2)'))

    await user.keyboard('{Enter}')

    expect(onAcao).toHaveBeenCalledTimes(1)
    expect(onEscolher).not.toHaveBeenCalled()
  })
})
