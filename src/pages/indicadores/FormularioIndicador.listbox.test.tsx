import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { paraApontamento, paraDadoExterno } from '../../services/adaptadores'
import {
  APONTAMENTO_CHAMADOS_API,
  APONTAMENTO_ROTEIRO_API,
  APONTAMENTO_TREINAMENTOS_API,
} from '../../test/apontamentosFalsos'
import { DADO_CHAMADOS_API, DADO_FATURAMENTO_API, DADO_VOLUME_API } from '../../test/dadosExternosFalsos'
import { usuarioRapido } from '../../test/usuario'
import type { Apontamento, DadoExterno, NovoIndicador } from '../../types/dominio'
import { FormularioIndicador } from './FormularioIndicador'

const APONTAMENTOS: Apontamento[] = [APONTAMENTO_ROTEIRO_API, APONTAMENTO_TREINAMENTOS_API, APONTAMENTO_CHAMADOS_API].map(paraApontamento)
const DADOS_EXTERNOS: DadoExterno[] = [DADO_FATURAMENTO_API, DADO_CHAMADOS_API, DADO_VOLUME_API].map(paraDadoExterno)

/**
 * F12.9 (RNF-05, item M12 da revisão de acessibilidade de 24/11/2026) — dropdowns próprios da composição
 * do indicador ("Selecionar apontamento" e "Selecionar dado externo") com o padrão `listbox`/`option`:
 * `aria-controls` no botão aberto, `aria-selected` nas opções, ↓/↑ movem a opção ativa a partir da busca
 * e Enter escolhe a opção ativa. "Opção ativa" = a opção com o foco ou a indicada por
 * `aria-activedescendant` do elemento focado.
 */
describe('F12.9 — FormularioIndicador: listbox/option com teclado nos seletores de componentes (M12)', () => {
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
  const listaApontamentos = () => within(grupoApontamentos()).getByRole('listbox', { name: 'Apontamentos' })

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

  it('o botão "Selecionar apontamento" aponta para a lista aberta por aria-controls e as opções têm aria-selected', async () => {
    const user = usuarioRapido()
    renderizar()

    await user.click(botaoApontamento())

    const id = listaApontamentos().getAttribute('id')
    expect(id).toBeTruthy()
    expect(botaoApontamento()).toHaveAttribute('aria-controls', id)
    for (const item of within(listaApontamentos()).getAllByRole('option')) {
      expect(item).toHaveAttribute('aria-selected', 'false')
    }
  })

  it('na busca "Buscar apontamento", ↓/↑ movem a opção ativa e Enter escolhe a ativa', async () => {
    const user = usuarioRapido()
    renderizar()

    await user.click(botaoApontamento())
    await user.click(within(grupoApontamentos()).getByRole('searchbox', { name: 'Buscar apontamento' }))
    const opcoes = within(listaApontamentos()).getAllByRole('option')
    const nomeSegunda = nomeDaOpcao(opcoes[1], APONTAMENTOS.map((a) => a.nome))

    await user.keyboard('{ArrowDown}')
    expect(opcaoAtiva()).toBe(opcoes[0])
    await user.keyboard('{ArrowDown}')
    expect(opcaoAtiva()).toBe(opcoes[1])
    await user.keyboard('{ArrowUp}{ArrowDown}')
    expect(opcaoAtiva()).toBe(opcoes[1])

    await user.keyboard('{Enter}')

    expect(screen.getByRole('button', { name: `Remover ${nomeSegunda}` })).toBeInTheDocument()
  })

  it('"Selecionar dado externo": ↓ na busca ativa o primeiro dado e Enter o escolhe', async () => {
    const user = usuarioRapido()
    renderizar()

    await user.click(within(grupoDadoExterno()).getByRole('button', { name: 'Selecionar dado externo' }))
    const lista = within(grupoDadoExterno()).getByRole('listbox', { name: 'Dados externos' })
    const busca = within(grupoDadoExterno()).getByRole('searchbox')
    await user.click(busca)
    const primeira = within(lista).getAllByRole('option')[0]
    const nome = nomeDaOpcao(primeira, DADOS_EXTERNOS.map((d) => d.nome))

    await user.keyboard('{ArrowDown}')
    expect(opcaoAtiva()).toBe(primeira)

    await user.keyboard('{Enter}')

    expect(screen.getByRole('button', { name: `Remover ${nome}` })).toBeInTheDocument()
  })
})
