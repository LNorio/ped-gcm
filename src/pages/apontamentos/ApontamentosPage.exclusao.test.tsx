import { render, screen, waitFor, within } from '@testing-library/react'
import { type Usuario, usuarioRapido } from '../../test/usuario'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { escolherAcao, itensPorMenuAcoes, rotuloAcoesApontamento } from '../../test/menuAcoes'
import { useAcaoConfirmada } from '../../hooks/useAcaoConfirmada'
import { MENSAGEM_SEM_CONEXAO, mensagemPadraoPorStatus } from '../../services/api'
import { definirToken, limparToken } from '../../services/sessao'
import { podeExecutar } from '../../sessao/permissoes'
import { ProvedorSessaoFalso } from '../../test/ProvedorSessaoFalso'
import { cabecalhoDaChamada, respostaErro, respostaJson, simularApi, type ChamadaRegistrada } from '../../test/apiFalsa'
import {
  APONTAMENTO_CHAMADOS_API,
  APONTAMENTO_RELATORIO_API,
  APONTAMENTO_TREINAMENTOS_API,
  NOMES_APONTAMENTOS,
  TIPOS_DO_USUARIO_API,
  apontamentosApi,
  rotaListarApontamentos,
} from '../../test/apontamentosFalsos'
import { FILIAIS, acessoFalso } from '../../test/sessaoFalsa'
import { segurarChamada } from '../../test/tiposApontamentosTela'
import type { Perfil } from '../../types/dominio'
import { ApontamentosPage } from './ApontamentosPage'

// Envolvem as implementações reais (o comportamento é o mesmo), para o teste verificar que a página
// consulta a matriz de ações e conduz o diálogo pelo hook genérico.
vi.mock('../../sessao/permissoes', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../sessao/permissoes')>()
  return { ...real, podeExecutar: vi.fn(real.podeExecutar) }
})
vi.mock('../../hooks/useAcaoConfirmada', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../hooks/useAcaoConfirmada')>()
  return { ...real, useAcaoConfirmada: vi.fn(real.useAcaoConfirmada) }
})

const ROTA = '/api/ped/apontamentos'
const CHAMADOS = 'Chamados resolvidos no prazo'
const IMPACTO_CHAMADOS =
  'O apontamento Chamados resolvidos no prazo e todos os seus lançamentos e histórico serão apagados. Esta ação não pode ser desfeita.'
const BLOQUEIO_TREINAMENTOS =
  'Este apontamento compõe os indicadores: Capacitação, Desenvolvimento de equipe e não pode ser excluído.'

/*
 * O conteúdo do diálogo (impacto, bloqueio com um ou vários indicadores, botões) é do
 * DialogoExcluirApontamento (DialogoExcluirApontamento.test.tsx); Validador e Preenchedor sem "Excluir"
 * ficam na integração.
 */
describe('F4.6 — Exclusão de apontamento (ApontamentosPage)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(async () => {
    sessionStorage.clear()
    limparToken()
    definirToken('token-123')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
    const real = await vi.importActual<typeof import('../../sessao/permissoes')>('../../sessao/permissoes')
    vi.mocked(podeExecutar).mockClear()
    vi.mocked(podeExecutar).mockImplementation(real.podeExecutar)
    vi.mocked(useAcaoConfirmada).mockClear()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    limparToken()
  })

  /** API com estado: o DELETE remove o apontamento da lista devolvida pelo GET. */
  function simularApiComEstado(aoExcluir?: (id: number) => Response | Promise<Response> | undefined) {
    let lista = apontamentosApi()
    const rotaExcluir = (id: number) => () => {
      const personalizada = aoExcluir?.(id)
      if (personalizada) return personalizada
      lista = lista.filter((a) => a.id !== id)
      return new Response(null, { status: 204 })
    }
    return simularApi(fetchFalso, {
      [`GET ${ROTA}`]: rotaListarApontamentos(() => lista),
      [`DELETE ${ROTA}/${APONTAMENTO_CHAMADOS_API.id}`]: rotaExcluir(APONTAMENTO_CHAMADOS_API.id),
      [`DELETE ${ROTA}/${APONTAMENTO_RELATORIO_API.id}`]: rotaExcluir(APONTAMENTO_RELATORIO_API.id),
      [`DELETE ${ROTA}/${APONTAMENTO_TREINAMENTOS_API.id}`]: rotaExcluir(APONTAMENTO_TREINAMENTOS_API.id),
    })
  }

  const deletes = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'DELETE')

  async function abrirTela(perfil: Perfil = 'admin') {
    const acesso =
      perfil === 'preenchedor'
        ? acessoFalso({ perfil, tipos: [TIPOS_DO_USUARIO_API[0]], todasAsFiliais: false, filiais: [FILIAIS[1]] })
        : acessoFalso({ perfil, tipos: TIPOS_DO_USUARIO_API, todasAsFiliais: true, filiais: FILIAIS })
    const resultado = render(
      <ProvedorSessaoFalso sessao={{ acesso }}>
        <ApontamentosPage />
      </ProvedorSessaoFalso>,
    )
    await screen.findByRole('table', { name: 'Apontamentos' })
    return resultado
  }

  async function confirmarExclusao(user: Usuario, nome: string) {
    await escolherAcao(user, rotuloAcoesApontamento(nome), 'Excluir')
    const dialogo = screen.getByRole('dialog', { name: 'Excluir apontamento' })
    await user.click(within(dialogo).getByRole('button', { name: 'Excluir' }))
    return dialogo
  }

  function chipTipo(nome: string) {
    return within(screen.getByRole('group', { name: 'Tipo' }))
      .queryAllByRole('button')
      .find((botao) => within(botao).queryByText(nome) !== null)
  }

  describe('item "Excluir" do menu de ações (matriz de ações)', () => {
    it('a página consulta podeExecutar(perfil, "excluir-apontamento")', async () => {
      simularApiComEstado()
      await abrirTela('admin')

      expect(podeExecutar).toHaveBeenCalledWith('admin', 'excluir-apontamento')
    })

    it('Admin vê "Excluir", como último item, no menu de todas as linhas', async () => {
      const user = usuarioRapido()
      simularApiComEstado()
      await abrirTela('admin')

      const menus = await itensPorMenuAcoes(user, NOMES_APONTAMENTOS.map(rotuloAcoesApontamento))
      expect(menus).toHaveLength(NOMES_APONTAMENTOS.length)
      for (const itens of menus) expect(itens.at(-1)).toBe('Excluir')
    })

    it('quem decide é a matriz de ações: negada, nem o Admin vê Excluir', async () => {
      const user = usuarioRapido()
      simularApiComEstado()
      vi.mocked(podeExecutar).mockImplementation((_perfil, acao) => acao !== 'excluir-apontamento')
      await abrirTela('admin')
      const menus = await itensPorMenuAcoes(user, NOMES_APONTAMENTOS.map(rotuloAcoesApontamento))
      expect(menus.flat()).not.toContain('Excluir')
      expect(menus.flat()).toContain('Desativar')
    })

    it('quem decide é a matriz de ações: liberada, o Validador vê Excluir em todas as linhas', async () => {
      const user = usuarioRapido()
      simularApiComEstado()
      vi.mocked(podeExecutar).mockImplementation((_perfil, acao) => acao === 'excluir-apontamento')
      await abrirTela('validador')
      const menus = await itensPorMenuAcoes(user, NOMES_APONTAMENTOS.map(rotuloAcoesApontamento))
      expect(menus).toHaveLength(5)
      for (const itens of menus) expect(itens).toContain('Excluir')
    })
  })

  it('"Excluir" abre a confirmação do apontamento clicado (conduzida por useAcaoConfirmada); Cancelar (foco de volta ao gatilho) e Esc fecham sem DELETE; com indicadores (inclusive vinculado a dashboard) o bloqueio é decidido no front (RN-11, RN-12) e "Entendi" fecha sem DELETE', async () => {
    const user = usuarioRapido()
    const chamadas = simularApiComEstado()
    await abrirTela()
    expect(useAcaoConfirmada).toHaveBeenCalled()

    await escolherAcao(user, rotuloAcoesApontamento(CHAMADOS), 'Excluir')
    const dialogo = screen.getByRole('dialog', { name: 'Excluir apontamento' })
    expect(dialogo).toHaveAttribute('aria-modal', 'true')
    expect(within(dialogo).getByText(IMPACTO_CHAMADOS)).toBeInTheDocument()
    const alvos = vi.mocked(useAcaoConfirmada).mock.results.map((resultado) => (resultado.value as { alvo: unknown }).alvo)
    expect(alvos).toContainEqual(expect.objectContaining({ id: 4, nome: CHAMADOS }))
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: rotuloAcoesApontamento(CHAMADOS) })).toHaveFocus()

    await escolherAcao(user, rotuloAcoesApontamento('Relatório mensal entregue'), 'Excluir')
    expect(
      within(screen.getByRole('dialog')).getByText(
        'O apontamento Relatório mensal entregue e todos os seus lançamentos e histórico serão apagados. Esta ação não pode ser desfeita.',
      ),
    ).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await escolherAcao(user, rotuloAcoesApontamento('Horas de treinamento realizadas'), 'Excluir')
    expect(within(screen.getByRole('dialog')).getByText(BLOQUEIO_TREINAMENTOS)).toBeInTheDocument()
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Excluir' })).not.toBeInTheDocument()
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Entendi' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await escolherAcao(user, rotuloAcoesApontamento('Roteiro de visitas elaborado'), 'Excluir')
    expect(
      within(screen.getByRole('dialog')).getByText('Este apontamento compõe os indicadores: Cobertura de visitas e não pode ser excluído.'),
    ).toBeInTheDocument()

    expect(deletes(chamadas)).toHaveLength(0)
    expect(screen.getByText(CHAMADOS)).toBeInTheDocument()
    expect(screen.getByText('Horas de treinamento realizadas')).toBeInTheDocument()
  })

  it('confirmar chama DELETE /{id} com o token; durante a chamada Excluir fica desabilitado e clique duplo, Cancelar e Esc são ignorados; depois fecha, notifica "Apontamento excluído.", remove a linha e o botão do tipo que zerou some', async () => {
    const user = usuarioRapido()
    const chamadas = simularApiComEstado()
    const exclusao = segurarChamada(fetchFalso, `DELETE ${ROTA}/${APONTAMENTO_CHAMADOS_API.id}`)
    await abrirTela()
    expect(chipTipo('Tecnologia da Informação')).toBeDefined()

    await escolherAcao(user, rotuloAcoesApontamento(CHAMADOS), 'Excluir')
    const dialogo = screen.getByRole('dialog', { name: 'Excluir apontamento' })
    const confirmar = within(dialogo).getByRole('button', { name: 'Excluir' })
    await user.click(confirmar)
    await user.click(confirmar)
    await waitFor(() => expect(confirmar).toBeDisabled())
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
    await user.keyboard('{Escape}')

    expect(screen.getByRole('dialog', { name: 'Excluir apontamento' })).toBeInTheDocument()
    expect(deletes(chamadas)).toHaveLength(1)
    expect(deletes(chamadas)[0].caminho).toBe(`${ROTA}/${APONTAMENTO_CHAMADOS_API.id}`)
    expect(cabecalhoDaChamada(deletes(chamadas)[0], 'Authorization')).toBe('Bearer token-123')

    exclusao.liberar()

    const notificacao = await screen.findByText('Apontamento excluído.')
    expect(notificacao.closest('[role="status"]')).toHaveClass('notificacao--sucesso')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText(CHAMADOS)).not.toBeInTheDocument())
    expect(screen.getByText('Roteiro de visitas elaborado')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /^Ações do apontamento / })).toHaveLength(4)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await waitFor(() => expect(chipTipo('Tecnologia da Informação')).toBeUndefined())
    expect(chipTipo('Comercial')).toBeDefined()
  })

  it('um apontamento inativo sem indicadores também pode ser excluído e a quantidade no botão do tipo dele diminui', async () => {
    const user = usuarioRapido()
    const chamadas = simularApiComEstado()
    await abrirTela()
    expect(within(chipTipo('Comercial')!).getByText('2')).toBeInTheDocument()

    await confirmarExclusao(user, 'Relatório mensal entregue')

    await screen.findByText('Apontamento excluído.')
    expect(deletes(chamadas)[0].caminho).toBe(`${ROTA}/${APONTAMENTO_RELATORIO_API.id}`)
    await waitFor(() => expect(screen.queryByText('Relatório mensal entregue')).not.toBeInTheDocument())
    await waitFor(() => expect(within(chipTipo('Comercial')!).getByText('1')).toBeInTheDocument())
  })

  it('erros da API (400 { mensagem, indicadores } do caso "já compôs" — A-10 —, 400 só com mensagem, 403, 500 sem mensagem, falha de rede) fecham o diálogo, mostram o Aviso de erro e mantêm a linha e os botões de tipo, sem notificação; uma exclusão posterior bem-sucedida remove o alerta', async () => {
    const user = usuarioRapido()
    let tentativa = 0
    const chamadas = simularApiComEstado(() => {
      tentativa += 1
      if (tentativa === 1) {
        return respostaJson(
          {
            mensagem: 'Este apontamento já compôs o indicador Cobertura de visitas e não pode ser excluído.',
            indicadores: [{ id: 1, nome: 'Cobertura de visitas' }],
          },
          400,
        )
      }
      if (tentativa === 2) return respostaErro(400, 'Apontamento não pode ser excluído.')
      if (tentativa === 3) return respostaErro(403, 'Apenas o administrador exclui apontamentos.')
      if (tentativa === 4) return respostaErro(500)
      if (tentativa === 5) return Promise.reject(new TypeError('Failed to fetch'))
      return undefined
    })
    await abrirTela()

    await confirmarExclusao(user, CHAMADOS)
    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent('Este apontamento já compôs o indicador Cobertura de visitas e não pode ser excluído.')
    expect(alerta).toHaveClass('aviso--erro')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText('Apontamento excluído.')).not.toBeInTheDocument()
    expect(deletes(chamadas)).toHaveLength(1)

    for (const mensagem of [
      'Apontamento não pode ser excluído.',
      'Apenas o administrador exclui apontamentos.',
      mensagemPadraoPorStatus(500),
      MENSAGEM_SEM_CONEXAO,
    ]) {
      await confirmarExclusao(user, CHAMADOS)
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(mensagem))
    }
    expect(screen.getByText(CHAMADOS)).toBeInTheDocument()
    expect(within(chipTipo('Tecnologia da Informação')!).getByText('1')).toBeInTheDocument()

    await confirmarExclusao(user, CHAMADOS)

    await screen.findByText('Apontamento excluído.')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText(CHAMADOS)).not.toBeInTheDocument())
  })
})
