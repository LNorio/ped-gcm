import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { paraApontamento, paraDadoExterno } from '../../services/adaptadores'
import {
  APONTAMENTO_CHAMADOS_API,
  APONTAMENTO_ROTEIRO_API,
  APONTAMENTO_TREINAMENTOS_API,
} from '../../test/apontamentosFalsos'
import { DADO_CHAMADOS_API, DADO_FATURAMENTO_API, DADO_VOLUME_API } from '../../test/dadosExternosFalsos'
import { type Usuario, usuarioRapido } from '../../test/usuario'
import type { Apontamento, DadoExterno, NovoIndicador } from '../../types/dominio'
import { FormularioIndicador } from './FormularioIndicador'

const APONTAMENTOS: Apontamento[] = [APONTAMENTO_ROTEIRO_API, APONTAMENTO_TREINAMENTOS_API, APONTAMENTO_CHAMADOS_API].map(paraApontamento)
const DADOS_EXTERNOS: DadoExterno[] = [DADO_FATURAMENTO_API, DADO_CHAMADOS_API, DADO_VOLUME_API].map(paraDadoExterno)

/**
 * Acessibilidade da composição do indicador (`FormularioIndicador`, RNF-05).
 *
 * F12.1 (A4, revisão de 24/11/2026) — foco ao escolher e remover componentes; antes, o elemento focado era
 * desmontado e o foco caía no `<body>`:
 * - escolher um apontamento (o painel continua aberto) → foco na busca "Buscar apontamento";
 * - escolher o dado externo (o painel fecha e o gatilho some, porque só cabe um) → foco no "Remover {nome}";
 * - remover → foco no "Remover" do próximo item; sem próximo, no do anterior; sem itens, no gatilho do
 *   dropdown ("Selecionar apontamento" ou "Selecionar dado externo").
 *
 * F12.9 (M12) — dropdowns com o padrão `listbox`/`option`: `aria-controls` no botão aberto,
 * `aria-selected` nas opções, ↓/↑ movem a opção ativa a partir da busca e Enter escolhe a ativa. "Opção
 * ativa" = a opção com o foco ou a indicada por `aria-activedescendant` do elemento focado.
 */
describe('F12.1 e F12.9 — FormularioIndicador: foco ao escolher e remover componentes (A4) e listbox com teclado (M12)', () => {
  function renderizar() {
    render(
      <FormularioIndicador
        apontamentos={APONTAMENTOS}
        dadosExternos={DADOS_EXTERNOS}
        carregandoComponentes={false}
        erroComponentes={null}
        salvando={false}
        erro={null}
        onSalvar={vi.fn<(dados: NovoIndicador) => void>()}
        onCancelar={vi.fn()}
      />,
    )
  }

  const grupoApontamentos = () => screen.getByRole('group', { name: 'Apontamentos' })
  const grupoDadoExterno = () => screen.getByRole('group', { name: 'Dado externo' })
  const botaoApontamento = () => within(grupoApontamentos()).getByRole('button', { name: 'Selecionar apontamento' })
  const botaoDadoExterno = () => within(grupoDadoExterno()).getByRole('button', { name: 'Selecionar dado externo' })
  const listaApontamentos = () => within(grupoApontamentos()).getByRole('listbox', { name: 'Apontamentos' })
  const buscaApontamento = () => within(grupoApontamentos()).getByRole('searchbox', { name: 'Buscar apontamento' })
  const opcao = (lista: HTMLElement, rotulo: string) =>
    within(lista).getByRole('option', { name: (nomeOpcao) => nomeOpcao.startsWith(rotulo) })
  const remover = (nome: string) => screen.getByRole('button', { name: `Remover ${nome}` })

  function opcaoAtiva(): HTMLElement | null {
    const ativo = document.activeElement as HTMLElement | null
    if (!ativo || ativo === document.body) return null
    if (ativo.getAttribute('role') === 'option') return ativo
    const id = ativo.getAttribute('aria-activedescendant')
    return id ? document.getElementById(id) : null
  }

  /** Nome do apontamento ou dado externo exibido na opção (a opção traz também o subtexto). */
  function nomeDaOpcao(elemento: HTMLElement, nomes: string[]): string {
    const nome = nomes.find((candidato) => (elemento.textContent ?? '').startsWith(candidato))
    if (!nome) throw new Error(`Opção inesperada: ${elemento.textContent}`)
    return nome
  }

  async function escolherApontamento(user: Usuario, rotulo: string) {
    if (within(grupoApontamentos()).queryByRole('listbox') === null) await user.click(botaoApontamento())
    await user.click(opcao(listaApontamentos(), rotulo))
  }

  it('F12.1 — apontamentos: escolher (clique ou Enter) leva o foco à busca; remover (clique ou Enter) vai ao próximo, ao anterior (sem próximo) e ao gatilho (sem itens)', async () => {
    const user = usuarioRapido()
    renderizar()

    await escolherApontamento(user, 'Roteiro de visitas elaborado')
    expect(listaApontamentos()).toBeInTheDocument()
    expect(buscaApontamento()).toHaveFocus()

    opcao(listaApontamentos(), 'Horas de treinamento realizadas').focus()
    await user.keyboard('{Enter}')
    expect(within(grupoApontamentos()).getByRole('list', { name: 'Apontamentos escolhidos' })).toHaveTextContent(
      'Horas de treinamento realizadas',
    )
    expect(buscaApontamento()).toHaveFocus()

    await escolherApontamento(user, 'Chamados resolvidos no prazo')

    await user.click(remover('Roteiro de visitas elaborado'))
    expect(remover('Horas de treinamento realizadas')).toHaveFocus()

    await user.click(remover('Chamados resolvidos no prazo'))
    expect(remover('Horas de treinamento realizadas')).toHaveFocus()

    remover('Horas de treinamento realizadas').focus()
    await user.keyboard('{Enter}')
    expect(within(grupoApontamentos()).getByText('Nenhum apontamento selecionado.')).toBeInTheDocument()
    expect(botaoApontamento()).toHaveFocus()
  })

  it('F12.1 — dado externo: escolher leva o foco ao "Remover {nome}" (o gatilho some); remover leva o foco ao gatilho, que volta', async () => {
    const user = usuarioRapido()
    renderizar()

    await user.click(botaoDadoExterno())
    await user.click(opcao(within(grupoDadoExterno()).getByRole('listbox', { name: 'Dados externos' }), 'Faturamento líquido'))
    expect(within(grupoDadoExterno()).queryByRole('button', { name: 'Selecionar dado externo' })).not.toBeInTheDocument()
    expect(remover('Faturamento líquido')).toHaveFocus()

    await user.click(remover('Faturamento líquido'))
    expect(botaoDadoExterno()).toHaveFocus()
  })

  it('F12.9 — "Selecionar apontamento": aria-controls e aria-selected; na busca, ↓/↑ movem a opção ativa e Enter escolhe a ativa', async () => {
    const user = usuarioRapido()
    renderizar()

    await user.click(botaoApontamento())
    const id = listaApontamentos().getAttribute('id')
    expect(id).toBeTruthy()
    expect(botaoApontamento()).toHaveAttribute('aria-controls', id)
    for (const item of within(listaApontamentos()).getAllByRole('option')) {
      expect(item).toHaveAttribute('aria-selected', 'false')
    }

    await user.click(buscaApontamento())
    const opcoes = within(listaApontamentos()).getAllByRole('option')
    const nomeSegunda = nomeDaOpcao(opcoes[1], APONTAMENTOS.map((a) => a.nome))
    await user.keyboard('{ArrowDown}')
    expect(opcaoAtiva()).toBe(opcoes[0])
    await user.keyboard('{ArrowDown}')
    expect(opcaoAtiva()).toBe(opcoes[1])
    await user.keyboard('{ArrowUp}{ArrowDown}')
    expect(opcaoAtiva()).toBe(opcoes[1])

    await user.keyboard('{Enter}')

    expect(remover(nomeSegunda)).toBeInTheDocument()
  })

  it('F12.9 — "Selecionar dado externo": ↓ na busca ativa o primeiro dado e Enter o escolhe', async () => {
    const user = usuarioRapido()
    renderizar()

    await user.click(botaoDadoExterno())
    const lista = within(grupoDadoExterno()).getByRole('listbox', { name: 'Dados externos' })
    await user.click(within(grupoDadoExterno()).getByRole('searchbox'))
    const primeira = within(lista).getAllByRole('option')[0]
    const nome = nomeDaOpcao(primeira, DADOS_EXTERNOS.map((d) => d.nome))

    await user.keyboard('{ArrowDown}')
    expect(opcaoAtiva()).toBe(primeira)
    await user.keyboard('{Enter}')

    expect(remover(nome)).toBeInTheDocument()
  })
})
