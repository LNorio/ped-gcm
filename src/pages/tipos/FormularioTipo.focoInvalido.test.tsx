import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { NovoTipo } from '../../services/tiposService'
import { colaboradoresDominio, gruposDominio, tiposDominio } from '../../test/tiposFalsos'
import { colar, type Usuario, usuarioRapido } from '../../test/usuario'
import { FormularioTipo } from './FormularioTipo'

/**
 * F12.8 (RNF-05; M10 e M11 da revisão de acessibilidade da F12.1) — `FormularioTipo`.
 *
 * M10 — ao enviar com erros de validação:
 * - o foco vai para o primeiro campo inválido, na ordem da tela ("Nome do tipo"; sem erro no nome, o
 *   seletor "Selecionar grupo" dos vínculos);
 * - a mensagem desse campo chega ao leitor de tela: está na descrição acessível do controle focado ou
 *   é o único alerta da tela;
 * - nunca há mais de um `role="alert"` ao mesmo tempo por causa da validação (um resumo ou só o do
 *   campo focado; as demais mensagens continuam visíveis junto aos campos).
 *
 * M11 — depois do primeiro envio, as mensagens continuam se atualizando enquanto o usuário digita
 * (F3.4), mas sem serem anunciadas a cada tecla (fora de `role="alert"` e de região live).
 */
const MSG_NOME = 'Informe o nome do tipo.'
const MSG_DUPLICADO = 'Já existe um tipo com esse nome.'
const MSG_VINCULO = 'Vincule ao menos um grupo ou usuário.'

const emRegiaoAnunciada = (elemento: HTMLElement) =>
  elemento.closest('[role="alert"], [role="status"], [role="log"], [aria-live]:not([aria-live="off"])') !== null

/** Texto dos elementos referenciados pelo `aria-describedby` do controle. */
function descricaoDe(elemento: Element): string {
  return (elemento.getAttribute('aria-describedby') ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ')
}

/** A mensagem chega ao leitor: na descrição do controle focado ou como o único alerta da tela. */
function mensagemChegaAoLeitor(mensagem: string): boolean {
  const focado = document.activeElement
  if (focado && descricaoDe(focado).includes(mensagem)) return true
  const alertas = screen.queryAllByRole('alert')
  return alertas.length === 1 && (alertas[0].textContent ?? '').includes(mensagem)
}

describe('F12.8 — FormularioTipo: foco no primeiro campo inválido e anúncios da validação (RNF-05, M10/M11)', () => {
  function renderizar() {
    const onSalvar = vi.fn<(dados: NovoTipo) => void>()
    render(
      <FormularioTipo
        tiposExistentes={tiposDominio()}
        grupos={gruposDominio()}
        colaboradores={colaboradoresDominio()}
        carregandoListas={false}
        erroListas={null}
        salvando={false}
        erro={null}
        onSalvar={onSalvar}
        onCancelar={vi.fn()}
      />,
    )
    return { onSalvar }
  }

  const nome = () => screen.getByRole('textbox', { name: 'Nome do tipo' })
  const grupoGrupos = () => screen.getByRole('group', { name: 'Grupos vinculados' })
  const botaoGrupo = () => within(grupoGrupos()).getByRole('button', { name: 'Selecionar grupo' })
  const salvar = () => screen.getByRole('button', { name: 'Salvar tipo' })

  async function escolherGrupo(user: Usuario, rotulo: string) {
    if (within(grupoGrupos()).queryByRole('listbox') === null) await user.click(botaoGrupo())
    await user.click(
      within(within(grupoGrupos()).getByRole('listbox', { name: 'Grupos vinculados' })).getByRole('option', {
        name: (nomeOpcao) => nomeOpcao.startsWith(rotulo),
      }),
    )
  }

  describe('M10 — foco e alertas ao enviar com erros', () => {
    it('enviar vazio: foco em "Nome do tipo" com a mensagem chegando ao leitor, as duas mensagens visíveis e no máximo um alerta; um novo envio volta o foco ao primeiro inválido; com o nome preenchido, o foco vai para "Selecionar grupo"', async () => {
      const user = usuarioRapido()
      const { onSalvar } = renderizar()

      await user.click(salvar())
      expect(nome()).toHaveFocus()
      expect(mensagemChegaAoLeitor(MSG_NOME)).toBe(true)
      expect(onSalvar).not.toHaveBeenCalled()
      expect(screen.queryAllByRole('alert').length).toBeLessThanOrEqual(1)
      expect(screen.getByText(MSG_NOME)).toBeInTheDocument()
      expect(screen.getByText(MSG_VINCULO)).toBeInTheDocument()

      await user.click(botaoGrupo())
      await user.click(salvar())
      expect(nome()).toHaveFocus()
      expect(screen.queryAllByRole('alert').length).toBeLessThanOrEqual(1)

      await colar(user, nome(), 'Compras')
      await user.click(salvar())
      expect(botaoGrupo()).toHaveFocus()
      expect(mensagemChegaAoLeitor(MSG_VINCULO)).toBe(true)
      expect(screen.queryAllByRole('alert').length).toBeLessThanOrEqual(1)
      expect(onSalvar).not.toHaveBeenCalled()
    })

    it('nome repetido (de um tipo fixo, outra caixa) com vínculo: foco em "Nome do tipo" com "Já existe um tipo com esse nome."', async () => {
      const user = usuarioRapido()
      renderizar()

      await colar(user, nome(), 'fiscal')
      await escolherGrupo(user, 'DEF_ANALISTA FINANCEIRO')
      await user.click(salvar())

      expect(nome()).toHaveFocus()
      expect(mensagemChegaAoLeitor(MSG_DUPLICADO)).toBe(true)
    })
  })

  it('M11 — depois do envio, digitar um nome repetido e depois apagá-lo atualiza a mensagem no campo sem anunciá-la', async () => {
    const user = usuarioRapido()
    renderizar()

    await user.click(salvar())
    await user.type(nome(), 'fiscal')
    expect(emRegiaoAnunciada(screen.getByText(MSG_DUPLICADO))).toBe(false)
    expect(descricaoDe(nome())).toContain(MSG_DUPLICADO)

    await user.clear(nome())
    expect(emRegiaoAnunciada(screen.getByText(MSG_NOME))).toBe(false)
    expect(descricaoDe(nome())).toContain(MSG_NOME)
  })
})
