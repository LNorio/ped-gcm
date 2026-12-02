import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { paraDadoExterno, paraDashboard, paraIndicador } from '../../services/adaptadores'
import type { DetalheDashboard, PreviaTarefa } from '../../services/dashboardsService'
import {
  CARGOS_VINCULO,
  COLABORADORES_VINCULO,
  DASHBOARD_COMERCIAL_API,
  DASHBOARD_GERENTES_API,
  FILIAIS_VINCULO,
  dadosExternosParaDashboardApi,
  indicadoresParaDashboardApi,
} from '../../test/dashboardsFalsos'
import { type Usuario, usuarioRapido } from '../../test/usuario'
import type { DadosDashboard } from '../../types/dominio'
import { FormularioDashboard, type FormularioDashboardProps, type ListasFormularioDashboard } from './FormularioDashboard'

const LISTAS: ListasFormularioDashboard = {
  indicadores: indicadoresParaDashboardApi().map(paraIndicador),
  dadosExternos: dadosExternosParaDashboardApi().map(paraDadoExterno),
  filiais: FILIAIS_VINCULO,
  cargos: CARGOS_VINCULO,
  colaboradores: COLABORADORES_VINCULO,
}

const AVISO_RESTRITO = 'A prévia, as imagens e os PDFs deste dashboard ficam visíveis só para administradores.'
const TEXTO_SO_ADMIN = 'Só o administrador tira um dashboard do vínculo Filiais.'
const ROTULO_TIPO = 'Tipo de vínculo do dashboard'

/** PED Comercial (trimestral) salvo com vínculo por filiais (restrito ao admin). */
function comercialPorFiliais(): DetalheDashboard {
  return {
    ...paraDashboard({ ...DASHBOARD_COMERCIAL_API, 'acesso restrito': true }),
    codigosVinculados: ['100', '101', '102'],
    pontuacaoBaseMaxima: 100,
    indicadorBaseDaFaixa: 1,
    formulaDePontuacao: 'Soma simples.',
    observacaoParaTi: null,
    indicadores: [{ id: 1, nome: 'Cobertura de visitas', pontosBase: 100, calculoNoPeriodo: 'soma', ativo: true, problema: null }],
    periodo: { codigo: '4º tri/2026', inicio: '2026-10-01', fim: '2026-12-31' },
  }
}

/** PED Gerentes (mensal) salvo com vínculo por cargos. */
function gerentesPorCargos(): DetalheDashboard {
  return {
    ...paraDashboard(DASHBOARD_GERENTES_API),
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
 * F7.17 — FormularioDashboard e o vínculo "Filiais" restrito ao administrador (D-5, Swagger de produção
 * 2026-11-30d).
 *
 * Interface: prop nova `podeRemoverVinculoFiliais?: boolean` (padrão `true`; a página passa
 * `podeAcao('remover-vinculo-filiais')`, só Admin).
 * - Com o vínculo "Filiais" escolhido, o aviso "A prévia, as imagens e os PDFs deste dashboard ficam visíveis só
 *   para administradores." fica visível (cadastro e edição).
 * - Na **edição** de um dashboard cujo vínculo salvo (`dashboard.tipoVinculo`) é `filiais`, com
 *   `podeRemoverVinculoFiliais` `false` (Validador): na lista "Tipo de vínculo do dashboard", as opções
 *   "Cargos de colaboradores" e "Colaboradores específicos" ficam desabilitadas (`disabled` ou
 *   `aria-disabled="true"`), escolher uma delas não muda o vínculo, e aparece o texto "Só o administrador tira
 *   um dashboard do vínculo Filiais.". O Admin (`true`) troca normalmente.
 * - Trocar **para** Filiais continua permitido ao Validador (edição de dashboard por cargos e cadastro).
 */
describe('F7.17 — FormularioDashboard: vínculo Filiais restrito ao administrador', () => {
  function renderizar(props: Partial<FormularioDashboardProps> = {}) {
    const onSalvar = vi.fn<(dados: DadosDashboard) => void>()
    const onPrevia = vi.fn<(dados: DadosDashboard) => Promise<PreviaTarefa>>().mockResolvedValue({ titulo: 'T', descricao: 'D' })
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
        {...(props.podeRemoverVinculoFiliais === undefined ? {} : { podeRemoverVinculoFiliais: props.podeRemoverVinculoFiliais })}
      />,
    )
    return { onSalvar }
  }

  const botaoTipo = () => screen.getByRole('button', { name: new RegExp(`^${ROTULO_TIPO}`) })
  const opcaoTipo = (rotulo: string) =>
    within(screen.getByRole('listbox', { name: ROTULO_TIPO })).getByRole('option', { name: (n) => n.startsWith(rotulo) })
  const desabilitada = (elemento: HTMLElement) => elemento.hasAttribute('disabled') || elemento.getAttribute('aria-disabled') === 'true'

  async function abrirTipos(user: Usuario) {
    if (botaoTipo().getAttribute('aria-expanded') !== 'true') await user.click(botaoTipo())
  }

  async function escolherTipo(user: Usuario, rotulo: string) {
    await abrirTipos(user)
    await user.click(opcaoTipo(rotulo))
  }

  describe('aviso de acesso restrito', () => {
    it('no cadastro, escolher "Filiais" mostra o aviso; voltar para cargos o esconde', async () => {
      const user = usuarioRapido()
      renderizar()

      expect(screen.queryByText(AVISO_RESTRITO)).not.toBeInTheDocument()
      await escolherTipo(user, 'Filiais')
      expect(screen.getByText(AVISO_RESTRITO)).toBeInTheDocument()

      await escolherTipo(user, 'Cargos de colaboradores')
      expect(screen.queryByText(AVISO_RESTRITO)).not.toBeInTheDocument()
    })

    it('na edição de dashboard por filiais, o aviso já aparece', () => {
      renderizar({ dashboard: comercialPorFiliais() })

      expect(screen.getByText(AVISO_RESTRITO)).toBeInTheDocument()
    })
  })

  describe('Validador (podeRemoverVinculoFiliais false) editando dashboard por filiais', () => {
    it('as outras opções de vínculo ficam desabilitadas e o texto explica que só o administrador tira do vínculo Filiais', async () => {
      const user = usuarioRapido()
      renderizar({ dashboard: comercialPorFiliais(), podeRemoverVinculoFiliais: false })

      expect(screen.getByText(TEXTO_SO_ADMIN)).toBeInTheDocument()
      await abrirTipos(user)

      expect(desabilitada(opcaoTipo('Cargos de colaboradores'))).toBe(true)
      expect(desabilitada(opcaoTipo('Colaboradores específicos'))).toBe(true)
      expect(desabilitada(opcaoTipo('Filiais'))).toBe(false)
    })

    it('escolher outra opção não troca o vínculo nem limpa as filiais', async () => {
      const user = usuarioRapido()
      renderizar({ dashboard: comercialPorFiliais(), podeRemoverVinculoFiliais: false })

      await abrirTipos(user)
      await user.click(opcaoTipo('Cargos de colaboradores'))

      expect(botaoTipo()).toHaveTextContent('Filiais')
      expect(within(screen.getByRole('list', { name: 'Filiais escolhidas' })).getAllByRole('listitem')).toHaveLength(3)
    })

    it('salvar mantém o vínculo por filiais', async () => {
      const user = usuarioRapido()
      const { onSalvar } = renderizar({ dashboard: comercialPorFiliais(), podeRemoverVinculoFiliais: false })

      await user.click(screen.getByRole('button', { name: 'Salvar alterações' }))

      expect(onSalvar).toHaveBeenCalledWith(expect.objectContaining({ tipoVinculo: 'filiais', itensVinculados: ['100', '101', '102'] }))
    })
  })

  describe('Admin (podeRemoverVinculoFiliais true ou omitido) editando dashboard por filiais', () => {
    it.each([
      ['true', true],
      ['omitido (padrão)', undefined],
    ] as const)('com a prop %s, troca para "Cargos de colaboradores" e não vê o texto de bloqueio', async (_caso, pode) => {
      const user = usuarioRapido()
      renderizar({ dashboard: comercialPorFiliais(), podeRemoverVinculoFiliais: pode })

      expect(screen.queryByText(TEXTO_SO_ADMIN)).not.toBeInTheDocument()
      await abrirTipos(user)
      expect(desabilitada(opcaoTipo('Cargos de colaboradores'))).toBe(false)
      await user.click(opcaoTipo('Cargos de colaboradores'))

      expect(botaoTipo()).toHaveTextContent('Cargos de colaboradores')
      expect(screen.queryByText(AVISO_RESTRITO)).not.toBeInTheDocument()
    })
  })

  describe('trocar PARA Filiais continua permitido ao Validador', () => {
    it('edição de dashboard por cargos: todas as opções habilitadas e a troca para Filiais funciona', async () => {
      const user = usuarioRapido()
      renderizar({ dashboard: gerentesPorCargos(), podeRemoverVinculoFiliais: false })

      expect(screen.queryByText(TEXTO_SO_ADMIN)).not.toBeInTheDocument()
      await abrirTipos(user)
      for (const rotulo of ['Filiais', 'Cargos de colaboradores', 'Colaboradores específicos']) {
        expect(desabilitada(opcaoTipo(rotulo))).toBe(false)
      }
      await user.click(opcaoTipo('Filiais'))

      expect(botaoTipo()).toHaveTextContent('Filiais')
      expect(screen.getByText(AVISO_RESTRITO)).toBeInTheDocument()
    })

    it('edição de dashboard por cargos: depois de trocar para Filiais (ainda não salvo), pode voltar para Cargos', async () => {
      const user = usuarioRapido()
      renderizar({ dashboard: gerentesPorCargos(), podeRemoverVinculoFiliais: false })

      await escolherTipo(user, 'Filiais')
      await escolherTipo(user, 'Cargos de colaboradores')

      expect(botaoTipo()).toHaveTextContent('Cargos de colaboradores')
    })

    it('cadastro: o Validador escolhe Filiais e pode voltar para outro vínculo (não há vínculo salvo)', async () => {
      const user = usuarioRapido()
      renderizar({ podeRemoverVinculoFiliais: false })

      await escolherTipo(user, 'Filiais')
      expect(screen.queryByText(TEXTO_SO_ADMIN)).not.toBeInTheDocument()
      await escolherTipo(user, 'Colaboradores específicos')

      expect(botaoTipo()).toHaveTextContent('Colaboradores específicos')
    })
  })

  it('o erro 403 da gravação ("Acesso restrito ao administrador") aparece no alerta do formulário', () => {
    renderizar({ dashboard: comercialPorFiliais(), podeRemoverVinculoFiliais: false, erro: 'Acesso restrito ao administrador' })

    expect(screen.getByRole('alert')).toHaveTextContent('Acesso restrito ao administrador')
  })
})
