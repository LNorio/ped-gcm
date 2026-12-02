import { render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { usuarioRapido } from '../test/usuario'
import { Campo } from './Campo'

/**
 * F12.8 (RNF-05; M10 e M11 da revisão de acessibilidade da F12.1) — anúncio do erro do `Campo`.
 *
 * M11 — validação em tempo real não é anunciada a cada tecla:
 * - sem edição, o erro recebido continua com `role="alert"` (F1.6), como depois de um envio;
 * - depois que o usuário digita no campo (evento de entrada com o foco nele), a mensagem de erro — que
 *   pode aparecer, trocar ou continuar — fica visível e na descrição acessível do campo, mas sem
 *   `role="alert"` e fora de região live, enquanto o foco estiver no campo;
 * - ao sair do campo (blur), a mensagem atual volta a ser anunciada (`role="alert"`).
 *
 * M10 — prop opcional `anunciarErro` (padrão `true`): com `false`, o erro nunca usa `role="alert"`
 * (continua visível, com `aria-invalid` e na descrição acessível). Os formulários usam essa prop para
 * não ter vários alertas ao mesmo tempo.
 */
const emRegiaoAnunciada = (elemento: HTMLElement) =>
  elemento.closest('[role="alert"], [role="status"], [role="log"], [aria-live]:not([aria-live="off"])') !== null

const MSG_VAZIO = 'Informe o nome.'
const MSG_CURTO = 'Mínimo de 3 caracteres.'

function erroDoNome(valor: string): string | null {
  if (valor === '') return MSG_VAZIO
  if (valor.length < 3) return MSG_CURTO
  return null
}

/** Campo com validação em tempo real (como um formulário depois da primeira tentativa de envio). */
function CampoValidado({ inicial = '', anunciarErro }: { inicial?: string; anunciarErro?: boolean }) {
  const [valor, setValor] = useState(inicial)
  return (
    <>
      <Campo
        rotulo="Nome"
        value={valor}
        onChange={(evento) => setValor(evento.target.value)}
        erro={erroDoNome(valor)}
        anunciarErro={anunciarErro}
      />
      <button type="button">Outro controle</button>
    </>
  )
}

const campo = () => screen.getByRole('textbox', { name: 'Nome' })

describe('F12.8 — Campo: erro não anunciado a cada tecla e prop anunciarErro (RNF-05, M10/M11)', () => {
  describe('M11 — validação em tempo real', () => {
    it('sem edição, o erro recebido é anunciado como alerta (como depois do envio)', () => {
      render(<CampoValidado />)

      expect(screen.getByRole('alert')).toHaveTextContent(MSG_VAZIO)
    })

    it('ao digitar, a mensagem que troca fica visível e na descrição do campo, mas não é anunciada', async () => {
      const user = usuarioRapido()
      render(<CampoValidado />)

      await user.type(campo(), 'a')

      const mensagem = screen.getByText(MSG_CURTO)
      expect(emRegiaoAnunciada(mensagem)).toBe(false)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(campo()).toHaveAttribute('aria-invalid', 'true')
      expect(campo()).toHaveAccessibleDescription(MSG_CURTO)
    })

    it('a cada nova tecla com o erro mantido, a mensagem continua sem ser anunciada', async () => {
      const user = usuarioRapido()
      render(<CampoValidado />)

      await user.type(campo(), 'a')
      await user.type(campo(), 'b')

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(emRegiaoAnunciada(screen.getByText(MSG_CURTO))).toBe(false)
    })

    it('um erro que aparece durante a digitação (campo apagado) também não é anunciado', async () => {
      const user = usuarioRapido()
      render(<CampoValidado inicial="Ana" />)
      expect(screen.queryByText(MSG_VAZIO)).not.toBeInTheDocument()

      await user.clear(campo())

      const mensagem = screen.getByText(MSG_VAZIO)
      expect(emRegiaoAnunciada(mensagem)).toBe(false)
      expect(campo()).toHaveAccessibleDescription(MSG_VAZIO)
    })

    it('ao sair do campo (Tab), a mensagem atual é anunciada como alerta', async () => {
      const user = usuarioRapido()
      render(<CampoValidado />)

      await user.type(campo(), 'a')
      await user.tab()

      expect(screen.getByRole('button', { name: 'Outro controle' })).toHaveFocus()
      expect(screen.getByRole('alert')).toHaveTextContent(MSG_CURTO)
    })

    it('ao corrigir o campo digitando, a mensagem some', async () => {
      const user = usuarioRapido()
      render(<CampoValidado />)

      await user.type(campo(), 'Ana')

      expect(screen.queryByText(MSG_CURTO)).not.toBeInTheDocument()
      expect(screen.queryByText(MSG_VAZIO)).not.toBeInTheDocument()
      expect(campo()).not.toHaveAttribute('aria-invalid')
    })
  })

  describe('M10 — prop anunciarErro', () => {
    it('anunciarErro={false}: erro visível, campo inválido e descrito pela mensagem, sem role="alert"', () => {
      render(<Campo rotulo="Nome" erro={MSG_VAZIO} anunciarErro={false} />)

      const mensagem = screen.getByText(MSG_VAZIO)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(emRegiaoAnunciada(mensagem)).toBe(false)
      expect(campo()).toHaveAttribute('aria-invalid', 'true')
      expect(campo()).toHaveAccessibleDescription(MSG_VAZIO)
    })

    it('anunciarErro={false} continua sem anunciar depois de sair do campo', async () => {
      const user = usuarioRapido()
      render(<CampoValidado anunciarErro={false} />)

      await user.type(campo(), 'a')
      await user.tab()

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByText(MSG_CURTO)).toBeInTheDocument()
    })

    it('anunciarErro não é repassado como atributo do input', () => {
      render(<Campo rotulo="Nome" erro={MSG_VAZIO} anunciarErro={false} />)

      expect(campo()).not.toHaveAttribute('anunciarErro')
      expect(campo()).not.toHaveAttribute('anunciarerro')
    })
  })
})
