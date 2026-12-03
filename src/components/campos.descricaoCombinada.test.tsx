import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Campo } from './Campo'
import { Select } from './Select'
import { SelectPesquisavel, type OpcaoSelectPesquisavel } from './SelectPesquisavel'

/**
 * F12.10 (RNF-05, itens de prioridade baixa da revisão de acessibilidade de 24/11/2026) — descrição acessível
 * dos campos de formulário:
 * - `Campo` e `Select` com `aria-describedby` informado por quem usa: antes, o atributo vindo das props
 *   substituía os ids do erro e da dica/descrição. Regra: o `aria-describedby` final combina os ids
 *   informados com os do erro e da dica (`Campo`) ou da `descricao` (`Select`), sem perder nenhum;
 * - `SelectPesquisavel` com `erro` (alerta `ErroCampo`, `aria-invalid="true"` no gatilho e na descrição) e
 *   `dica` (texto visível na descrição), como `Campo` e `Select`. Sem os dois, o gatilho fica sem
 *   `aria-invalid` e sem `aria-describedby`.
 */
const idsDescricao = (elemento: HTMLElement) => (elemento.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)

describe('F12.10 — Campo: aria-describedby combinado com erro e dica', () => {
  const campo = () => screen.getByRole('textbox', { name: 'Identificador' })

  it('combina o id informado com os do erro e da dica (os dois, só o erro ou nenhum)', () => {
    const { rerender } = render(
      <>
        <p id="ajuda-externa">Use o nome do sistema de origem.</p>
        <Campo rotulo="Identificador" aria-describedby="ajuda-externa" erro="Informe o identificador." dica="Até 60 caracteres." />
      </>,
    )
    expect(idsDescricao(campo())).toContain('ajuda-externa')
    expect(idsDescricao(campo())).toHaveLength(3)
    expect(campo()).toHaveAccessibleDescription(expect.stringContaining('Use o nome do sistema de origem.'))
    expect(campo()).toHaveAccessibleDescription(expect.stringContaining('Informe o identificador.'))
    expect(campo()).toHaveAccessibleDescription(expect.stringContaining('Até 60 caracteres.'))

    rerender(
      <>
        <p id="ajuda-externa">Use o nome do sistema de origem.</p>
        <Campo rotulo="Identificador" aria-describedby="ajuda-externa" erro="Informe o identificador." />
      </>,
    )
    expect(idsDescricao(campo())).toHaveLength(2)
    expect(campo()).toHaveAccessibleDescription(expect.stringContaining('Use o nome do sistema de origem.'))
    expect(campo()).toHaveAccessibleDescription(expect.stringContaining('Informe o identificador.'))

    rerender(
      <>
        <p id="ajuda-externa">Use o nome do sistema de origem.</p>
        <Campo rotulo="Identificador" aria-describedby="ajuda-externa" />
      </>,
    )
    expect(campo()).toHaveAttribute('aria-describedby', 'ajuda-externa')
  })

  it('aceita vários ids informados', () => {
    render(
      <>
        <p id="ajuda-a">Primeira ajuda.</p>
        <p id="ajuda-b">Segunda ajuda.</p>
        <Campo rotulo="Identificador" aria-describedby="ajuda-a ajuda-b" dica="Até 60 caracteres." />
      </>,
    )

    expect(idsDescricao(campo())).toEqual(expect.arrayContaining(['ajuda-a', 'ajuda-b']))
    expect(idsDescricao(campo())).toHaveLength(3)
    expect(campo()).toHaveAccessibleDescription(expect.stringContaining('Até 60 caracteres.'))
  })
})

describe('F12.10 — Select: aria-describedby combinado com erro e descrição', () => {
  const OPCOES = [
    { valor: 'porcentagem', rotulo: 'Porcentagem' },
    { valor: 'numeral', rotulo: 'Numeral' },
  ]
  const select = () => screen.getByRole('combobox', { name: 'Tipo de valor' })

  it('combina o id informado com os do erro e da descrição (os dois, só a descrição ou nenhum)', () => {
    const { rerender } = render(
      <>
        <p id="ajuda-externa">Define como o valor é lançado.</p>
        <Select
          rotulo="Tipo de valor"
          opcoes={OPCOES}
          defaultValue="numeral"
          aria-describedby="ajuda-externa"
          erro="Escolha o tipo de valor."
          descricao="Não pode ser alterado depois."
        />
      </>,
    )
    expect(idsDescricao(select())).toContain('ajuda-externa')
    expect(idsDescricao(select())).toHaveLength(3)
    expect(select()).toHaveAccessibleDescription(expect.stringContaining('Define como o valor é lançado.'))
    expect(select()).toHaveAccessibleDescription(expect.stringContaining('Escolha o tipo de valor.'))
    expect(select()).toHaveAccessibleDescription(expect.stringContaining('Não pode ser alterado depois.'))

    rerender(
      <>
        <p id="ajuda-externa">Define como o valor é lançado.</p>
        <Select rotulo="Tipo de valor" opcoes={OPCOES} defaultValue="numeral" aria-describedby="ajuda-externa" descricao="Não pode ser alterado depois." />
      </>,
    )
    expect(idsDescricao(select())).toHaveLength(2)
    expect(select()).toHaveAccessibleDescription(expect.stringContaining('Define como o valor é lançado.'))
    expect(select()).toHaveAccessibleDescription(expect.stringContaining('Não pode ser alterado depois.'))

    rerender(
      <>
        <p id="ajuda-externa">Define como o valor é lançado.</p>
        <Select rotulo="Tipo de valor" opcoes={OPCOES} defaultValue="numeral" aria-describedby="ajuda-externa" />
      </>,
    )
    expect(select()).toHaveAttribute('aria-describedby', 'ajuda-externa')
  })
})

describe('F12.10 — SelectPesquisavel: erro e dica acessíveis', () => {
  const OPCOES: OpcaoSelectPesquisavel[] = [
    { valor: '100', rotulo: '100 - MATRIZ' },
    { valor: '101', rotulo: '101 - CAMPO GRANDE' },
  ]
  const gatilho = () => screen.getByRole('combobox', { name: 'Filial' })

  function renderizar(extras: { erro?: string | null; dica?: string; valor?: string | null } = {}) {
    return <SelectPesquisavel rotulo="Filial" opcoes={OPCOES} valor={null} onSelecionar={vi.fn()} placeholder="Selecione" {...extras} />
  }

  it('com erro: alerta, gatilho inválido e descrito pela mensagem; com erro e dica, a descrição combina os dois; limpo o erro, alerta e aria-invalid somem', () => {
    const { rerender } = render(renderizar({ erro: 'Selecione a filial.' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Selecione a filial.')
    expect(gatilho()).toHaveAttribute('aria-invalid', 'true')
    expect(gatilho()).toHaveAccessibleDescription('Selecione a filial.')

    rerender(renderizar({ erro: 'Selecione a filial.', dica: 'Só as filiais do seu acesso.' }))
    expect(idsDescricao(gatilho())).toHaveLength(2)
    expect(gatilho()).toHaveAccessibleDescription(expect.stringContaining('Selecione a filial.'))
    expect(gatilho()).toHaveAccessibleDescription(expect.stringContaining('Só as filiais do seu acesso.'))

    rerender(renderizar({ erro: null, valor: '100' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(gatilho()).not.toHaveAttribute('aria-invalid')
  })

  it('com dica: texto visível e na descrição, sem marcar o gatilho como inválido', () => {
    render(renderizar({ dica: 'Só as filiais do seu acesso.' }))

    expect(screen.getByText('Só as filiais do seu acesso.')).toBeVisible()
    expect(gatilho()).toHaveAccessibleDescription('Só as filiais do seu acesso.')
    expect(gatilho()).not.toHaveAttribute('aria-invalid')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('erro nulo: sem alerta, sem aria-invalid e sem aria-describedby', () => {
    render(renderizar({ erro: null }))

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(gatilho()).not.toHaveAttribute('aria-invalid')
    expect(gatilho()).not.toHaveAttribute('aria-describedby')
  })
})
