import { render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { usuarioRapido } from '../test/usuario'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { AreaTexto } from './AreaTexto'
import { Campo } from './Campo'
import { Select } from './Select'

describe('F1.6 — Componentes base: Campo', () => {
  it('associa o rótulo ao input e repassa atributos nativos (type, placeholder, required, name)', () => {
    render(<Campo rotulo="Senha" type="password" placeholder="Sua senha" required name="senha" defaultValue="" />)

    const input = screen.getByLabelText(/Senha/)
    expect(input.tagName).toBe('INPUT')
    expect(input).toHaveAttribute('type', 'password')
    expect(input).toHaveAttribute('placeholder', 'Sua senha')
    expect(input).toBeRequired()
    expect(input).toHaveAttribute('name', 'senha')
  })

  it('usa o id informado para ligar label e input ou gera um, sem colidir entre dois campos', () => {
    render(
      <>
        <Campo id="campo-codigo" rotulo="Código" />
        <Campo rotulo="Nome" />
        <Campo rotulo="Descrição" />
      </>,
    )

    expect(screen.getByLabelText('Código')).toHaveAttribute('id', 'campo-codigo')
    const nome = screen.getByLabelText('Nome')
    const descricao = screen.getByLabelText('Descrição')
    expect(nome).toHaveAttribute('id')
    expect(descricao).toHaveAttribute('id')
    expect(nome.getAttribute('id')).not.toBe(descricao.getAttribute('id'))
  })

  it('chama onChange ao digitar', async () => {
    const user = usuarioRapido()
    const onChange = vi.fn()
    render(<Campo rotulo="Nome" onChange={onChange} />)

    await user.type(screen.getByLabelText('Nome'), 'Visitas')

    expect(onChange).toHaveBeenCalled()
    expect(screen.getByLabelText('Nome')).toHaveValue('Visitas')
  })

  it('sem erro, não mostra alerta nem marca inválido; pode ser desabilitado', () => {
    render(<Campo rotulo="Nome" disabled />)

    const input = screen.getByLabelText('Nome')
    expect(input).not.toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(input).toBeDisabled()
  })

  it('exibe a mensagem de erro junto ao campo, marca aria-invalid e a usa como descrição acessível', () => {
    render(<Campo rotulo="Nome" erro="Informe o nome" />)

    const input = screen.getByLabelText('Nome')
    expect(screen.getByText('Informe o nome')).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('Informe o nome')
  })

  it('exibe a dica como descrição acessível quando informada', () => {
    render(<Campo rotulo="Identificador" dica="Letras, números, _, - e ." />)

    expect(screen.getByLabelText('Identificador')).toHaveAccessibleDescription('Letras, números, _, - e .')
  })

  it('com erro e dica ao mesmo tempo, a descrição acessível contém os dois textos', () => {
    render(<Campo rotulo="Identificador" erro="Informe o identificador" dica="Letras, números, _, - e ." />)

    const input = screen.getByLabelText('Identificador')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription(/Informe o identificador/)
    expect(input).toHaveAccessibleDescription(/Letras, números, _, - e \./)
    expect(screen.getByRole('alert')).toHaveTextContent('Informe o identificador')
    expect(screen.getByText('Letras, números, _, - e .')).toBeInTheDocument()
  })

  describe('sufixo', () => {
    const botaoOlho = (
      <button type="button" aria-label="Mostrar senha">
        olho
      </button>
    )

    it('renderiza o sufixo no contêiner do input, logo após ele, fora do rótulo, sem repassá-lo como atributo nem criar descrição', () => {
      render(<Campo rotulo="Senha" type="password" sufixo={botaoOlho} />)

      const input = screen.getByLabelText('Senha')
      const botao = screen.getByRole('button', { name: 'Mostrar senha' })
      expect(input.tagName).toBe('INPUT')
      expect(input.parentElement).toContainElement(botao)
      expect(input.compareDocumentPosition(botao) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(input).not.toHaveAttribute('sufixo')
      expect(screen.getByText('Senha').tagName).toBe('LABEL')
      expect(screen.getByText('Senha')).not.toContainElement(botao)
      expect(input).not.toHaveAttribute('aria-describedby')
    })

    it('com erro e dica, a descrição acessível continua sendo apenas erro e dica (sem o sufixo)', () => {
      render(<Campo rotulo="Senha" erro="Informe a senha" dica="Mínimo de 6 caracteres" sufixo={botaoOlho} />)

      const input = screen.getByLabelText('Senha')
      expect(input).toHaveAttribute('aria-invalid', 'true')
      expect(input).toHaveAccessibleDescription('Informe a senha Mínimo de 6 caracteres')
      expect(screen.getByRole('alert')).toHaveTextContent('Informe a senha')
      expect(screen.getByRole('alert')).not.toContainElement(screen.getByRole('button', { name: 'Mostrar senha' }))
    })

    it('o sufixo é interativo: clicar nele não altera o valor do input; sem sufixo, não há outro controle', async () => {
      const user = usuarioRapido()
      const aoClicar = vi.fn()
      const { unmount } = render(
        <Campo
          rotulo="Senha"
          defaultValue="segredo"
          sufixo={
            <button type="button" aria-label="Mostrar senha" onClick={aoClicar}>
              olho
            </button>
          }
        />,
      )

      await user.click(screen.getByRole('button', { name: 'Mostrar senha' }))

      expect(aoClicar).toHaveBeenCalledTimes(1)
      expect(screen.getByLabelText('Senha')).toHaveValue('segredo')
      unmount()

      render(<Campo rotulo="Senha" />)
      expect(screen.queryByRole('button')).not.toBeInTheDocument()
    })
  })
})

const OPCOES = [
  { valor: '1', rotulo: 'Comercial' },
  { valor: '2', rotulo: 'Financeiro' },
]

interface CasoControle {
  componente: string
  papel: 'textbox' | 'combobox'
  renderizar: (obrigatorio?: boolean) => ReactElement
}

const CASOS: CasoControle[] = [
  {
    componente: 'Campo',
    papel: 'textbox',
    renderizar: (obrigatorio) => <Campo rotulo="Nome" obrigatorio={obrigatorio} />,
  },
  {
    componente: 'Select',
    papel: 'combobox',
    renderizar: (obrigatorio) => <Select rotulo="Nome" opcoes={OPCOES} placeholder="Selecione" obrigatorio={obrigatorio} />,
  },
  {
    componente: 'AreaTexto',
    papel: 'textbox',
    renderizar: (obrigatorio) => <AreaTexto rotulo="Nome" obrigatorio={obrigatorio} />,
  },
]

describe('F1.13 — Campos obrigatórios (Campo, Select e AreaTexto com obrigatorio)', () => {
  // A prop `obrigatorio` não pode chegar ao elemento nativo: o React avisaria (uma única vez por
  // arquivo) "Received `true` for a non-boolean attribute". Por isso o console é vigiado em todos os testes.
  let consoleErro: MockInstance<typeof console.error>

  beforeEach(() => {
    consoleErro = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    expect(consoleErro).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  describe.each(CASOS)('$componente', ({ papel, renderizar }) => {
    it('obrigatorio → aria-required="true", marca visual " *" aria-hidden no rótulo, nome acessível igual ao rótulo e sem vazar a prop no DOM', () => {
      const { container } = render(renderizar(true))

      const controle = screen.getByRole(papel, { name: 'Nome' })
      expect(controle).toHaveAttribute('aria-required', 'true')
      expect(screen.getByLabelText('Nome')).toBe(controle)
      expect(controle).not.toHaveAttribute('obrigatorio')

      const rotulo = container.querySelector('label')!
      const marca = rotulo.querySelector('.campo__obrigatorio')
      expect(marca).not.toBeNull()
      expect(marca).toHaveAttribute('aria-hidden', 'true')
      expect(marca!.textContent?.trim()).toBe('*')
      expect(rotulo.textContent).toBe(`Nome${marca!.textContent}`)
    })

    it.each([
      ['sem obrigatorio', undefined],
      ['obrigatorio={false}', false],
    ])('%s: sem aria-required e sem marca no rótulo', (_caso, obrigatorio) => {
      const { container } = render(renderizar(obrigatorio))

      expect(screen.getByRole(papel, { name: 'Nome' })).not.toHaveAttribute('aria-required')
      expect(container.querySelector('.campo__obrigatorio')).toBeNull()
    })
  })

  it('Campo com obrigatorio e erro mantém aria-invalid e aria-required juntos', () => {
    render(<Campo rotulo="Nome" obrigatorio erro="Informe o nome." />)

    const campo = screen.getByRole('textbox', { name: 'Nome' })
    expect(campo).toHaveAttribute('aria-required', 'true')
    expect(campo).toHaveAttribute('aria-invalid', 'true')
    expect(campo).toHaveAccessibleDescription('Informe o nome.')
  })
})
