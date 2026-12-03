import { render, screen, waitFor, within } from '@testing-library/react'
import { type Usuario, colar, usuarioRapido } from '../../test/usuario'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { escolherAcao, rotuloAcoesApontamento } from '../../test/menuAcoes'
import { MENSAGEM_SEM_CONEXAO, mensagemPadraoPorStatus } from '../../services/api'
import { definirToken, limparToken } from '../../services/sessao'
import { ProvedorSessaoFalso } from '../../test/ProvedorSessaoFalso'
import {
  TIPOS_COM_DEPARTAMENTO_PESSOAL_ACESSO_API,
  TIPOS_FIXOS_ACESSO_API,
  corpoDaChamada,
  respostaErro,
  respostaJson,
  simularApi,
  type ChamadaRegistrada,
} from '../../test/apiFalsa'
import {
  TIPOS_DO_USUARIO_API,
  apontamentosApi,
  rotaListarApontamentos,
  type ApontamentoApiFalso,
} from '../../test/apontamentosFalsos'
import { FILIAIS, acessoFalso } from '../../test/sessaoFalsa'
import { segurarChamada } from '../../test/tiposApontamentosTela'
import type { Acesso, Perfil } from '../../types/dominio'
import { ApontamentosPage } from './ApontamentosPage'

const ROTA = '/api/ped/apontamentos'

interface CorpoPost {
  nome: string
  'id tipo': number
  'tipo de valor': string
  descricao: string | null
}

/*
 * Campos, validação no front, aviso sem tipos e estados do formulário são do FormularioApontamento
 * (FormularioApontamento.test.tsx); aqui fica a condução pela página (diálogo, POST, notificação,
 * lista, erros, releitura do acesso ao abrir).
 */
describe('F4.4 — Cadastro de apontamento (ApontamentosPage)', () => {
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

  /** API com estado: o POST cria o apontamento (ativo) a partir do corpo e o inclui no GET seguinte. */
  function simularApiComEstado(aoCriar?: () => Response | Promise<Response> | undefined) {
    let lista = apontamentosApi()
    let proximoId = 10
    return simularApi(fetchFalso, {
      [`GET ${ROTA}`]: rotaListarApontamentos(() => lista),
      [`POST ${ROTA}`]: (init) => {
        const personalizada = aoCriar?.()
        if (personalizada) return personalizada
        const corpo = JSON.parse(String(init?.body)) as CorpoPost
        const tipo = TIPOS_DO_USUARIO_API.find((t) => t.id === corpo['id tipo'])
        const valor = corpo['tipo de valor']
        const criado: ApontamentoApiFalso = {
          id: proximoId++,
          nome: corpo.nome,
          descricao: corpo.descricao,
          ativo: true,
          'id tipo': corpo['id tipo'],
          tipo: tipo?.nome ?? 'Desconhecido',
          'tipo de valor': (valor.charAt(0).toUpperCase() + valor.slice(1).toLowerCase()) as ApontamentoApiFalso['tipo de valor'],
          indicadores: [],
          'vinculado a dashboard': false,
          'desativado mas usado em indicador ativo': false,
          'cadastrado em': '2026-11-03 10:00:00',
          'cadastrado por': 'Fulano',
          'situacao alterada em': null,
          'situacao alterada por': null,
        }
        lista = [...lista, criado]
        return respostaJson(criado, 201)
      },
    })
  }

  const posts = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'POST' && c.caminho === ROTA)

  function acessoDoPerfil(perfil: Perfil, tipos: Acesso['tipos'] = TIPOS_DO_USUARIO_API) {
    return perfil === 'preenchedor'
      ? acessoFalso({ perfil, tipos, todasAsFiliais: false, filiais: [FILIAIS[1]] })
      : acessoFalso({ perfil, tipos, todasAsFiliais: true, filiais: FILIAIS })
  }

  function renderizar(acesso: Acesso = acessoDoPerfil('admin'), recarregarAcesso: () => Promise<void> = vi.fn().mockResolvedValue(undefined)) {
    const resultado = render(
      <ProvedorSessaoFalso sessao={{ acesso, recarregarAcesso }}>
        <ApontamentosPage />
      </ProvedorSessaoFalso>,
    )
    const trocarAcesso = (novo: Acesso) =>
      resultado.rerender(
        <ProvedorSessaoFalso sessao={{ acesso: novo, recarregarAcesso }}>
          <ApontamentosPage />
        </ProvedorSessaoFalso>,
      )
    return { ...resultado, trocarAcesso }
  }

  async function abrirTela(acesso?: Acesso, recarregarAcesso?: () => Promise<void>) {
    const resultado = renderizar(acesso, recarregarAcesso)
    await screen.findByRole('table', { name: 'Apontamentos' })
    return resultado
  }

  const botaoNovo = () => screen.getByRole('button', { name: 'Novo apontamento' })
  const dialogo = () => screen.getByRole('dialog', { name: 'Novo apontamento' })
  const salvar = () => within(dialogo()).getByRole('button', { name: 'Salvar' })
  const nomesDoTipo = () =>
    within(within(dialogo()).getByRole('combobox', { name: 'Tipo' }))
      .getAllByRole('option')
      .map((opcao) => opcao.textContent)

  async function abrirFormulario(user: Usuario) {
    await user.click(botaoNovo())
    return dialogo()
  }

  async function preencher(user: Usuario, dados: { nome: string; tipo: string; tipoValor: string; descricao?: string }) {
    const form = dialogo()
    await colar(user, within(form).getByRole('textbox', { name: 'Nome' }), dados.nome)
    await user.selectOptions(within(form).getByRole('combobox', { name: 'Tipo' }), dados.tipo)
    await user.selectOptions(within(form).getByRole('combobox', { name: 'Tipo de valor' }), dados.tipoValor)
    if (dados.descricao) await colar(user, within(form).getByRole('textbox', { name: 'Descrição' }), dados.descricao)
  }

  describe('botão e diálogo "Novo apontamento"', () => {
    it.each<Perfil>(['admin', 'validador', 'preenchedor'])('%s vê o botão primário "Novo apontamento" no topo da tela', async (perfil) => {
      simularApiComEstado()
      await abrirTela(acessoDoPerfil(perfil))

      expect(botaoNovo()).toHaveClass('botao--primario')
      expect(botaoNovo()).toBeEnabled()
    })

    it('abre o diálogo modal com o select Tipo dos tipos da sessão e relê o acesso a cada abertura; Cancelar e Esc fecham sem POST e reabrir mostra o formulário limpo', async () => {
      const user = usuarioRapido()
      const chamadas = simularApiComEstado()
      const recarregarAcesso = vi.fn().mockResolvedValue(undefined)
      await abrirTela(acessoDoPerfil('admin'), recarregarAcesso)
      const antes = recarregarAcesso.mock.calls.length

      const form = await abrirFormulario(user)

      expect(form).toHaveAttribute('aria-modal', 'true')
      expect(nomesDoTipo()).toEqual(['Selecione', 'Comercial', 'Financeiro', 'Recursos Humanos', 'Tecnologia da Informação'])
      expect(recarregarAcesso).toHaveBeenCalledTimes(antes + 1)
      expect(recarregarAcesso).toHaveBeenLastCalledWith()

      await colar(user, within(form).getByRole('textbox', { name: 'Nome' }), 'Rascunho')
      await user.click(within(form).getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      const reaberto = await abrirFormulario(user)
      expect(recarregarAcesso).toHaveBeenCalledTimes(antes + 2)
      expect(within(reaberto).getByRole('textbox', { name: 'Nome' })).toHaveValue('')
      expect(within(reaberto).queryByRole('alert')).not.toBeInTheDocument()
      await user.keyboard('{Escape}')

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(posts(chamadas)).toHaveLength(0)
    })

    it('usuário sem tipos disponíveis: o diálogo mostra o aviso "Você não tem tipos de apontamento disponíveis para cadastro." e "Salvar" desabilitado; nenhum POST', async () => {
      const user = usuarioRapido()
      const chamadas = simularApiComEstado()
      await abrirTela(acessoDoPerfil('preenchedor', []))

      await abrirFormulario(user)

      const aviso = within(dialogo()).getByText('Você não tem tipos de apontamento disponíveis para cadastro.').closest('.aviso')
      expect(aviso).toHaveClass('aviso--alerta')
      expect(salvar()).toBeDisabled()
      await user.click(salvar())
      expect(posts(chamadas)).toHaveLength(0)
    })
  })

  describe('tipos relidos ao abrir (alteração de 18/11/2026)', () => {
    it('enquanto a releitura não volta, o select mostra os tipos atuais e o cadastro não fica bloqueado', async () => {
      const user = usuarioRapido()
      const chamadas = simularApiComEstado()
      await abrirTela(acessoDoPerfil('admin', TIPOS_FIXOS_ACESSO_API), vi.fn(() => new Promise<void>(() => {})))

      await abrirFormulario(user)

      expect(nomesDoTipo()).toEqual(['Selecione', ...TIPOS_FIXOS_ACESSO_API.map((tipo) => tipo.nome)])
      await preencher(user, { nome: 'Chamados abertos', tipo: 'Comercial', tipoValor: 'Numeral' })
      await user.click(salvar())

      await waitFor(() => expect(posts(chamadas)).toHaveLength(1))
      expect(corpoDaChamada(posts(chamadas)[0])).toMatchObject({ nome: 'Chamados abertos', 'id tipo': 1 })
    })

    it('quando o acesso da sessão muda com o diálogo aberto, o select passa a mostrar os novos tipos sem fechar o diálogo nem apagar o que foi digitado', async () => {
      const user = usuarioRapido()
      simularApiComEstado()
      const { trocarAcesso } = await abrirTela(acessoDoPerfil('admin', TIPOS_FIXOS_ACESSO_API))
      const form = await abrirFormulario(user)
      await colar(user, within(form).getByRole('textbox', { name: 'Nome' }), 'Admissões no mês')

      trocarAcesso(acessoDoPerfil('admin', TIPOS_COM_DEPARTAMENTO_PESSOAL_ACESSO_API))

      expect(nomesDoTipo()).toEqual(['Selecione', ...TIPOS_COM_DEPARTAMENTO_PESSOAL_ACESSO_API.map((tipo) => tipo.nome)])
      expect(within(dialogo()).getByRole('textbox', { name: 'Nome' })).toHaveValue('Admissões no mês')
    })
  })

  describe('cadastro', () => {
    it('Salvar envia POST com { nome, "id tipo", "tipo de valor", descricao } com o botão desabilitado (clique duplo gera um único POST); depois fecha, notifica "Apontamento cadastrado.", o novo apontamento aparece ativo e reabrir mostra o formulário limpo', async () => {
      const user = usuarioRapido()
      const chamadas = simularApiComEstado()
      const post = segurarChamada(fetchFalso, `POST ${ROTA}`)
      await abrirTela()

      await abrirFormulario(user)
      await preencher(user, {
        nome: 'Visitas a clientes novos',
        tipo: 'Comercial',
        tipoValor: 'Numeral',
        descricao: 'Clientes novos visitados no mês.',
      })
      await user.click(salvar())

      await waitFor(() => expect(salvar()).toBeDisabled())
      await user.click(salvar())
      expect(posts(chamadas)).toHaveLength(1)
      expect(corpoDaChamada(posts(chamadas)[0])).toEqual({
        nome: 'Visitas a clientes novos',
        'id tipo': 1,
        'tipo de valor': 'numeral',
        descricao: 'Clientes novos visitados no mês.',
      })

      post.liberar()

      const notificacao = await screen.findByText('Apontamento cadastrado.')
      expect(notificacao.closest('[role="status"]')).toHaveClass('notificacao--sucesso')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      const linha = (await screen.findByText('Visitas a clientes novos')).closest('tr')!
      const celulas = within(linha).getAllByRole('cell')
      expect(celulas[0]).toHaveTextContent('Clientes novos visitados no mês.')
      expect(celulas[1]).toHaveTextContent('Comercial')
      expect(celulas[2]).toHaveTextContent('Numeral')
      expect(within(celulas[3]).getByText('Ativo')).toHaveClass('etiqueta--sucesso')
      expect(celulas[4]).toHaveTextContent('—')
      expect(celulas[5]).toHaveTextContent('03/11/2026 10:00')
      expect(celulas[5]).toHaveTextContent('por Fulano')

      const form = await abrirFormulario(user)
      expect(within(form).getByRole('textbox', { name: 'Nome' })).toHaveValue('')
      expect(within(form).getByRole('combobox', { name: 'Tipo' })).toHaveValue('')
      expect(within(form).getByRole('combobox', { name: 'Tipo de valor' })).toHaveValue('')
    })

    it('erros da API (400/403 com a mensagem, 500 sem mensagem, falha de rede) aparecem no Aviso de erro do diálogo, que fica aberto com os dados e sem notificação; corrigir e salvar com sucesso fecha e notifica', async () => {
      const user = usuarioRapido()
      let tentativa = 0
      simularApiComEstado(() => {
        tentativa += 1
        if (tentativa === 1) return respostaErro(403, 'Você só pode cadastrar apontamentos nos seus tipos.')
        if (tentativa === 2) return respostaErro(400, 'Já existe um apontamento com este nome.')
        if (tentativa === 3) return respostaErro(500)
        if (tentativa === 4) return Promise.reject(new TypeError('Failed to fetch'))
        return undefined
      })
      await abrirTela()

      await abrirFormulario(user)
      await preencher(user, { nome: 'Roteiro', tipo: 'Comercial', tipoValor: 'Numeral' })
      await user.click(salvar())

      const alerta = await within(dialogo()).findByRole('alert')
      expect(alerta).toHaveTextContent('Você só pode cadastrar apontamentos nos seus tipos.')
      expect(alerta).toHaveClass('aviso--erro')
      expect(screen.queryByText('Apontamento cadastrado.')).not.toBeInTheDocument()
      expect(within(dialogo()).getByRole('textbox', { name: 'Nome' })).toHaveValue('Roteiro')
      expect(salvar()).toBeEnabled()

      await user.click(salvar())
      await waitFor(() => expect(within(dialogo()).getByRole('alert')).toHaveTextContent('Já existe um apontamento com este nome.'))
      await user.click(salvar())
      await waitFor(() => expect(within(dialogo()).getByRole('alert')).toHaveTextContent(mensagemPadraoPorStatus(500)))
      await user.click(salvar())
      await waitFor(() => expect(within(dialogo()).getByRole('alert')).toHaveTextContent(MENSAGEM_SEM_CONEXAO))

      await user.type(within(dialogo()).getByRole('textbox', { name: 'Nome' }), ' semanal')
      await user.click(salvar())

      await screen.findByText('Apontamento cadastrado.')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(await screen.findByText('Roteiro semanal')).toBeInTheDocument()
    })
  })

  it('sem edição (RF-20): nenhum botão ou link "Editar" na tela nem no diálogo, e clicar no nome de um apontamento não abre formulário', async () => {
    const user = usuarioRapido()
    simularApiComEstado()
    await abrirTela()

    expect(screen.queryByRole('button', { name: /editar/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /editar/i })).not.toBeInTheDocument()
    await user.click(screen.getByText('Roteiro de visitas elaborado'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await abrirFormulario(user)
    expect(screen.queryByRole('button', { name: /editar/i })).not.toBeInTheDocument()
  })

  describe('erro de ação anterior', () => {
    /** API com estado: POST cria; PUT de situação e DELETE do apontamento 4 são recusados. */
    function simularApiComAcoesRecusadas(aoCriar?: () => Response | undefined) {
      const chamadas = simularApiComEstado(aoCriar)
      const rotasPadrao = fetchFalso.getMockImplementation()
      fetchFalso.mockImplementation(async (entrada, init) => {
        const url = new URL(String(entrada), 'http://localhost')
        const metodo = (init?.method ?? 'GET').toUpperCase()
        if (url.pathname === `${ROTA}/4/situacao` && metodo === 'PUT') return respostaErro(403, 'Apenas Admin e Validador alteram a situação.')
        if (url.pathname === `${ROTA}/4` && metodo === 'DELETE') return respostaErro(403, 'Apenas o administrador exclui apontamentos.')
        return rotasPadrao!(entrada, init)
      })
      return chamadas
    }

    async function cadastrar(user: Usuario, nome: string) {
      await abrirFormulario(user)
      await preencher(user, { nome, tipo: 'Comercial', tipoValor: 'Numeral' })
      await user.click(salvar())
    }

    it('o erro de uma alteração de situação recusada continua depois de um cadastro recusado e é apagado depois de um cadastro bem-sucedido', async () => {
      const user = usuarioRapido()
      let tentativa = 0
      simularApiComAcoesRecusadas(() => {
        tentativa += 1
        return tentativa === 1 ? respostaErro(400, 'Já existe um apontamento com este nome.') : undefined
      })
      await abrirTela()

      await escolherAcao(user, rotuloAcoesApontamento('Chamados resolvidos no prazo'), 'Desativar')
      await user.click(within(screen.getByRole('dialog', { name: 'Desativar apontamento' })).getByRole('button', { name: 'Desativar' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Apenas Admin e Validador alteram a situação.')

      await cadastrar(user, 'Roteiro')
      await within(dialogo()).findByText('Já existe um apontamento com este nome.')
      expect(screen.getByText('Apenas Admin e Validador alteram a situação.')).toBeInTheDocument()

      await user.click(salvar())
      await screen.findByText('Apontamento cadastrado.')

      await waitFor(() => expect(screen.queryByText('Apenas Admin e Validador alteram a situação.')).not.toBeInTheDocument())
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('o erro de uma exclusão recusada é apagado depois de um cadastro bem-sucedido', async () => {
      const user = usuarioRapido()
      simularApiComAcoesRecusadas()
      await abrirTela()

      await escolherAcao(user, rotuloAcoesApontamento('Chamados resolvidos no prazo'), 'Excluir')
      await user.click(within(screen.getByRole('dialog', { name: 'Excluir apontamento' })).getByRole('button', { name: 'Excluir' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('Apenas o administrador exclui apontamentos.')

      await cadastrar(user, 'Visitas a clientes novos')
      await screen.findByText('Apontamento cadastrado.')

      await waitFor(() => expect(screen.queryByText('Apenas o administrador exclui apontamentos.')).not.toBeInTheDocument())
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
  })
})
