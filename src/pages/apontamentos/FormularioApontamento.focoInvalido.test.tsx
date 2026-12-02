import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TIPOS_DO_USUARIO_API } from '../../test/apontamentosFalsos'
import { usuarioRapido } from '../../test/usuario'
import type { NovoApontamento } from '../../types/dominio'
import { FormularioApontamento } from './FormularioApontamento'

/**
 * F12.8 (RNF-05; M10 da revisão de acessibilidade da F12.1) — `FormularioApontamento`.
 *
 * Ao enviar com erros de validação:
 * - o foco vai para o primeiro campo inválido, na ordem da tela (Nome → Tipo → Tipo de valor);
 * - a mensagem desse campo chega ao leitor de tela (descrição acessível do controle focado ou único
 *   alerta da tela);
 * - nunca há mais de um `role="alert"` ao mesmo tempo por causa da validação; as mensagens continuam
 *   visíveis junto aos campos (F4.4).
 */
const MSG_NOME = 'Informe o nome.'
const MSG_TIPO = 'Selecione o tipo.'
const MSG_TIPO_VALOR = 'Selecione o tipo de valor.'

function descricaoDe(elemento: Element): string {
  return (elemento.getAttribute('aria-describedby') ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ')
}

function mensagemChegaAoLeitor(mensagem: string): boolean {
  const focado = document.activeElement
  if (focado && descricaoDe(focado).includes(mensagem)) return true
  const alertas = screen.queryAllByRole('alert')
  return alertas.length === 1 && (alertas[0].textContent ?? '').includes(mensagem)
}

describe('F12.8 — FormularioApontamento: foco no primeiro campo inválido e um alerta por vez (RNF-05, M10)', () => {
  function renderizar() {
    const onSalvar = vi.fn<(dados: NovoApontamento) => void>()
    render(
      <FormularioApontamento tipos={TIPOS_DO_USUARIO_API} salvando={false} erro={null} onSalvar={onSalvar} onCancelar={vi.fn()} />,
    )
    return { onSalvar }
  }

  const campoNome = () => screen.getByRole('textbox', { name: 'Nome' })
  const selectTipo = () => screen.getByRole('combobox', { name: 'Tipo' })
  const selectTipoValor = () => screen.getByRole('combobox', { name: 'Tipo de valor' })
  const botaoSalvar = () => screen.getByRole('button', { name: 'Salvar' })

  it('enviar vazio leva o foco a "Nome", com "Informe o nome." chegando ao leitor', async () => {
    const user = usuarioRapido()
    const { onSalvar } = renderizar()

    await user.click(botaoSalvar())

    expect(campoNome()).toHaveFocus()
    expect(mensagemChegaAoLeitor(MSG_NOME)).toBe(true)
    expect(onSalvar).not.toHaveBeenCalled()
  })

  it('enviar vazio mostra as três mensagens, mas no máximo um role="alert"', async () => {
    const user = usuarioRapido()
    renderizar()

    await user.click(botaoSalvar())

    expect(screen.getByText(MSG_NOME)).toBeInTheDocument()
    expect(screen.getByText(MSG_TIPO)).toBeInTheDocument()
    expect(screen.getByText(MSG_TIPO_VALOR)).toBeInTheDocument()
    expect(screen.queryAllByRole('alert').length).toBeLessThanOrEqual(1)
  })

  it('com o nome preenchido, o foco vai para "Tipo", com "Selecione o tipo." chegando ao leitor', async () => {
    const user = usuarioRapido()
    renderizar()

    await user.type(campoNome(), 'Visitas')
    await user.click(botaoSalvar())

    expect(selectTipo()).toHaveFocus()
    expect(mensagemChegaAoLeitor(MSG_TIPO)).toBe(true)
    expect(screen.queryAllByRole('alert').length).toBeLessThanOrEqual(1)
  })

  it('com nome e tipo preenchidos, o foco vai para "Tipo de valor", com a mensagem chegando ao leitor', async () => {
    const user = usuarioRapido()
    renderizar()

    await user.type(campoNome(), 'Visitas')
    await user.selectOptions(selectTipo(), within(selectTipo()).getByRole('option', { name: 'Comercial' }))
    await user.click(botaoSalvar())

    expect(selectTipoValor()).toHaveFocus()
    expect(mensagemChegaAoLeitor(MSG_TIPO_VALOR)).toBe(true)
  })
})
