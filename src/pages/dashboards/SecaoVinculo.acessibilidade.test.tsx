import { render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { CARGOS_VINCULO, COLABORADORES_VINCULO, FILIAIS_VINCULO } from '../../test/dashboardsFalsos'
import { usuarioRapido } from '../../test/usuario'
import type { VinculoFormulario } from './regrasDashboard'
import { SecaoVinculo } from './SecaoVinculo'

/**
 * F12.9 (RNF-05, itens M12 e M13 da revisão de acessibilidade de 24/11/2026) — lista "Tipo de vínculo"
 * da `SecaoVinculo`.
 *
 * M13 — nome acessível do botão: antes, o `aria-label` "Tipo de vínculo do dashboard" substituía o texto
 * visível, e o leitor de tela não anunciava o tipo escolhido. Regra: o nome acessível do botão começa por
 * "Tipo de vínculo do dashboard" e contém o tipo escolhido (ex.: "Tipo de vínculo do dashboard: Filiais");
 * acompanha a troca de tipo. A lista (`listbox`) continua com o nome "Tipo de vínculo do dashboard".
 *
 * M12 — papéis `listbox`/`option` com teclado: o botão tem `aria-controls` = id da lista aberta; a opção
 * do tipo escolhido tem `aria-selected="true"` e as demais `"false"`; com o foco no botão fechado, ↓ abre
 * a lista com a opção do tipo escolhido ativa; ↓/↑ movem a opção ativa (pulando as desabilitadas, F7.17);
 * Enter escolhe a opção ativa, fecha a lista e devolve o foco ao botão (F12.1).
 * "Opção ativa" = a opção com o foco (foco itinerante) ou a indicada por `aria-activedescendant` do
 * elemento focado; as duas formas são aceitas.
 */
describe('F12.9 — SecaoVinculo: nome acessível e teclado da lista "Tipo de vínculo" (M12, M13)', () => {
  function Controlado({ inicial, onChange, travarEmFiliais }: { inicial: VinculoFormulario; onChange?: (v: VinculoFormulario) => void; travarEmFiliais?: boolean }) {
    const [valor, setValor] = useState(inicial)
    return (
      <SecaoVinculo
        valor={valor}
        onChange={(novo) => {
          onChange?.(novo)
          setValor(novo)
        }}
        filiais={FILIAIS_VINCULO}
        cargos={CARGOS_VINCULO}
        colaboradores={COLABORADORES_VINCULO}
        travarEmFiliais={travarEmFiliais}
      />
    )
  }

  const botaoTipo = () => screen.getByRole('button', { name: /^Tipo de vínculo do dashboard/ })
  const listaTipos = () => screen.getByRole('listbox', { name: 'Tipo de vínculo do dashboard' })
  const opcao = (rotulo: string) => within(listaTipos()).getByRole('option', { name: (nome) => nome.startsWith(rotulo) })

  /** Opção ativa: a focada (foco itinerante) ou a apontada por `aria-activedescendant` do elemento focado. */
  function opcaoAtiva(): HTMLElement | null {
    const ativo = document.activeElement as HTMLElement | null
    if (!ativo || ativo === document.body) return null
    if (ativo.getAttribute('role') === 'option') return ativo
    const id = ativo.getAttribute('aria-activedescendant')
    return id ? document.getElementById(id) : null
  }

  describe('M13 — nome acessível do botão', () => {
    it('o nome acessível começa por "Tipo de vínculo do dashboard" e contém o tipo escolhido', () => {
      render(<Controlado inicial={{ tipo: 'cargos', itens: [] }} />)

      expect(botaoTipo()).toHaveAccessibleName(/^Tipo de vínculo do dashboard/)
      expect(botaoTipo()).toHaveAccessibleName(/Cargos de colaboradores/)
    })

    it.each([
      ['filiais', 'Filiais'],
      ['colaboradores', 'Colaboradores específicos'],
    ] as const)('com o tipo "%s", o nome acessível contém "%s"', (tipo, rotulo) => {
      render(<Controlado inicial={{ tipo, itens: [] }} />)

      expect(botaoTipo()).toHaveAccessibleName(new RegExp(`^Tipo de vínculo do dashboard.*${rotulo}`))
    })

    it('o nome acessível acompanha a troca de tipo', async () => {
      const user = usuarioRapido()
      render(<Controlado inicial={{ tipo: 'cargos', itens: [] }} />)

      await user.click(botaoTipo())
      await user.click(opcao('Filiais'))

      expect(botaoTipo()).toHaveAccessibleName(/Filiais/)
      expect(botaoTipo()).not.toHaveAccessibleName(/Cargos de colaboradores/)
    })

    it('a lista aberta continua com o nome "Tipo de vínculo do dashboard"', async () => {
      const user = usuarioRapido()
      render(<Controlado inicial={{ tipo: 'cargos', itens: [] }} />)

      await user.click(botaoTipo())

      expect(listaTipos()).toBeInTheDocument()
    })
  })

  describe('M12 — listbox/option e teclado', () => {
    it('o botão aponta para a lista aberta por aria-controls', async () => {
      const user = usuarioRapido()
      render(<Controlado inicial={{ tipo: 'cargos', itens: [] }} />)

      await user.click(botaoTipo())

      const id = listaTipos().getAttribute('id')
      expect(id).toBeTruthy()
      expect(botaoTipo()).toHaveAttribute('aria-controls', id)
    })

    it('a opção do tipo escolhido tem aria-selected="true" e as demais "false"', async () => {
      const user = usuarioRapido()
      render(<Controlado inicial={{ tipo: 'colaboradores', itens: [] }} />)

      await user.click(botaoTipo())

      expect(opcao('Colaboradores específicos')).toHaveAttribute('aria-selected', 'true')
      expect(opcao('Filiais')).toHaveAttribute('aria-selected', 'false')
      expect(opcao('Cargos de colaboradores')).toHaveAttribute('aria-selected', 'false')
    })

    it('↓ no botão fechado abre a lista com a opção do tipo escolhido ativa', async () => {
      const user = usuarioRapido()
      render(<Controlado inicial={{ tipo: 'cargos', itens: [] }} />)

      botaoTipo().focus()
      await user.keyboard('{ArrowDown}')

      expect(listaTipos()).toBeInTheDocument()
      expect(botaoTipo()).toHaveAttribute('aria-expanded', 'true')
      expect(opcaoAtiva()).toBe(opcao('Cargos de colaboradores'))
    })

    it('↓ e ↑ movem a opção ativa entre as opções, sem trocar o tipo', async () => {
      const user = usuarioRapido()
      const onChange = vi.fn<(valor: VinculoFormulario) => void>()
      render(<Controlado inicial={{ tipo: 'filiais', itens: [] }} onChange={onChange} />)

      botaoTipo().focus()
      await user.keyboard('{ArrowDown}')
      expect(opcaoAtiva()).toBe(opcao('Filiais'))

      await user.keyboard('{ArrowDown}')
      expect(opcaoAtiva()).toBe(opcao('Cargos de colaboradores'))

      await user.keyboard('{ArrowDown}')
      expect(opcaoAtiva()).toBe(opcao('Colaboradores específicos'))

      await user.keyboard('{ArrowUp}')
      expect(opcaoAtiva()).toBe(opcao('Cargos de colaboradores'))

      expect(onChange).not.toHaveBeenCalled()
      expect(listaTipos()).toBeInTheDocument()
    })

    it('Enter escolhe a opção ativa, fecha a lista e devolve o foco ao botão', async () => {
      const user = usuarioRapido()
      const onChange = vi.fn<(valor: VinculoFormulario) => void>()
      render(<Controlado inicial={{ tipo: 'filiais', itens: [] }} onChange={onChange} />)

      botaoTipo().focus()
      await user.keyboard('{ArrowDown}')
      await user.keyboard('{ArrowDown}')
      await user.keyboard('{Enter}')

      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange).toHaveBeenCalledWith({ tipo: 'cargos', itens: [] })
      expect(screen.queryByRole('listbox', { name: 'Tipo de vínculo do dashboard' })).not.toBeInTheDocument()
      expect(botaoTipo()).toHaveFocus()
      expect(botaoTipo()).toHaveAccessibleName(/Cargos de colaboradores/)
    })

    it('Escape depois de navegar fecha a lista sem trocar o tipo e devolve o foco ao botão', async () => {
      const user = usuarioRapido()
      const onChange = vi.fn<(valor: VinculoFormulario) => void>()
      render(<Controlado inicial={{ tipo: 'filiais', itens: [] }} onChange={onChange} />)

      botaoTipo().focus()
      await user.keyboard('{ArrowDown}')
      await user.keyboard('{ArrowDown}')
      await user.keyboard('{Escape}')

      expect(onChange).not.toHaveBeenCalled()
      expect(screen.queryByRole('listbox', { name: 'Tipo de vínculo do dashboard' })).not.toBeInTheDocument()
      expect(botaoTipo()).toHaveFocus()
    })

    it('com o tipo travado em Filiais (F7.17), ↓ não ativa as opções desabilitadas', async () => {
      const user = usuarioRapido()
      render(<Controlado inicial={{ tipo: 'filiais', itens: [] }} travarEmFiliais />)

      botaoTipo().focus()
      await user.keyboard('{ArrowDown}')
      expect(opcaoAtiva()).toBe(opcao('Filiais'))

      await user.keyboard('{ArrowDown}')

      expect(opcaoAtiva()).toBe(opcao('Filiais'))
    })
  })

  describe('M12 — itens do vínculo (seletor com busca)', () => {
    it('cargos: na busca, ↓ ativa o primeiro cargo e Enter o escolhe', async () => {
      const user = usuarioRapido()
      const onChange = vi.fn<(valor: VinculoFormulario) => void>()
      render(<Controlado inicial={{ tipo: 'cargos', itens: [] }} onChange={onChange} />)

      await user.click(screen.getByRole('button', { name: 'Selecionar cargo de colaboradores' }))
      await user.click(screen.getByRole('searchbox', { name: 'Buscar cargo' }))
      const lista = screen.getByRole('listbox', { name: (nome) => nome !== 'Tipo de vínculo do dashboard' })
      const primeira = within(lista).getAllByRole('option')[0]

      await user.keyboard('{ArrowDown}')
      expect(opcaoAtiva()).toBe(primeira)

      await user.keyboard('{Enter}')

      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange.mock.calls[0][0].tipo).toBe('cargos')
      expect(onChange.mock.calls[0][0].itens).toHaveLength(1)
    })
  })
})
