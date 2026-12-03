import { render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MENSAGEM_SEM_CONEXAO } from '../../services/api'
import { definirToken, limparToken } from '../../services/sessao'
import { ProvedorSessaoFalso } from '../../test/ProvedorSessaoFalso'
import {
  cabecalhoDaChamada,
  corpoDaChamada,
  respostaErro,
  respostaJson,
  simularApi,
  type ChamadaRegistrada,
  type RotaFalsa,
} from '../../test/apiFalsa'
import { FILIAIS, acessoFalso } from '../../test/sessaoFalsa'
import { colaboradoresApi, gruposApi, tiposApi, type TipoApontamentoApiFalso } from '../../test/tiposFalsos'
import { aguardarListasDoDialogo, escolherVinculo, segurarChamada } from '../../test/tiposApontamentosTela'
import { type Usuario, colar, usuarioRapido } from '../../test/usuario'
import type { Perfil } from '../../types/dominio'
import { TiposPage } from './TiposPage'

const TITULO = 'Novo tipo de apontamento'

describe('F3.4 — Cadastro de tipo personalizado (TiposPage)', () => {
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
   * API com estado: o POST acrescenta o tipo enviado à lista devolvida pelo GET (com os grupos
   * escolhidos). `aoCriar` pode devolver outra resposta (erro, falha de rede).
   */
  function simularApiComEstado(rotas: { aoCriar?: () => Response | Promise<Response> | undefined } & Record<string, unknown> = {}) {
    let lista: TipoApontamentoApiFalso[] = tiposApi()
    const { aoCriar, ...outras } = rotas
    return simularApi(fetchFalso, {
      'GET /api/ped/tipos-apontamento': () => respostaJson(lista),
      'GET /api/ped/grupos': () => respostaJson(gruposApi()),
      'GET /api/ped/vinculos': (_init, url) =>
        url.searchParams.get('tipo') === 'colaboradores' ? respostaJson(colaboradoresApi()) : respostaErro(400, 'tipo inválido'),
      'POST /api/ped/tipos-apontamento': (init) => {
        const personalizada = aoCriar?.()
        if (personalizada) return personalizada
        const corpo = JSON.parse(String(init?.body)) as { nome: string; grupos: number[]; usuarios: number[] }
        const novo: TipoApontamentoApiFalso = {
          id: 10,
          nome: corpo.nome,
          origem: 'Personalizado',
          'quantidade usuarios': 37,
          'quantidade apontamentos': 0,
          grupos: gruposApi()
            .filter((grupo) => corpo.grupos.includes(grupo.id))
            .map((grupo) => ({ id: grupo.id, nome: grupo.nome })),
          usuarios: [],
        }
        lista = [...lista, novo]
        return respostaJson(novo, 201)
      },
      ...(outras as Record<string, RotaFalsa>),
    })
  }

  const posts = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'POST')
  const listagens = (chamadas: ChamadaRegistrada[]) =>
    chamadas.filter((c) => c.metodo === 'GET' && c.caminho === '/api/ped/tipos-apontamento')

  async function abrirTela(perfil: Perfil = 'admin') {
    render(
      <ProvedorSessaoFalso sessao={{ acesso: acessoFalso({ perfil, todasAsFiliais: true, filiais: FILIAIS }) }}>
        <TiposPage />
      </ProvedorSessaoFalso>,
    )
    await screen.findByRole('table', { name: 'Tipos de apontamento' })
  }

  async function abrirCadastro(user: Usuario) {
    await user.click(screen.getByRole('button', { name: 'Novo tipo' }))
    return aguardarListasDoDialogo(TITULO)
  }

  async function preencher(user: Usuario, dialogo: HTMLElement, nome: string, grupo = 'DEF_OPERADOR DE CAIXA') {
    await colar(user, within(dialogo).getByRole('textbox', { name: 'Nome do tipo' }), nome)
    await escolherVinculo(user, dialogo, 'Grupos vinculados', grupo)
  }

  const salvar = (dialogo: HTMLElement) => within(dialogo).getByRole('button', { name: 'Salvar tipo' })

  describe('botão "Novo tipo" e diálogo', () => {
    it.each<Perfil>(['admin', 'validador'])('%s vê o botão "Novo tipo"; grupos e usuários não são carregados antes de abrir o diálogo', async (perfil) => {
      const chamadas = simularApiComEstado()
      await abrirTela(perfil)

      expect(screen.getByRole('button', { name: 'Novo tipo' })).toBeInTheDocument()
      expect(chamadas.some((c) => c.caminho === '/api/ped/grupos' || c.caminho === '/api/ped/vinculos')).toBe(false)
    })

    it('perfil sem a ação cadastrar-tipo (Preenchedor, se chegar à tela) não vê o botão', async () => {
      simularApiComEstado()
      await abrirTela('preenchedor')

      expect(screen.queryByRole('button', { name: 'Novo tipo' })).not.toBeInTheDocument()
    })

    it('abre o diálogo modal largo carregando grupos (GET /api/ped/grupos) e usuários (GET /api/ped/vinculos?tipo=colaboradores); "Cancelar" fecha sem POST e reabrir começa vazio', async () => {
      const user = usuarioRapido()
      const chamadas = simularApiComEstado()
      await abrirTela()

      const dialogo = await abrirCadastro(user)

      expect(dialogo).toHaveAttribute('aria-modal', 'true')
      expect(dialogo).toHaveClass('dialogo--largo')
      expect(within(dialogo).getByRole('textbox', { name: 'Nome do tipo' })).toHaveValue('')
      const grupos = chamadas.filter((c) => c.metodo === 'GET' && c.caminho === '/api/ped/grupos')
      expect(grupos).toHaveLength(1)
      expect(cabecalhoDaChamada(grupos[0], 'Authorization')).toBe('Bearer token-123')
      const vinculos = chamadas.filter((c) => c.metodo === 'GET' && c.caminho === '/api/ped/vinculos')
      expect(vinculos).toHaveLength(1)
      expect(vinculos[0].url.searchParams.get('tipo')).toBe('colaboradores')

      await preencher(user, dialogo, 'Compras', 'DEF_SUPERVISÃO LOGÍSTICA')
      await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(posts(chamadas)).toHaveLength(0)
      const reaberto = await abrirCadastro(user)
      expect(within(reaberto).getByRole('textbox', { name: 'Nome do tipo' })).toHaveValue('')
      expect(within(reaberto).getByText('Nenhum grupo selecionado.')).toBeInTheDocument()
    })

    it('erro ao carregar os grupos mostra a mensagem da API dentro do diálogo', async () => {
      const user = usuarioRapido()
      simularApiComEstado({ 'GET /api/ped/grupos': () => respostaErro(500, 'Falha ao consultar os grupos.') })
      await abrirTela()

      await user.click(screen.getByRole('button', { name: 'Novo tipo' }))
      const dialogo = screen.getByRole('dialog', { name: TITULO })

      expect(await within(dialogo).findByRole('alert')).toHaveTextContent('Falha ao consultar os grupos.')
    })
  })

  describe('cadastro', () => {
    it('salvar faz POST com { nome aparado, grupos, usuarios } e "Salvar tipo" desabilitado; durante a recarga a tabela continua visível; ao fim, "Tipo cadastrado.", o novo tipo na tabela com os grupos, Personalizado sobe e o foco volta a "Novo tipo"', async () => {
      const user = usuarioRapido()
      const chamadas = simularApiComEstado()
      const post = segurarChamada(fetchFalso, 'POST /api/ped/tipos-apontamento')
      const recarga = segurarChamada(fetchFalso, 'GET /api/ped/tipos-apontamento', 2)
      await abrirTela()
      const dialogo = await abrirCadastro(user)
      await preencher(user, dialogo, '  Compras  ', 'DEF_GERENTE DE LOJA')

      await user.click(salvar(dialogo))

      await waitFor(() => expect(salvar(dialogo)).toBeDisabled())
      expect(posts(chamadas)).toHaveLength(1)
      expect(corpoDaChamada(posts(chamadas)[0])).toEqual({ nome: 'Compras', grupos: [7], usuarios: [] })
      expect(cabecalhoDaChamada(posts(chamadas)[0], 'Authorization')).toBe('Bearer token-123')

      post.liberar()

      await waitFor(() => expect(recarga.feitas()).toBe(2))
      expect(screen.getByRole('table', { name: 'Tipos de apontamento' })).toBeInTheDocument()
      expect(screen.getByRole('cell', { name: 'Comercial' })).toBeInTheDocument()

      recarga.liberar()

      const notificacao = await screen.findByText('Tipo cadastrado.')
      expect(notificacao.closest('[role="status"]')).toHaveClass('notificacao--sucesso')
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(listagens(chamadas)).toHaveLength(2)
      const linha = (await screen.findByRole('cell', { name: 'Compras' })).closest('tr')!
      expect(within(linha).getByText('Personalizado')).toBeInTheDocument()
      expect(within(linha).getAllByRole('cell')[2]).toHaveTextContent('DEF_GERENTE DE LOJA')
      const personalizado = within(screen.getByRole('listbox', { name: 'Origem' }))
        .getAllByRole('option')
        .find((opcao) => within(opcao).queryByText('Personalizado') !== null)!
      expect(within(personalizado).getByText('3')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Novo tipo' })).toHaveFocus()
    })

    it('nome já existente na lista carregada (sem diferenciar maiúsculas) e sem grupo nem usuário são recusados no front, sem chamar a API', async () => {
      const user = usuarioRapido()
      const chamadas = simularApiComEstado()
      await abrirTela()
      const dialogo = await abrirCadastro(user)
      await colar(user, within(dialogo).getByRole('textbox', { name: 'Nome do tipo' }), 'LOGÍSTICA')

      await user.click(salvar(dialogo))

      expect(within(dialogo).getByText('Já existe um tipo com esse nome.')).toBeInTheDocument()
      expect(within(dialogo).getByText('Vincule ao menos um grupo ou usuário.')).toBeInTheDocument()
      expect(posts(chamadas)).toHaveLength(0)
      expect(screen.getByRole('dialog', { name: TITULO })).toBeInTheDocument()
    })

    it('erros do POST (400 com a mensagem da API, falha de rede) mantêm o diálogo aberto com a mensagem, os dados e sem notificação; um novo envio bem-sucedido fecha e notifica', async () => {
      const user = usuarioRapido()
      let tentativa = 0
      simularApiComEstado({
        aoCriar: () => {
          tentativa += 1
          if (tentativa === 1) return respostaErro(400, 'Já existe um tipo com este nome.')
          if (tentativa === 2) return Promise.reject(new TypeError('Failed to fetch'))
          return undefined
        },
      })
      await abrirTela()
      const dialogo = await abrirCadastro(user)
      await preencher(user, dialogo, 'Compras')

      await user.click(salvar(dialogo))

      expect(await within(dialogo).findByRole('alert')).toHaveTextContent('Já existe um tipo com este nome.')
      expect(screen.getByRole('dialog', { name: TITULO })).toBeInTheDocument()
      expect(within(dialogo).getByRole('textbox', { name: 'Nome do tipo' })).toHaveValue('Compras')
      expect(salvar(dialogo)).toBeEnabled()
      expect(screen.queryByText('Tipo cadastrado.')).not.toBeInTheDocument()

      await user.click(salvar(dialogo))
      await waitFor(() => expect(within(dialogo).getByRole('alert')).toHaveTextContent(MENSAGEM_SEM_CONEXAO))

      await user.click(salvar(dialogo))

      await screen.findByText('Tipo cadastrado.')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(await screen.findByRole('cell', { name: 'Compras' })).toBeInTheDocument()
    })

    it('Enter nas buscas "Buscar grupo" e "Buscar usuário" não envia o formulário (sem POST), mesmo com dados válidos', async () => {
      const user = usuarioRapido()
      const chamadas = simularApiComEstado()
      await abrirTela()
      const dialogo = await abrirCadastro(user)
      await preencher(user, dialogo, 'Compras')

      const grupos = within(dialogo).getByRole('group', { name: 'Grupos vinculados' })
      await user.type(within(grupos).getByRole('searchbox', { name: 'Buscar grupo' }), 'a{Enter}')
      const usuarios = within(dialogo).getByRole('group', { name: 'Usuários vinculados' })
      await user.click(within(usuarios).getByRole('button', { name: 'Selecionar usuário' }))
      await user.type(within(usuarios).getByRole('searchbox', { name: 'Buscar usuário' }), 'a{Enter}')

      expect(posts(chamadas)).toHaveLength(0)
      expect(screen.getByRole('dialog', { name: TITULO })).toBeInTheDocument()
      expect(screen.queryByText('Tipo cadastrado.')).not.toBeInTheDocument()
    })
  })
})
