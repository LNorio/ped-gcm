import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken, obterToken } from '../../services/sessao'
import {
  FILIAIS_API,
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
import { escolherAcao } from '../../test/menuAcoes'
import { renderizarApp } from '../../test/renderizarApp'
import {
  COLABORADOR_PREENCHEDOR_API,
  TIPOS_FIXOS_API,
  TIPO_MARKETING_API,
  colaboradoresApi,
  gruposApi,
  respostaRealTiposApi,
  rotuloAcoesTipo,
  tiposApi,
  type TipoApontamentoApiFalso,
} from '../../test/tiposFalsos'
import { aguardarListasDoDialogo, celulaGruposDoTipo, escolherVinculo } from '../../test/tiposApontamentosTela'
import { type Usuario, usuarioRapido } from '../../test/usuario'

const MENSAGEM_SESSAO_EXPIRADA = 'Sua sessão expirou. Entre novamente.'
const FINANCEIRO_API = TIPOS_FIXOS_API[1]

describe('F3.5 — Edição dos vínculos de um tipo (integração: /tipos com Admin e Validador)', () => {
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

  const acesso = (perfil: 'admin' | 'validador') =>
    acessoApi({ perfil, tipos: TIPOS_FIXOS_ACESSO_API, 'todas as filiais': true, filiais: FILIAIS_API })

  /**
   * Sessão + API de tipos com estado: o PUT troca só as listas enviadas e devolve o tipo gravado.
   * `releituras`: respostas de GET /api/ped/acesso depois do login, em sequência.
   */
  function simularSessao(opcoes: { perfil?: 'admin' | 'validador'; releituras?: RotaFalsa[]; aoAtualizar?: () => Response } = {}) {
    const perfil = opcoes.perfil ?? 'admin'
    let lista: TipoApontamentoApiFalso[] = tiposApi()
    const nomesGrupos = new Map(gruposApi().map((grupo) => [grupo.id, grupo.nome]))
    const nomesUsuarios = new Map(colaboradoresApi().map((c) => [c['id colaborador'], c.nome]))
    const rotaPut = (id: number) => (init: RequestInit | undefined) => {
      if (opcoes.aoAtualizar) return opcoes.aoAtualizar()
      const corpo = JSON.parse(String(init?.body)) as { grupos?: number[]; usuarios?: number[] }
      let atualizado: TipoApontamentoApiFalso | undefined
      lista = lista.map((tipo) => {
        if (tipo.id !== id) return tipo
        atualizado = {
          ...tipo,
          grupos: corpo.grupos ? corpo.grupos.map((g) => ({ id: g, nome: nomesGrupos.get(g) ?? '' })) : tipo.grupos,
          usuarios: corpo.usuarios ? corpo.usuarios.map((u) => ({ id: u, nome: nomesUsuarios.get(u) ?? '' })) : tipo.usuarios,
        }
        return atualizado
      })
      return respostaJson({ mensagem: 'tipo atualizado', tipo: atualizado })
    }
    const releituras = opcoes.releituras ?? [() => respostaJson(acesso(perfil))]
    return simularApi(fetchFalso, {
      'GET /api/ped/acesso': rotaEmSequencia(() => respostaJson(acesso(perfil)), ...releituras),
      'GET /api/ped/tipos-apontamento': () => respostaJson(lista),
      'GET /api/ped/grupos': () => respostaJson(gruposApi()),
      'GET /api/ped/vinculos': (_init, url) =>
        url.searchParams.get('tipo') === 'colaboradores' ? respostaJson(colaboradoresApi()) : respostaErro(400, 'tipo inválido'),
      [`PUT /api/ped/tipos-apontamento/${FINANCEIRO_API.id}`]: rotaPut(FINANCEIRO_API.id),
      [`PUT /api/ped/tipos-apontamento/${TIPO_MARKETING_API.id}`]: rotaPut(TIPO_MARKETING_API.id),
    })
  }

  const puts = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'PUT')
  const getsAcesso = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'GET' && c.caminho === '/api/ped/acesso')

  async function abrirTipos() {
    renderizarApp('/tipos')
    await screen.findByRole('table', { name: 'Tipos de apontamento' })
    await screen.findByRole('cell', { name: 'Marketing' })
  }

  async function abrirEdicao(user: Usuario, nome: string) {
    await escolherAcao(user, rotuloAcoesTipo(nome), 'Editar grupos')
    return aguardarListasDoDialogo(`Editar grupos do tipo ${nome}`)
  }

  /** Acrescenta DEF_ANALISTA FINANCEIRO ao Financeiro e salva. */
  async function acrescentarGrupoAoFinanceiro(user: Usuario) {
    const dialogo = await abrirEdicao(user, 'Financeiro')
    await escolherVinculo(user, dialogo, 'Grupos vinculados', 'DEF_ANALISTA FINANCEIRO')
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }))
    return dialogo
  }

  it('Admin acrescenta um grupo a um tipo fixo: PUT só com { grupos } e o token → "Tipo atualizado." → tabela atualizada; o acesso é relido com o Bearer, sem deslogar', async () => {
    const user = usuarioRapido()
    const chamadas = simularSessao()
    await abrirTipos()
    const antes = getsAcesso(chamadas).length

    const dialogo = await abrirEdicao(user, 'Financeiro')
    expect(within(dialogo).getByRole('textbox', { name: 'Nome do tipo' })).toHaveValue('Financeiro')
    await escolherVinculo(user, dialogo, 'Grupos vinculados', 'DEF_ANALISTA FINANCEIRO')
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }))

    expect(await screen.findByText('Tipo atualizado.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(puts(chamadas)).toHaveLength(1)
    expect(puts(chamadas)[0].caminho).toBe(`/api/ped/tipos-apontamento/${FINANCEIRO_API.id}`)
    expect(corpoDaChamada(puts(chamadas)[0])).toEqual({ grupos: [7, 9] })
    expect(cabecalhoDaChamada(puts(chamadas)[0], 'Authorization')).toBe('Bearer token-salvo')
    await waitFor(() => expect(celulaGruposDoTipo('Financeiro')).toHaveTextContent('DEF_ANALISTA FINANCEIRO'))
    expect(celulaGruposDoTipo('Financeiro')).toHaveTextContent('DEF_GERENTE DE LOJA')

    await waitFor(() => expect(getsAcesso(chamadas)).toHaveLength(antes + 1))
    expect(new Headers(getsAcesso(chamadas).at(-1)!.init?.headers).get('Authorization')).toBe('Bearer token-salvo')
    expect(screen.getByRole('table', { name: 'Tipos de apontamento' })).toBeInTheDocument()
    expect(within(screen.getByRole('banner')).getByText('Olá, Fulano')).toBeInTheDocument()
  })

  it('Validador edita grupos e usuários de um tipo personalizado (PUT com as duas listas); falha de rede na releitura do acesso não mostra erro nem desloga', async () => {
    const user = usuarioRapido()
    const chamadas = simularSessao({ perfil: 'validador', releituras: [() => Promise.reject(new TypeError('Failed to fetch'))] })
    await abrirTipos()
    const antes = getsAcesso(chamadas).length

    const dialogo = await abrirEdicao(user, 'Marketing')
    await user.click(within(dialogo).getByRole('button', { name: 'Remover DEF_OPERADOR DE CAIXA' }))
    await escolherVinculo(user, dialogo, 'Grupos vinculados', 'DEF_GERENTE DE LOJA')
    await escolherVinculo(user, dialogo, 'Usuários vinculados', 'Ciclano')
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }))

    await screen.findByText('Tipo atualizado.')
    expect(corpoDaChamada(puts(chamadas)[0])).toEqual({ grupos: [7], usuarios: [21] })
    await waitFor(() => expect(celulaGruposDoTipo('Marketing')).toHaveTextContent('DEF_GERENTE DE LOJA'))
    expect(celulaGruposDoTipo('Marketing')).not.toHaveTextContent('DEF_OPERADOR DE CAIXA')
    expect(celulaGruposDoTipo('Marketing')).toHaveTextContent('1 usuário vinculado')
    await waitFor(() => expect(getsAcesso(chamadas)).toHaveLength(antes + 1))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(within(screen.getByRole('banner')).getByText('Olá, Fulano')).toBeInTheDocument()
    expect(obterToken()).toBe('token-salvo')
  })

  it('resposta real da API (usuários com "id colaborador"): "Editar grupos" mostra "Preenchedor" entre os usuários escolhidos e o PUT mantém o vínculo', async () => {
    const user = usuarioRapido()
    let lista = respostaRealTiposApi()
    const nomesGrupos = new Map(gruposApi().map((grupo) => [grupo.id, grupo.nome]))
    const chamadas = simularApi(fetchFalso, {
      'GET /api/ped/acesso': () => respostaJson(acessoApi({ perfil: 'admin', 'todas as filiais': true, filiais: FILIAIS_API })),
      'GET /api/ped/tipos-apontamento': () => respostaJson(lista),
      'GET /api/ped/grupos': () => respostaJson(gruposApi()),
      'GET /api/ped/vinculos': (_init, url) =>
        url.searchParams.get('tipo') === 'colaboradores'
          ? respostaJson([...colaboradoresApi(), { ...COLABORADOR_PREENCHEDOR_API }])
          : respostaErro(400, 'tipo inválido'),
      // A API real devolve o tipo gravado no mesmo formato do GET (usuários com "id colaborador").
      'PUT /api/ped/tipos-apontamento/1': (init) => {
        const corpo = JSON.parse(String(init?.body)) as { grupos?: number[] }
        lista = lista.map((tipo) =>
          tipo.id === 1 && corpo.grupos ? { ...tipo, grupos: corpo.grupos.map((g) => ({ id: g, nome: nomesGrupos.get(g) ?? '' })) } : tipo,
        )
        return respostaJson({ mensagem: 'tipo atualizado', tipo: lista[0] })
      },
    })
    renderizarApp('/tipos')
    await screen.findByRole('table', { name: 'Tipos de apontamento' })
    expect(screen.queryByText('Resposta inválida do servidor.')).not.toBeInTheDocument()

    const dialogo = await abrirEdicao(user, 'Comercial')
    const usuariosEscolhidos = within(dialogo).getByRole('list', { name: 'Usuários escolhidos' })
    expect(within(usuariosEscolhidos).getByText('Preenchedor')).toBeInTheDocument()
    expect(within(usuariosEscolhidos).getByRole('button', { name: 'Remover Preenchedor' })).toBeInTheDocument()
    expect(within(dialogo).getByRole('button', { name: 'Salvar alterações' })).toBeDisabled()

    await escolherVinculo(user, dialogo, 'Grupos vinculados', 'DEF_OPERADOR DE CAIXA')
    await user.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }))

    expect(await screen.findByText('Tipo atualizado.')).toBeInTheDocument()
    expect(puts(chamadas)).toHaveLength(1)
    // Usuários não mudaram: o colaborador 985 foi reconhecido como já vinculado, então só os grupos vão no PUT.
    expect(corpoDaChamada(puts(chamadas)[0])).toEqual({ grupos: [4] })
    await waitFor(() => expect(celulaGruposDoTipo('Comercial')).toHaveTextContent('DEF_OPERADOR DE CAIXA'))
    expect(celulaGruposDoTipo('Comercial')).toHaveTextContent('1 usuário vinculado')
    expect(screen.queryByText('Resposta inválida do servidor.')).not.toBeInTheDocument()
  })

  it('erro da API (403) aparece no diálogo, que continua aberto; a tabela não muda e o acesso não é relido', async () => {
    const user = usuarioRapido()
    const chamadas = simularSessao({ aoAtualizar: () => respostaErro(403, 'Sem permissão.') })
    await abrirTipos()
    const antes = getsAcesso(chamadas).length

    const dialogo = await acrescentarGrupoAoFinanceiro(user)

    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('Sem permissão.')
    expect(screen.getByRole('dialog', { name: 'Editar grupos do tipo Financeiro' })).toBeInTheDocument()
    expect(celulaGruposDoTipo('Financeiro')).not.toHaveTextContent('DEF_ANALISTA FINANCEIRO')
    expect(getsAcesso(chamadas)).toHaveLength(antes)
  })

  it('401 ao salvar (token recusado) encerra a sessão e volta ao login', async () => {
    const user = usuarioRapido()
    simularSessao({ aoAtualizar: () => respostaErro(401) })
    await abrirTipos()

    await acrescentarGrupoAoFinanceiro(user)

    expect(await screen.findByRole('heading', { name: 'Programa de Excelência em Distribuição' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_SESSAO_EXPIRADA)
    expect(obterToken()).toBeNull()
  })

  it('dropdowns de vínculo fecham ao clicar fora e com Esc, sem fechar o diálogo (alteração de 18/11/2026): clique no título fecha "Selecionar usuário"; Esc em "Buscar grupo" devolve o foco a "Selecionar grupo"', async () => {
    const user = usuarioRapido()
    simularSessao({ perfil: 'validador' })
    await abrirTipos()
    const titulo = 'Editar grupos do tipo Marketing'
    const dialogo = await abrirEdicao(user, 'Marketing')

    const usuarios = within(dialogo).getByRole('group', { name: 'Usuários vinculados' })
    const botaoUsuario = within(usuarios).getByRole('button', { name: 'Selecionar usuário' })
    await user.click(botaoUsuario)
    expect(within(usuarios).getByRole('listbox')).toBeInTheDocument()
    await user.click(within(dialogo).getByRole('heading', { name: titulo }))
    expect(within(usuarios).queryByRole('listbox')).not.toBeInTheDocument()
    expect(botaoUsuario).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('dialog', { name: titulo })).toBeInTheDocument()

    const grupos = within(dialogo).getByRole('group', { name: 'Grupos vinculados' })
    const botaoGrupo = within(grupos).getByRole('button', { name: 'Selecionar grupo' })
    await user.click(botaoGrupo)
    await user.click(within(grupos).getByRole('searchbox', { name: 'Buscar grupo' }))
    await user.keyboard('{Escape}')
    expect(within(grupos).queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: titulo })).toBeInTheDocument()
    expect(botaoGrupo).toHaveFocus()
  })
})
