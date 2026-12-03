import { screen, waitFor, within } from '@testing-library/react'
import { type Usuario, colar, usuarioRapido } from '../../test/usuario'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken, obterToken } from '../../services/sessao'
import {
  FILIAIS_API,
  TIPOS_COM_DEPARTAMENTO_PESSOAL_ACESSO_API,
  TIPOS_FIXOS_ACESSO_API,
  TIPO_DEPARTAMENTO_PESSOAL_ACESSO_API,
  acessoApi,
  cabecalhoDaChamada,
  corpoDaChamada,
  respostaErro,
  respostaJson,
  respostaPendente,
  rotaEmSequencia,
  simularApi,
  type ChamadaRegistrada,
  type RotaFalsa,
} from '../../test/apiFalsa'
import { APONTAMENTO_CHAMADOS_API, TIPOS_DO_USUARIO_API, apontamentosApi, rotaListarApontamentos, type ApontamentoApiFalso } from '../../test/apontamentosFalsos'
import { renderizarApp } from '../../test/renderizarApp'

const ROTA = '/api/ped/apontamentos'
const MENSAGEM_SESSAO_EXPIRADA = 'Sua sessão expirou. Entre novamente.'

type Tipos = Array<{ id: number; nome: string }>
type PerfilSessao = 'admin' | 'validador' | 'preenchedor'

describe('F4.4 — Cadastro de apontamento (integração: /apontamentos com Admin e Preenchedor, inclusive a releitura do acesso ao abrir)', () => {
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

  function acessoDoPerfil(perfil: PerfilSessao, tipos: Tipos) {
    return perfil === 'preenchedor'
      ? acessoApi({ perfil, tipos, 'todas as filiais': false, filiais: [FILIAIS_API[1]] })
      : acessoApi({ perfil, tipos, 'todas as filiais': true, filiais: FILIAIS_API })
  }

  const acessoCom = (perfil: PerfilSessao, tipos: Tipos): RotaFalsa => () => respostaJson(acessoDoPerfil(perfil, tipos))

  /**
   * Login com `tiposIniciais`; `releituras` são as respostas de GET /api/ped/acesso depois do login
   * (em sequência; a última se repete; padrão: os mesmos tipos). O POST grava o apontamento com o nome
   * do tipo enviado; `aoCriar` substitui a resposta sem gravar e `respostaGravado` grava e troca o corpo.
   */
  function simularSessao(
    opcoes: {
      perfil?: PerfilSessao
      tiposIniciais?: Tipos
      releituras?: RotaFalsa[]
      aoCriar?: () => Response | undefined
      respostaGravado?: (criado: ApontamentoApiFalso) => Response
    } = {},
  ) {
    const perfil = opcoes.perfil ?? 'admin'
    const tiposIniciais = opcoes.tiposIniciais ?? (perfil === 'preenchedor' ? [TIPOS_DO_USUARIO_API[0]] : TIPOS_DO_USUARIO_API)
    const releituras = opcoes.releituras ?? [acessoCom(perfil, tiposIniciais)]
    let lista = apontamentosApi()
    return simularApi(fetchFalso, {
      'GET /api/ped/acesso': rotaEmSequencia(acessoCom(perfil, tiposIniciais), ...releituras),
      [`GET ${ROTA}`]: rotaListarApontamentos(() => lista),
      [`POST ${ROTA}`]: (init) => {
        const personalizada = opcoes.aoCriar?.()
        if (personalizada) return personalizada
        const corpo = JSON.parse(String(init?.body)) as { nome: string; 'id tipo': number }
        const criado: ApontamentoApiFalso = {
          ...APONTAMENTO_CHAMADOS_API,
          id: 10,
          nome: corpo.nome,
          descricao: null,
          'id tipo': corpo['id tipo'],
          tipo: TIPOS_COM_DEPARTAMENTO_PESSOAL_ACESSO_API.find((t) => t.id === corpo['id tipo'])?.nome ?? 'Desconhecido',
          'tipo de valor': 'Numeral',
          'cadastrado em': '2026-11-03 10:00:00',
          'cadastrado por': 'Fulano',
        }
        lista = [...lista, criado]
        return opcoes.respostaGravado ? opcoes.respostaGravado(criado) : respostaJson(criado, 201)
      },
    })
  }

  const posts = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'POST' && c.caminho === ROTA)
  const getsAcesso = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'GET' && c.caminho === '/api/ped/acesso')

  async function abrirTela() {
    renderizarApp('/apontamentos')
    await screen.findByRole('table', { name: 'Apontamentos' })
  }

  async function abrirCadastro(user: Usuario) {
    await user.click(screen.getByRole('button', { name: 'Novo apontamento' }))
    return screen.getByRole('dialog', { name: 'Novo apontamento' })
  }

  const selectTipo = (dialogo: HTMLElement) => within(dialogo).getByRole('combobox', { name: 'Tipo' })
  const nomesDasOpcoes = (dialogo: HTMLElement) =>
    within(selectTipo(dialogo))
      .getAllByRole('option')
      .map((opcao) => opcao.textContent)
      .filter((nome) => nome !== 'Selecione')

  /** Preenche (o nome só se estiver vazio), escolhe o tipo e "Numeral" e salva. */
  async function salvar(user: Usuario, dialogo: HTMLElement, nome: string, tipo: string) {
    const campoNome = within(dialogo).getByRole('textbox', { name: 'Nome' })
    if ((campoNome as HTMLInputElement).value === '') await colar(user, campoNome, nome)
    await user.selectOptions(selectTipo(dialogo), tipo)
    await user.selectOptions(within(dialogo).getByRole('combobox', { name: 'Tipo de valor' }), 'Numeral')
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar' }))
  }

  async function cadastrar(user: Usuario, nome: string, tipo: string) {
    const dialogo = await abrirCadastro(user)
    await salvar(user, dialogo, nome, tipo)
    return dialogo
  }

  describe('cadastro', () => {
    it('Admin cadastra: POST com o Bearer e o corpo da API → notificação "Apontamento cadastrado." → novo apontamento ativo na lista', async () => {
      const user = usuarioRapido()
      const chamadas = simularSessao()
      await abrirTela()

      await cadastrar(user, 'Visitas a clientes novos', 'Comercial')

      const notificacao = await screen.findByText('Apontamento cadastrado.')
      expect(notificacao.closest('[role="status"]')).not.toBeNull()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(posts(chamadas)).toHaveLength(1)
      expect(cabecalhoDaChamada(posts(chamadas)[0], 'Authorization')).toBe('Bearer token-salvo')
      expect(corpoDaChamada(posts(chamadas)[0])).toEqual({
        nome: 'Visitas a clientes novos',
        'id tipo': 1,
        'tipo de valor': 'numeral',
        descricao: null,
      })
      const linha = (await screen.findByText('Visitas a clientes novos')).closest('tr')!
      expect(within(linha).getByText('Ativo')).toHaveClass('etiqueta--sucesso')
    })

    it('"2xx = gravado": POST que responde só { mensagem: "apontamento cadastrado" } fecha o diálogo sem mensagem de erro e a lista recarregada mostra o novo apontamento', async () => {
      const user = usuarioRapido()
      const chamadas = simularSessao({ respostaGravado: () => respostaJson({ mensagem: 'apontamento cadastrado' }, 201) })
      await abrirTela()

      await cadastrar(user, 'Visitas a clientes novos', 'Comercial')

      await screen.findByText('Apontamento cadastrado.')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(posts(chamadas)).toHaveLength(1)
      expect(chamadas.filter((c) => c.metodo === 'GET' && c.caminho === ROTA)).toHaveLength(2)
      const linha = (await screen.findByText('Visitas a clientes novos')).closest('tr')!
      expect(within(linha).getByText('Ativo')).toHaveClass('etiqueta--sucesso')
    })

    it('Preenchedor vinculado ao tipo novo por outro usuário durante a sessão vê, ao abrir o cadastro, só os seus tipos com o novo (sem novo login) e cadastra no seu tipo', async () => {
      const user = usuarioRapido()
      const chamadas = simularSessao({
        perfil: 'preenchedor',
        tiposIniciais: [TIPOS_FIXOS_ACESSO_API[0]],
        releituras: [acessoCom('preenchedor', [TIPOS_FIXOS_ACESSO_API[0], TIPO_DEPARTAMENTO_PESSOAL_ACESSO_API])],
      })
      await abrirTela()

      const dialogo = await abrirCadastro(user)

      expect(await within(selectTipo(dialogo)).findByRole('option', { name: 'Departamento Pessoal' })).toBeInTheDocument()
      expect(nomesDasOpcoes(dialogo)).toEqual(['Comercial', 'Departamento Pessoal'])

      await salvar(user, dialogo, 'Prospecções registradas', 'Comercial')

      await screen.findByText('Apontamento cadastrado.')
      expect(corpoDaChamada(posts(chamadas)[0])).toMatchObject({ 'id tipo': 1 })
      expect(await screen.findByText('Prospecções registradas')).toBeInTheDocument()
    })

    it('Preenchedor recusado pela API (403 em tipo alheio) vê a mensagem da API dentro do diálogo, que permanece aberto, sem encerrar a sessão', async () => {
      const user = usuarioRapido()
      // O acesso ainda lista Financeiro (vínculo desatualizado), mas a API recusa o cadastro nesse tipo.
      simularSessao({
        perfil: 'preenchedor',
        tiposIniciais: [TIPOS_DO_USUARIO_API[0], TIPOS_DO_USUARIO_API[1]],
        aoCriar: () => respostaErro(403, 'Você só pode cadastrar apontamentos nos seus tipos.'),
      })
      await abrirTela()

      const form = await cadastrar(user, 'Conciliação diária', 'Financeiro')

      expect(await within(form).findByRole('alert')).toHaveTextContent('Você só pode cadastrar apontamentos nos seus tipos.')
      expect(screen.getByRole('dialog', { name: 'Novo apontamento' })).toBeInTheDocument()
      expect(screen.queryByText('Apontamento cadastrado.')).not.toBeInTheDocument()
      expect(screen.queryByText('Conciliação diária')).not.toBeInTheDocument()
      expect(screen.getByRole('heading', { level: 1, name: 'Apontamentos' })).toBeInTheDocument()
    })

    it('401 ao cadastrar (token recusado) encerra a sessão e volta ao login com "Sua sessão expirou. Entre novamente."', async () => {
      const user = usuarioRapido()
      simularSessao({ aoCriar: () => respostaErro(401) })
      await abrirTela()

      await cadastrar(user, 'Visitas', 'Comercial')

      expect(await screen.findByRole('heading', { name: 'Programa de Excelência em Distribuição' })).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_SESSAO_EXPIRADA)
      expect(obterToken()).toBeNull()
    })
  })

  describe('tipos do acesso relidos ao abrir "Novo apontamento" (alteração de 18/11/2026)', () => {
    it('caso real: login com os 7 fixos; ao abrir, GET /api/ped/acesso é chamado com o Bearer e, pendente, o select mostra os 7 tipos sem voltar ao "Carregando…"; a resposta com "Departamento Pessoal" (id 8) troca a lista sem apagar o nome e o tipo novo é enviado no POST', async () => {
      const user = usuarioRapido()
      const pendente = respostaPendente()
      const chamadas = simularSessao({ tiposIniciais: TIPOS_FIXOS_ACESSO_API, releituras: [pendente.rota] })
      await abrirTela()
      const antes = getsAcesso(chamadas).length

      const dialogo = await abrirCadastro(user)

      await waitFor(() => expect(getsAcesso(chamadas)).toHaveLength(antes + 1))
      expect(cabecalhoDaChamada(getsAcesso(chamadas).at(-1)!, 'Authorization')).toBe('Bearer token-salvo')
      expect(nomesDasOpcoes(dialogo)).toEqual(TIPOS_FIXOS_ACESSO_API.map((tipo) => tipo.nome))
      expect(screen.getByRole('table', { name: 'Apontamentos' })).toBeInTheDocument()
      expect(screen.queryByText('Carregando…')).not.toBeInTheDocument()
      await colar(user, within(dialogo).getByRole('textbox', { name: 'Nome' }), 'Admissões no mês')

      pendente.responder(respostaJson(acessoDoPerfil('admin', TIPOS_COM_DEPARTAMENTO_PESSOAL_ACESSO_API)))

      expect(await within(selectTipo(dialogo)).findByRole('option', { name: 'Departamento Pessoal' })).toBeInTheDocument()
      expect(screen.getByRole('dialog', { name: 'Novo apontamento' })).toBe(dialogo)
      expect(nomesDasOpcoes(dialogo)).toEqual(TIPOS_COM_DEPARTAMENTO_PESSOAL_ACESSO_API.map((tipo) => tipo.nome))
      expect(within(dialogo).getByRole('textbox', { name: 'Nome' })).toHaveValue('Admissões no mês')

      await salvar(user, dialogo, 'Admissões no mês', 'Departamento Pessoal')

      expect(await screen.findByText('Apontamento cadastrado.')).toBeInTheDocument()
      expect(posts(chamadas)).toHaveLength(1)
      expect(corpoDaChamada(posts(chamadas)[0])).toMatchObject({ nome: 'Admissões no mês', 'id tipo': TIPO_DEPARTAMENTO_PESSOAL_ACESSO_API.id })
    })

    it.each([
      ['500', () => respostaErro(500)],
      ['falha de rede', () => Promise.reject(new TypeError('Failed to fetch'))],
    ] as Array<[string, RotaFalsa]>)(
      'falha na releitura (%s): mantém a lista anterior, não mostra erro e o cadastro segue normalmente',
      async (_caso, falha) => {
        const user = usuarioRapido()
        const chamadas = simularSessao({ tiposIniciais: TIPOS_FIXOS_ACESSO_API, releituras: [falha] })
        await abrirTela()
        const antes = getsAcesso(chamadas).length

        const dialogo = await abrirCadastro(user)
        await waitFor(() => expect(getsAcesso(chamadas)).toHaveLength(antes + 1))

        expect(nomesDasOpcoes(dialogo)).toEqual(TIPOS_FIXOS_ACESSO_API.map((tipo) => tipo.nome))
        expect(screen.queryByRole('alert')).not.toBeInTheDocument()

        await salvar(user, dialogo, 'Visitas a clientes novos', 'Comercial')

        expect(await screen.findByText('Apontamento cadastrado.')).toBeInTheDocument()
        expect(obterToken()).toBe('token-salvo')
      },
    )

    it('401 na releitura encerra a sessão e volta ao login com "Sua sessão expirou. Entre novamente."', async () => {
      const user = usuarioRapido()
      simularSessao({ tiposIniciais: TIPOS_FIXOS_ACESSO_API, releituras: [() => respostaErro(401)] })
      await abrirTela()

      // A releitura responde 401 na hora: a sessão expira e o diálogo some junto com a tela.
      await user.click(screen.getByRole('button', { name: 'Novo apontamento' }))

      expect(await screen.findByRole('heading', { name: 'Programa de Excelência em Distribuição' })).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_SESSAO_EXPIRADA)
      expect(obterToken()).toBeNull()
    })
  })
})
