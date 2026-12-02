import { render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { usuarioRapido } from '../test/usuario'
import { AreaTexto } from './AreaTexto'

/**
 * F12.8 (RNF-05; M10 e M11 da revisão de acessibilidade da F12.1) — anúncio do erro da `AreaTexto`,
 * com as mesmas regras do `Campo`:
 * - sem edição, o erro continua com `role="alert"` (F1.6);
 * - depois de digitar com o foco na área, o erro fica visível e na descrição acessível, sem
 *   `role="alert"` e fora de região live; ao sair (blur), a mensagem atual volta a ser anunciada;
 * - `anunciarErro={false}` (padrão `true`): o erro nunca usa `role="alert"`.
 */
const emRegiaoAnunciada = (elemento: HTMLElement) =>
  elemento.closest('[role="alert"], [role="status"], [role="log"], [aria-live]:not([aria-live="off"])') !== null

const MSG_VAZIO = 'Informe o motivo.'
const MSG_CURTO = 'Descreva o motivo com ao menos 10 caracteres.'

function erroDoMotivo(valor: string): string | null {
  if (valor === '') return MSG_VAZIO
  if (valor.length < 10) return MSG_CURTO
  return null
}

function AreaValidada({ anunciarErro }: { anunciarErro?: boolean }) {
  const [valor, setValor] = useState('')
  return (
    <>
      <AreaTexto
        rotulo="Motivo"
        value={valor}
        onChange={(evento) => setValor(evento.target.value)}
        erro={erroDoMotivo(valor)}
        anunciarErro={anunciarErro}
      />
      <button type="button">Outro controle</button>
    </>
  )
}

const area = () => screen.getByRole('textbox', { name: 'Motivo' })

describe('F12.8 — AreaTexto: erro não anunciado a cada tecla e prop anunciarErro (RNF-05, M10/M11)', () => {
  it('sem edição, o erro recebido é anunciado como alerta', () => {
    render(<AreaValidada />)

    expect(screen.getByRole('alert')).toHaveTextContent(MSG_VAZIO)
  })

  it('ao digitar, a mensagem que troca fica visível e na descrição, mas não é anunciada', async () => {
    const user = usuarioRapido()
    render(<AreaValidada />)

    await user.type(area(), 'Ajuste')

    const mensagem = screen.getByText(MSG_CURTO)
    expect(emRegiaoAnunciada(mensagem)).toBe(false)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(area()).toHaveAttribute('aria-invalid', 'true')
    expect(area()).toHaveAccessibleDescription(MSG_CURTO)
  })

  it('ao sair da área (Tab), a mensagem atual é anunciada como alerta', async () => {
    const user = usuarioRapido()
    render(<AreaValidada />)

    await user.type(area(), 'Ajuste')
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
