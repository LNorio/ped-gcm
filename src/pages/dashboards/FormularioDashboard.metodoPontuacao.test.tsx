import { act, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paraDadoExterno, paraDashboard, paraIndicador } from '../../services/adaptadores'
import type { DetalheDashboard, PreviaTarefa } from '../../services/dashboardsService'
import {
  CARGOS_VINCULO,
  COLABORADORES_VINCULO,
  DASHBOARD_GERENTES_API,
  FILIAIS_VINCULO,
  dadosExternosParaDashboardApi,
  indicadoresParaDashboardApi,
} from '../../test/dashboardsFalsos'
import { type Usuario, colar, usuarioRapido } from '../../test/usuario'
import { METODOS_PONTUACAO, ROTULOS_METODO_PONTUACAO, type DadosDashboard } from '../../types/dominio'
import { FormularioDashboard, type FormularioDashboardProps, type ListasFormularioDashboard } from './FormularioDashboard'

const LISTAS: ListasFormularioDashboard = {
  indicadores: indicadoresParaDashboardApi().map(paraIndicador),
  dadosExternos: dadosExternosParaDashboardApi().map(paraDadoExterno),
  filiais: FILIAIS_VINCULO,
  cargos: CARGOS_VINCULO,
  colaboradores: COLABORADORES_VINCULO,
}

const ROTULO_METODO = 'Método de pontuação'
const ERRO_METODO_INDISPONIVEL = 'Escolha um método de pontuação disponível.'
const ATRASO_PREVIA_MS = 500
/** Código de um método que deixou de existir no back-end (fora de `METODOS_PONTUACAO`). */
const METODO_REMOVIDO = 'regressiva_2025'

/** PED Gerentes (mensal, por cargo), com o método do detalhe informado. */
function gerentes(metodoDePontuacao: string | null): DetalheDashboard {
  return {
    ...paraDashboard(DASHBOARD_GERENTES_API),
    metodoDePontuacao,
    codigosVinculados: ['Gerente de Loja'],
    pontuacaoBaseMaxima: 50,
    indicadorBaseDaFaixa: 3,
    formulaDePontuacao: 'Atingimento médio ponderado pelos pontos base.',
    observacaoParaTi: null,
    indicadores: [{ id: 3, nome: 'Faturamento líquido mensal', pontosBase: 50, calculoNoPeriodo: null, ativo: true, problema: null }],
    periodo: { codigo: '11/2026', inicio: '2026-11-01', fim: '2026-11-30' },
  }
}

/** Cadastro esperado do preenchimento padrão (`preencher`), mensal. */
const ESPERADO_CADASTRO: DadosDashboard = {
  nome: 'PED Vendedores',
  periodicidade: 'mensal',
  pontuacaoBaseMaxima: 100,
  tipoVinculo: 'cargos',
  itensVinculados: ['Vendedor'],
  indicadores: [{ idIndicador: 1, pontosBase: 100 }],
  indicadorBaseDaFaixa: 1,
  formulaDePontuacao: 'Soma simples.',
  observacaoParaTi: null,
  metodoDePontuacao: 'padrao',
}

/**
 * F7.16 — Método de pontuação do dashboard (A-08 do back-end). Interface: o `FormularioDashboard` não ganha
 * props novas.
 *
 * Alterado em 30/11/2026: a lista oficial vem de `GET /api/ped/metodos-pontuacao` (`listas.metodosPontuacao`,
 * ver `FormularioDashboard.metodosDaApi.test.tsx`). Estes testes renderizam **sem** essa lista, ou seja, cobrem
 * a lista alternativa (`METODOS_PONTUACAO` / `ROTULOS_METODO_PONTUACAO`) usada quando a consulta falha.
 *
 * - Campo obrigatório "Método de pontuação" (`Select` nativo, `aria-required`) com uma opção por método de
 *   `METODOS_PONTUACAO`, com o rótulo de `ROTULOS_METODO_PONTUACAO` (hoje só "Padrão"/`padrao`).
 * - Cadastro: começa em "Padrão"; `onSalvar` e `onPrevia` recebem `metodoDePontuacao: 'padrao'`.
 * - Edição: começa no `metodoDePontuacao` do detalhe; `null` (ou ausente) → "Padrão". Código fora da lista
 *   (método indisponível) aparece como a opção "{código} (indisponível)", selecionada; salvar com ela mostra
 *   no campo o erro "Escolha um método de pontuação disponível." (`aria-invalid` e descrição acessível) e não
 *   chama `onSalvar`; escolhido um método da lista, o envio segue com ele.
 */
describe('F7.16 — FormularioDashboard: método de pontuação', () => {
  function renderizar(props: Partial<FormularioDashboardProps> = {}) {
    const onPrevia = props.onPrevia ?? vi.fn<(dados: DadosDashboard) => Promise<PreviaTarefa>>().mockResolvedValue({ titulo: 'T', descricao: 'D' })
    const onSalvar = vi.fn<(dados: DadosDashboard) => void>()
    render(
      <FormularioDashboard
        dashboard={props.dashboard ?? null}
        tarefas={[]}
        listas={LISTAS}
        carregandoListas={false}
        erroListas={null}
        onPrevia={onPrevia}
        salvando={false}
        erro={props.erro ?? null}
        onSalvar={onSalvar}
        onCancelar={vi.fn()}
      />,
    )
    return { onPrevia, onSalvar }
  }

  const metodo = () => screen.getByRole('combobox', { name: ROTULO_METODO })
  const opcoesMetodo = () =>
    within(metodo())
      .getAllByRole('option')
      .map((opcao) => opcao.textContent)
  const opcaoSelecionada = () => within(metodo()).getAllByRole<HTMLOptionElement>('option').find((opcao) => opcao.selected)?.textContent
  const salvarCadastro = () => screen.getByRole('button', { name: 'Salvar e criar tarefa no Bitrix' })
  const salvarEdicao = () => screen.getByRole('button', { name: 'Salvar alterações' })
  /** Rótulos da lista fixa, lidos na hora (o módulo ainda não exporta a lista em TDD). */
  const rotulosDaLista = () => METODOS_PONTUACAO.map((codigo) => ROTULOS_METODO_PONTUACAO[codigo])

  /** Cadastro mensal válido: cargo Vendedor e Cobertura de visitas (100). */
  async function preencher(user: Usuario) {
    await colar(user, screen.getByRole('textbox', { name: 'Nome do dashboard' }), 'PED Vendedores')
    await user.type(screen.getByRole('textbox', { name: 'Pontuação base máxima' }), '100')
    await user.click(screen.getByRole('button', { name: 'Selecionar cargo de colaboradores' }))
    await user.click(
      within(screen.getByRole('listbox', { name: 'Cargos vinculados' })).getByRole('option', { name: (n) => n.startsWith('Vendedor') }),
    )
    const grupo = screen.getByRole('group', { name: 'Indicadores vinculados' })
    await user.click(within(grupo).getByRole('button', { name: 'Selecionar indicador' }))
    await user.click(
      within(within(grupo).getByRole('listbox', { name: 'Indicadores' })).getByRole('option', { name: (n) => n.startsWith('Cobertura de visitas') }),
    )
    await user.type(screen.getByRole('textbox', { name: 'Pontos base de Cobertura de visitas neste dashboard' }), '100')
    await user.selectOptions(screen.getByRole('combobox', { name: 'Indicador base da faixa' }), 'Cobertura de visitas')
    await colar(user, screen.getByRole('textbox', { name: 'Fórmula de pontuação' }), 'Soma simples.')
  }

  describe('cadastro', () => {
    it('mostra o campo obrigatório "Método de pontuação" com as opções da lista fixa e "Padrão" já selecionado', () => {
      renderizar()

      expect(metodo().tagName).toBe('SELECT')
      expect(metodo()).toBeRequired()
      expect(metodo()).toHaveValue('padrao')
      expect(opcaoSelecionada()).toBe('Padrão')
      expect(opcoesMetodo()).toEqual(rotulosDaLista())
      expect(opcoesMetodo()).not.toContainEqual(expect.stringContaining('indisponível'))
    })

    it('salvar envia metodoDePontuacao "padrao" junto dos demais dados', async () => {
      const user = usuarioRapido()
      const { onSalvar } = renderizar()

      await preencher(user)
      await user.click(salvarCadastro())

      expect(onSalvar).toHaveBeenCalledTimes(1)
      expect(onSalvar).toHaveBeenCalledWith(ESPERADO_CADASTRO)
    })

    it('o erro do back-end (400 de método inválido) aparece no formulário, como os demais erros da gravação', () => {
      renderizar({ erro: 'metodo de pontuacao invalido: use um destes: padrao' })

      expect(screen.getByRole('alert')).toHaveTextContent('metodo de pontuacao invalido: use um destes: padrao')
    })

    describe('prévia da tarefa de construção (F7.7)', () => {
      beforeEach(() => {
        vi.useFakeTimers({ shouldAdvanceTime: true })
      })

      afterEach(() => {
        vi.useRealTimers()
      })

      it('onPrevia recebe metodoDePontuacao "padrao"', async () => {
        const user = usuarioRapido()
        const { onPrevia } = renderizar()

        await preencher(user)
        await act(async () => {
          await vi.advanceTimersByTimeAsync(ATRASO_PREVIA_MS)
        })

        await waitFor(() => expect(onPrevia).toHaveBeenCalledTimes(1))
        expect(onPrevia).toHaveBeenCalledWith(ESPERADO_CADASTRO)
      })
    })
  })

  describe('edição', () => {
    it('detalhe com "padrao": o campo vem em "Padrão" e salvar envia "padrao"', async () => {
      const user = usuarioRapido()
      const { onSalvar } = renderizar({ dashboard: gerentes('padrao') })

      expect(metodo()).toHaveValue('padrao')
      expect(opcaoSelecionada()).toBe('Padrão')
      expect(opcoesMetodo()).toEqual(rotulosDaLista())

      await user.click(salvarEdicao())

      expect(onSalvar).toHaveBeenCalledWith(expect.objectContaining({ metodoDePontuacao: 'padrao', enviarTarefaTi: false }))
    })

    it('detalhe com método null: o campo vem em "Padrão" e salvar envia "padrao"', async () => {
      const user = usuarioRapido()
      const { onSalvar } = renderizar({ dashboard: gerentes(null) })

      expect(metodo()).toHaveValue('padrao')
      expect(opcaoSelecionada()).toBe('Padrão')
      expect(opcoesMetodo()).toEqual(rotulosDaLista())

      await user.click(salvarEdicao())

      expect(onSalvar).toHaveBeenCalledWith(expect.objectContaining({ metodoDePontuacao: 'padrao' }))
    })

    it('detalhe sem o campo (dashboard anterior ao método): o campo vem em "Padrão" e salvar envia "padrao"', async () => {
      const user = usuarioRapido()
      const semCampo = gerentes(null) as Partial<DetalheDashboard>
      delete semCampo.metodoDePontuacao
      const { onSalvar } = renderizar({ dashboard: semCampo as DetalheDashboard })

      expect(metodo()).toHaveValue('padrao')

      await user.click(salvarEdicao())

      expect(onSalvar).toHaveBeenCalledWith(expect.objectContaining({ metodoDePontuacao: 'padrao' }))
    })

    describe('método indisponível (código fora da lista)', () => {
      it('mostra a opção "{código} (indisponível)" selecionada, além das opções da lista', () => {
        renderizar({ dashboard: gerentes(METODO_REMOVIDO) })

        expect(metodo()).toHaveValue(METODO_REMOVIDO)
        expect(opcaoSelecionada()).toBe(`${METODO_REMOVIDO} (indisponível)`)
        expect(opcoesMetodo()).toContain(`${METODO_REMOVIDO} (indisponível)`)
        for (const rotulo of rotulosDaLista()) expect(opcoesMetodo()).toContain(rotulo)
        expect(screen.queryByText(ERRO_METODO_INDISPONIVEL)).not.toBeInTheDocument()
      })

      it('salvar mostra o erro no campo e não chama onSalvar', async () => {
        const user = usuarioRapido()
        const { onSalvar } = renderizar({ dashboard: gerentes(METODO_REMOVIDO) })

        await user.click(salvarEdicao())

        expect(screen.getByText(ERRO_METODO_INDISPONIVEL)).toBeInTheDocument()
        expect(metodo()).toHaveAttribute('aria-invalid', 'true')
        expect(metodo()).toHaveAccessibleDescription(expect.stringContaining(ERRO_METODO_INDISPONIVEL))
        expect(onSalvar).not.toHaveBeenCalled()
      })

      it('com "Enviar tarefa à TI" marcada, também não envia', async () => {
        const user = usuarioRapido()
        const { onSalvar } = renderizar({ dashboard: gerentes(METODO_REMOVIDO) })

        await user.click(screen.getByRole('checkbox', { name: /Enviar tarefa à TI para realizar as modificações/ }))
        await user.click(screen.getByRole('button', { name: 'Salvar e enviar tarefa à TI' }))

        expect(screen.getByText(ERRO_METODO_INDISPONIVEL)).toBeInTheDocument()
        expect(onSalvar).not.toHaveBeenCalled()
      })

      it('escolher "Padrão" e salvar envia "padrao", sem o erro', async () => {
        const user = usuarioRapido()
        const { onSalvar } = renderizar({ dashboard: gerentes(METODO_REMOVIDO) })

        await user.click(salvarEdicao())
        expect(screen.getByText(ERRO_METODO_INDISPONIVEL)).toBeInTheDocument()

        await user.selectOptions(metodo(), 'Padrão')
        await user.click(salvarEdicao())

        expect(onSalvar).toHaveBeenCalledTimes(1)
        expect(onSalvar).toHaveBeenCalledWith(expect.objectContaining({ metodoDePontuacao: 'padrao' }))
        expect(screen.queryByText(ERRO_METODO_INDISPONIVEL)).not.toBeInTheDocument()
        expect(metodo()).not.toHaveAttribute('aria-invalid', 'true')
      })
    })
  })
})
