import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Historico, type ItemHistorico } from './Historico'

const itens: ItemHistorico[] = [
  {
    id: 2,
    data: '2026-10-29 14:05:00',
    acao: 'Correção',
    usuario: 'Maria Souza',
    de: '5',
    para: '6',
    motivo: 'digitação errada',
  },
  {
    id: 1,
    data: '2026-10-20 09:58:19',
    acao: 'Lançamento',
    usuario: 'João Lima',
    de: null,
    para: '5',
    motivo: null,
  },
]

describe('F1.11 — Histórico somente leitura (RNF-01)', () => {
  it('exibe os registros como lista nomeada pela legenda, na ordem recebida, com data e hora pt-BR, ação, usuário, mudança "de → para" ("—" sem valor anterior) e motivo só quando existe', () => {
    render(<Historico itens={itens} legenda="Histórico do apontamento" />)

    const lista = screen.getByRole('list', { name: 'Histórico do apontamento' })
    const registros = within(lista).getAllByRole('listitem')
    expect(registros).toHaveLength(2)
    const [correcao, lancamento] = registros

    expect(correcao).toHaveTextContent('29/10/2026 14:05')
    expect(correcao).toHaveTextContent('Correção')
    expect(correcao).toHaveTextContent('Maria Souza')
    expect(correcao).toHaveTextContent('5 → 6')
    expect(correcao).toHaveTextContent('digitação errada')

    expect(lancamento).toHaveTextContent('20/10/2026 09:58')
    expect(lancamento).toHaveTextContent('Lançamento')
    expect(lancamento).toHaveTextContent('João Lima')
    expect(lancamento).toHaveTextContent('— → 5')
    expect(lancamento).not.toHaveTextContent('digitação errada')
    expect(lancamento).not.toHaveTextContent(/motivo/i)
  })

  it('não oferece nenhuma ação de editar ou excluir registros', () => {
    render(<Historico itens={itens} />)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('usa "—" no lugar do novo valor ausente e não mostra a seta quando não há valor anterior nem novo valor', () => {
    render(
      <Historico
        itens={[
          { id: 2, data: '2026-10-29 14:00:00', acao: 'Exclusão de valor', usuario: 'Fulano', de: '5', para: null },
          { id: 1, data: '2026-10-29 14:00:00', acao: 'Abertura do período', usuario: 'Fulano' },
        ]}
      />,
    )

    const [exclusao, abertura] = screen.getAllByRole('listitem')
    expect(exclusao).toHaveTextContent('5 → —')
    expect(abertura).toHaveTextContent('Abertura do período')
    expect(abertura).not.toHaveTextContent('→')
    expect(abertura).not.toHaveTextContent('—')
  })

  it('exibe o estado vazio padrão ou o texto personalizado quando não há registros', () => {
    const { unmount } = render(<Historico itens={[]} />)
    expect(screen.getByText('Nenhuma alteração registrada.')).toBeInTheDocument()
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
    unmount()

    render(<Historico itens={[]} textoVazio="Nenhum lançamento registrado ainda." />)
    expect(screen.getByText('Nenhum lançamento registrado ainda.')).toBeInTheDocument()
    expect(screen.queryByText('Nenhuma alteração registrada.')).not.toBeInTheDocument()
  })

  it('aceita campos adicionais (ex.: filial e competência da alteração de meta) como detalhes', () => {
    render(
      <Historico
        itens={[
          {
            id: 1,
            data: '2026-10-29 14:00:00',
            acao: 'Ajuste de meta',
            usuario: 'Fulano',
            de: '1.500,50',
            para: '2.000,25',
            motivo: 'sazonalidade',
            detalhes: ['Filial 101', '10/2026'],
          },
        ]}
      />,
    )

    const [registro] = screen.getAllByRole('listitem')
    expect(registro).toHaveTextContent('Filial 101')
    expect(registro).toHaveTextContent('10/2026')
    expect(registro).toHaveTextContent('1.500,50 → 2.000,25')
  })
})
