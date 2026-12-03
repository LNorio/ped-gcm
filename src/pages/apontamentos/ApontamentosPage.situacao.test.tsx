import { render, screen, waitFor, within } from '@testing-library/react'
import { type Usuario, usuarioRapido } from '../../test/usuario'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { escolherAcao, itensDoMenuAcoes, rotuloAcoesApontamento } from '../../test/menuAcoes'
import { useAcaoConfirmada } from '../../hooks/useAcaoConfirmada'
import { MENSAGEM_SEM_CONEXAO, mensagemPadraoPorStatus } from '../../services/api'
import { definirToken, limparToken } from '../../services/sessao'
import { podeExecutar } from '../../sessao/permissoes'
import { ProvedorSessaoFalso } from '../../test/ProvedorSessaoFalso'
import { cabecalhoDaChamada, corpoDaChamada, respostaErro, respostaJson, simularApi, type ChamadaRegistrada } from '../../test/apiFalsa'
import {
  APONTAMENTO_CHAMADOS_API,
  APONTAMENTO_RELATORIO_API,
  APONTAMENTO_ROTEIRO_API,
  TIPOS_DO_USUARIO_API,
  apontamentosApi,
  rotaListarApontamentos,
  type ApontamentoApiFalso,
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
const RELATORIO = 'Relatório mensal entregue'
const IMPACTO_DESATIVAR =
  'Desativado, o apontamento sai do Preenchimento e dos próximos fechamentos. Lançamentos já feitos são mantidos.'
const IMPACTO_ATIVAR = 'Ativado, o apontamento volta ao Preenchimento.'

/* O conteúdo do diálogo é do DialogoSituacaoApontamento (DialogoSituacaoApontamento.test.tsx). */
describe('F4.5 — Ativar/desativar apontamento (ApontamentosPage)', () => {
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

  /** API com estado: o PUT grava a situação (com quem e quando) e o GET seguinte reflete a mudança. */
  function simularApiComEstado(aoAlterar?: (id: number) => Response | Promise<Response> | undefined) {
    let lista = apontamentosApi()
    const rotaAlterar = (id: number) => (init: RequestInit | undefined) => {
      const personalizada = aoAlterar?.(id)
      if (personalizada) return personalizada
      const { ativo } = JSON.parse(String(init?.body)) as { ativo: boolean }
      let atualizado: ApontamentoApiFalso | undefined
      lista = lista.map((a) => {
        if (a.id !== id) return a
        atualizado = { ...a, ativo, 'situacao alterada em': '2026-11-03 11:20:00', 'situacao alterada por': 'Fulano' }
        return atualizado
      })
      return respostaJson(atualizado)
    }
    return simularApi(fetchFalso, {
      [`GET ${ROTA}`]: rotaListarApontamentos(() => lista),
      [`PUT ${ROTA}/${APONTAMENTO_ROTEIRO_API.id}/situacao`]: rotaAlterar(APONTAMENTO_ROTEIRO_API.id),
      [`PUT ${ROTA}/${APONTAMENTO_CHAMADOS_API.id}/situacao`]: rotaAlterar(APONTAMENTO_CHAMADOS_API.id),
      [`PUT ${ROTA}/${APONTAMENTO_RELATORIO_API.id}/situacao`]: rotaAlterar(APONTAMENTO_RELATORIO_API.id),
    })
  }

  const puts = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'PUT')

  async function abrirTela(perfil: Perfil = 'admin') {
    const acesso =
      perfil === 'preenchedor'
        ? acessoFalso({ perfil, tipos: [TIPOS_DO_USUARIO_API[0]], todasAsFiliais: false, filiais: [FILIAIS[1]] })
        : acessoFalso({ perfil, tipos: TIPOS_DO_USUARIO_API, todasAsFiliais: true, filiais: FILIAIS })
    render(
      <ProvedorSessaoFalso sessao={{ acesso }}>
        <ApontamentosPage />
      </ProvedorSessaoFalso>,
    )
    await screen.findByRole('table', { name: 'Apontamentos' })
  }

  function etiquetaSituacao(nome: string) {
    const linha = screen.getByText(nome).closest('tr')!
    return within(within(linha).getAllByRole('cell')[3]).getByText(/^(Ativo|Inativo)$/)
  }

  function chipTipo(nome: string) {
    return within(screen.getByRole('group', { name: 'Tipo' }))
      .queryAllByRole('button')
      .find((botao) => within(botao).queryByText(nome) !== null)
  }

  async function confirmar(user: Usuario, nome: string, acao: 'Desativar' | 'Ativar') {
    await escolherAcao(user, rotuloAcoesApontamento(nome), acao)
    await user.click(within(screen.getByRole('dialog', { name: `${acao} apontamento` })).getByRole('button', { name: acao }))
  }

  describe('itens do menu de ações por perfil (matriz de ações)', () => {
    it('Admin vê "Desativar" nos ativos e "Ativar" nos inativos; a página consulta podeExecutar(perfil, "alterar-situacao-apontamento")', async () => {
      const user = usuarioRapido()
      simularApiComEstado()
      await abrirTela('admin')

      expect(podeExecutar).toHaveBeenCalledWith('admin', 'alterar-situacao-apontamento')
      const ativo = await itensDoMenuAcoes(user, rotuloAcoesApontamento(CHAMADOS))
      expect(ativo).toContain('Desativar')
      expect(ativo).not.toContain('Ativar')
      const inativo = await itensDoMenuAcoes(user, rotuloAcoesApontamento('Conciliação bancária concluída'))
      expect(inativo).toContain('Ativar')
      expect(inativo).not.toContain('Desativar')
    })

    it('Validador também: inclusive o apontamento vinculado a dashboard pode ser desativado (qualquer apontamento, RF-21)', async () => {
      const user = usuarioRapido()
      simularApiComEstado()
      await abrirTela('validador')

      expect(await itensDoMenuAcoes(user, rotuloAcoesApontamento('Roteiro de visitas elaborado'))).toEqual(['Desativar'])
      expect(await itensDoMenuAcoes(user, rotuloAcoesApontamento(RELATORIO))).toContain('Ativar')
    })

    it('Preenchedor não tem Desativar/Ativar: sem detalhes a linha não tem menu; com detalhes o menu tem só "Ver detalhes"', async () => {
      const user = usuarioRapido()
      simularApiComEstado()
      await abrirTela('preenchedor')

      expect(screen.queryByRole('button', { name: rotuloAcoesApontamento(CHAMADOS) })).not.toBeInTheDocument()
      expect(await itensDoMenuAcoes(user, rotuloAcoesApontamento(RELATORIO))).toEqual(['Ver detalhes'])
    })

    it('quem decide é a matriz de ações: negada, nem o Admin vê Desativar/Ativar; liberada, até o Preenchedor os vê', async () => {
      const user = usuarioRapido()
      simularApiComEstado()
      vi.mocked(podeExecutar).mockImplementation((_perfil, acao) => acao !== 'alterar-situacao-apontamento')
      const { unmount } = render(
        <ProvedorSessaoFalso sessao={{ acesso: acessoFalso({ perfil: 'admin', tipos: TIPOS_DO_USUARIO_API, todasAsFiliais: true, filiais: FILIAIS }) }}>
          <ApontamentosPage />
        </ProvedorSessaoFalso>,
      )
      await screen.findByRole('table', { name: 'Apontamentos' })
      expect(await itensDoMenuAcoes(user, rotuloAcoesApontamento(CHAMADOS))).toEqual(['Excluir'])
      expect(await itensDoMenuAcoes(user, rotuloAcoesApontamento('Conciliação bancária concluída'))).toEqual(['Ver detalhes', 'Excluir'])
      unmount()

      vi.mocked(podeExecutar).mockImplementation((_perfil, acao) => acao === 'alterar-situacao-apontamento')
      await abrirTela('preenchedor')
      expect(await itensDoMenuAcoes(user, rotuloAcoesApontamento(CHAMADOS))).toEqual(['Desativar'])
      expect(await itensDoMenuAcoes(user, rotuloAcoesApontamento(RELATORIO))).toEqual(['Ver detalhes', 'Ativar'])
    })
  })

  it('"Desativar" abre a confirmação (conduzida por useAcaoConfirmada, com o alvo da linha); Cancelar (foco de volta ao gatilho) e Esc fecham sem PUT e a situação não muda', async () => {
    const user = usuarioRapido()
    const chamadas = simularApiComEstado()
    await abrirTela()
    expect(useAcaoConfirmada).toHaveBeenCalled()

    await escolherAcao(user, rotuloAcoesApontamento(CHAMADOS), 'Desativar')

    const dialogo = screen.getByRole('dialog', { name: 'Desativar apontamento' })
    expect(dialogo).toHaveAttribute('aria-modal', 'true')
    expect(within(dialogo).getByText(IMPACTO_DESATIVAR)).toBeInTheDocument()
    const alvos = vi.mocked(useAcaoConfirmada).mock.results.map((resultado) => (resultado.value as { alvo: unknown }).alvo)
    expect(alvos).toContainEqual(expect.objectContaining({ id: 4, nome: CHAMADOS, ativo: true }))
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: rotuloAcoesApontamento(CHAMADOS) })).toHaveFocus()

    await escolherAcao(user, rotuloAcoesApontamento(CHAMADOS), 'Desativar')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    expect(puts(chamadas)).toHaveLength(0)
    expect(etiquetaSituacao(CHAMADOS)).toHaveTextContent('Ativo')
    expect(screen.queryByText('Situação alterada.')).not.toBeInTheDocument()
  })

  it('Desativar: PUT /{id}/situacao { ativo: false } com o token; durante a chamada o botão fica desabilitado e clique duplo, Cancelar e Esc são ignorados; sucesso → "Situação alterada.", etiqueta "Inativo", menu com "Ativar" e "Ver detalhes" (quem/quando da resposta, RNF-01); com "Todas" a linha fica e as demais não mudam', async () => {
    const user = usuarioRapido()
    const chamadas = simularApiComEstado()
    const put = segurarChamada(fetchFalso, `PUT ${ROTA}/${APONTAMENTO_CHAMADOS_API.id}/situacao`)
    await abrirTela()
    expect(await itensDoMenuAcoes(user, rotuloAcoesApontamento(CHAMADOS))).not.toContain('Ver detalhes')

    await escolherAcao(user, rotuloAcoesApontamento(CHAMADOS), 'Desativar')
    const dialogo = screen.getByRole('dialog', { name: 'Desativar apontamento' })
    const botao = within(dialogo).getByRole('button', { name: 'Desativar' })
    await user.click(botao)
    await user.click(botao)
    await waitFor(() => expect(botao).toBeDisabled())
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))
    await user.keyboard('{Escape}')

    expect(screen.getByRole('dialog', { name: 'Desativar apontamento' })).toBeInTheDocument()
    expect(puts(chamadas)).toHaveLength(1)
    expect(puts(chamadas)[0].caminho).toBe(`${ROTA}/${APONTAMENTO_CHAMADOS_API.id}/situacao`)
    expect(corpoDaChamada(puts(chamadas)[0])).toEqual({ ativo: false })
    expect(cabecalhoDaChamada(puts(chamadas)[0], 'Authorization')).toBe('Bearer token-123')

    put.liberar()

    const notificacao = await screen.findByText('Situação alterada.')
    expect(notificacao.closest('[role="status"]')).toHaveClass('notificacao--sucesso')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(etiquetaSituacao(CHAMADOS)).toHaveTextContent('Inativo'))
    expect(etiquetaSituacao(CHAMADOS)).toHaveClass('etiqueta--neutro')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(etiquetaSituacao('Roteiro de visitas elaborado')).toHaveTextContent('Ativo')
    expect(etiquetaSituacao('Horas de treinamento realizadas')).toHaveTextContent('Ativo')
    expect(etiquetaSituacao('Conciliação bancária concluída')).toHaveTextContent('Inativo')
    expect(within(chipTipo('Tecnologia da Informação')!).getByText('1')).toBeInTheDocument()
    const itens = await itensDoMenuAcoes(user, rotuloAcoesApontamento(CHAMADOS))
    expect(itens).toContain('Ativar')
    expect(itens).not.toContain('Desativar')
    await escolherAcao(user, rotuloAcoesApontamento(CHAMADOS), 'Ver detalhes')
    expect(screen.getByText('Situação alterada em 03/11/2026 11:20 por Fulano')).toBeInTheDocument()
  })

  it('Ativar (Validador): confirmação "Ativar apontamento" com o impacto, PUT { ativo: true }; sucesso → etiqueta "Ativo" e o item do menu vira "Desativar"', async () => {
    const user = usuarioRapido()
    const chamadas = simularApiComEstado()
    await abrirTela('validador')

    await escolherAcao(user, rotuloAcoesApontamento(RELATORIO), 'Ativar')
    const dialogo = screen.getByRole('dialog', { name: 'Ativar apontamento' })
    expect(within(dialogo).getByText(IMPACTO_ATIVAR)).toBeInTheDocument()
    await user.click(within(dialogo).getByRole('button', { name: 'Ativar' }))

    await screen.findByText('Situação alterada.')
    expect(puts(chamadas)[0].caminho).toBe(`${ROTA}/${APONTAMENTO_RELATORIO_API.id}/situacao`)
    expect(corpoDaChamada(puts(chamadas)[0])).toEqual({ ativo: true })
    await waitFor(() => expect(etiquetaSituacao(RELATORIO)).toHaveTextContent('Ativo'))
    expect(etiquetaSituacao(RELATORIO)).toHaveClass('etiqueta--sucesso')
    expect(await itensDoMenuAcoes(user, rotuloAcoesApontamento(RELATORIO))).toContain('Desativar')
  })

  it('erros da API (403 com a mensagem, 500 sem mensagem, falha de rede) fecham o diálogo, mostram o Aviso de erro e mantêm a situação, sem notificação; uma alteração posterior bem-sucedida remove o alerta', async () => {
    const user = usuarioRapido()
    let tentativa = 0
    const chamadas = simularApiComEstado(() => {
      tentativa += 1
      if (tentativa === 1) return respostaErro(403, 'Apenas Admin e Validador alteram a situação.')
      if (tentativa === 2) return respostaErro(500)
      if (tentativa === 3) return Promise.reject(new TypeError('Failed to fetch'))
      return undefined
    })
    await abrirTela('validador')

    await confirmar(user, CHAMADOS, 'Desativar')
    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent('Apenas Admin e Validador alteram a situação.')
    expect(alerta).toHaveClass('aviso--erro')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(etiquetaSituacao(CHAMADOS)).toHaveTextContent('Ativo')
    expect(screen.queryByText('Situação alterada.')).not.toBeInTheDocument()
    expect(puts(chamadas)).toHaveLength(1)

    await confirmar(user, CHAMADOS, 'Desativar')
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(mensagemPadraoPorStatus(500)))
    await confirmar(user, CHAMADOS, 'Desativar')
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_SEM_CONEXAO))
    expect(etiquetaSituacao(CHAMADOS)).toHaveTextContent('Ativo')

    await confirmar(user, CHAMADOS, 'Desativar')

    await screen.findByText('Situação alterada.')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await waitFor(() => expect(etiquetaSituacao(CHAMADOS)).toHaveTextContent('Inativo'))
  })

  describe('item que deixa de corresponder ao filtro de situação (decisão de 04/11/2026)', () => {
    function opcaoSituacao(rotulo: string) {
      const opcao = within(screen.getByRole('listbox', { name: 'Situação' }))
        .getAllByRole('option')
        .find((item) => within(item).queryByText(rotulo) !== null)
      if (!opcao) throw new Error(`Opção "${rotulo}" não encontrada`)
      return opcao
    }

    async function filtrarPor(user: Usuario, rotulo: string, nomeEsperado: string) {
      await user.click(opcaoSituacao(rotulo))
      await waitFor(() => expect(opcaoSituacao(rotulo)).toHaveAttribute('aria-selected', 'true'))
      await screen.findByText(nomeEsperado)
      await waitFor(() => expect(screen.queryByText('Carregando apontamentos…')).not.toBeInTheDocument())
    }

    it('com "Ativos", uma falha mantém a linha e o botão do tipo; desativar com sucesso tira a linha na hora e o botão do tipo que zerou some', async () => {
      const user = usuarioRapido()
      let tentativa = 0
      simularApiComEstado(() => {
        tentativa += 1
        return tentativa === 1 ? respostaErro(403, 'Apenas Admin e Validador alteram a situação.') : undefined
      })
      await abrirTela()
      await filtrarPor(user, 'Ativos', CHAMADOS)
      expect(chipTipo('Tecnologia da Informação')).toBeDefined()

      await confirmar(user, CHAMADOS, 'Desativar')
      await screen.findByRole('alert')
      expect(screen.getByText(CHAMADOS)).toBeInTheDocument()
      expect(chipTipo('Tecnologia da Informação')).toBeDefined()

      await confirmar(user, CHAMADOS, 'Desativar')

      await screen.findByText('Situação alterada.')
      expect(screen.queryByText(CHAMADOS)).not.toBeInTheDocument()
      expect(screen.getByText('Roteiro de visitas elaborado')).toBeInTheDocument()
      expect(screen.getByText('Horas de treinamento realizadas')).toBeInTheDocument()
      expect(chipTipo('Tecnologia da Informação')).toBeUndefined()
    })

    it('com "Inativos", ativar tira a linha da tabela e decrementa o botão do tipo', async () => {
      const user = usuarioRapido()
      simularApiComEstado()
      await abrirTela()
      await filtrarPor(user, 'Inativos', RELATORIO)
      expect(within(chipTipo('Comercial')!).getByText('1')).toBeInTheDocument()

      await confirmar(user, RELATORIO, 'Ativar')

      await screen.findByText('Situação alterada.')
      expect(screen.queryByText(RELATORIO)).not.toBeInTheDocument()
      expect(screen.getByText('Conciliação bancária concluída')).toBeInTheDocument()
      expect(chipTipo('Comercial')).toBeUndefined()
    })
  })
})
