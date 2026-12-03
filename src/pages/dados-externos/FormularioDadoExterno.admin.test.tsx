import { render, screen, within } from '@testing-library/react'
import { type Usuario, colar, usuarioRapido } from '../../test/usuario'
import { describe, expect, it, vi } from 'vitest'
import { TIPOS_DO_USUARIO_API } from '../../test/apontamentosFalsos'
import type { NovoDadoExterno } from '../../types/dominio'
import { FormularioDadoExterno, type FormularioDadoExternoProps } from './FormularioDadoExterno'

/**
 * Alteração de 03/12/2026: o cadastro do Admin não mostra mais o grupo "Identificadores existentes"
 * (sugestões "{IDENTIFICADOR} — usado por N dado(s)") e o formulário deixa de receber a prop
 * `identificadores`. O campo "Identificador da consulta" continua obrigatório e com as mesmas regras.
 * As sugestões continuam só na janela de conclusão da construção (DialogoConcluirConstrucao, F5.7).
 */
describe('F5.5 — FormularioDadoExterno variante Admin: identificador da consulta obrigatório, em maiúsculas e só com A–Z, 0–9, "_", "-" e "." (regra do back-end de 06/11/2026), e campo ou cálculo obrigatório (RF-26)', () => {
  function renderizar(props: Partial<FormularioDadoExternoProps> = {}) {
    const onSalvar = props.onSalvar ?? vi.fn<(dados: NovoDadoExterno) => void>()
    render(
      <FormularioDadoExterno
        tipos={TIPOS_DO_USUARIO_API}
        variante="admin"
        salvando={false}
        erro={null}
        onSalvar={onSalvar}
        onCancelar={vi.fn()}
      />,
    )
    return { onSalvar }
  }

  const identificador = () => screen.getByLabelText('Identificador da consulta') as HTMLInputElement
  const campoCalculo = () => screen.getByRole('textbox', { name: 'Campo ou cálculo' })
  const salvar = () => screen.getByRole('button', { name: 'Salvar' })

  async function escolher(user: Usuario, nomeCampo: string, rotulo: string) {
    const select = screen.getByRole('combobox', { name: nomeCampo })
    await user.selectOptions(select, within(select).getByRole('option', { name: rotulo }))
  }

  /** Preenche os campos comuns e, salvo `comCampoCalculo: false`, o "Campo ou cálculo". */
  async function preencherComuns(user: Usuario, { comCampoCalculo = true }: { comCampoCalculo?: boolean } = {}) {
    await colar(user, screen.getByRole('textbox', { name: 'Nome' }), 'Faturamento líquido')
    await escolher(user, 'Tipo', 'Comercial')
    await escolher(user, 'Sistema de origem', 'Senior ERP (Sapiens)')
    await escolher(user, 'Tipo de valor', 'Numeral')
    await escolher(user, 'Referência', 'Filial')
    await escolher(user, 'Coleta', 'Diária')
    await escolher(user, 'Sentido do cálculo', 'Somar')
    await escolher(user, 'Janela retroativa', '3 meses')
    if (comCampoCalculo) await colar(user, campoCalculo(), 'Soma do valor líquido das notas de venda.')
  }

  it('tem "Identificador da consulta" e "Campo ou cálculo" (área de texto) obrigatórios, sem "Observação para a TI" nem o aviso de tarefa (o Admin cadastra já ativo, sem tarefa)', () => {
    renderizar()

    expect(identificador()).toHaveAttribute('aria-required', 'true')
    expect(campoCalculo().tagName).toBe('TEXTAREA')
    expect(campoCalculo()).toHaveAttribute('aria-required', 'true')
    expect(screen.queryByLabelText('Observação para a TI')).not.toBeInTheDocument()
    expect(screen.queryByText('Ao salvar, será aberta uma tarefa para a equipe de TI.')).not.toBeInTheDocument()
  })

  it('sem campo ou cálculo (vazio ou só com espaços) mostra "Descreva o campo a buscar ou o cálculo a fazer." e não salva', async () => {
    const user = usuarioRapido()
    const { onSalvar } = renderizar()
    await preencherComuns(user, { comCampoCalculo: false })
    await user.type(identificador(), 'FATURAMENTO')

    await user.click(salvar())

    expect(screen.getByText('Descreva o campo a buscar ou o cálculo a fazer.')).toBeInTheDocument()
    expect(campoCalculo()).toHaveAttribute('aria-invalid', 'true')

    await user.type(campoCalculo(), '   ')
    await user.click(salvar())

    expect(screen.getByText('Descreva o campo a buscar ou o cálculo a fazer.')).toBeInTheDocument()
    expect(campoCalculo()).toHaveAttribute('aria-invalid', 'true')
    expect(onSalvar).not.toHaveBeenCalled()
  })

  it('sem identificador e sem campo ou cálculo mostra as duas mensagens e marca o identificador como inválido', async () => {
    const user = usuarioRapido()
    const { onSalvar } = renderizar()
    await preencherComuns(user, { comCampoCalculo: false })

    await user.click(salvar())

    expect(screen.getByText('Informe o identificador da consulta.')).toBeInTheDocument()
    expect(screen.getByText('Descreva o campo a buscar ou o cálculo a fazer.')).toBeInTheDocument()
    expect(identificador()).toHaveAttribute('aria-invalid', 'true')
    expect(onSalvar).not.toHaveBeenCalled()
  })

  it('identificador só com espaços ou só com caracteres inválidos fica vazio e conta como vazio ("Informe o identificador da consulta.")', async () => {
    const user = usuarioRapido()
    const { onSalvar } = renderizar()
    await preencherComuns(user)

    for (const texto of ['   ', 'çã !/@']) {
      await user.type(identificador(), texto)
      expect(identificador()).toHaveValue('')

      await user.click(salvar())

      expect(screen.getByText('Informe o identificador da consulta.')).toBeInTheDocument()
    }
    expect(onSalvar).not.toHaveBeenCalled()
  })

  describe('caracteres inválidos são descartados na hora (acentos, espaço e caracteres especiais)', () => {
    const CASOS: Array<[string, string]> = [
      ['ação ok', 'AOOK'],
      ['NOVOS-CLIENTES 2', 'NOVOS-CLIENTES2'],
      ['novos_clientes', 'NOVOS_CLIENTES'],
    ]

    it('ao digitar, o texto vai para maiúsculas no próprio campo, mantendo "_", "-" e "." e descartando o que não é A–Z, 0–9, "_", "-" ou "."', async () => {
      const user = usuarioRapido()
      renderizar()

      for (const [texto, esperado] of [...CASOS, ['fat_liq.filial-1 ç/!', 'FAT_LIQ.FILIAL-1'] as [string, string]]) {
        await user.clear(identificador())
        await user.type(identificador(), texto)
        expect(identificador()).toHaveValue(esperado)
      }
    })

    it('ao colar, o campo mostra o texto em maiúsculas e sem os caracteres inválidos', async () => {
      const user = usuarioRapido()
      renderizar()

      for (const [texto, esperado] of [...CASOS, ['Novos-Clientes Ação 2', 'NOVOS-CLIENTESAO2'] as [string, string]]) {
        await user.clear(identificador())
        await colar(user, identificador(), texto)
        expect(identificador()).toHaveValue(esperado)
      }
    })

    it('o campo nunca mostra caractere inválido, mesmo digitando no meio de um identificador válido', async () => {
      const user = usuarioRapido()
      renderizar()

      await user.type(identificador(), 'abc')
      await user.type(identificador(), ' é-')
      await user.type(identificador(), '_9.')
      await user.type(identificador(), ' ç/')

      expect(identificador()).toHaveValue('ABC-_9.')
      expect(identificador().value).toMatch(/^[A-Z0-9_\-.]*$/)
    })
  })

  it('envia o identificador em maiúsculas e sem espaços e o campo ou cálculo sem espaços nas pontas, com observacao null', async () => {
    const user = usuarioRapido()
    const { onSalvar } = renderizar()
    await preencherComuns(user, { comCampoCalculo: false })
    await colar(user, campoCalculo(), '  Soma do valor líquido das notas de venda.  ')
    await user.type(identificador(), '  faturamento ')

    await user.click(salvar())

    expect(onSalvar).toHaveBeenCalledTimes(1)
    expect(onSalvar).toHaveBeenCalledWith({
      nome: 'Faturamento líquido',
      idTipo: 1,
      sistemaOrigem: 'senior_erp',
      tipoValor: 'numeral',
      referencia: 'filial',
      coleta: 'diaria',
      diaDaColeta: null,
      sentidoCalculo: 'soma',
      janelaRetroativa: 3,
      comentarios: null,
      campoCalculo: 'Soma do valor líquido das notas de venda.',
      identificador: 'FATURAMENTO',
      observacao: null,
      // Arquivos anexos (F5.23, 03/12/2026): nenhum escolhido → [].
      arquivos: [],
    })
  })

  it('não mostra o grupo "Identificadores existentes" nem botões de sugestão ("… — usado por N dado(s)"); o identificador é digitado livremente e enviado', async () => {
    const user = usuarioRapido()
    const { onSalvar } = renderizar()
    await preencherComuns(user)

    expect(screen.queryByRole('group', { name: 'Identificadores existentes' })).not.toBeInTheDocument()
    expect(screen.queryByText('Identificadores existentes')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /usado por \d+ dados?$/ })).not.toBeInTheDocument()

    await user.type(identificador(), 'novo_codigo')
    expect(screen.queryByRole('group', { name: 'Identificadores existentes' })).not.toBeInTheDocument()
    await user.click(salvar())

    expect(onSalvar).toHaveBeenCalledWith(expect.objectContaining({ identificador: 'NOVO_CODIGO' }))
  })
})
