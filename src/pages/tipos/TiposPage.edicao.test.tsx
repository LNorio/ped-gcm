import { render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MENSAGEM_SEM_CONEXAO } from '../../services/api'
import { definirToken, limparToken } from '../../services/sessao'
import { ProvedorSessaoFalso } from '../../test/ProvedorSessaoFalso'
import { cabecalhoDaChamada, corpoDaChamada, respostaErro, respostaJson, simularApi, type ChamadaRegistrada } from '../../test/apiFalsa'
import { escolherAcao, itensDoMenuAcoes } from '../../test/menuAcoes'
import { FILIAIS, acessoFalso } from '../../test/sessaoFalsa'
import {
  TIPOS_FIXOS_API,
  TIPO_LOGISTICA_API,
  colaboradoresApi,
  gruposApi,
  rotuloAcoesTipo,
  tiposApi,
  type TipoApontamentoApiFalso,
} from '../../test/tiposFalsos'
import {
  aguardarListasDoDialogo,
  celulaGruposDoTipo,
  escolherVinculo,
  segurarChamada,
  trocarResposta,
} from '../../test/tiposApontamentosTela'
import { type Usuario, usuarioRapido } from '../../test/usuario'
import type { Perfil } from '../../types/dominio'
import { TiposPage } from './TiposPage'

const tituloEdicao = (nome: string) => `Editar grupos do tipo ${nome}`
const COMERCIAL_API = TIPOS_FIXOS_API[0]

describe('F3.5 — Edição dos grupos e usuários vinculados a um tipo (TiposPage)', () => {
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
   * API com estado: o PUT aplica só as listas enviadas ao tipo da lista do GET (como o back faz) e
   * devolve o tipo atualizado. `aoAtualizar` pode devolver outra resposta.
   */
  function simularApiComEstado(aoAtualizar?: () => Response | Promise<Response> | undefined) {
    let lista: TipoApontamentoApiFalso[] = tiposApi()
    const rotaPut = (id: number) => (init: RequestInit | undefined) => {
      const personalizada = aoAtualizar?.()
      if (personalizada) return personalizada
      const corpo = JSON.parse(String(init?.body)) as { grupos?: number[]; usuarios?: number[] }
      const nomesGrupos = new Map(gruposApi().map((grupo) => [grupo.id, grupo.nome]))
      const nomesUsuarios = new Map(colaboradoresApi().map((c) => [c['id colaborador'], c.nome]))
      let atualizado: TipoApontamentoApiFalso | undefined
      lista = lista.map((tipo) => {
        if (tipo.id !== id) return tipo
        atualizado = {
          ...tipo,
          grupos: corpo.grupos ? corpo.grupos.map((g) => ({ id: g, nome: nomesGrupos.get(g) ?? `Grupo ${g}` })) : tipo.grupos,
          usuarios: corpo.usuarios ? corpo.usuarios.map((u) => ({ id: u, nome: nomesUsuarios.get(u) ?? `Usuário ${u}` })) : tipo.usuarios,
        }
        return atualizado
      })
      return respostaJson(atualizado)
    }
    return simularApi(fetchFalso, {
      'GET /api/ped/tipos-apontamento': () => respostaJson(lista),
      'GET /api/ped/grupos': () => respostaJson(gruposApi()),
      'GET /api/ped/vinculos': (_init, url) =>
        url.searchParams.get('tipo') === 'colaboradores' ? respostaJson(colaboradoresApi()) : respostaErro(400, 'tipo inválido'),
      [`PUT /api/ped/tipos-apontamento/${COMERCIAL_API.id}`]: rotaPut(COMERCIAL_API.id),
      [`PUT /api/ped/tipos-apontamento/${TIPO_LOGISTICA_API.id}`]: rotaPut(TIPO_LOGISTICA_API.id),
    })
  }

  const puts = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'PUT')

  async function abrirTela(perfil: Perfil = 'admin') {
    render(
      <ProvedorSessaoFalso sessao={{ acesso: acessoFalso({ perfil, todasAsFiliais: true, filiais: FILIAIS }) }}>
        <TiposPage />
      </ProvedorSessaoFalso>,
    )
    await screen.findByRole('table', { name: 'Tipos de apontamento' })
  }

  async function abrirEdicao(user: Usuario, nome: string) {
    await escolherAcao(user, rotuloAcoesTipo(nome), 'Editar grupos')
    return aguardarListasDoDialogo(tituloEdicao(nome))
  }

  const salvar = (dialogo: HTMLElement) => within(dialogo).getByRole('button', { name: 'Salvar alterações' })

  it.each<Perfil>(['admin', 'validador'])('%s vê "Editar grupos" no menu de tipos fixos e personalizados', async (perfil) => {
    const user = usuarioRapido()
    simularApiComEstado()
    await abrirTela(perfil)

    for (const nome of ['Comercial', 'Marketing']) {
      expect(await itensDoMenuAcoes(user, rotuloAcoesTipo(nome))).toContain('Editar grupos')
    }
  })

  it('perfil sem a ação editar-tipo (Preenchedor, se chegar à tela) não vê "Editar grupos"', async () => {
    simularApiComEstado()
    await abrirTela('preenchedor')

    expect(screen.queryByRole('button', { name: rotuloAcoesTipo('Comercial') })).not.toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Editar grupos' })).not.toBeInTheDocument()
  })

  it('"Editar grupos" abre o diálogo largo com o nome somente leitura, os vínculos atuais e as listas da API; "Cancelar" fecha sem PUT, devolve o foco ao gatilho e reabrir mostra os vínculos originais', async () => {
    const user = usuarioRapido()
    const chamadas = simularApiComEstado()
    await abrirTela()

    let dialogo = await abrirEdicao(user, 'Comercial')

    expect(dialogo).toHaveAttribute('aria-modal', 'true')
    expect(dialogo).toHaveClass('dialogo--largo')
    const nome = within(dialogo).getByRole('textbox', { name: 'Nome do tipo' })
    expect(nome).toHaveValue('Comercial')
    expect(nome).toHaveAttribute('readonly')
    const escolhidos = within(dialogo).getByRole('list', { name: 'Grupos escolhidos' })
    expect(within(escolhidos).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      expect.stringContaining('DEF_OPERADOR DE CAIXA'),
      expect.stringContaining('DEF_GERENTE DE LOJA'),
    ])
    expect(within(within(dialogo).getByRole('list', { name: 'Usuários escolhidos' })).getByText(/Fulano/)).toBeInTheDocument()
    expect(chamadas.filter((c) => c.caminho === '/api/ped/grupos')).toHaveLength(1)
    expect(chamadas.filter((c) => c.caminho === '/api/ped/vinculos')).toHaveLength(1)
    expect(salvar(dialogo)).toBeDisabled()

    await escolherVinculo(user, dialogo, 'Grupos vinculados', 'DEF_ANALISTA FINANCEIRO')
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(puts(chamadas)).toHaveLength(0)
    expect(screen.getByRole('button', { name: rotuloAcoesTipo('Comercial') })).toHaveFocus()

    dialogo = await abrirEdicao(user, 'Comercial')
    const reabertos = within(dialogo).getByRole('list', { name: 'Grupos escolhidos' })
    expect(within(reabertos).getAllByRole('listitem')).toHaveLength(2)
    expect(reabertos).not.toHaveTextContent('DEF_ANALISTA FINANCEIRO')
  })

  it('tipo fixo: trocar os grupos faz PUT /{id} só com { grupos } e "Salvar alterações" desabilitado durante a chamada; depois fecha, notifica "Tipo atualizado." e a tabela mostra os novos grupos', async () => {
    const user = usuarioRapido()
    const chamadas = simularApiComEstado()
    const put = segurarChamada(fetchFalso, `PUT /api/ped/tipos-apontamento/${COMERCIAL_API.id}`)
    await abrirTela()
    const dialogo = await abrirEdicao(user, 'Comercial')

    await user.click(within(dialogo).getByRole('button', { name: 'Remover DEF_GERENTE DE LOJA' }))
    await escolherVinculo(user, dialogo, 'Grupos vinculados', 'DEF_ANALISTA FINANCEIRO')
    await user.click(salvar(dialogo))

    await waitFor(() => expect(salvar(dialogo)).toBeDisabled())
    expect(puts(chamadas)).toHaveLength(1)
    expect(puts(chamadas)[0].caminho).toBe(`/api/ped/tipos-apontamento/${COMERCIAL_API.id}`)
    expect(corpoDaChamada(puts(chamadas)[0])).toEqual({ grupos: [4, 9] })
    expect(cabecalhoDaChamada(puts(chamadas)[0], 'Authorization')).toBe('Bearer token-123')

    put.liberar()

    const notificacao = await screen.findByText('Tipo atualizado.')
    expect(notificacao.closest('[role="status"]')).toHaveClass('notificacao--sucesso')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(celulaGruposDoTipo('Comercial')).toHaveTextContent('DEF_ANALISTA FINANCEIRO'))
    expect(celulaGruposDoTipo('Comercial')).not.toHaveTextContent('DEF_GERENTE DE LOJA')
    expect(celulaGruposDoTipo('Comercial')).toHaveTextContent('1 usuário vinculado')
  })

  it('tipo personalizado: alterar só os usuários envia { usuarios }', async () => {
    const user = usuarioRapido()
    const chamadas = simularApiComEstado()
    await abrirTela()
    const dialogo = await abrirEdicao(user, 'Logística')

    await user.click(within(dialogo).getByRole('button', { name: 'Remover Fulano' }))
    await user.click(salvar(dialogo))

    await screen.findByText('Tipo atualizado.')
    expect(corpoDaChamada(puts(chamadas)[0])).toEqual({ usuarios: [] })
    await waitFor(() => expect(celulaGruposDoTipo('Logística')).not.toHaveTextContent('usuário'))
  })

  it('"2xx = gravado" (resposta sem tipo): a tabela continua visível durante a recarga e, ao terminar, mostra os vínculos gravados e o foco volta ao gatilho do menu da linha', async () => {
    const user = usuarioRapido()
    simularApiComEstado()
    // O PUT grava na lista mas responde sem o tipo; as recargas do GET ficam pendentes até liberar().
    trocarResposta(fetchFalso, 'PUT', () => respostaJson({ mensagem: 'tipo atualizado' }))
    const recargas = segurarChamada(fetchFalso, 'GET /api/ped/tipos-apontamento', 2)
    await abrirTela()
    const dialogo = await abrirEdicao(user, 'Comercial')
    await escolherVinculo(user, dialogo, 'Grupos vinculados', 'DEF_SUPERVISÃO LOGÍSTICA')

    await user.click(salvar(dialogo))

    await waitFor(() => expect(recargas.feitas()).toBe(2))
    expect(screen.getByRole('table', { name: 'Tipos de apontamento' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: rotuloAcoesTipo('Comercial') })).toBeInTheDocument()

    recargas.liberar()

    await screen.findByText('Tipo atualizado.')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(celulaGruposDoTipo('Comercial')).toHaveTextContent('DEF_SUPERVISÃO LOGÍSTICA')
    expect(screen.getByRole('button', { name: rotuloAcoesTipo('Comercial') })).toHaveFocus()
  })

  it('erros do PUT (403 com a mensagem da API, falha de rede): o diálogo continua aberto com a mensagem, a tabela não muda e não há notificação', async () => {
    const user = usuarioRapido()
    let tentativa = 0
    simularApiComEstado(() => {
      tentativa += 1
      return tentativa === 1 ? respostaErro(403, 'Sem permissão.') : Promise.reject(new TypeError('Failed to fetch'))
    })
    await abrirTela()
    const dialogo = await abrirEdicao(user, 'Comercial')
    await escolherVinculo(user, dialogo, 'Grupos vinculados', 'DEF_ANALISTA FINANCEIRO')

    await user.click(salvar(dialogo))

    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('Sem permissão.')
    expect(screen.getByRole('dialog', { name: tituloEdicao('Comercial') })).toBeInTheDocument()
    expect(screen.queryByText('Tipo atualizado.')).not.toBeInTheDocument()
    expect(celulaGruposDoTipo('Comercial')).not.toHaveTextContent('DEF_ANALISTA FINANCEIRO')

    await user.click(salvar(dialogo))

    await waitFor(() => expect(within(dialogo).getByRole('alert')).toHaveTextContent(MENSAGEM_SEM_CONEXAO))
    expect(screen.queryByText('Tipo atualizado.')).not.toBeInTheDocument()
  })

  it('Enter nas buscas "Buscar grupo" e "Buscar usuário" não envia o formulário (sem PUT), mesmo com os vínculos alterados', async () => {
    const user = usuarioRapido()
    const chamadas = simularApiComEstado()
    await abrirTela()
    const dialogo = await abrirEdicao(user, 'Comercial')
    await escolherVinculo(user, dialogo, 'Grupos vinculados', 'DEF_ANALISTA FINANCEIRO')
    expect(salvar(dialogo)).toBeEnabled()

    const grupos = within(dialogo).getByRole('group', { name: 'Grupos vinculados' })
    await user.type(within(grupos).getByRole('searchbox', { name: 'Buscar grupo' }), 'a{Enter}')
    const usuarios = within(dialogo).getByRole('group', { name: 'Usuários vinculados' })
    await user.click(within(usuarios).getByRole('button', { name: 'Selecionar usuário' }))
    await user.type(within(usuarios).getByRole('searchbox', { name: 'Buscar usuário' }), 'a{Enter}')

    expect(puts(chamadas)).toHaveLength(0)
    expect(screen.getByRole('dialog', { name: tituloEdicao('Comercial') })).toBeInTheDocument()
    expect(screen.queryByText('Tipo atualizado.')).not.toBeInTheDocument()
  })
})
