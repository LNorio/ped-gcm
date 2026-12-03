import { act, render, screen } from '@testing-library/react'
import { useState, type ComponentType } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usuarioRapido } from '../test/usuario'
import { AreaTexto } from './AreaTexto'
import { Aviso } from './Aviso'
import { Campo } from './Campo'
import { ErroCampo } from './ErroCampo'
import { Notificacao } from './Notificacao'
import { Select } from './Select'

/**
 * Anúncios para leitores de tela nos componentes de base (RNF-05).
 *
 * F12.8 (M8, M10 e M11 da revisão de acessibilidade da F12.1):
 * - `ErroCampo` com a prop `anunciar` (padrão `true`): com `false`, a mensagem continua visível e com o `id`
 *   (para o `aria-describedby` do campo), mas sem `role="alert"` e fora de região live;
 * - `Campo` e `AreaTexto` (M11): sem edição, o erro recebido é alerta (F1.6); depois que o usuário digita com
 *   o foco no campo, a mensagem (que pode aparecer, trocar ou continuar) fica visível e na descrição
 *   acessível, sem `role="alert"` e fora de região live; ao sair do campo, a mensagem atual volta a ser
 *   anunciada;
 * - `Campo`, `AreaTexto` e `Select` (M10): prop `anunciarErro` (padrão `true`); com `false`, o erro nunca usa
 *   `role="alert"` (continua visível, com `aria-invalid` e na descrição acessível);
 * - `Notificacao` (M8): a região `role="status"` existe (vazia e acessível) desde a montagem; a mensagem
 *   entra nessa mesma região (o mesmo elemento), inclusive quando troca, muda de tipo ou volta depois de
 *   limpa; a notificação some em 3 s (RNF-08).
 *
 * F12.1 (M9) — `Aviso` com a prop `anunciar` (padrão `false`): os tipos `info`, `alerta` e `sucesso` passam a
 * `role="status"`; sem ela, continuam `role="note"`; `erro` continua `role="alert"` (F1.6).
 */
const emRegiaoAnunciada = (elemento: HTMLElement) =>
  elemento.closest('[role="alert"], [role="status"], [role="log"], [aria-live]:not([aria-live="off"])') !== null

describe('F12.8 — ErroCampo: prop anunciar (RNF-05, M10/M11)', () => {
  it.each([undefined, true])('anunciar=%s: a mensagem é anunciada como alerta', (anunciar) => {
    render(<ErroCampo id="erro-nome" mensagem="Informe o nome." anunciar={anunciar} />)

    expect(screen.getByRole('alert')).toHaveTextContent('Informe o nome.')
  })

  it('anunciar={false}: mensagem visível, com o id e a classe, sem role="alert" e fora de região live; sem mensagem, nada é renderizado', () => {
    const { rerender, container } = render(<ErroCampo id="erro-nome" mensagem="Informe o nome." anunciar={false} />)

    const mensagem = screen.getByText('Informe o nome.')
    expect(mensagem).toHaveAttribute('id', 'erro-nome')
    expect(mensagem).toHaveClass('erro-campo')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(emRegiaoAnunciada(mensagem)).toBe(false)

    rerender(<ErroCampo mensagem={null} anunciar={false} />)
    expect(container).toBeEmptyDOMElement()
  })
})

interface PropsCampoValidado {
  rotulo: string
  value: string
  onChange: (evento: { target: { value: string } }) => void
  erro: string | null
  anunciarErro?: boolean
}

/**
 * Campo de texto com validação em tempo real (como um formulário depois da primeira tentativa de envio):
 * vazio → `vazio`; menos de `minimo` caracteres → `curto`.
 */
function validado(Componente: ComponentType<PropsCampoValidado>, rotulo: string, minimo: number, vazio: string, curto: string) {
  return function Validado({ inicial = '', anunciarErro }: { inicial?: string; anunciarErro?: boolean }) {
    const [valor, setValor] = useState(inicial)
    const erro = valor === '' ? vazio : valor.length < minimo ? curto : null
    return (
      <>
        <Componente rotulo={rotulo} value={valor} onChange={(evento) => setValor(evento.target.value)} erro={erro} anunciarErro={anunciarErro} />
        <button type="button">Outro controle</button>
      </>
    )
  }
}

describe('F12.8 — Campo: erro não anunciado a cada tecla e prop anunciarErro (RNF-05, M10/M11)', () => {
  const MSG_VAZIO = 'Informe o nome.'
  const MSG_CURTO = 'Mínimo de 3 caracteres.'
  const CampoValidado = validado(Campo as unknown as ComponentType<PropsCampoValidado>, 'Nome', 3, MSG_VAZIO, MSG_CURTO)
  const campo = () => screen.getByRole('textbox', { name: 'Nome' })

  it('sem edição o erro é alerta; ao digitar, a mensagem que troca ou continua fica na descrição sem ser anunciada; ao sair (Tab), volta a ser alerta; corrigido, some', async () => {
    const user = usuarioRapido()
    render(<CampoValidado />)
    expect(screen.getByRole('alert')).toHaveTextContent(MSG_VAZIO)

    await user.type(campo(), 'a')
    expect(emRegiaoAnunciada(screen.getByText(MSG_CURTO))).toBe(false)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(campo()).toHaveAttribute('aria-invalid', 'true')
    expect(campo()).toHaveAccessibleDescription(MSG_CURTO)

    await user.type(campo(), 'b')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(emRegiaoAnunciada(screen.getByText(MSG_CURTO))).toBe(false)

    await user.tab()
    expect(screen.getByRole('button', { name: 'Outro controle' })).toHaveFocus()
    expect(screen.getByRole('alert')).toHaveTextContent(MSG_CURTO)

    await user.type(campo(), 'c')
    expect(screen.queryByText(MSG_CURTO)).not.toBeInTheDocument()
    expect(screen.queryByText(MSG_VAZIO)).not.toBeInTheDocument()
    expect(campo()).not.toHaveAttribute('aria-invalid')
  })

  it('um erro que aparece durante a digitação (campo apagado) também não é anunciado', async () => {
    const user = usuarioRapido()
    render(<CampoValidado inicial="Ana" />)
    expect(screen.queryByText(MSG_VAZIO)).not.toBeInTheDocument()

    await user.clear(campo())

    expect(emRegiaoAnunciada(screen.getByText(MSG_VAZIO))).toBe(false)
    expect(campo()).toHaveAccessibleDescription(MSG_VAZIO)
  })

  it('anunciarErro={false}: erro visível, campo inválido e descrito, sem role="alert" (nem depois de sair) e sem repassar a prop ao input', async () => {
    const user = usuarioRapido()
    render(<CampoValidado anunciarErro={false} />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(emRegiaoAnunciada(screen.getByText(MSG_VAZIO))).toBe(false)
    expect(campo()).toHaveAttribute('aria-invalid', 'true')
    expect(campo()).toHaveAccessibleDescription(MSG_VAZIO)
    expect(campo()).not.toHaveAttribute('anunciarErro')
    expect(campo()).not.toHaveAttribute('anunciarerro')

    await user.type(campo(), 'a')
    await user.tab()

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText(MSG_CURTO)).toBeInTheDocument()
  })
})

describe('F12.8 — AreaTexto: erro não anunciado a cada tecla e prop anunciarErro (RNF-05, M10/M11)', () => {
  const MSG_VAZIO = 'Informe o motivo.'
  const MSG_CURTO = 'Descreva o motivo com ao menos 10 caracteres.'
  const AreaValidada = validado(AreaTexto as unknown as ComponentType<PropsCampoValidado>, 'Motivo', 10, MSG_VAZIO, MSG_CURTO)
  const area = () => screen.getByRole('textbox', { name: 'Motivo' })

  it('sem edição o erro é alerta; ao digitar, a mensagem fica na descrição sem ser anunciada; ao sair (Tab), volta a ser alerta', async () => {
    const user = usuarioRapido()
    render(<AreaValidada />)
    expect(screen.getByRole('alert')).toHaveTextContent(MSG_VAZIO)

    await user.type(area(), 'Ajuste')
    expect(emRegiaoAnunciada(screen.getByText(MSG_CURTO))).toBe(false)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(area()).toHaveAttribute('aria-invalid', 'true')
    expect(area()).toHaveAccessibleDescription(MSG_CURTO)

    await user.tab()
    expect(screen.getByRole('alert')).toHaveTextContent(MSG_CURTO)
  })

  it('anunciarErro={false}: erro visível e descrito, sem role="alert", mesmo depois de sair da área', async () => {
    const user = usuarioRapido()
    render(<AreaValidada anunciarErro={false} />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(area()).toHaveAccessibleDescription(MSG_VAZIO)

    await user.type(area(), 'Ajuste')
    await user.tab()

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(emRegiaoAnunciada(screen.getByText(MSG_CURTO))).toBe(false)
  })
})

describe('F12.8 — Select: prop anunciarErro (RNF-05, M10)', () => {
  const OPCOES = [
    { valor: '1', rotulo: 'Comercial' },
    { valor: '2', rotulo: 'Financeiro' },
  ]

  it('sem a prop, o erro é alerta; anunciarErro={false}: erro visível, select inválido e descrito, sem role="alert"', () => {
    const { rerender } = render(<Select rotulo="Tipo" opcoes={OPCOES} placeholder="Selecione" erro="Selecione o tipo." />)
    expect(screen.getByRole('alert')).toHaveTextContent('Selecione o tipo.')

    rerender(<Select rotulo="Tipo" opcoes={OPCOES} placeholder="Selecione" erro="Selecione o tipo." anunciarErro={false} />)

    const select = screen.getByRole('combobox', { name: 'Tipo' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(emRegiaoAnunciada(screen.getByText('Selecione o tipo.'))).toBe(false)
    expect(select).toHaveAttribute('aria-invalid', 'true')
    expect(select).toHaveAccessibleDescription('Selecione o tipo.')
  })
})

describe('F12.8 — Notificacao: região de status presente antes do texto e duração de 3 s (RNF-05, M8)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('sem mensagem, a região de status já existe, vazia e acessível; a mensagem entra, troca, muda de tipo e volta depois de limpa sempre na mesma região', () => {
    const { rerender } = render(<Notificacao mensagem={null} onFechar={() => {}} />)
    const regiao = screen.getByRole('status')
    expect(regiao.textContent?.trim()).toBe('')
    expect(regiao).not.toHaveAttribute('hidden')
    expect(regiao).not.toHaveAttribute('aria-hidden', 'true')

    rerender(<Notificacao mensagem="Tipo cadastrado." onFechar={() => {}} />)
    expect(screen.getByRole('status')).toBe(regiao)
    expect(regiao).toHaveTextContent('Tipo cadastrado.')

    rerender(<Notificacao mensagem="Segunda" onFechar={() => {}} />)
    expect(screen.getByRole('status')).toBe(regiao)
    expect(regiao).toHaveTextContent('Segunda')

    rerender(<Notificacao mensagem="Falhou" tipo="erro" onFechar={() => {}} />)
    expect(screen.getByRole('status')).toBe(regiao)
    expect(regiao).toHaveClass('notificacao--erro')

    rerender(<Notificacao mensagem={null} onFechar={() => {}} />)
    expect(screen.getByRole('status')).toBe(regiao)
    expect(regiao.textContent?.trim()).toBe('')

    rerender(<Notificacao mensagem="Tipo excluído." onFechar={() => {}} />)
    expect(screen.getByRole('status')).toBe(regiao)
    expect(regiao).toHaveTextContent('Tipo excluído.')
  })

  it('a região montada já preenchida também é mantida ao limpar', () => {
    const { rerender } = render(<Notificacao mensagem="Tipo cadastrado." onFechar={() => {}} />)
    const regiao = screen.getByRole('status')

    rerender(<Notificacao mensagem={null} onFechar={() => {}} />)

    expect(screen.getByRole('status')).toBe(regiao)
    expect(regiao.textContent?.trim()).toBe('')
  })

  it('a mensagem que chega depois da montagem some em 3 s (padrão 3000 ms) e a região fica vazia após o pai limpar', () => {
    const onFechar = vi.fn()
    const { rerender } = render(<Notificacao mensagem={null} onFechar={onFechar} />)

    rerender(<Notificacao mensagem="Tipo cadastrado." onFechar={onFechar} />)
    act(() => {
      vi.advanceTimersByTime(2999)
    })
    expect(onFechar).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('Tipo cadastrado.')

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(onFechar).toHaveBeenCalledTimes(1)

    rerender(<Notificacao mensagem={null} onFechar={onFechar} />)
    expect(screen.getByRole('status').textContent?.trim()).toBe('')
  })
})

describe('F12.1 — Aviso: prop anunciar (M9)', () => {
  it('tipo "alerta" com anunciar usa role="status", com o título e o conteúdo', () => {
    render(
      <Aviso tipo="alerta" titulo="Atenção" anunciar>
        Há filiais sem tabela de faixas.
      </Aviso>,
    )

    const aviso = screen.getByRole('status')
    expect(aviso).toHaveTextContent('Atenção')
    expect(aviso).toHaveTextContent('Há filiais sem tabela de faixas.')
    expect(aviso).toHaveClass('aviso', 'aviso--alerta')
    expect(screen.queryByRole('note')).not.toBeInTheDocument()
  })

  it.each(['info', 'sucesso'] as const)('tipo "%s" com anunciar também usa role="status"', (tipo) => {
    render(
      <Aviso tipo={tipo} anunciar>
        Texto
      </Aviso>,
    )

    expect(screen.getByRole('status')).toHaveTextContent('Texto')
  })

  it.each([undefined, false])('anunciar=%s: o tipo "alerta" continua role="note" (padrão)', (anunciar) => {
    render(
      <Aviso tipo="alerta" anunciar={anunciar}>
        Texto do alerta
      </Aviso>,
    )

    expect(screen.getByRole('note')).toHaveTextContent('Texto do alerta')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('tipo "erro" continua role="alert" mesmo com anunciar (já é anunciado imediatamente)', () => {
    render(
      <Aviso tipo="erro" anunciar>
        Falha ao salvar.
      </Aviso>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Falha ao salvar.')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
