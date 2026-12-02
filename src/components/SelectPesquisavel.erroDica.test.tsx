import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SelectPesquisavel, type OpcaoSelectPesquisavel } from './SelectPesquisavel'

const OPCOES: OpcaoSelectPesquisavel[] = [
  { valor: '100', rotulo: '100 - MATRIZ' },
  { valor: '101', rotulo: '101 - CAMPO GRANDE' },
]

/**
 * F12.10 (RNF-05, item de prioridade baixa da revisão de acessibilidade de 24/11/2026) — `SelectPesquisavel`
 * com suporte a `erro` e `dica`, como `Campo` e `Select`.
 *
 * Interface nova (`src/components/SelectPesquisavel.tsx`), props opcionais em `SelectPesquisavelProps`:
 * - `erro?: string | null` — mensagem de validação: aparece como alerta (`ErroCampo`, `role="alert"`), marca
 *   o gatilho com `aria-invalid="true"` e entra na descrição acessível do gatilho (`aria-describedby`);
 * - `dica?: string` — texto de apoio visível abaixo do campo, incluído na descrição acessível do gatilho.
 * Sem as duas, o gatilho fica sem `aria-invalid` e sem `aria-describedby` (comportamento atual).
 */
describe('F12.10 — SelectPesquisavel: erro e dica acessíveis', () => {
  const gatilho = () => screen.getByRole('combobox', { name: 'Filial' })

  function renderizar(extras: { erro?: string | null; dica?: string } = {}) {
    render(<SelectPesquisavel rotulo="Filial" opcoes={OPCOES} valor={null} onSelecionar={vi.fn()} placeholder="Selecione" {...extras} />)
  }

  it('com erro: mostra a mensagem como alerta, marca o gatilho como inválido e a usa como descrição', () => {
    renderizar({ erro: 'Selecione a filial.' })

    expect(screen.getByRole('alert')).toHaveTextContent('Selecione a filial.')
    expect(gatilho()).toHaveAttribute('aria-invalid', 'true')
    expect(gatilho()).toHaveAccessibleDescription('Selecione a filial.')
  })

  it('com dica: mostra o texto e o usa como descrição, sem marcar o gatilho como inválido', () => {
    renderizar({ dica: 'Só as filiais do seu acesso.' })

    expect(screen.getByText('Só as filiais do seu acesso.')).toBeVisible()
    expect(gatilho()).toHaveAccessibleDescription('Só as filiais do seu acesso.')
    expect(gatilho()).not.toHaveAttribute('aria-invalid')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('com erro e dica: a descrição combina os dois textos', () => {
    renderizar({ erro: 'Selecione a filial.', dica: 'Só as filiais do seu acesso.' })

    const ids = (gatilho().getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
    expect(ids).toHaveLength(2)
    expect(gatilho()).toHaveAccessibleDescription(expect.stringContaining('Selecione a filial.'))
    expect(gatilho()).toHaveAccessibleDescription(expect.stringContaining('Só as filiais do seu acesso.'))
  })

  it('erro nulo ou vazio: sem alerta, sem aria-invalid e sem aria-describedby', () => {
    renderizar({ erro: null })

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(gatilho()).not.toHaveAttribute('aria-invalid')
    expect(gatilho()).not.toHaveAttribute('aria-describedby')
  })

  it('a mensagem de erro some quando o erro é limpo', () => {
    const { rerender } = render(
      <SelectPesquisavel rotulo="Filial" opcoes={OPCOES} valor={null} onSelecionar={vi.fn()} erro="Selecione a filial." />,
    )
    expect(screen.getByRole('alert')).toBeInTheDocument()

    rerender(<SelectPesquisavel rotulo="Filial" opcoes={OPCOES} valor="100" onSelecionar={vi.fn()} erro={null} />)

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(gatilho()).not.toHaveAttribute('aria-invalid')
  })
})
