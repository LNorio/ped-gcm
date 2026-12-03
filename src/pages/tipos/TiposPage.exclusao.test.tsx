import { render, screen, waitFor, within } from '@testing-library/react'
import { usuarioRapido } from '../../test/usuario'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MENSAGEM_SEM_CONEXAO, mensagemPadraoPorStatus } from '../../services/api'
import { definirToken, limparToken } from '../../services/sessao'
import { ProvedorSessaoFalso } from '../../test/ProvedorSessaoFalso'
import { cabecalhoDaChamada, respostaErro, respostaJson, simularApi, type ChamadaRegistrada } from '../../test/apiFalsa'
import { FILIAIS, acessoFalso } from '../../test/sessaoFalsa'
import { escolherAcao, itensDoMenuAcoes } from '../../test/menuAcoes'
import { TIPO_LOGISTICA_API, TIPO_MARKETING_API, rotuloAcoesTipo, tiposApi, type TipoApontamentoApiFalso } from '../../test/tiposFalsos'
import type { Perfil } from '../../types/dominio'
import { TiposPage } from './TiposPage'

const IMPACTO_LOGISTICA = 'O tipo Logística será removido. Esta ação não pode ser desfeita.'
const BLOQUEIO_MARKETING = 'Este tipo possui 3 apontamentos vinculados e não pode ser excluído.'

/*
 * O conteúdo do diálogo (impacto, bloqueio no singular e no plural, botões) é do DialogoExcluirTipo
 * (DialogoExcluirTipo.test.tsx); aqui fica a condução pela página.
 */
describe('F3.3 — Exclusão de tipo personalizado (TiposPage)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    definirToken('token-123')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    limparToken()
  })

  /**
   * API com estado: o GET devolve a lista atual e o DELETE remove o tipo dela, para que a tela
   * possa tanto remover a linha localmente quanto recarregar a lista — os dois caminhos passam.
   */
  function simularApiComEstado(aoExcluir?: (id: number) => Response | Promise<Response> | undefined) {
    let lista: TipoApontamentoApiFalso[] = tiposApi()
    const rotaExcluir = (id: number) => () => {
      const personalizada = aoExcluir?.(id)
      if (personalizada) return personalizada
      lista = lista.filter((tipo) => tipo.id !== id)
      return new Response(null, { status: 204 })
    }
    return simularApi(fetchFalso, {
      'GET /api/ped/tipos-apontamento': () => respostaJson(lista),
      [`DELETE /api/ped/tipos-apontamento/${TIPO_LOGISTICA_API.id}`]: rotaExcluir(TIPO_LOGISTICA_API.id),
      [`DELETE /api/ped/tipos-apontamento/${TIPO_MARKETING_API.id}`]: rotaExcluir(TIPO_MARKETING_API.id),
    })
  }

  const exclusoes = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'DELETE')
  const dialogo = () => screen.getByRole('dialog', { name: 'Excluir tipo' })

  async function abrirTela(perfil: Perfil = 'admin') {
    render(
      <ProvedorSessaoFalso sessao={{ acesso: acessoFalso({ perfil, todasAsFiliais: true, filiais: FILIAIS }) }}>
        <TiposPage />
      </ProvedorSessaoFalso>,
    )
    await screen.findByRole('table', { name: 'Tipos de apontamento' })
  }

  async function confirmarExclusao(user: ReturnType<typeof usuarioRapido>, nome = 'Logística') {
    await escolherAcao(user, rotuloAcoesTipo(nome), 'Excluir')
    await user.click(within(dialogo()).getByRole('button', { name: 'Excluir' }))
  }

  it('"Excluir" no menu abre a confirmação do tipo clicado; Cancelar (foco de volta ao gatilho), Entendi (bloqueio do tipo com apontamentos, RN-13) e Esc fecham sem chamar a API e a linha fica', async () => {
    const user = usuarioRapido()
    const chamadas = simularApiComEstado()
    await abrirTela()

    await escolherAcao(user, rotuloAcoesTipo('Logística'), 'Excluir')
    expect(dialogo()).toHaveAttribute('aria-modal', 'true')
    expect(within(dialogo()).getByText(IMPACTO_LOGISTICA)).toBeInTheDocument()
    await user.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: rotuloAcoesTipo('Logística') })).toHaveFocus()

    await escolherAcao(user, rotuloAcoesTipo('Marketing'), 'Excluir')
    expect(within(dialogo()).queryByText(IMPACTO_LOGISTICA)).not.toBeInTheDocument()
    expect(within(dialogo()).getByText(BLOQUEIO_MARKETING)).toBeInTheDocument()
    expect(within(dialogo()).queryByRole('button', { name: 'Excluir' })).not.toBeInTheDocument()
    await user.click(within(dialogo()).getByRole('button', { name: 'Entendi' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await escolherAcao(user, rotuloAcoesTipo('Logística'), 'Excluir')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    expect(exclusoes(chamadas)).toHaveLength(0)
    expect(screen.getByRole('cell', { name: 'Logística' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Marketing' })).toBeInTheDocument()
    expect(screen.queryByText('Tipo excluído.')).not.toBeInTheDocument()
  })

  it('confirmar chama DELETE /{id} com o token; durante a chamada Excluir fica desabilitado, um segundo clique, Cancelar e Esc são ignorados; depois fecha, notifica "Tipo excluído.", remove a linha e atualiza a contagem de Personalizado', async () => {
    const user = usuarioRapido()
    let liberar: () => void = () => {}
    const chamadas = simularApiComEstado(
      () =>
        new Promise<Response>((resolve) => {
          liberar = () => resolve(new Response(null, { status: 204 }))
        }),
    )
    await abrirTela()

    await confirmarExclusao(user)
    const confirmar = within(dialogo()).getByRole('button', { name: 'Excluir' })
    await waitFor(() => expect(confirmar).toBeDisabled())
    await user.click(confirmar)
    await user.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }))
    await user.keyboard('{Escape}')

    expect(dialogo()).toBeInTheDocument()
    expect(exclusoes(chamadas)).toHaveLength(1)
    expect(exclusoes(chamadas)[0].caminho).toBe(`/api/ped/tipos-apontamento/${TIPO_LOGISTICA_API.id}`)
    expect(cabecalhoDaChamada(exclusoes(chamadas)[0], 'Authorization')).toBe('Bearer token-123')

    liberar()

    const notificacao = await screen.findByText('Tipo excluído.')
    expect(notificacao.closest('[role="status"]')).toHaveClass('notificacao--sucesso')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('cell', { name: 'Logística' })).not.toBeInTheDocument())
    expect(screen.getByRole('cell', { name: 'Marketing' })).toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Comercial' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: rotuloAcoesTipo('Logística') })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await waitFor(() => {
      const personalizado = within(screen.getByRole('listbox', { name: 'Origem' }))
        .getAllByRole('option')
        .find((opcao) => within(opcao).queryByText('Personalizado') !== null)!
      expect(within(personalizado).getByText('1')).toBeInTheDocument()
    })
  })

  it('erros da API (400 com a mensagem, 403 sem mensagem, falha de rede) fecham o diálogo, mostram o alerta de erro e mantêm a linha, sem notificação; uma exclusão posterior bem-sucedida remove o alerta', async () => {
    const user = usuarioRapido()
    let tentativa = 0
    const chamadas = simularApiComEstado(() => {
      tentativa += 1
      if (tentativa === 1) return respostaErro(400, 'Tipo possui apontamentos vinculados.')
      if (tentativa === 2) return respostaErro(403)
      if (tentativa === 3) return Promise.reject(new TypeError('Failed to fetch'))
      return undefined
    })
    await abrirTela()

    await confirmarExclusao(user)
    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent('Tipo possui apontamentos vinculados.')
    expect(alerta).toHaveClass('aviso--erro')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Logística' })).toBeInTheDocument()
    expect(screen.queryByText('Tipo excluído.')).not.toBeInTheDocument()
    expect(exclusoes(chamadas)).toHaveLength(1)

    await confirmarExclusao(user)
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(mensagemPadraoPorStatus(403)))

    await confirmarExclusao(user)
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_SEM_CONEXAO))
    expect(screen.getByRole('cell', { name: 'Logística' })).toBeInTheDocument()

    await confirmarExclusao(user)

    await screen.findByText('Tipo excluído.')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('cell', { name: 'Logística' })).not.toBeInTheDocument())
  })

  it('Validador vê "Excluir" nos personalizados e confirma como o Admin; o 403 da API mostra a mensagem da API (quem decide é a API)', async () => {
    const user = usuarioRapido()
    simularApiComEstado(() => respostaErro(403, 'Apenas o administrador pode excluir tipos.'))
    await abrirTela('validador')

    expect(await itensDoMenuAcoes(user, rotuloAcoesTipo('Marketing'))).toContain('Excluir')
    await confirmarExclusao(user)

    expect(await screen.findByRole('alert')).toHaveTextContent('Apenas o administrador pode excluir tipos.')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('cell', { name: 'Logística' })).toBeInTheDocument()
  })

  it('perfil sem a ação excluir-tipo (Preenchedor, se chegar à tela) não vê "Excluir" em nenhum tipo', async () => {
    simularApiComEstado()
    await abrirTela('preenchedor')

    expect(screen.queryByRole('menuitem', { name: 'Excluir' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: rotuloAcoesTipo('Logística') })).not.toBeInTheDocument()
  })
})
