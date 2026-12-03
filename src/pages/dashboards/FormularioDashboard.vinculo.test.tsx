import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { paraDadoExterno, paraIndicador } from '../../services/adaptadores'
import {
  CARGOS_VINCULO,
  COLABORADORES_VINCULO,
  FILIAIS_VINCULO,
  dadosExternosParaDashboardApi,
  indicadoresParaDashboardApi,
} from '../../test/dashboardsFalsos'
import { type Usuario, usuarioRapido } from '../../test/usuario'
import { FormularioDashboard, type ListasFormularioDashboard } from './FormularioDashboard'

const LISTAS: ListasFormularioDashboard = {
  indicadores: indicadoresParaDashboardApi().map(paraIndicador),
  dadosExternos: dadosExternosParaDashboardApi().map(paraDadoExterno),
  filiais: FILIAIS_VINCULO,
  cargos: CARGOS_VINCULO,
  colaboradores: COLABORADORES_VINCULO,
}

/** Erro que o envio do formulário vazio mostra; a ausência dele indica que não houve envio. */
const ERRO_NOME = 'Informe o nome do dashboard.'

describe('F7.5 — FormularioDashboard: vínculo do dashboard no formulário (RF-49, RF-50, protótipo dashModal)', () => {
  function renderizar() {
    const onPrevia = vi.fn().mockResolvedValue({ titulo: 'T', descricao: 'D' })
    const onSalvar = vi.fn()
    render(
      <FormularioDashboard
        listas={LISTAS}
        carregandoListas={false}
        erroListas={null}
        onPrevia={onPrevia}
        salvando={false}
        erro={null}
        onSalvar={onSalvar}
        onCancelar={vi.fn()}
      />,
    )
    return { onPrevia, onSalvar }
  }

  const botaoTipo = () => screen.getByRole('button', { name: /^Tipo de vínculo do dashboard/ })
  const enviar = () => screen.getByRole('button', { name: 'Salvar e criar tarefa no Bitrix' })

  async function escolherTipo(user: Usuario, rotulo: string) {
    await user.click(botaoTipo())
    await user.click(
      within(screen.getByRole('listbox', { name: 'Tipo de vínculo do dashboard' })).getByRole('option', { name: (n) => n.startsWith(rotulo) }),
    )
  }

  it('o vínculo começa em "Cargos de colaboradores" (padrão do protótipo), com as listas recebidas da página', async () => {
    const user = usuarioRapido()
    renderizar()

    expect(botaoTipo()).toHaveTextContent('Cargos de colaboradores')
    expect(screen.getByText('Nenhum cargo selecionado.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Selecionar cargo de colaboradores' }))

    expect(within(screen.getByRole('listbox', { name: 'Cargos vinculados' })).getAllByRole('option')).toHaveLength(CARGOS_VINCULO.length)
  })

  it('cada tipo sem itens mostra o erro próprio e não salva (não existe mais "Selecione o tipo de vínculo."); trocar o tipo limpa o erro do anterior; escolher itens limpa o erro', async () => {
    const user = usuarioRapido()
    const { onSalvar } = renderizar()

    await user.click(enviar())

    expect(screen.getByText('Selecione ao menos um cargo de colaboradores.')).toBeInTheDocument()
    expect(screen.queryByText('Selecione o tipo de vínculo.')).not.toBeInTheDocument()

    await escolherTipo(user, 'Colaboradores específicos')
    expect(screen.queryByText('Selecione ao menos um cargo de colaboradores.')).not.toBeInTheDocument()
    await user.click(enviar())
    expect(screen.getByText('Selecione ao menos um colaborador.')).toBeInTheDocument()

    await escolherTipo(user, 'Filiais')
    await user.click(enviar())
    expect(screen.getByText('Selecione ao menos uma filial.')).toBeInTheDocument()
    expect(onSalvar).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Selecionar todas' }))

    expect(screen.queryByText('Selecione ao menos uma filial.')).not.toBeInTheDocument()
    // RF-50 alterado em 30/11/2026 (D-5): uma imagem por filial, sem colaborador.
    expect(screen.getByText('No encerramento serão geradas 4 imagens (uma por filial) nas filiais 100, 101, 102, 103.')).toBeInTheDocument()
  })

  /**
   * F1.18 — defeito do Enter (revisão de qualidade de 06/11/2026): Enter nas buscas do vínculo ("Buscar cargo" e
   * "Buscar colaborador", SeletorBusca da SecaoVinculo) enviava o formulário (envio implícito). Enter na busca
   * não envia: não chama onSalvar nem mostra os erros de validação do envio.
   */
  it('F1.18: Enter nas buscas "Buscar cargo" e "Buscar colaborador" não envia (sem onSalvar e sem os erros do envio); depois, "Salvar e criar tarefa no Bitrix" continua enviando', async () => {
    const user = usuarioRapido()
    const { onSalvar } = renderizar()

    await user.click(screen.getByRole('button', { name: 'Selecionar cargo de colaboradores' }))
    await user.type(screen.getByRole('searchbox', { name: 'Buscar cargo' }), 'gerente{Enter}')

    expect(onSalvar).not.toHaveBeenCalled()
    expect(screen.queryByText(ERRO_NOME)).not.toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Buscar cargo' })).toHaveValue('gerente')

    await escolherTipo(user, 'Colaboradores específicos')
    await user.click(screen.getByRole('button', { name: 'Selecionar colaborador' }))
    await user.type(screen.getByRole('searchbox', { name: 'Buscar colaborador' }), 'ana{Enter}')

    expect(onSalvar).not.toHaveBeenCalled()
    expect(screen.queryByText(ERRO_NOME)).not.toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: 'Buscar colaborador' })).toHaveValue('ana')

    await user.click(enviar())

    expect(screen.getByText(ERRO_NOME)).toBeInTheDocument()
    expect(screen.getByText('Selecione ao menos um colaborador.')).toBeInTheDocument()
  })
})
