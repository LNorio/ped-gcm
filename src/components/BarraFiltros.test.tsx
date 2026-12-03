import { render, screen, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { usuarioRapido } from '../test/usuario'
import { describe, expect, it, vi } from 'vitest'
import { BarraFiltros } from './BarraFiltros'

const situacoes = [
  { valor: 'todas', rotulo: 'Todas', contagem: 10 },
  { valor: 'ativos', rotulo: 'Ativos', contagem: 7 },
  { valor: 'inativos', rotulo: 'Inativos', contagem: 3 },
  { valor: 'problemas', rotulo: 'Com problemas', contagem: 0 },
]

const tipos = [
  { valor: '1', rotulo: 'Comercial', contagem: 4 },
  { valor: '2', rotulo: 'Financeiro', contagem: 6 },
]

type Props = Partial<ComponentProps<typeof BarraFiltros>>

function renderizar(props: Props = {}) {
  return render(<BarraFiltros busca="" onBuscaChange={() => {}} {...props} />)
}

const opcao = (nome: RegExp) => screen.getByRole('option', { name: nome })

describe('F1.10 — BarraFiltros', () => {
  describe('busca', () => {
    it('exibe um campo de busca rotulado "Buscar" por padrão, com o valor atual, e sem seletor de situação quando não há situações', () => {
      renderizar({ busca: 'cobertura' })

      expect(screen.getByRole('searchbox', { name: 'Buscar' })).toHaveValue('cobertura')
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })

    it('aceita rótulo e placeholder personalizados', () => {
      renderizar({ rotuloBusca: 'Buscar apontamento', placeholderBusca: 'Nome, tipo, descrição ou tipo de valor' })

      expect(screen.getByRole('searchbox', { name: 'Buscar apontamento' })).toHaveAttribute(
        'placeholder',
        'Nome, tipo, descrição ou tipo de valor',
      )
    })

    it.each([
      ['', 'Ç', 'Ç', 'c'],
      ['Faturamento Líquid', 'o', 'Faturamento Líquido', 'faturamento liquido'],
    ])(
      'ao digitar (busca "%s" + "%s"), chama onBuscaChange com o texto e a versão normalizada (sem acento e minúscula)',
      async (busca, tecla, texto, normalizado) => {
        const user = usuarioRapido()
        const onBuscaChange = vi.fn()
        renderizar({ busca, onBuscaChange })

        await user.type(screen.getByRole('searchbox', { name: 'Buscar' }), tecla)

        expect(onBuscaChange).toHaveBeenLastCalledWith(texto, normalizado)
      },
    )
  })

  describe('situação (seletor com papel de lista)', () => {
    it('exibe as situações em um listbox rotulado "Situação", com a contagem e a selecionada marcada por aria-selected', () => {
      renderizar({ situacoes, situacao: 'ativos', onSituacaoChange: () => {} })

      const lista = screen.getByRole('listbox', { name: 'Situação' })
      expect(within(lista).getAllByRole('option')).toHaveLength(4)
      expect(within(lista).getByRole('option', { name: /Ativos/ })).toHaveTextContent('7')
      expect(within(lista).getByRole('option', { name: /Com problemas/ })).toHaveTextContent('0')
      expect(opcao(/Ativos/)).toHaveAttribute('aria-selected', 'true')
      expect(opcao(/Todas/)).toHaveAttribute('aria-selected', 'false')
      expect(opcao(/Inativos/)).toHaveAttribute('aria-selected', 'false')
    })

    it('ao clicar em uma situação, chama onSituacaoChange com o valor', async () => {
      const user = usuarioRapido()
      const onSituacaoChange = vi.fn()
      renderizar({ situacoes, situacao: 'todas', onSituacaoChange })

      await user.click(opcao(/Inativos/))

      expect(onSituacaoChange).toHaveBeenCalledWith('inativos')
    })

    it('aceita rótulo personalizado para o seletor de situação', () => {
      renderizar({ situacoes, situacao: 'todas', onSituacaoChange: () => {}, rotuloSituacoes: 'Situação do período' })

      expect(screen.getByRole('listbox', { name: 'Situação do período' })).toBeInTheDocument()
    })

    describe('navegação por teclado no listbox', () => {
      it('somente a opção selecionada entra na ordem de tabulação (tabIndex 0); as demais ficam em -1', () => {
        renderizar({ situacoes, situacao: 'ativos', onSituacaoChange: vi.fn() })

        expect(opcao(/Ativos/)).toHaveAttribute('tabindex', '0')
        expect(opcao(/Todas/)).toHaveAttribute('tabindex', '-1')
        expect(opcao(/Inativos/)).toHaveAttribute('tabindex', '-1')
        expect(opcao(/Com problemas/)).toHaveAttribute('tabindex', '-1')
      })

      it.each([
        ['ArrowRight avança', 'todas', /Todas/, '{ArrowRight}', 'ativos', /Ativos/],
        ['ArrowDown avança', 'ativos', /Ativos/, '{ArrowDown}', 'inativos', /Inativos/],
        ['ArrowRight na última volta para a primeira (ciclo)', 'problemas', /Com problemas/, '{ArrowRight}', 'todas', /Todas/],
        ['ArrowLeft volta', 'inativos', /Inativos/, '{ArrowLeft}', 'ativos', /Ativos/],
        ['ArrowUp volta', 'ativos', /Ativos/, '{ArrowUp}', 'todas', /Todas/],
        ['ArrowLeft na primeira vai para a última (ciclo)', 'todas', /Todas/, '{ArrowLeft}', 'problemas', /Com problemas/],
      ])('%s: seleciona a situação e move o foco', async (_caso, situacao, atual, tecla, esperado, destino) => {
        const user = usuarioRapido()
        const onSituacaoChange = vi.fn()
        renderizar({ situacoes, situacao, onSituacaoChange })

        opcao(atual).focus()
        await user.keyboard(tecla)

        expect(onSituacaoChange).toHaveBeenCalledTimes(1)
        expect(onSituacaoChange).toHaveBeenCalledWith(esperado)
        expect(opcao(destino)).toHaveFocus()
      })

      it('Home vai para a primeira situação e End para a última', async () => {
        const user = usuarioRapido()
        const onSituacaoChange = vi.fn()
        renderizar({ situacoes, situacao: 'ativos', onSituacaoChange })

        opcao(/Ativos/).focus()
        await user.keyboard('{End}')
        expect(onSituacaoChange).toHaveBeenLastCalledWith('problemas')
        expect(opcao(/Com problemas/)).toHaveFocus()

        await user.keyboard('{Home}')
        expect(onSituacaoChange).toHaveBeenLastCalledWith('todas')
        expect(opcao(/Todas/)).toHaveFocus()
      })

      it.each([
        ['Enter', '{Enter}', /Inativos/, 'inativos'],
        ['Espaço', ' ', /Com problemas/, 'problemas'],
      ])('%s seleciona a situação em foco', async (_caso, tecla, emFoco, esperado) => {
        const user = usuarioRapido()
        const onSituacaoChange = vi.fn()
        renderizar({ situacoes, situacao: 'todas', onSituacaoChange })

        opcao(emFoco).focus()
        await user.keyboard(tecla)

        expect(onSituacaoChange).toHaveBeenCalledTimes(1)
        expect(onSituacaoChange).toHaveBeenCalledWith(esperado)
      })

      it('outras teclas não alteram a situação', async () => {
        const user = usuarioRapido()
        const onSituacaoChange = vi.fn()
        renderizar({ situacoes, situacao: 'todas', onSituacaoChange })

        opcao(/Todas/).focus()
        await user.keyboard('{Tab}')
        await user.keyboard('a')

        expect(onSituacaoChange).not.toHaveBeenCalled()
      })

      it.each([
        ['com situação de valor inexistente', 'valor-que-nao-existe'],
        ['sem situação informada', undefined],
      ])('%s, há exatamente uma opção tabulável (a primeira) e nenhuma selecionada', (_caso, situacao) => {
        renderizar({ situacoes, situacao, onSituacaoChange: () => {} })

        const lista = screen.getByRole('listbox', { name: 'Situação' })
        const tabulaveis = within(lista)
          .getAllByRole('option')
          .filter((item) => item.getAttribute('tabindex') === '0')
        expect(tabulaveis).toHaveLength(1)
        expect(tabulaveis[0]).toBe(opcao(/Todas/))
        expect(within(lista).queryByRole('option', { selected: true })).not.toBeInTheDocument()
      })
    })
  })

  describe('botões com contagem (ex.: por tipo)', () => {
    it('exibe os botões em um grupo rotulado "Tipo" por padrão, com a contagem e o ativo marcado por aria-pressed', () => {
      renderizar({ botoes: tipos, botaoAtivo: '2', onBotaoChange: () => {} })

      const grupo = screen.getByRole('group', { name: 'Tipo' })
      expect(within(grupo).getByRole('button', { name: /Comercial/ })).toHaveTextContent('4')
      expect(within(grupo).getByRole('button', { name: /Financeiro/ })).toHaveTextContent('6')
      expect(screen.getByRole('button', { name: /Financeiro/ })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByRole('button', { name: /Comercial/ })).toHaveAttribute('aria-pressed', 'false')
    })

    it.each([
      ['inativo, chama onBotaoChange com o valor', null, '1'],
      ['já ativo, chama onBotaoChange com null (desmarca)', '1', null],
    ])('ao clicar em um botão %s', async (_caso, botaoAtivo, esperado) => {
      const user = usuarioRapido()
      const onBotaoChange = vi.fn()
      renderizar({ botoes: tipos, botaoAtivo, onBotaoChange })

      await user.click(screen.getByRole('button', { name: /Comercial/ }))

      expect(onBotaoChange).toHaveBeenCalledWith(esperado)
    })

    it('aceita rótulo personalizado para o grupo de botões', () => {
      renderizar({ botoes: tipos, botaoAtivo: null, onBotaoChange: () => {}, rotuloBotoes: 'Periodicidade' })

      expect(screen.getByRole('group', { name: 'Periodicidade' })).toBeInTheDocument()
    })
  })

  describe('limpar filtros', () => {
    it('não exibe "Limpar filtros" quando nenhum filtro está ativo', () => {
      renderizar({
        situacoes,
        situacao: 'todas',
        onSituacaoChange: () => {},
        botoes: tipos,
        botaoAtivo: null,
        onBotaoChange: () => {},
        onLimpar: () => {},
      })

      expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument()
    })

    it.each<[string, Props]>([
      ['há busca digitada', { busca: 'cob' }],
      ['a situação não é a primeira (padrão)', { situacoes, situacao: 'ativos', onSituacaoChange: () => {} }],
      ['há um botão ativo', { botoes: tipos, botaoAtivo: '1', onBotaoChange: () => {} }],
    ])('exibe "Limpar filtros" quando %s', (_caso, props) => {
      renderizar({ ...props, onLimpar: () => {} })

      expect(screen.getByRole('button', { name: 'Limpar filtros' })).toBeInTheDocument()
    })

    it('ao clicar em "Limpar filtros", chama onLimpar', async () => {
      const user = usuarioRapido()
      const onLimpar = vi.fn()
      renderizar({ busca: 'cob', onLimpar })

      await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))

      expect(onLimpar).toHaveBeenCalledTimes(1)
    })

    it('não exibe "Limpar filtros" quando onLimpar não é informado, mesmo com filtros ativos', () => {
      renderizar({ busca: 'cob' })

      expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument()
    })
  })
})
