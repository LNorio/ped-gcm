import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { escolherAcao, rotuloAcoesApontamento } from '../../test/menuAcoes'
import { definirToken, limparToken } from '../../services/sessao'
import { ProvedorSessaoFalso } from '../../test/ProvedorSessaoFalso'
import { respostaErro, respostaJson, simularApi, type ChamadaRegistrada } from '../../test/apiFalsa'
import {
  NOMES_APONTAMENTOS,
  TIPOS_DO_USUARIO_API,
  apontamentosApi,
  filtrarApontamentosApi,
  rotaListarApontamentos,
  type ApontamentoApiFalso,
} from '../../test/apontamentosFalsos'
import { FILIAIS, acessoFalso } from '../../test/sessaoFalsa'
import { ApontamentosPage } from './ApontamentosPage'

const ROTA_LISTA = 'GET /api/ped/apontamentos'
/** Espera da busca (decisão do usuário em 04/11/2026): a consulta sai 500 ms após a última tecla. */
const ATRASO_BUSCA_MS = 500

/*
 * As regras da consulta (debounce, cancelamento da espera, corrida, recarregar com os mesmos filtros)
 * são do useApontamentos (useApontamentos.filtros.test.tsx); a digitação tecla a tecla com um único GET
 * fica na integração. Aqui fica a ligação da barra de filtros com a consulta e a tabela.
 */
describe('F4.3 — Filtros da listagem de apontamentos (ApontamentosPage)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    sessionStorage.clear()
    limparToken()
    definirToken('token-123')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    limparToken()
  })

  /** Usuário com o relógio falso (a digitação avança os timers falsos). */
  const configurarUsuario = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  type Usuario = ReturnType<typeof configurarUsuario>

  /** Avança o relógio falso (padrão: o tempo da espera da busca) e deixa as promessas resolverem. */
  async function avancar(ms = ATRASO_BUSCA_MS) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms)
    })
  }

  function gets(chamadas: ChamadaRegistrada[]) {
    return chamadas.filter((c) => c.metodo === 'GET' && c.caminho === '/api/ped/apontamentos')
  }

  function ultimoGet(chamadas: ChamadaRegistrada[]) {
    const lista = gets(chamadas)
    return lista[lista.length - 1]
  }

  function renderizar() {
    return render(
      <ProvedorSessaoFalso
        sessao={{ acesso: acessoFalso({ perfil: 'admin', tipos: TIPOS_DO_USUARIO_API, todasAsFiliais: true, filiais: FILIAIS }) }}
      >
        <ApontamentosPage />
      </ProvedorSessaoFalso>,
    )
  }

  async function abrirTela(lista: ApontamentoApiFalso[] = apontamentosApi()) {
    const chamadas = simularApi(fetchFalso, { [ROTA_LISTA]: rotaListarApontamentos(() => lista) })
    renderizar()
    await screen.findByRole('table', { name: 'Apontamentos' })
    return chamadas
  }

  function linhasDeDados() {
    return within(screen.getByRole('table', { name: 'Apontamentos' }))
      .getAllByRole('row')
      .slice(1)
      .filter((linha) => !linha.classList.contains('tabela__detalhes'))
  }

  function nomesListados() {
    return linhasDeDados().map((linha) => {
      const celulaNome = within(linha).getAllByRole('cell')[0]
      return NOMES_APONTAMENTOS.find((nome) => within(celulaNome).queryByText(nome) !== null) ?? celulaNome.textContent
    })
  }

  function busca() {
    return screen.getByRole('searchbox', { name: 'Buscar' })
  }

  /** Troca o texto da busca de uma vez (a espera de 500 ms conta a partir daqui). */
  async function buscar(user: Usuario, texto: string) {
    await user.clear(busca())
    if (texto) await user.paste(texto)
  }

  function opcaoSituacao(rotulo: string) {
    const lista = screen.getByRole('listbox', { name: 'Situação' })
    const opcao = within(lista)
      .getAllByRole('option')
      .find((item) => within(item).queryByText(rotulo) !== null)
    if (!opcao) throw new Error(`Opção de situação "${rotulo}" não encontrada`)
    return opcao
  }

  function chipsTipo() {
    return within(screen.getByRole('group', { name: 'Tipo' })).getAllByRole('button')
  }

  function chipTipo(nome: string) {
    const chip = chipsTipo().find((botao) => within(botao).queryByText(nome) !== null)
    if (!chip) throw new Error(`Chip de tipo "${nome}" não encontrado`)
    return chip
  }

  it('barra de filtros: "Buscar" vazio com o placeholder "Nome, tipo, descrição ou tipo de valor", situações Todas (selecionada), Ativos, Inativos e Com problemas sem contagem, um botão por tipo da contagem da API com a quantidade (nenhum ativo) e sem "Limpar filtros"', async () => {
    await abrirTela()

    expect(busca()).toHaveAttribute('placeholder', 'Nome, tipo, descrição ou tipo de valor')
    expect(busca()).toHaveValue('')
    const opcoes = within(screen.getByRole('listbox', { name: 'Situação' })).getAllByRole('option')
    expect(opcoes.map((opcao) => opcao.textContent)).toEqual(['Todas', 'Ativos', 'Inativos', 'Com problemas'])
    expect(opcaoSituacao('Todas')).toHaveAttribute('aria-selected', 'true')
    const chips = chipsTipo()
    expect(chips).toHaveLength(4)
    expect(within(chipTipo('Comercial')).getByText('2')).toBeInTheDocument()
    expect(within(chipTipo('Financeiro')).getByText('1')).toBeInTheDocument()
    expect(within(chipTipo('Recursos Humanos')).getByText('1')).toBeInTheDocument()
    expect(within(chipTipo('Tecnologia da Informação')).getByText('1')).toBeInTheDocument()
    for (const chip of chips) expect(chip).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument()
  })

  it('busca (RNF-09, pela API): após a espera, o GET leva busca=<texto como digitado> e a tabela mostra a resposta (nome, acentos/maiúsculas, tipo, tipo de valor); limpar o texto refaz o GET sem busca e volta a mostrar todos', async () => {
    const user = configurarUsuario()
    const chamadas = await abrirTela()

    await buscar(user, 'visitas')
    await avancar()
    await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.get('busca')).toBe('visitas'))
    await waitFor(() => expect(nomesListados()).toEqual(['Roteiro de visitas elaborado']))
    expect(busca()).toHaveValue('visitas')

    await buscar(user, 'CONCILIACAO')
    await avancar()
    await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.get('busca')).toBe('CONCILIACAO'))
    await waitFor(() => expect(nomesListados()).toEqual(['Conciliação bancária concluída']))

    await buscar(user, 'booleano')
    await avancar()
    await waitFor(() => expect(nomesListados()).toEqual(['Conciliação bancária concluída', 'Relatório mensal entregue']))

    await buscar(user, 'tecnologia')
    await avancar()
    await waitFor(() => expect(nomesListados()).toEqual(['Chamados resolvidos no prazo']))

    await buscar(user, '')
    await avancar()
    await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.has('busca')).toBe(false))
    await waitFor(() => expect(linhasDeDados()).toHaveLength(5))
  })

  it('a barra de filtros permanece visível, com o texto digitado, enquanto a consulta filtrada está em andamento; sem correspondência, a tabela mostra "Nenhum apontamento encontrado para os filtros." (e não "Nenhum apontamento cadastrado.")', async () => {
    const user = configurarUsuario()
    let liberar: () => void = () => {}
    simularApi(fetchFalso, {
      [ROTA_LISTA]: (_init, url) => {
        if (url.searchParams.has('busca')) {
          return new Promise<Response>((resolve) => {
            liberar = () => resolve(respostaJson(filtrarApontamentosApi(apontamentosApi(), url)))
          })
        }
        return respostaJson(filtrarApontamentosApi(apontamentosApi(), url))
      },
    })
    renderizar()
    await screen.findByRole('table', { name: 'Apontamentos' })

    await buscar(user, 'xyz-inexistente')
    await avancar()

    expect(screen.getByRole('searchbox', { name: 'Buscar' })).toHaveValue('xyz-inexistente')
    expect(screen.getByRole('listbox', { name: 'Situação' })).toBeInTheDocument()

    liberar()
    const tabela = screen.getByRole('table', { name: 'Apontamentos' })
    await waitFor(() => expect(within(tabela).getByText('Nenhum apontamento encontrado para os filtros.')).toBeInTheDocument())
    expect(within(tabela).queryByText('Nenhum apontamento cadastrado.')).not.toBeInTheDocument()
  })

  it('situação: cada opção refaz o GET com situacao=<valor> e mostra a resposta (Inativos com as contagens dos tipos da resposta, Ativos, Com problemas); voltar para Todas mostra a lista completa', async () => {
    const user = configurarUsuario()
    const chamadas = await abrirTela()

    await user.click(opcaoSituacao('Inativos'))
    await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.get('situacao')).toBe('inativos'))
    await waitFor(() => expect(nomesListados()).toEqual(['Conciliação bancária concluída', 'Relatório mensal entregue']))
    expect(opcaoSituacao('Inativos')).toHaveAttribute('aria-selected', 'true')
    expect(opcaoSituacao('Todas')).toHaveAttribute('aria-selected', 'false')
    expect(chipsTipo()).toHaveLength(2)
    expect(within(chipTipo('Comercial')).getByText('1')).toBeInTheDocument()
    expect(within(chipTipo('Financeiro')).getByText('1')).toBeInTheDocument()

    await user.click(opcaoSituacao('Ativos'))
    await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.get('situacao')).toBe('ativos'))
    await waitFor(() => expect(linhasDeDados()).toHaveLength(3))

    await user.click(opcaoSituacao('Com problemas'))
    await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.get('situacao')).toBe('problemas'))
    await waitFor(() => expect(nomesListados()).toEqual(['Conciliação bancária concluída']))

    await user.click(opcaoSituacao('Todas'))
    await waitFor(() => expect(linhasDeDados()).toHaveLength(5))
  })

  it('botões por tipo: clicar refaz o GET com tipo=<id>, marca só aquele botão e mostra os do tipo, sem mudar as contagens; outro tipo troca o filtro; clicar no ativo desmarca e volta à lista completa', async () => {
    const user = configurarUsuario()
    const chamadas = await abrirTela()

    await user.click(chipTipo('Comercial'))
    await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.get('tipo')).toBe('1'))
    await waitFor(() => expect(nomesListados()).toEqual(['Roteiro de visitas elaborado', 'Relatório mensal entregue']))
    expect(chipTipo('Comercial')).toHaveAttribute('aria-pressed', 'true')
    expect(chipTipo('Financeiro')).toHaveAttribute('aria-pressed', 'false')
    expect(chipsTipo()).toHaveLength(4)
    expect(within(chipTipo('Comercial')).getByText('2')).toBeInTheDocument()

    await user.click(chipTipo('Financeiro'))
    await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.get('tipo')).toBe('2'))
    await waitFor(() => expect(nomesListados()).toEqual(['Conciliação bancária concluída']))
    expect(chipTipo('Financeiro')).toHaveAttribute('aria-pressed', 'true')
    expect(chipTipo('Comercial')).toHaveAttribute('aria-pressed', 'false')

    await user.click(chipTipo('Financeiro'))
    await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.has('tipo')).toBe(false))
    await waitFor(() => expect(linhasDeDados()).toHaveLength(5))
    expect(chipTipo('Financeiro')).toHaveAttribute('aria-pressed', 'false')
  })

  it('busca, situação e tipo combinam na mesma consulta; "Limpar filtros" aparece com a busca digitada e, ao clicar, zera os três e refaz o GET sem busca nem tipo', async () => {
    const user = configurarUsuario()
    const chamadas = await abrirTela()

    await buscar(user, 'roteiro')
    expect(screen.getByRole('button', { name: 'Limpar filtros' })).toBeInTheDocument()
    await user.click(opcaoSituacao('Ativos'))
    await user.click(chipTipo('Comercial'))
    await avancar()

    await waitFor(() => {
      const parametros = ultimoGet(chamadas).url.searchParams
      expect(parametros.get('busca')).toBe('roteiro')
      expect(parametros.get('situacao')).toBe('ativos')
      expect(parametros.get('tipo')).toBe('1')
    })
    await waitFor(() => expect(nomesListados()).toEqual(['Roteiro de visitas elaborado']))

    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))

    await waitFor(() => {
      const parametros = ultimoGet(chamadas).url.searchParams
      expect(parametros.has('busca')).toBe(false)
      expect(parametros.has('tipo')).toBe(false)
    })
    await waitFor(() => expect(linhasDeDados()).toHaveLength(5))
    expect(busca()).toHaveValue('')
    expect(opcaoSituacao('Todas')).toHaveAttribute('aria-selected', 'true')
    for (const chip of chipsTipo()) expect(chip).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument()
  })

  it('"Limpar filtros" aparece também só com a situação ou só com um tipo ativo', async () => {
    const user = configurarUsuario()
    await abrirTela()

    await user.click(opcaoSituacao('Inativos'))
    expect(screen.getByRole('button', { name: 'Limpar filtros' })).toBeInTheDocument()
    await user.click(opcaoSituacao('Todas'))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument())

    await user.click(chipTipo('Comercial'))
    expect(screen.getByRole('button', { name: 'Limpar filtros' })).toBeInTheDocument()
  })

  it('"Limpar filtros" durante a espera da busca esvazia o campo e nenhum GET com busca sai depois', async () => {
    const user = configurarUsuario()
    const chamadas = await abrirTela()

    await user.type(busca(), 'roteiro')
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    await avancar(ATRASO_BUSCA_MS * 2)

    expect(busca()).toHaveValue('')
    expect(gets(chamadas).filter((c) => c.url.searchParams.has('busca'))).toHaveLength(0)
    expect(linhasDeDados()).toHaveLength(5)
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument()
  })

  it('erro da API ao filtrar mostra a mensagem em um alerta com "Tentar novamente", que repete a consulta com os mesmos filtros', async () => {
    const user = configurarUsuario()
    let falhar = true
    const chamadas = simularApi(fetchFalso, {
      [ROTA_LISTA]: (_init, url) => {
        if (url.searchParams.get('situacao') === 'inativos' && falhar) {
          falhar = false
          return respostaErro(500, 'Falha ao filtrar.')
        }
        return respostaJson(filtrarApontamentosApi(apontamentosApi(), url))
      },
    })
    renderizar()
    await screen.findByRole('table', { name: 'Apontamentos' })

    await user.click(opcaoSituacao('Inativos'))

    expect(await screen.findByRole('alert')).toHaveTextContent('Falha ao filtrar.')
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
    expect(ultimoGet(chamadas).url.searchParams.get('situacao')).toBe('inativos')
    await waitFor(() => expect(nomesListados()).toEqual(['Conciliação bancária concluída', 'Relatório mensal entregue']))
  })

  it('excluir o único apontamento do tipo selecionado remove o botão do tipo, desmarca o filtro e volta a listar os demais', async () => {
    const user = configurarUsuario()
    let lista = apontamentosApi()
    const chamadas = simularApi(fetchFalso, {
      [ROTA_LISTA]: rotaListarApontamentos(() => lista),
      'DELETE /api/ped/apontamentos/4': () => {
        lista = lista.filter((a) => a.id !== 4)
        return new Response(null, { status: 204 })
      },
    })
    renderizar()
    await screen.findByRole('table', { name: 'Apontamentos' })

    await user.click(chipTipo('Tecnologia da Informação'))
    await waitFor(() => expect(nomesListados()).toEqual(['Chamados resolvidos no prazo']))

    await escolherAcao(user, rotuloAcoesApontamento('Chamados resolvidos no prazo'), 'Excluir')
    await user.click(within(screen.getByRole('dialog', { name: 'Excluir apontamento' })).getByRole('button', { name: 'Excluir' }))
    await screen.findByText('Apontamento excluído.')

    await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.has('tipo')).toBe(false))
    await waitFor(() =>
      expect(nomesListados()).toEqual([
        'Roteiro de visitas elaborado',
        'Conciliação bancária concluída',
        'Horas de treinamento realizadas',
        'Relatório mensal entregue',
      ]),
    )
    expect(chipsTipo().find((chip) => within(chip).queryByText('Tecnologia da Informação') !== null)).toBeUndefined()
    for (const chip of chipsTipo()) expect(chip).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument()
  })
})
