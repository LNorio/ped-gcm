import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fechamentosReais from '../../../docs/backend/exemplos-reais/fechamentos.json'
import imagensReais from '../../../docs/backend/exemplos-reais/imagens.json'
import { limparToken } from '../../services/sessao'
import {
  FILIAIS_API,
  acessoApi,
  cabecalhoDaChamada,
  respostaErro,
  respostaJson,
  simularApi,
  type ChamadaRegistrada,
  type RotaFalsa,
} from '../../test/apiFalsa'
import { TEXTO_SEM_IMAGENS, TITULO_CONSULTA_IMAGENS } from '../../test/consultaImagensFalsos'
import { criarApiFechamentosFalsa, type FechamentoApiFalso } from '../../test/fechamentosFalsos'
import { itensDoMenuAcoes, rotuloAcoesDashboard } from '../../test/menuAcoes'
import { renderizarApp } from '../../test/renderizarApp'

const ROTA = '/api/ped/fechamentos'
const ATRASO_BUSCA_MS = 500
const SECAO = 'Encerrar período por dashboard'
const LEGENDA = 'Fechamentos por dashboard'
const TODOS = ['PED Gerentes', 'PED Comercial', 'PED Vendedores']
const MENSAGEM_RESPOSTA_INVALIDA = 'Resposta inválida do servidor.'

/**
 * Aba Fechamentos (F10.2 — RF-78, RF-79): página + `useFechamentos` + `TabelaFechamentos` + serviço, só a rede
 * simulada. As regras de cada célula da linha ficam em `TabelaFechamentos.test.tsx` e as do debounce e da
 * query em `useFechamentos.test.tsx`; aqui fica o fluxo do usuário de ponta a ponta.
 */
describe('F10.2 — Aba Fechamentos: lista de dashboards ativos com filtros (integração: /fechamentos)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    sessionStorage.clear()
    limparToken()
    sessionStorage.setItem('ped.token', 'token-salvo')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  const configurarUsuario = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

  async function avancar(ms = ATRASO_BUSCA_MS) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms)
    })
  }

  type Perfil = 'admin' | 'validador' | 'preenchedor'

  /**
   * Sessão do perfil e back-end falso dos fechamentos. O Validador entra com **uma** filial (101), para
   * mostrar que a aba lista os dashboards de todas as filiais mesmo assim (A-05).
   */
  function simularSessao(perfil: Perfil = 'admin', opcoes: { listar?: RotaFalsa; fechamentos?: FechamentoApiFalso[] } = {}) {
    const acesso =
      perfil === 'admin'
        ? acessoApi({ perfil, 'todas as filiais': true, filiais: FILIAIS_API })
        : acessoApi({ perfil, 'todas as filiais': false, filiais: [FILIAIS_API[1]] })
    const api = criarApiFechamentosFalsa(opcoes.fechamentos ? { fechamentos: opcoes.fechamentos } : {})
    const rotas: Record<string, RotaFalsa> = { ...api.rotas, 'GET /api/ped/acesso': () => respostaJson(acesso) }
    if (opcoes.listar) rotas[`GET ${ROTA}`] = opcoes.listar
    return { chamadas: simularApi(fetchFalso, rotas), api }
  }

  const gets = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'GET' && c.caminho === ROTA)
  const ultimoGet = (chamadas: ChamadaRegistrada[]) => gets(chamadas)[gets(chamadas).length - 1]

  const secao = () => screen.getByRole('region', { name: SECAO })

  async function abrirTela() {
    const app = renderizarApp('/fechamentos')
    const tabela = await screen.findByRole('table', { name: LEGENDA })
    return { ...app, tabela }
  }

  /** Nomes dos dashboards nas linhas da tabela, na ordem exibida. */
  function nomesNaTabela(tabela: HTMLElement): string[] {
    return within(tabela)
      .getAllByRole('row')
      .slice(1)
      .map((tr) => TODOS.find((nome) => within(tr).queryByText(nome) !== null) ?? tr.textContent ?? '')
  }

  function linha(tabela: HTMLElement, nome: string): HTMLElement {
    const tr = within(tabela).getByText(nome).closest('tr')
    if (!tr) throw new Error(`Linha de ${nome} não encontrada`)
    return tr
  }

  function esperarTextos(escopo: HTMLElement, textos: string[]) {
    for (const texto of textos) expect(within(escopo).getByText(texto)).toBeInTheDocument()
  }

  const listaSituacao = () => within(secao()).getByRole('listbox', { name: 'Situação do período' })
  function opcaoSituacao(rotulo: string) {
    return within(listaSituacao())
      .getAllByRole('option')
      .find((opcao) => within(opcao).queryByText(rotulo) !== null)!
  }

  const seletorPeriodicidade = () => within(secao()).getByRole('combobox', { name: 'Periodicidade' })
  const campoBusca = () => within(secao()).getByRole('searchbox', { name: 'Buscar' })
  const botaoLimpar = () => within(secao()).queryByRole('button', { name: 'Limpar filtros' })

  describe('acesso (Admin e Validador, todas as filiais — A-05) e conteúdo das linhas (RF-78)', () => {
    it('Admin abre /fechamentos: título, seção, GET com o Bearer e sem query, linhas na ordem e conteúdo de cada uma', async () => {
      const { chamadas } = simularSessao('admin')
      const { tabela } = await abrirTela()

      expect(screen.getByRole('heading', { level: 1, name: 'Fechamentos' })).toBeInTheDocument()
      expect(secao()).toContainElement(tabela)
      await waitFor(() => expect(nomesNaTabela(tabela)).toEqual(TODOS))
      expect(gets(chamadas)).toHaveLength(1)
      expect(cabecalhoDaChamada(gets(chamadas)[0], 'Authorization')).toBe('Bearer token-salvo')
      expect(gets(chamadas)[0].url.search).toBe('')

      const gerentes = linha(tabela, 'PED Gerentes')
      esperarTextos(gerentes, [
        'Cargos: Gerente de Loja',
        '2 colaboradores',
        '2 com pendências',
        'Mensal',
        '11/2026',
        'Em aberto',
        '1 de 4 lançamentos',
        '1 indicador com problema',
        'Sem tabela de faixas: 1 unidade',
      ])
      expect(within(gerentes).getByRole('progressbar', { name: 'Progresso de lançamentos de PED Gerentes' })).toHaveAttribute(
        'aria-valuenow',
        '25',
      )

      const comercial = linha(tabela, 'PED Comercial')
      esperarTextos(comercial, ['3 filiais', '1 com pendências', 'Trimestral', '4º tri/2026', '5 de 6 lançamentos', 'Sem tabela de faixas: 1 unidade'])
      expect(within(comercial).queryByText(/com problema/)).not.toBeInTheDocument()

      const vendedores = linha(tabela, 'PED Vendedores')
      esperarTextos(vendedores, ['2 colaboradores vinculados', 'Sem pendências', 'Anual', 'Encerrado'])
      expect(within(vendedores).queryByText(/Sem tabela de faixas/)).not.toBeInTheDocument()
    })

    it('Validador com uma filial vê os dashboards de todas as filiais (sem filtro de filial) e o menu da linha em aberto', async () => {
      const user = configurarUsuario()
      const { chamadas } = simularSessao('validador')
      const { tabela } = await abrirTela()

      await waitFor(() => expect(nomesNaTabela(tabela)).toEqual(TODOS))
      for (const chamada of gets(chamadas)) expect(chamada.url.searchParams.has('filial')).toBe(false)
      expect(within(linha(tabela, 'PED Comercial')).getByText('Filiais: 100, 101, 102')).toBeInTheDocument()

      const itens = await itensDoMenuAcoes(user, rotuloAcoesDashboard('PED Comercial'), tabela)
      expect(itens).toEqual(expect.arrayContaining(['Pré-visualizar imagens', 'Encerrar período']))
    })

    it('Preenchedor não acessa: volta ao Início, sem a aba no menu e sem consultar os fechamentos', async () => {
      const { chamadas } = simularSessao('preenchedor')
      const { roteador } = renderizarApp('/fechamentos')

      expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
      expect(roteador.state.location.pathname).toBe('/')
      expect(screen.queryByRole('link', { name: /Fechamentos/ })).not.toBeInTheDocument()
      expect(gets(chamadas)).toHaveLength(0)
    })

    it('sem dashboards ativos e sem filtro: "Nenhum dashboard ativo."', async () => {
      simularSessao('admin', { fechamentos: [] })
      const { tabela } = await abrirTela()

      expect(await within(tabela).findByText('Nenhum dashboard ativo.')).toBeInTheDocument()
    })
  })

  describe('filtros (RF-79)', () => {
    it('padrão, filtros combinados na mesma consulta (busca só após 500 ms), sem resultados e "Limpar filtros"', async () => {
      const user = configurarUsuario()
      const { chamadas } = simularSessao()
      const { tabela } = await abrirTela()

      // Padrão.
      expect(seletorPeriodicidade()).toHaveDisplayValue('Todas as periodicidades')
      expect(within(seletorPeriodicidade()).getAllByRole('option').map((opcao) => opcao.textContent)).toEqual([
        'Todas as periodicidades',
        'Mensal',
        'Bimestral',
        'Trimestral',
        'Semestral',
        'Anual',
      ])
      expect(within(listaSituacao()).getAllByRole('option').map((opcao) => opcao.textContent?.trim())).toEqual([
        'Todas',
        'Em aberto',
        'Encerrado',
      ])
      expect(opcaoSituacao('Todas')).toHaveAttribute('aria-selected', 'true')
      expect(campoBusca()).toHaveValue('')
      expect(botaoLimpar()).not.toBeInTheDocument()

      // Periodicidade consulta na hora.
      await user.selectOptions(seletorPeriodicidade(), 'Mensal')
      await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.get('periodicidade')).toBe('mensal'))
      await waitFor(() => expect(nomesNaTabela(tabela)).toEqual(['PED Gerentes']))
      expect(botaoLimpar()).toBeInTheDocument()

      // Situação consulta na hora, junto com a periodicidade.
      await user.click(opcaoSituacao('Em aberto'))
      await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.get('situacao')).toBe('aberto'))
      expect(opcaoSituacao('Em aberto')).toHaveAttribute('aria-selected', 'true')

      // Busca só após 500 ms, com os três filtros na mesma consulta.
      const consultasAntesDaBusca = gets(chamadas).length
      await user.click(campoBusca())
      await user.paste('gerentes')
      expect(gets(chamadas)).toHaveLength(consultasAntesDaBusca)
      await avancar()
      await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.get('busca')).toBe('gerentes'))
      const query = ultimoGet(chamadas).url.searchParams
      expect(query.get('periodicidade')).toBe('mensal')
      expect(query.get('situacao')).toBe('aberto')
      await waitFor(() => expect(nomesNaTabela(tabela)).toEqual(['PED Gerentes']))

      // Sem resultados.
      await user.selectOptions(seletorPeriodicidade(), 'Anual')
      expect(await within(tabela).findByText('Nenhum dashboard encontrado para os filtros.')).toBeInTheDocument()

      // "Limpar filtros" limpa os três (inclusive a busca) e volta à lista completa.
      await user.click(botaoLimpar()!)
      expect(campoBusca()).toHaveValue('')
      await waitFor(() => expect(ultimoGet(chamadas).url.search).toBe(''))
      await waitFor(() => expect(nomesNaTabela(tabela)).toEqual(TODOS))
      expect(seletorPeriodicidade()).toHaveDisplayValue('Todas as periodicidades')
      expect(opcaoSituacao('Todas')).toHaveAttribute('aria-selected', 'true')
      expect(botaoLimpar()).not.toBeInTheDocument()
    })

    it('situação "Encerrado" envia situacao=encerrado e mostra só os encerrados', async () => {
      const user = configurarUsuario()
      const { chamadas } = simularSessao()
      const { tabela } = await abrirTela()

      await user.click(opcaoSituacao('Encerrado'))
      await waitFor(() => expect(ultimoGet(chamadas).url.searchParams.get('situacao')).toBe('encerrado'))
      await waitFor(() => expect(nomesNaTabela(tabela)).toEqual(['PED Vendedores']))
    })
  })

  describe('erros de carga', () => {
    it('500 na listagem: alerta com a mensagem da API e "Tentar novamente", sem a tabela; ao repetir, mostra a lista', async () => {
      const user = configurarUsuario()
      let falhar = true
      const api = criarApiFechamentosFalsa()
      const { chamadas } = simularSessao('admin', {
        listar: (init, url) => (falhar ? respostaErro(500, 'Falha ao consultar os fechamentos.') : api.rotas[`GET ${ROTA}`](init, url)),
      })
      renderizarApp('/fechamentos')

      expect(await screen.findByRole('alert')).toHaveTextContent('Falha ao consultar os fechamentos.')
      expect(screen.queryByRole('table', { name: LEGENDA })).not.toBeInTheDocument()

      falhar = false
      await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

      const tabela = await screen.findByRole('table', { name: LEGENDA })
      await waitFor(() => expect(nomesNaTabela(tabela)).toEqual(TODOS))
      expect(gets(chamadas)).toHaveLength(2)
      expect(screen.queryByText('Falha ao consultar os fechamentos.')).not.toBeInTheDocument()
    })
  })

  /**
   * Respostas reais de `docs/backend/exemplos-reais/` (enviadas em 16/11/2026). Motivo: contra o servidor
   * real, a aba mostrava "Resposta inválida do servidor." porque o serviço esperava listas em "indicadores
   * com problema" e "unidades sem tabela de faixas", que chegam como contagens numéricas.
   */
  describe('respostas reais do back-end (fechamentos.json e imagens.json)', () => {
    it('carrega o PED sem "Resposta inválida do servidor." nem etiquetas (contagens 0) e a consulta retroativa vazia', async () => {
      simularApi(fetchFalso, {
        'GET /api/ped/acesso': () => respostaJson(acessoApi({ perfil: 'admin', 'todas as filiais': true, filiais: FILIAIS_API })),
        'GET /api/ped/fechamentos': () => respostaJson(fechamentosReais),
        'GET /api/ped/imagens': () => respostaJson(imagensReais),
      })
      const { tabela } = await abrirTela()
      const tr = linha(tabela, 'PED')

      expect(within(secao()).queryByRole('alert')).not.toBeInTheDocument()
      esperarTextos(tr, [
        'Cargos: Consultor de Vendas Balcão',
        '60 colaboradores',
        '60 com pendências',
        'Mensal',
        '11/2026',
        'Em aberto',
        '0 de 420 lançamentos',
      ])
      expect(within(tr).getByRole('progressbar', { name: 'Progresso de lançamentos de PED' })).toHaveAttribute('aria-valuenow', '0')
      expect(within(tr).queryByText(/com problema/)).not.toBeInTheDocument()
      expect(within(tr).queryByText(/Sem tabela de faixas/)).not.toBeInTheDocument()

      const regiao = screen.getByRole('region', { name: TITULO_CONSULTA_IMAGENS })
      expect(await within(regiao).findByText(TEXTO_SEM_IMAGENS)).toBeInTheDocument()
      expect(within(regiao).queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByText(MENSAGEM_RESPOSTA_INVALIDA)).not.toBeInTheDocument()
    })
  })
})
