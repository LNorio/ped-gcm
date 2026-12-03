import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken, obterToken } from '../../services/sessao'
import {
  FILIAIS_API,
  TIPOS_COM_DEPARTAMENTO_PESSOAL_ACESSO_API,
  TIPOS_FIXOS_ACESSO_API,
  acessoApi,
  cabecalhoDaChamada,
  corpoDaChamada,
  respostaErro,
  respostaJson,
  rotaEmSequencia,
  simularApi,
  type ChamadaRegistrada,
  type RotaFalsa,
} from '../../test/apiFalsa'
import { apontamentosApi, rotaListarApontamentos } from '../../test/apontamentosFalsos'
import { renderizarApp } from '../../test/renderizarApp'
import { colaboradoresApi, gruposApi, tiposApi, type TipoApontamentoApiFalso } from '../../test/tiposFalsos'
import { aguardarListasDoDialogo, celulaGruposDoTipo, escolherVinculo } from '../../test/tiposApontamentosTela'
import { type Usuario, colar, usuarioRapido } from '../../test/usuario'

const TITULO = 'Novo tipo de apontamento'
const MENSAGEM_SESSAO_EXPIRADA = 'Sua sessão expirou. Entre novamente.'

describe('F3.4 — Cadastro de tipo personalizado (integração: /tipos com Admin e Validador)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    sessionStorage.setItem('ped.token', 'token-salvo')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  const acesso = (perfil: 'admin' | 'validador', tipos: Array<{ id: number; nome: string }>) =>
    acessoApi({ perfil, tipos, 'todas as filiais': true, filiais: FILIAIS_API })

  /**
   * Sessão do perfil (7 tipos fixos no login) + API de tipos com estado: o POST acrescenta o tipo à
   * lista do GET e responde só com a mensagem ("2xx = gravado": a tela recarrega a lista).
   * `releituras`: respostas de GET /api/ped/acesso depois do login, em sequência (padrão: o acesso com
   * "Departamento Pessoal"). `aoCriar` substitui o POST.
   */
  function simularSessao(opcoes: { perfil?: 'admin' | 'validador'; releituras?: RotaFalsa[]; aoCriar?: () => Response } = {}) {
    const perfil = opcoes.perfil ?? 'admin'
    let lista: TipoApontamentoApiFalso[] = tiposApi()
    const releituras = opcoes.releituras ?? [() => respostaJson(acesso(perfil, TIPOS_COM_DEPARTAMENTO_PESSOAL_ACESSO_API))]
    return simularApi(fetchFalso, {
      'GET /api/ped/acesso': rotaEmSequencia(() => respostaJson(acesso(perfil, TIPOS_FIXOS_ACESSO_API)), ...releituras),
      'GET /api/ped/tipos-apontamento': () => respostaJson(lista),
      'GET /api/ped/grupos': () => respostaJson(gruposApi()),
      'GET /api/ped/vinculos': (_init, url) =>
        url.searchParams.get('tipo') === 'colaboradores' ? respostaJson(colaboradoresApi()) : respostaErro(400, 'tipo inválido'),
      'GET /api/ped/apontamentos': rotaListarApontamentos(() => apontamentosApi()),
      'POST /api/ped/tipos-apontamento': (init) => {
        if (opcoes.aoCriar) return opcoes.aoCriar()
        const corpo = JSON.parse(String(init?.body)) as { nome: string; grupos: number[]; usuarios: number[] }
        const nomesGrupos = new Map(gruposApi().map((grupo) => [grupo.id, grupo.nome]))
        const nomesUsuarios = new Map(colaboradoresApi().map((c) => [c['id colaborador'], c.nome]))
        lista = [
          ...lista,
          {
            id: 8,
            nome: corpo.nome,
            origem: 'Personalizado',
            'quantidade usuarios': 38,
            'quantidade apontamentos': 0,
            grupos: corpo.grupos.map((id) => ({ id, nome: nomesGrupos.get(id) ?? '' })),
            usuarios: corpo.usuarios.map((id) => ({ id, nome: nomesUsuarios.get(id) ?? '' })),
          },
        ]
        return respostaJson({ mensagem: 'tipo cadastrado' }, 201)
      },
    })
  }

  const posts = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'POST')
  const getsAcesso = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'GET' && c.caminho === '/api/ped/acesso')

  async function abrirTipos() {
    renderizarApp('/tipos')
    await screen.findByRole('table', { name: 'Tipos de apontamento' })
    await screen.findByRole('cell', { name: 'Logística' })
  }

  async function abrirCadastro(user: Usuario) {
    await user.click(screen.getByRole('button', { name: 'Novo tipo' }))
    return aguardarListasDoDialogo(TITULO)
  }

  /** Abre o cadastro, preenche o nome e um grupo e salva. */
  async function cadastrar(user: Usuario, nome = 'Departamento Pessoal') {
    const dialogo = await abrirCadastro(user)
    await colar(user, within(dialogo).getByRole('textbox', { name: 'Nome do tipo' }), nome)
    await escolherVinculo(user, dialogo, 'Grupos vinculados', 'DEF_OPERADOR DE CAIXA')
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar tipo' }))
    return dialogo
  }

  it('401 ao cadastrar (token recusado) encerra a sessão e volta ao login', async () => {
    const user = usuarioRapido()
    simularSessao({ aoCriar: () => respostaErro(401) })
    await abrirTipos()

    await cadastrar(user, 'Compras')

    expect(await screen.findByRole('heading', { name: 'Programa de Excelência em Distribuição' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_SESSAO_EXPIRADA)
    expect(obterToken()).toBeNull()
  })

  it('Admin cadastra com grupos e um usuário: POST com o token → "Tipo cadastrado." → lista recarregada com o novo tipo e seus vínculos', async () => {
    const user = usuarioRapido()
    const chamadas = simularSessao()
    await abrirTipos()

    const dialogo = await abrirCadastro(user)
    await colar(user, within(dialogo).getByRole('textbox', { name: 'Nome do tipo' }), 'Compras')
    await escolherVinculo(user, dialogo, 'Grupos vinculados', 'DEF_OPERADOR DE CAIXA')
    await escolherVinculo(user, dialogo, 'Grupos vinculados', 'DEF_GERENTE DE LOJA')
    await escolherVinculo(user, dialogo, 'Usuários vinculados', 'Maria Souza')
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar tipo' }))

    expect(await screen.findByText('Tipo cadastrado.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(posts(chamadas)).toHaveLength(1)
    expect(corpoDaChamada(posts(chamadas)[0])).toEqual({ nome: 'Compras', grupos: [4, 7], usuarios: [30] })
    expect(cabecalhoDaChamada(posts(chamadas)[0], 'Authorization')).toBe('Bearer token-salvo')

    await screen.findByRole('cell', { name: 'Compras' })
    const grupos = celulaGruposDoTipo('Compras')
    expect(grupos).toHaveTextContent('DEF_OPERADOR DE CAIXA')
    expect(grupos).toHaveTextContent('DEF_GERENTE DE LOJA')
    expect(grupos).toHaveTextContent('1 usuário vinculado')
  })

  it('Admin cadastra: o acesso é relido com o Bearer, sem deslogar nem voltar ao "Carregando…"', async () => {
    const user = usuarioRapido()
    const chamadas = simularSessao()
    await abrirTipos()
    const antes = getsAcesso(chamadas).length

    await cadastrar(user, 'Compras')
    await screen.findByText('Tipo cadastrado.')

    await waitFor(() => expect(getsAcesso(chamadas)).toHaveLength(antes + 1))
    expect(new Headers(getsAcesso(chamadas).at(-1)!.init?.headers).get('Authorization')).toBe('Bearer token-salvo')
    expect(screen.queryByText('Carregando…')).not.toBeInTheDocument()
    expect(within(screen.getByRole('banner')).getByText('Olá, Fulano')).toBeInTheDocument()
  })

  it('Validador também cadastra (A-02), só com usuário; falha (500) na releitura do acesso não mostra erro nem desloga', async () => {
    const user = usuarioRapido()
    const chamadas = simularSessao({ perfil: 'validador', releituras: [() => respostaErro(500)] })
    await abrirTipos()
    const antes = getsAcesso(chamadas).length

    const dialogo = await abrirCadastro(user)
    await colar(user, within(dialogo).getByRole('textbox', { name: 'Nome do tipo' }), 'Auditoria')
    await escolherVinculo(user, dialogo, 'Usuários vinculados', 'Beltrano')
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar tipo' }))

    await screen.findByText('Tipo cadastrado.')
    expect(corpoDaChamada(posts(chamadas)[0])).toEqual({ nome: 'Auditoria', grupos: [], usuarios: [20] })
    expect(await screen.findByRole('cell', { name: 'Auditoria' })).toBeInTheDocument()
    await waitFor(() => expect(getsAcesso(chamadas)).toHaveLength(antes + 1))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(within(screen.getByRole('banner')).getByText('Olá, Fulano')).toBeInTheDocument()
    expect(obterToken()).toBe('token-salvo')
  })

  it('o tipo criado já aparece no "Novo apontamento" da aba Apontamentos, mesmo que a releitura ao abrir o diálogo falhe (vale a releitura feita depois de criar)', async () => {
    const user = usuarioRapido()
    simularSessao({
      releituras: [() => respostaJson(acesso('admin', TIPOS_COM_DEPARTAMENTO_PESSOAL_ACESSO_API)), () => respostaErro(500)],
    })
    await abrirTipos()

    await cadastrar(user)
    await screen.findByText('Tipo cadastrado.')

    await user.click(within(screen.getByRole('navigation', { name: 'Abas' })).getByRole('link', { name: 'Apontamentos' }))
    await screen.findByRole('table', { name: 'Apontamentos' })
    await user.click(screen.getByRole('button', { name: 'Novo apontamento' }))
    const dialogo = screen.getByRole('dialog', { name: 'Novo apontamento' })
    const selectTipo = within(dialogo).getByRole('combobox', { name: 'Tipo' })

    expect(await within(selectTipo).findByRole('option', { name: 'Departamento Pessoal' })).toBeInTheDocument()
  })

  it('400 da API "informe ao menos um grupo ou usuario" aparece no diálogo, que continua aberto; a tabela não muda e o acesso não é relido', async () => {
    const user = usuarioRapido()
    const chamadas = simularSessao({ aoCriar: () => respostaErro(400, 'informe ao menos um grupo ou usuario') })
    await abrirTipos()
    const antes = getsAcesso(chamadas).length

    const dialogo = await cadastrar(user, 'Compras')

    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('informe ao menos um grupo ou usuario')
    expect(screen.getByRole('dialog', { name: TITULO })).toBeInTheDocument()
    expect(screen.queryByRole('cell', { name: 'Compras' })).not.toBeInTheDocument()
    expect(getsAcesso(chamadas)).toHaveLength(antes)
  })

  it('dropdowns de vínculo fecham ao clicar fora e com Esc, sem fechar o diálogo (alteração de 18/11/2026): clique no título, clique em "Nome do tipo" depois de escolher (a lista continua aberta ao escolher) e Esc em "Buscar usuário" com o foco de volta ao botão', async () => {
    const user = usuarioRapido()
    simularSessao({ perfil: 'validador' })
    await abrirTipos()
    const dialogo = await abrirCadastro(user)
    const grupos = within(dialogo).getByRole('group', { name: 'Grupos vinculados' })
    const botaoGrupo = within(grupos).getByRole('button', { name: 'Selecionar grupo' })

    await user.click(botaoGrupo)
    expect(within(grupos).getByRole('listbox')).toBeInTheDocument()
    await user.click(within(dialogo).getByRole('heading', { name: TITULO }))
    expect(within(grupos).queryByRole('listbox')).not.toBeInTheDocument()
    expect(botaoGrupo).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('dialog', { name: TITULO })).toBeInTheDocument()

    await escolherVinculo(user, dialogo, 'Grupos vinculados', 'DEF_OPERADOR DE CAIXA')
    expect(within(grupos).getByRole('listbox')).toBeInTheDocument()
    await user.click(within(dialogo).getByRole('textbox', { name: 'Nome do tipo' }))
    expect(within(grupos).queryByRole('listbox')).not.toBeInTheDocument()
    expect(grupos).toHaveTextContent('DEF_OPERADOR DE CAIXA')

    const usuarios = within(dialogo).getByRole('group', { name: 'Usuários vinculados' })
    const botaoUsuario = within(usuarios).getByRole('button', { name: 'Selecionar usuário' })
    await user.click(botaoUsuario)
    await user.click(within(usuarios).getByRole('searchbox', { name: 'Buscar usuário' }))
    await user.keyboard('{Escape}')
    expect(within(usuarios).queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: TITULO })).toBeInTheDocument()
    expect(botaoUsuario).toHaveFocus()
  })
})
