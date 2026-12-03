import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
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
import { usuarioRapido } from '../../test/usuario'
import { METODOS_PONTUACAO, ROTULOS_METODO_PONTUACAO, type DadosDashboard, type OpcaoMetodoPontuacao } from '../../types/dominio'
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

/**
 * F7.16 — Método de pontuação do dashboard (A-08 do back-end). Interface: o `FormularioDashboard` não ganha
 * props novas.
 *
 * Alterado em 30/11/2026: a lista oficial vem de `GET /api/ped/metodos-pontuacao` (`listas.metodosPontuacao`,
 * no segundo `describe` deste arquivo). Os testes do primeiro `describe` renderizam **sem** essa lista, ou seja, cobrem
 * a lista alternativa (`METODOS_PONTUACAO` / `ROTULOS_METODO_PONTUACAO`) usada quando a consulta falha.
 *
 * - Campo obrigatório "Método de pontuação" (`Select` nativo, `aria-required`) com uma opção por método de
 *   `METODOS_PONTUACAO`, com o rótulo de `ROTULOS_METODO_PONTUACAO` (hoje só "Padrão"/`padrao`).
 * - Cadastro: começa em "Padrão"; `onSalvar` e `onPrevia` recebem `metodoDePontuacao: 'padrao'` (no `ESPERADO` de
 *   `FormularioDashboard.previa.test.tsx`).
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
  const salvarEdicao = () => screen.getByRole('button', { name: 'Salvar alterações' })
  /** Rótulos da lista fixa, lidos na hora (o módulo ainda não exporta a lista em TDD). */
  const rotulosDaLista = () => METODOS_PONTUACAO.map((codigo) => ROTULOS_METODO_PONTUACAO[codigo])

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

    it('o erro do back-end (400 de método inválido) aparece no formulário, como os demais erros da gravação', () => {
      renderizar({ erro: 'metodo de pontuacao invalido: use um destes: padrao' })

      expect(screen.getByRole('alert')).toHaveTextContent('metodo de pontuacao invalido: use um destes: padrao')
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
      it('mostra a opção "{código} (indisponível)" selecionada, além das opções da lista; salvar mostra o erro no campo e não chama onSalvar; escolher "Padrão" e salvar envia "padrao", sem o erro', async () => {
        const user = usuarioRapido()
        const { onSalvar } = renderizar({ dashboard: gerentes(METODO_REMOVIDO) })

        expect(metodo()).toHaveValue(METODO_REMOVIDO)
        expect(opcaoSelecionada()).toBe(`${METODO_REMOVIDO} (indisponível)`)
        expect(opcoesMetodo()).toContain(`${METODO_REMOVIDO} (indisponível)`)
        for (const rotulo of rotulosDaLista()) expect(opcoesMetodo()).toContain(rotulo)
        expect(screen.queryByText(ERRO_METODO_INDISPONIVEL)).not.toBeInTheDocument()

        await user.click(salvarEdicao())

        expect(screen.getByText(ERRO_METODO_INDISPONIVEL)).toBeInTheDocument()
        expect(metodo()).toHaveAttribute('aria-invalid', 'true')
        expect(metodo()).toHaveAccessibleDescription(expect.stringContaining(ERRO_METODO_INDISPONIVEL))
        expect(onSalvar).not.toHaveBeenCalled()

        await user.selectOptions(metodo(), 'Padrão')
        await user.click(salvarEdicao())

        expect(onSalvar).toHaveBeenCalledTimes(1)
        expect(onSalvar).toHaveBeenCalledWith(expect.objectContaining({ metodoDePontuacao: 'padrao' }))
        expect(screen.queryByText(ERRO_METODO_INDISPONIVEL)).not.toBeInTheDocument()
        expect(metodo()).not.toHaveAttribute('aria-invalid', 'true')
      })

      it('com "Enviar tarefa à TI" marcada, também não envia', async () => {
        const user = usuarioRapido()
        const { onSalvar } = renderizar({ dashboard: gerentes(METODO_REMOVIDO) })

        await user.click(screen.getByRole('checkbox', { name: /Enviar tarefa à TI para realizar as modificações/ }))
        await user.click(screen.getByRole('button', { name: 'Salvar e enviar tarefa à TI' }))

        expect(screen.getByText(ERRO_METODO_INDISPONIVEL)).toBeInTheDocument()
        expect(onSalvar).not.toHaveBeenCalled()
      })
    })
  })
})

/** Lista vinda de `GET /api/ped/metodos-pontuacao` (exemplo futuro, com um método indisponível). */
const METODOS_DA_API: OpcaoMetodoPontuacao[] = [
  { codigo: 'ponderado', nome: 'Ponderado por peso', disponivel: true },
  { codigo: 'padrao', nome: 'Padrão', disponivel: true },
  { codigo: 'regressiva_2025', nome: 'Regressiva 2025', disponivel: false },
]

/**
 * F7.16 (alterado em 30/11/2026) — métodos de pontuação vindos da API no formulário.
 *
 * Interface: `ListasFormularioDashboard.metodosPontuacao?: OpcaoMetodoPontuacao[]` (a página carrega com
 * `listarMetodosPontuacao()` ao abrir o formulário; sem ela, ou se a chamada falhar, usa
 * `METODOS_PONTUACAO_ALTERNATIVOS`).
 * - O select "Método de pontuação" tem uma opção por método com `disponivel: true`, na ordem da lista, com o
 *   `nome` como rótulo e o `codigo` como valor; itens com `disponivel: false` não aparecem como opção.
 * - Cadastro: começa em `padrao` quando ele está na lista (mesmo que não seja o primeiro).
 * - Edição: começa no `metodoDePontuacao` do detalhe; código fora da lista **ou indisponível** aparece como
 *   "{código} (indisponível)" e salvar mostra "Escolha um método de pontuação disponível.".
 * - `onSalvar` recebe o `codigo` escolhido (`DadosDashboard.metodoDePontuacao` passa a ser `string`).
 * - Sem `metodosPontuacao` nas listas: comportamento da lista alternativa (só "Padrão").
 * - Alterado em 01/12/2026 (decisão do orquestrador, para não bloquear o cadastro por uma resposta vazia): a regra
 *   fica no formulário, ao montar as opções — `listas.metodosPontuacao` sem nenhum item `disponivel: true` (lista
 *   vazia ou todos `disponivel: false`) também usa `METODOS_PONTUACAO_ALTERNATIVOS`, sem erro na tela; com ao menos
 *   um disponível, usa só a lista recebida.
 */
describe('F7.16 — FormularioDashboard: métodos de pontuação da API', () => {
  function renderizar(props: Partial<FormularioDashboardProps> & { metodos?: OpcaoMetodoPontuacao[] } = {}) {
    const onSalvar = vi.fn<(dados: DadosDashboard) => void>()
    const onPrevia = vi.fn<(dados: DadosDashboard) => Promise<PreviaTarefa>>().mockResolvedValue({ titulo: 'T', descricao: 'D' })
    const listas: ListasFormularioDashboard = props.metodos ? { ...LISTAS, metodosPontuacao: props.metodos } : LISTAS
    render(
      <FormularioDashboard
        dashboard={props.dashboard ?? null}
        tarefas={[]}
        listas={listas}
        carregandoListas={false}
        erroListas={null}
        onPrevia={onPrevia}
        salvando={false}
        erro={null}
        onSalvar={onSalvar}
        onCancelar={vi.fn()}
      />,
    )
    return { onSalvar }
  }

  const metodo = () => screen.getByRole('combobox', { name: ROTULO_METODO })
  const opcoes = () => within(metodo()).getAllByRole<HTMLOptionElement>('option')
  const rotulos = () => opcoes().map((opcao) => opcao.textContent)
  const valores = () => opcoes().map((opcao) => opcao.value)
  const salvarEdicao = () => screen.getByRole('button', { name: 'Salvar alterações' })

  describe('cadastro', () => {
    it('mostra só os métodos disponíveis, na ordem da API, com o nome como rótulo e o código como valor', () => {
      renderizar({ metodos: METODOS_DA_API })

      expect(rotulos()).toEqual(['Ponderado por peso', 'Padrão'])
      expect(valores()).toEqual(['ponderado', 'padrao'])
      expect(rotulos()).not.toContain('Regressiva 2025')
    })

    it('começa em "padrao" quando ele está na lista, mesmo que não seja o primeiro', () => {
      renderizar({ metodos: METODOS_DA_API })

      expect(metodo()).toHaveValue('padrao')
    })

    it('sem a lista da API (ausente): usa a lista alternativa, só "Padrão"', () => {
      renderizar()

      expect(rotulos()).toEqual(['Padrão'])
      expect(metodo()).toHaveValue('padrao')
    })
  })

  describe('edição', () => {
    it('detalhe com um método da API: vem selecionado e salvar envia o código', async () => {
      const user = usuarioRapido()
      const { onSalvar } = renderizar({ metodos: METODOS_DA_API, dashboard: gerentes('ponderado') })

      expect(metodo()).toHaveValue('ponderado')

      await user.click(salvarEdicao())

      expect(onSalvar).toHaveBeenCalledWith(expect.objectContaining({ metodoDePontuacao: 'ponderado' }))
    })

    it('trocar para outro método disponível envia o novo código', async () => {
      const user = usuarioRapido()
      const { onSalvar } = renderizar({ metodos: METODOS_DA_API, dashboard: gerentes('padrao') })

      await user.selectOptions(metodo(), 'Ponderado por peso')
      await user.click(salvarEdicao())

      expect(onSalvar).toHaveBeenCalledWith(expect.objectContaining({ metodoDePontuacao: 'ponderado' }))
    })

    it('método gravado com disponivel false aparece como "{código} (indisponível)" e barra o envio', async () => {
      const user = usuarioRapido()
      const { onSalvar } = renderizar({ metodos: METODOS_DA_API, dashboard: gerentes('regressiva_2025') })

      expect(metodo()).toHaveValue('regressiva_2025')
      expect(rotulos()).toEqual(['Ponderado por peso', 'Padrão', 'regressiva_2025 (indisponível)'])

      await user.click(salvarEdicao())

      expect(screen.getByText(ERRO_METODO_INDISPONIVEL)).toBeInTheDocument()
      expect(onSalvar).not.toHaveBeenCalled()
    })

    it('método gravado fora da lista da API aparece como indisponível; escolher um da lista libera o envio', async () => {
      const user = usuarioRapido()
      const { onSalvar } = renderizar({ metodos: METODOS_DA_API, dashboard: gerentes('removido_x') })

      expect(rotulos()).toContain('removido_x (indisponível)')
      await user.click(salvarEdicao())
      expect(screen.getByText(ERRO_METODO_INDISPONIVEL)).toBeInTheDocument()

      await user.selectOptions(metodo(), 'Padrão')
      await user.click(salvarEdicao())

      expect(onSalvar).toHaveBeenCalledTimes(1)
      expect(onSalvar).toHaveBeenCalledWith(expect.objectContaining({ metodoDePontuacao: 'padrao' }))
    })

    it('código que só existe na lista alternativa ("padrao") mas não veio da API é tratado como indisponível', () => {
      renderizar({ metodos: [{ codigo: 'ponderado', nome: 'Ponderado por peso', disponivel: true }], dashboard: gerentes('padrao') })

      expect(rotulos()).toEqual(['Ponderado por peso', 'padrao (indisponível)'])
    })
  })

  describe('lista da API sem nenhum método disponível (alterado em 01/12/2026)', () => {
    const TODOS_INDISPONIVEIS: OpcaoMetodoPontuacao[] = [
      { codigo: 'regressiva_2025', nome: 'Regressiva 2025', disponivel: false },
      { codigo: 'antigo', nome: 'Antigo', disponivel: false },
    ]

    it.each<[string, OpcaoMetodoPontuacao[]]>([
      ['lista vazia', []],
      ['todos com disponivel false', TODOS_INDISPONIVEIS],
    ])('cadastro (%s): usa a lista alternativa, com "Padrão" selecionado e sem erro', (_caso, metodos) => {
      renderizar({ metodos })

      expect(rotulos()).toEqual(['Padrão'])
      expect(valores()).toEqual(['padrao'])
      expect(metodo()).toHaveValue('padrao')
      expect(metodo()).not.toHaveAttribute('aria-invalid', 'true')
      expect(screen.queryByText(ERRO_METODO_INDISPONIVEL)).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it.each<[string, OpcaoMetodoPontuacao[]]>([
      ['lista vazia', []],
      ['todos com disponivel false', TODOS_INDISPONIVEIS],
    ])('edição com "padrao" gravado (%s): "Padrão" vem selecionado, sem "(indisponível)", e salvar envia "padrao"', async (_caso, metodos) => {
      const user = usuarioRapido()
      const { onSalvar } = renderizar({ metodos, dashboard: gerentes('padrao') })

      expect(rotulos()).toEqual(['Padrão'])
      expect(metodo()).toHaveValue('padrao')

      await user.click(salvarEdicao())

      expect(screen.queryByText(ERRO_METODO_INDISPONIVEL)).not.toBeInTheDocument()
      expect(onSalvar).toHaveBeenCalledWith(expect.objectContaining({ metodoDePontuacao: 'padrao' }))
    })

    it('edição com detalhe null e lista vazia: seleciona "Padrão" e salvar envia "padrao"', async () => {
      const user = usuarioRapido()
      const { onSalvar } = renderizar({ metodos: [], dashboard: gerentes(null) })

      expect(metodo()).toHaveValue('padrao')
      await user.click(salvarEdicao())

      expect(onSalvar).toHaveBeenCalledWith(expect.objectContaining({ metodoDePontuacao: 'padrao' }))
    })

    it('edição com um método gravado que veio indisponível (todos false): aparece como "(indisponível)" ao lado de "Padrão"', async () => {
      const user = usuarioRapido()
      const { onSalvar } = renderizar({ metodos: TODOS_INDISPONIVEIS, dashboard: gerentes('regressiva_2025') })

      expect(rotulos()).toEqual(['Padrão', 'regressiva_2025 (indisponível)'])
      expect(metodo()).toHaveValue('regressiva_2025')

      await user.click(salvarEdicao())
      expect(screen.getByText(ERRO_METODO_INDISPONIVEL)).toBeInTheDocument()
      expect(onSalvar).not.toHaveBeenCalled()

      await user.selectOptions(metodo(), 'Padrão')
      await user.click(salvarEdicao())
      expect(onSalvar).toHaveBeenCalledWith(expect.objectContaining({ metodoDePontuacao: 'padrao' }))
    })

    it('com ao menos um disponível, usa só a lista da API (a alternativa não é misturada)', () => {
      renderizar({
        metodos: [
          { codigo: 'antigo', nome: 'Antigo', disponivel: false },
          { codigo: 'ponderado', nome: 'Ponderado por peso', disponivel: true },
        ],
      })

      expect(rotulos()).toEqual(['Ponderado por peso'])
      expect(valores()).toEqual(['ponderado'])
    })
  })
})
