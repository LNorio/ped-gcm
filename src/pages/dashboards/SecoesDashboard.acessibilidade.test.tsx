import { render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { paraDadoExterno, paraIndicador } from '../../services/adaptadores'
import type { ColaboradorVinculo } from '../../services/dashboardsService'
import {
  CARGOS_VINCULO,
  COLABORADORES_VINCULO,
  FILIAIS_VINCULO,
  dadosExternosParaDashboardApi,
  indicadoresParaDashboardApi,
} from '../../test/dashboardsFalsos'
import { type Usuario, usuarioRapido } from '../../test/usuario'
import type { VinculoFormulario } from './regrasDashboard'
import { SecaoIndicadores, type PontosIndicador } from './SecaoIndicadores'
import { SecaoVinculo } from './SecaoVinculo'

/**
 * Acessibilidade e formatos das seções do formulário de dashboard (`SecaoVinculo` e `SecaoIndicadores`).
 *
 * F12.9 (RNF-05, M12 e M13 da revisão de 24/11/2026) — lista "Tipo de vínculo" da `SecaoVinculo`:
 * - M13: o nome acessível do botão começa por "Tipo de vínculo do dashboard" e contém o tipo escolhido
 *   (acompanha a troca); a lista (`listbox`) continua com o nome "Tipo de vínculo do dashboard";
 * - M12: `aria-controls` no botão aberto; `aria-selected="true"` na opção do tipo escolhido; com o foco no
 *   botão fechado, ↓ abre a lista com a opção do tipo escolhido ativa; ↓/↑ movem a opção ativa (pulando as
 *   desabilitadas, F7.17); Enter escolhe a ativa, fecha a lista e devolve o foco ao botão; Escape fecha sem
 *   trocar. Nos itens do vínculo, ↓ na busca ativa o primeiro item e Enter o escolhe.
 *   "Opção ativa" = a opção com o foco ou a indicada por `aria-activedescendant` do elemento focado.
 *
 * F12.1 (RNF-05, A4) — foco ao escolher e remover (antes, o elemento focado era desmontado e o foco caía no
 * `<body>`):
 * - escolher o tipo de vínculo (a lista fecha) → foco no botão "Tipo de vínculo do dashboard";
 * - escolher um item com o painel aberto e com busca (cargos, colaboradores, indicadores) → foco na busca;
 * - escolher uma filial (sem busca) ou "Selecionar todas as filiais (N)" → foco no gatilho "Selecionar filial";
 * - remover → foco no "Remover" do próximo item; sem próximo, no do anterior; sem itens, no gatilho.
 *
 * F12.2 (RNF-03) — o resumo das imagens do vínculo usa separador de milhar (`formatarInteiro`).
 */
const remover = (nome: string) => screen.getByRole('button', { name: `Remover ${nome}` })
const opcaoDe = (lista: HTMLElement, rotulo: string) => within(lista).getByRole('option', { name: (nome) => nome.startsWith(rotulo) })

/** Opção ativa: a focada (foco itinerante) ou a apontada por `aria-activedescendant` do elemento focado. */
function opcaoAtiva(): HTMLElement | null {
  const ativo = document.activeElement as HTMLElement | null
  if (!ativo || ativo === document.body) return null
  if (ativo.getAttribute('role') === 'option') return ativo
  const id = ativo.getAttribute('aria-activedescendant')
  return id ? document.getElementById(id) : null
}

describe('SecaoVinculo — acessibilidade (F12.9, F12.1) e formatos (F12.2)', () => {
  function Controlado({
    inicial,
    onChange,
    travarEmFiliais,
  }: {
    inicial: VinculoFormulario
    onChange?: (v: VinculoFormulario) => void
    travarEmFiliais?: boolean
  }) {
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
  const opcaoTipo = (rotulo: string) => opcaoDe(listaTipos(), rotulo)
  const semListaTipos = () => expect(screen.queryByRole('listbox', { name: 'Tipo de vínculo do dashboard' })).not.toBeInTheDocument()

  async function abrir(user: Usuario, botao: string, lista: string) {
    const gatilho = screen.getByRole('button', { name: botao })
    if (gatilho.getAttribute('aria-expanded') !== 'true') await user.click(gatilho)
    return screen.getByRole('listbox', { name: lista })
  }

  describe('lista "Tipo de vínculo"', () => {
    it('F12.9/F12.1 — pelo clique: aria-controls e aria-selected; cada tipo escolhido fecha a lista, devolve o foco ao botão e entra no nome acessível', async () => {
      const user = usuarioRapido()
      render(<Controlado inicial={{ tipo: 'cargos', itens: [] }} />)
      expect(botaoTipo()).toHaveAccessibleName(/^Tipo de vínculo do dashboard.*Cargos de colaboradores/)

      await user.click(botaoTipo())
      const id = listaTipos().getAttribute('id')
      expect(id).toBeTruthy()
      expect(botaoTipo()).toHaveAttribute('aria-controls', id)
      expect(opcaoTipo('Cargos de colaboradores')).toHaveAttribute('aria-selected', 'true')
      expect(opcaoTipo('Filiais')).toHaveAttribute('aria-selected', 'false')
      expect(opcaoTipo('Colaboradores específicos')).toHaveAttribute('aria-selected', 'false')

      for (const rotulo of ['Filiais', 'Colaboradores específicos', 'Cargos de colaboradores']) {
        if (screen.queryByRole('listbox', { name: 'Tipo de vínculo do dashboard' }) === null) await user.click(botaoTipo())
        await user.click(opcaoTipo(rotulo))
        semListaTipos()
        expect(botaoTipo()).toHaveFocus()
        expect(botaoTipo()).toHaveAccessibleName(new RegExp(`^Tipo de vínculo do dashboard.*${rotulo}`))
      }
      expect(botaoTipo()).not.toHaveAccessibleName(/Colaboradores específicos/)
    })

    it('F12.9 — pelo teclado: ↓ abre com o tipo escolhido ativo, ↓/↑ movem sem trocar, Escape fecha sem trocar e Enter escolhe a ativa, devolvendo o foco ao botão', async () => {
      const user = usuarioRapido()
      const onChange = vi.fn<(valor: VinculoFormulario) => void>()
      render(<Controlado inicial={{ tipo: 'filiais', itens: [] }} onChange={onChange} />)
      expect(botaoTipo()).toHaveAccessibleName(/^Tipo de vínculo do dashboard.*Filiais/)

      botaoTipo().focus()
      await user.keyboard('{ArrowDown}')
      expect(listaTipos()).toBeInTheDocument()
      expect(botaoTipo()).toHaveAttribute('aria-expanded', 'true')
      expect(opcaoAtiva()).toBe(opcaoTipo('Filiais'))
      await user.keyboard('{ArrowDown}')
      expect(opcaoAtiva()).toBe(opcaoTipo('Cargos de colaboradores'))
      await user.keyboard('{ArrowDown}')
      expect(opcaoAtiva()).toBe(opcaoTipo('Colaboradores específicos'))
      await user.keyboard('{ArrowUp}')
      expect(opcaoAtiva()).toBe(opcaoTipo('Cargos de colaboradores'))
      expect(onChange).not.toHaveBeenCalled()

      await user.keyboard('{Escape}')
      expect(onChange).not.toHaveBeenCalled()
      semListaTipos()
      expect(botaoTipo()).toHaveFocus()

      await user.keyboard('{ArrowDown}')
      await user.keyboard('{ArrowDown}')
      await user.keyboard('{Enter}')
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange).toHaveBeenCalledWith({ tipo: 'cargos', itens: [] })
      semListaTipos()
      expect(botaoTipo()).toHaveFocus()
      expect(botaoTipo()).toHaveAccessibleName(/Cargos de colaboradores/)
    })

    it('F12.9 — com o tipo travado em Filiais (F7.17), ↓ não ativa as opções desabilitadas', async () => {
      const user = usuarioRapido()
      render(<Controlado inicial={{ tipo: 'filiais', itens: [] }} travarEmFiliais />)

      botaoTipo().focus()
      await user.keyboard('{ArrowDown}')
      expect(opcaoAtiva()).toBe(opcaoTipo('Filiais'))
      await user.keyboard('{ArrowDown}')

      expect(opcaoAtiva()).toBe(opcaoTipo('Filiais'))
    })
  })

  describe('itens do vínculo', () => {
    it('F12.9/F12.1 — cargos: ↓ na busca ativa o primeiro e Enter o escolhe; escolher pelo clique mantém o painel aberto e o foco na busca', async () => {
      const user = usuarioRapido()
      const onChange = vi.fn<(valor: VinculoFormulario) => void>()
      render(<Controlado inicial={{ tipo: 'cargos', itens: [] }} onChange={onChange} />)

      const lista = await abrir(user, 'Selecionar cargo de colaboradores', 'Cargos vinculados')
      await user.click(screen.getByRole('searchbox', { name: 'Buscar cargo' }))
      const primeira = within(lista).getAllByRole('option')[0]
      await user.keyboard('{ArrowDown}')
      expect(opcaoAtiva()).toBe(primeira)
      await user.keyboard('{Enter}')
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange.mock.calls[0][0].tipo).toBe('cargos')
      expect(onChange.mock.calls[0][0].itens).toHaveLength(1)

      await user.click(opcaoDe(await abrir(user, 'Selecionar cargo de colaboradores', 'Cargos vinculados'), 'Vendedor'))
      expect(screen.getByRole('listbox', { name: 'Cargos vinculados' })).toBeInTheDocument()
      expect(screen.getByRole('searchbox', { name: 'Buscar cargo' })).toHaveFocus()
    })

    it('F12.1 — colaboradores: escolher um colaborador leva o foco à busca "Buscar colaborador"', async () => {
      const user = usuarioRapido()
      render(<Controlado inicial={{ tipo: 'colaboradores', itens: [] }} />)

      await user.click(opcaoDe(await abrir(user, 'Selecionar colaborador', 'Colaboradores vinculados'), 'Ana Souza'))

      expect(screen.getByRole('searchbox', { name: 'Buscar colaborador' })).toHaveFocus()
    })

    it('F12.1 — filiais (sem busca): escolher uma filial ou "Selecionar todas as filiais (N)" (fecha o painel) leva o foco ao gatilho "Selecionar filial"', async () => {
      const user = usuarioRapido()
      render(<Controlado inicial={{ tipo: 'filiais', itens: [] }} />)

      await user.click(opcaoDe(await abrir(user, 'Selecionar filial', 'Filiais vinculadas'), '101 - CAMPO GRANDE'))
      expect(screen.getByRole('button', { name: 'Selecionar filial' })).toHaveFocus()

      await user.click(opcaoDe(await abrir(user, 'Selecionar filial', 'Filiais vinculadas'), 'Selecionar todas as filiais'))
      expect(screen.queryByRole('listbox', { name: 'Filiais vinculadas' })).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Selecionar filial' })).toHaveFocus()
    })

    it('F12.1 — remover vai ao "Remover" do próximo, ao do anterior (sem próximo) e, sem itens, ao gatilho do dropdown', async () => {
      const user = usuarioRapido()
      render(<Controlado inicial={{ tipo: 'cargos', itens: ['Gerente de Loja', 'Vendedor', 'Supervisor Comercial'] }} />)

      await user.click(remover('Gerente de Loja'))
      expect(remover('Vendedor')).toHaveFocus()

      await user.click(remover('Supervisor Comercial'))
      expect(remover('Vendedor')).toHaveFocus()

      await user.click(remover('Vendedor'))
      expect(screen.getByText('Nenhum cargo selecionado.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Selecionar cargo de colaboradores' })).toHaveFocus()
    })
  })

  it('F12.2 — cargo com 1.500 colaboradores: "serão geradas 1.500 imagens"', () => {
    const vendedores: ColaboradorVinculo[] = Array.from({ length: 1500 }, (_, i) => ({
      id: 1000 + i,
      nome: `Vendedor ${i + 1}`,
      cargo: 'Vendedor',
      filial: '100',
    }))
    render(
      <SecaoVinculo
        valor={{ tipo: 'cargos', itens: ['Vendedor'] }}
        onChange={vi.fn()}
        filiais={FILIAIS_VINCULO}
        cargos={[{ cargo: 'Vendedor', colaboradores: 1500 }]}
        colaboradores={vendedores}
      />,
    )

    expect(screen.getByText('No encerramento serão geradas 1.500 imagens (uma por colaborador) na filial 100.')).toBeInTheDocument()
  })
})

describe('F12.1 — SecaoIndicadores: foco ao escolher e remover (A4)', () => {
  const INDICADORES = indicadoresParaDashboardApi().map(paraIndicador)
  const DADOS_EXTERNOS = dadosExternosParaDashboardApi().map(paraDadoExterno)

  function Controlado({ inicial }: { inicial: PontosIndicador[] }) {
    const [valor, setValor] = useState(inicial)
    return (
      <SecaoIndicadores
        indicadores={INDICADORES}
        dadosExternos={DADOS_EXTERNOS}
        tipoVinculo="cargos"
        pontuacaoMaxima={100}
        valor={valor}
        onChange={setValor}
      />
    )
  }

  const grupo = () => screen.getByRole('group', { name: 'Indicadores vinculados' })
  const botao = () => within(grupo()).getByRole('button', { name: 'Selecionar indicador' })
  const lista = () => within(grupo()).getByRole('listbox', { name: 'Indicadores' })
  const removerIndicador = (nome: string) => within(grupo()).getByRole('button', { name: `Remover ${nome}` })

  it('escolher um indicador mantém o painel aberto e leva o foco à busca; remover o primeiro leva o foco ao "Remover" do próximo', async () => {
    const user = usuarioRapido()
    render(<Controlado inicial={[]} />)

    await user.click(botao())
    await user.click(opcaoDe(lista(), 'Cobertura de visitas'))
    expect(lista()).toBeInTheDocument()
    expect(within(grupo()).getByRole('searchbox', { name: 'Buscar indicador' })).toHaveFocus()

    await user.click(opcaoDe(lista(), 'Faturamento líquido mensal'))
    await user.click(removerIndicador('Cobertura de visitas'))
    expect(removerIndicador('Faturamento líquido mensal')).toHaveFocus()
  })

  it('remover o último (sem próximo) leva o foco ao "Remover" do anterior; remover o único, ao gatilho "Selecionar indicador"', async () => {
    const user = usuarioRapido()
    render(
      <Controlado
        inicial={[
          { idIndicador: 1, pontos: '40' },
          { idIndicador: 3, pontos: '60' },
        ]}
      />,
    )

    await user.click(removerIndicador('Faturamento líquido mensal'))
    expect(removerIndicador('Cobertura de visitas')).toHaveFocus()

    await user.click(removerIndicador('Cobertura de visitas'))
    expect(within(grupo()).getByText('Nenhum indicador selecionado.')).toBeInTheDocument()
    expect(botao()).toHaveFocus()
    expect(document.activeElement).not.toBe(document.body)
  })
})
