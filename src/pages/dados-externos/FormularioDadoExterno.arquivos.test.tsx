import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TIPOS_DO_USUARIO_API } from '../../test/apontamentosFalsos'
import { DICA_ARQUIVOS, ROTULO_ARQUIVOS, arquivoFalso } from '../../test/arquivosFalsos'
import { type Usuario, colar, usuarioRapido } from '../../test/usuario'
import type { NovoDadoExterno } from '../../types/dominio'
import { FormularioDadoExterno, type VarianteFormularioDadoExterno } from './FormularioDadoExterno'

/**
 * F5.23 — Arquivos anexos no `FormularioDadoExterno`: o campo `CampoArquivos` "Arquivos (opcional)" fica nas
 * duas variantes (`admin` e `solicitacao`, para todos os perfis), é opcional e `onSalvar` recebe
 * `arquivos: File[]` com os arquivos escolhidos, na ordem (vazio quando nenhum). Os demais campos e
 * validações não mudam.
 */
describe('F5.23 — FormularioDadoExterno: campo de arquivos nas duas variantes', () => {
  function renderizar(variante: VarianteFormularioDadoExterno) {
    const onSalvar = vi.fn<(dados: NovoDadoExterno) => void>()
    render(
      <FormularioDadoExterno
        tipos={TIPOS_DO_USUARIO_API}
        variante={variante}
        salvando={false}
        erro={null}
        onSalvar={onSalvar}
        onCancelar={vi.fn()}
      />,
    )
    return { onSalvar }
  }

  const arquivos = () => screen.getByLabelText(ROTULO_ARQUIVOS)

  async function escolher(user: Usuario, nomeCampo: string, rotulo: string) {
    const select = screen.getByRole('combobox', { name: nomeCampo })
    await user.selectOptions(select, within(select).getByRole('option', { name: rotulo }))
  }

  async function preencher(user: Usuario, variante: VarianteFormularioDadoExterno) {
    await colar(user, screen.getByRole('textbox', { name: 'Nome' }), 'Faturamento líquido')
    await escolher(user, 'Tipo', 'Comercial')
    await escolher(user, 'Sistema de origem', 'Senior ERP (Sapiens)')
    await escolher(user, 'Tipo de valor', 'Numeral')
    await escolher(user, 'Referência', 'Filial')
    await escolher(user, 'Coleta', 'Diária')
    await escolher(user, 'Sentido do cálculo', 'Usar só o último valor')
    await colar(user, screen.getByRole('textbox', { name: 'Campo ou cálculo' }), 'Soma do valor líquido.')
    if (variante === 'admin') await colar(user, screen.getByLabelText('Identificador da consulta'), 'FATURAMENTO')
  }

  it.each(['admin', 'solicitacao'] as const)('%s: tem o campo "Arquivos (opcional)" (input de arquivo múltiplo, não obrigatório) com a dica dos tipos e limites', (variante) => {
    renderizar(variante)

    expect(arquivos()).toHaveAttribute('type', 'file')
    expect(arquivos()).toHaveAttribute('multiple')
    expect(arquivos()).not.toHaveAttribute('aria-required', 'true')
    expect(arquivos()).not.toBeRequired()
    expect(screen.getByText(DICA_ARQUIVOS)).toBeInTheDocument()
  })

  it.each(['admin', 'solicitacao'] as const)('%s: sem arquivos salva normalmente com arquivos: []', async (variante) => {
    const user = usuarioRapido()
    const { onSalvar } = renderizar(variante)
    await preencher(user, variante)

    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(onSalvar).toHaveBeenCalledTimes(1)
    expect(onSalvar).toHaveBeenCalledWith(expect.objectContaining({ nome: 'Faturamento líquido', arquivos: [] }))
  })

  it.each(['admin', 'solicitacao'] as const)('%s: envia em onSalvar os arquivos escolhidos, na ordem, sem os removidos', async (variante) => {
    const user = usuarioRapido()
    const { onSalvar } = renderizar(variante)
    const pdf = arquivoFalso('layout.pdf')
    const png = arquivoFalso('tela.png')
    const jpg = arquivoFalso('foto.jpg')
    await preencher(user, variante)

    await user.upload(arquivos(), [pdf, png, jpg])
    await user.click(screen.getByRole('button', { name: 'Remover tela.png' }))
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(onSalvar).toHaveBeenCalledTimes(1)
    expect(onSalvar.mock.calls[0][0].arquivos).toEqual([pdf, jpg])
  })

  it('com erro de validação em outro campo, os arquivos escolhidos continuam na lista e não há envio', async () => {
    const user = usuarioRapido()
    const { onSalvar } = renderizar('admin')

    await user.upload(arquivos(), [arquivoFalso('layout.pdf')])
    await user.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(screen.getByText('Informe o nome.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remover layout.pdf' })).toBeInTheDocument()
    expect(onSalvar).not.toHaveBeenCalled()
  })
})
