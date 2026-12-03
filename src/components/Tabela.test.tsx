import { render, screen, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { usuarioRapido } from '../test/usuario'
import { describe, expect, it } from 'vitest'
import { Tabela, type ColunaTabela } from './Tabela'

interface Apontamento {
  id: number
  nome: string
  tipo: string
  ativo: boolean
}

const colunas: ColunaTabela<Apontamento>[] = [
  { chave: 'nome', titulo: 'Nome' },
  { chave: 'tipo', titulo: 'Tipo' },
  { chave: 'situacao', titulo: 'Situação', render: (linha) => (linha.ativo ? 'Ativo' : 'Inativo') },
]

const dados: Apontamento[] = [
  { id: 1, nome: 'Visitas realizadas', tipo: 'Comercial', ativo: true },
  { id: 2, nome: 'Fechamento contábil', tipo: 'Contabilidade', ativo: false },
  { id: 3, nome: 'Roteiro elaborado', tipo: 'Comercial', ativo: true },
]

const todasExpansiveis = (linha: Apontamento) => <p>Histórico de {linha.nome}</p>
const soAtivas = (linha: Apontamento) => (linha.ativo ? <p>Histórico de {linha.nome}</p> : null)

type Props = Partial<ComponentProps<typeof Tabela<Apontamento>>>

function renderizar(props: Props = {}) {
  return render(<Tabela colunas={colunas} dados={dados} obterChave={(linha) => linha.id} {...props} />)
}

function linhaDe(nome: string): HTMLElement {
  const linha = screen.getByRole('cell', { name: nome }).closest('tr')
  if (!linha) throw new Error(`Linha "${nome}" não encontrada`)
  return linha
}

describe('F1.7 — Tabela', () => {
  it('renderiza cabeçalhos, uma linha por item (chave e render personalizado), legenda e quadro com rolagem horizontal (RNF-04)', () => {
    renderizar({ legenda: 'Apontamentos' })

    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Nome', 'Tipo', 'Situação'])
    const linhas = screen.getAllByRole('row').slice(1) // sem o cabeçalho
    expect(linhas).toHaveLength(3)
    expect(within(linhas[0]).getByRole('cell', { name: 'Visitas realizadas' })).toBeInTheDocument()
    expect(within(linhas[0]).getByRole('cell', { name: 'Comercial' })).toBeInTheDocument()
    expect(within(linhas[0]).getByRole('cell', { name: 'Ativo' })).toBeInTheDocument()
    expect(within(linhas[1]).getByRole('cell', { name: 'Inativo' })).toBeInTheDocument()

    const tabela = screen.getByRole('table', { name: 'Apontamentos' })
    expect(tabela.closest('.tabela-rolagem')).not.toBeNull()
    expect(screen.queryByText('Nenhum registro encontrado.')).not.toBeInTheDocument()
  })

  it('exibe o estado vazio padrão ou o texto informado quando não há dados', () => {
    const { unmount } = renderizar({ dados: [] })
    expect(screen.getByText('Nenhum registro encontrado.')).toBeInTheDocument()
    unmount()

    renderizar({ dados: [], textoVazio: 'Nenhum apontamento encontrado para a busca.' })
    expect(screen.getByText('Nenhum apontamento encontrado para a busca.')).toBeInTheDocument()
    expect(screen.queryByText('Nenhum registro encontrado.')).not.toBeInTheDocument()
  })

  describe('linhas expansíveis (estado interno)', () => {
    it('sem "expandir", não há botões de expandir', () => {
      renderizar()

      expect(screen.queryByRole('button', { name: /detalhes/i })).not.toBeInTheDocument()
    })

    it('mostra "Expandir detalhes" recolhido só nas linhas com conteúdo; a linha cujo "expandir" devolve null fica sem botão', () => {
      renderizar({ expandir: soAtivas })

      const botoes = screen.getAllByRole('button', { name: 'Expandir detalhes' })
      expect(botoes).toHaveLength(2)
      for (const botao of botoes) expect(botao).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByText(/^Histórico de/)).not.toBeInTheDocument()
      expect(within(linhaDe('Fechamento contábil')).queryByRole('button')).not.toBeInTheDocument()
      expect(within(linhaDe('Visitas realizadas')).getByRole('button', { name: 'Expandir detalhes' })).toBeInTheDocument()
    })

    it('ao clicar, exibe o conteúdo (apontado por aria-controls) e troca para "Recolher detalhes"; clicar de novo recolhe', async () => {
      const user = usuarioRapido()
      renderizar({ expandir: soAtivas })

      await user.click(within(linhaDe('Visitas realizadas')).getByRole('button', { name: 'Expandir detalhes' }))

      expect(screen.getByText('Histórico de Visitas realizadas')).toBeInTheDocument()
      const botao = screen.getByRole('button', { name: 'Recolher detalhes' })
      expect(botao).toHaveAttribute('aria-expanded', 'true')
      const idControlado = botao.getAttribute('aria-controls')
      expect(idControlado).toBeTruthy()
      expect(document.getElementById(idControlado as string)).toHaveTextContent('Histórico de Visitas realizadas')

      await user.click(botao)

      expect(screen.queryByText('Histórico de Visitas realizadas')).not.toBeInTheDocument()
      expect(within(linhaDe('Visitas realizadas')).getByRole('button', { name: 'Expandir detalhes' })).toHaveAttribute(
        'aria-expanded',
        'false',
      )
    })

    it('permite duas linhas expandidas ao mesmo tempo, e recolher uma não afeta a outra', async () => {
      const user = usuarioRapido()
      renderizar({ dados: dados.slice(0, 2), expandir: todasExpansiveis })

      const [primeiro, segundo] = screen.getAllByRole('button', { name: 'Expandir detalhes' })
      await user.click(primeiro)
      await user.click(segundo)

      expect(screen.getByText('Histórico de Visitas realizadas')).toBeInTheDocument()
      expect(screen.getByText('Histórico de Fechamento contábil')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Expandir detalhes' })).not.toBeInTheDocument()

      const [recolherPrimeiro] = screen.getAllByRole('button', { name: 'Recolher detalhes' })
      await user.click(recolherPrimeiro)

      expect(screen.queryByText('Histórico de Visitas realizadas')).not.toBeInTheDocument()
      expect(screen.getByText('Histórico de Fechamento contábil')).toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: 'Recolher detalhes' })).toHaveLength(1)
      expect(screen.getAllByRole('button', { name: 'Expandir detalhes' })).toHaveLength(1)
    })

    it('aceita rótulos personalizados para expandir e recolher', async () => {
      const user = usuarioRapido()
      renderizar({
        dados: dados.slice(0, 1),
        expandir: soAtivas,
        rotuloExpandir: 'Ver histórico',
        rotuloRecolher: 'Ocultar histórico',
      })

      await user.click(screen.getByRole('button', { name: 'Ver histórico' }))

      expect(screen.getByRole('button', { name: 'Ocultar histórico' })).toBeInTheDocument()
    })
  })

  describe('expansão controlada pelo pai (prop "expandidas")', () => {
    it('não mostra a coluna nem o botão de expandir e, com o conjunto vazio, nenhuma linha fica aberta', () => {
      renderizar({ expandir: todasExpansiveis, expandidas: new Set<number>() })

      expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Nome', 'Tipo', 'Situação'])
      expect(screen.queryByRole('button')).not.toBeInTheDocument()
      for (const { nome } of dados) {
        expect(within(linhaDe(nome)).getAllByRole('cell')).toHaveLength(3)
      }
      expect(screen.queryByText(/^Histórico de/)).not.toBeInTheDocument()
      expect(screen.getAllByRole('row')).toHaveLength(1 + dados.length)
    })

    it('abre só as linhas do conjunto, cada uma logo abaixo da sua, ocupando todas as colunas e com id próprio', () => {
      renderizar({ expandir: todasExpansiveis, expandidas: new Set([1, 3]) })

      expect(screen.queryByText('Histórico de Fechamento contábil')).not.toBeInTheDocument()

      const detalhesVisitas = linhaDe('Visitas realizadas').nextElementSibling as HTMLElement
      expect(detalhesVisitas).toHaveTextContent('Histórico de Visitas realizadas')
      expect(detalhesVisitas.querySelectorAll('td')).toHaveLength(1)
      expect(detalhesVisitas.querySelector('td')).toHaveAttribute('colspan', '3')

      const detalhesRoteiro = linhaDe('Roteiro elaborado').nextElementSibling as HTMLElement
      expect(detalhesRoteiro).toHaveTextContent('Histórico de Roteiro elaborado')

      expect(detalhesVisitas.id).toBeTruthy()
      expect(detalhesRoteiro.id).toBeTruthy()
      expect(detalhesVisitas.id).not.toBe(detalhesRoteiro.id)
      expect(document.getElementById(detalhesVisitas.id)).toBe(detalhesVisitas)
    })

    it('aceita chaves de texto', () => {
      renderizar({ obterChave: (linha) => `ap-${linha.id}`, expandir: todasExpansiveis, expandidas: new Set(['ap-2']) })

      expect(screen.getByText('Histórico de Fechamento contábil')).toBeInTheDocument()
      expect(screen.queryByText('Histórico de Visitas realizadas')).not.toBeInTheDocument()
    })

    it('linha cujo "expandir" devolve null não abre, mesmo com a chave no conjunto', () => {
      renderizar({ expandir: soAtivas, expandidas: new Set([1, 2]) })

      expect(screen.getByText('Histórico de Visitas realizadas')).toBeInTheDocument()
      expect(screen.getAllByRole('row')).toHaveLength(1 + dados.length + 1)
      const depoisDaInativa = linhaDe('Fechamento contábil').nextElementSibling as HTMLElement
      expect(within(depoisDaInativa).getByRole('cell', { name: 'Roteiro elaborado' })).toBeInTheDocument()
    })

    it('segue o conjunto recebido a cada renderização: abre e recolhe conforme o pai muda a prop', () => {
      const tabela = (expandidas: Set<number>) => (
        <Tabela
          colunas={colunas}
          dados={dados}
          obterChave={(linha) => linha.id}
          expandir={todasExpansiveis}
          expandidas={expandidas}
        />
      )
      const { rerender } = render(tabela(new Set()))
      expect(screen.queryByText(/^Histórico de/)).not.toBeInTheDocument()

      rerender(tabela(new Set([2])))
      expect(screen.getByText('Histórico de Fechamento contábil')).toBeInTheDocument()

      rerender(tabela(new Set([1])))
      expect(screen.getByText('Histórico de Visitas realizadas')).toBeInTheDocument()
      expect(screen.queryByText('Histórico de Fechamento contábil')).not.toBeInTheDocument()
    })

    it('lista vazia: o estado vazio ocupa só as colunas informadas (sem a coluna de detalhes)', () => {
      renderizar({ dados: [], expandir: todasExpansiveis, expandidas: new Set<number>() })

      expect(screen.getByRole('cell', { name: 'Nenhum registro encontrado.' })).toHaveAttribute('colspan', '3')
    })
  })
})
