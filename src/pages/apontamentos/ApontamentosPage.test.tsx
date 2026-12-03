import { act, render, screen, waitFor, within } from '@testing-library/react'
import { usuarioRapido } from '../../test/usuario'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { escolherAcao, rotuloAcoesApontamento } from '../../test/menuAcoes'
import { EstadoCarga } from '../../components/EstadoCarga'
import { MENSAGEM_SEM_CONEXAO, mensagemPadraoPorStatus } from '../../services/api'
import { definirToken, limparToken } from '../../services/sessao'
import { ProvedorSessaoFalso } from '../../test/ProvedorSessaoFalso'
import { respostaErro, respostaJson, simularApi, type ChamadaRegistrada } from '../../test/apiFalsa'
import {
  APONTAMENTO_CHAMADOS_API,
  APONTAMENTO_CONCILIACAO_API,
  NOMES_APONTAMENTOS,
  TIPOS_DO_USUARIO_API,
  apontamentosApi,
  filtrarApontamentosApi,
  respostaApontamentosApi,
  type ApontamentoApiFalso,
} from '../../test/apontamentosFalsos'
import { FILIAIS, acessoFalso } from '../../test/sessaoFalsa'
import type { Perfil } from '../../types/dominio'
import { ApontamentosPage } from './ApontamentosPage'

// Envolve o EstadoCarga real (o comportamento é o mesmo) para verificar que a página o usa para carga e erro.
vi.mock('../../components/EstadoCarga', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../components/EstadoCarga')>()
  return { ...real, EstadoCarga: vi.fn(real.EstadoCarga) }
})

const ROTA = '/api/ped/apontamentos'
const ROTA_LISTA = `GET ${ROTA}`

/*
 * Colunas, células, etiquetas e o menu de ações de cada linha são da TabelaApontamentos
 * (TabelaApontamentos.test.tsx); aqui fica o que é da página: carga, erro, lista durante as reconsultas e perfis.
 */
describe('F4.2 — Listagem de apontamentos (ApontamentosPage)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    definirToken('token-123')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
    vi.mocked(EstadoCarga).mockClear()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    limparToken()
  })

  function simularLista(lista: ApontamentoApiFalso[] = apontamentosApi()) {
    return simularApi(fetchFalso, { [ROTA_LISTA]: () => respostaJson(respostaApontamentosApi(lista)) })
  }

  const gets = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'GET' && c.caminho === ROTA)
  const propsDoEstadoCarga = () => vi.mocked(EstadoCarga).mock.calls.map((chamada) => chamada[0])

  function renderizar(perfil: Perfil = 'admin') {
    const acesso =
      perfil === 'preenchedor'
        ? acessoFalso({ perfil, tipos: [TIPOS_DO_USUARIO_API[0]], todasAsFiliais: false, filiais: [FILIAIS[1]] })
        : acessoFalso({ perfil, tipos: TIPOS_DO_USUARIO_API, todasAsFiliais: true, filiais: FILIAIS })
    return render(
      <ProvedorSessaoFalso sessao={{ acesso }}>
        <ApontamentosPage />
      </ProvedorSessaoFalso>,
    )
  }

  async function aguardarTabela() {
    return await screen.findByRole('table', { name: 'Apontamentos' })
  }

  function nomesListados() {
    return within(screen.getByRole('table', { name: 'Apontamentos' }))
      .getAllByRole('row')
      .slice(1)
      .filter((linha) => !linha.classList.contains('tabela__detalhes'))
      .map((linha) => {
        const celulaNome = within(linha).getAllByRole('cell')[0]
        return NOMES_APONTAMENTOS.find((nome) => within(celulaNome).queryByText(nome) !== null) ?? celulaNome.textContent
      })
  }

  function opcaoSituacao(rotulo: string) {
    const opcao = within(screen.getByRole('listbox', { name: 'Situação' }))
      .getAllByRole('option')
      .find((item) => within(item).queryByText(rotulo) !== null)
    if (!opcao) throw new Error(`Opção "${rotulo}" não encontrada`)
    return opcao
  }

  function chipTipo(nome: string) {
    const chip = within(screen.getByRole('group', { name: 'Tipo' }))
      .getAllByRole('button')
      .find((botao) => within(botao).queryByText(nome) !== null)
    if (!chip) throw new Error(`Chip de tipo "${nome}" não encontrado`)
    return chip
  }

  describe('estrutura e carga', () => {
    it('título "Apontamentos"; EstadoCarga anuncia "Carregando apontamentos…" em região de status durante a carga; depois, um único GET sem busca nem tipo e a tabela com os apontamentos na ordem da API, dentro do Card sem padding', async () => {
      let liberar: () => void = () => {}
      const chamadas = simularApi(fetchFalso, {
        [ROTA_LISTA]: () =>
          new Promise<Response>((resolve) => {
            liberar = () => resolve(respostaJson(respostaApontamentosApi()))
          }),
      })
      renderizar()

      expect(screen.getByRole('heading', { level: 1, name: 'Apontamentos' })).toBeInTheDocument()
      expect(screen.getByText('Carregando apontamentos…').closest('[role="status"]')).not.toBeNull()
      expect(propsDoEstadoCarga()).toContainEqual(
        expect.objectContaining({ carregando: true, mensagemCarregando: 'Carregando apontamentos…', erro: null }),
      )

      liberar()
      const tabela = await aguardarTabela()

      expect(screen.queryByText('Carregando apontamentos…')).not.toBeInTheDocument()
      expect(propsDoEstadoCarga().at(-1)).toEqual(expect.objectContaining({ carregando: false, erro: null }))
      expect(gets(chamadas)).toHaveLength(1)
      expect(gets(chamadas)[0].url.searchParams.has('busca')).toBe(false)
      expect(gets(chamadas)[0].url.searchParams.has('tipo')).toBe(false)
      expect(nomesListados()).toEqual([...NOMES_APONTAMENTOS])
      const corpo = tabela.closest('.card__corpo')
      expect(corpo).toHaveClass('card__corpo--sem-padding')
      expect(screen.getByRole('searchbox', { name: /Buscar/ }).closest('.card__corpo')).toBe(corpo)
    })

    it('mostra as etiquetas de vínculo e de problema e, pelo item "Ver detalhes" do menu, quem alterou a situação e quando', async () => {
      const user = usuarioRapido()
      simularLista()
      renderizar()
      await aguardarTabela()

      expect(screen.getByText('Vinculado a dashboard').closest('tr')).toHaveTextContent('Roteiro de visitas elaborado')
      expect(screen.getByText('Desativado, mas usado em indicador ativo').closest('tr')).toHaveTextContent('Conciliação bancária concluída')
      const linha = screen.getByText('Conciliação bancária concluída').closest('tr')!
      await escolherAcao(user, rotuloAcoesApontamento('Conciliação bancária concluída'), 'Ver detalhes', linha)

      expect(screen.getByText('Situação alterada em 20/10/2026 11:05 por Ana Costa')).toBeInTheDocument()
    })

    it('mostra "Nenhum apontamento cadastrado." quando a API devolve lista vazia', async () => {
      simularLista([])
      renderizar()

      const tabela = await aguardarTabela()

      expect(within(tabela).getByText('Nenhum apontamento cadastrado.')).toBeInTheDocument()
    })

    it('Preenchedor vê exatamente a lista devolvida pela API (quem restringe aos tipos dele é a API; o front não filtra)', async () => {
      // A API já devolve só os tipos do usuário; mesmo que devolva outro tipo, o front exibe o que recebeu.
      simularLista([APONTAMENTO_CHAMADOS_API, APONTAMENTO_CONCILIACAO_API])
      renderizar('preenchedor')

      await aguardarTabela()

      expect(nomesListados()).toEqual(['Chamados resolvidos no prazo', 'Conciliação bancária concluída'])
    })

    it('desmontar durante a carga não gera erro no console quando a resposta chega', async () => {
      const consoleErro = vi.spyOn(console, 'error').mockImplementation(() => {})
      let liberar: () => void = () => {}
      simularApi(fetchFalso, {
        [ROTA_LISTA]: () =>
          new Promise<Response>((resolve) => {
            liberar = () => resolve(respostaJson(respostaApontamentosApi()))
          }),
      })
      const { unmount } = renderizar()
      unmount()

      await act(async () => {
        liberar()
        await Promise.resolve()
      })

      expect(consoleErro).not.toHaveBeenCalled()
    })
  })

  describe('erro de carga', () => {
    it('a mensagem da API vai ao EstadoCarga e aparece em alerta, sem tabela; "Tentar novamente" fica desabilitado com o alerta durante a recarga (um segundo clique não chama de novo) e, com sucesso, mostra a tabela e remove o alerta', async () => {
      const user = usuarioRapido()
      let liberar: () => void = () => {}
      let tentativa = 0
      simularApi(fetchFalso, {
        [ROTA_LISTA]: () => {
          tentativa += 1
          if (tentativa === 1) return respostaErro(500, 'Falha ao consultar os apontamentos.')
          return new Promise<Response>((resolve) => {
            liberar = () => resolve(respostaJson(respostaApontamentosApi()))
          })
        },
      })
      renderizar()

      const alerta = await screen.findByRole('alert')
      expect(alerta).toHaveTextContent('Falha ao consultar os apontamentos.')
      expect(alerta).toHaveClass('aviso--erro')
      expect(propsDoEstadoCarga().at(-1)).toEqual(expect.objectContaining({ carregando: false, erro: 'Falha ao consultar os apontamentos.' }))
      expect(screen.queryByText('Carregando apontamentos…')).not.toBeInTheDocument()
      expect(screen.queryByRole('table')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

      const botao = screen.getByRole('button', { name: 'Tentar novamente' })
      expect(botao).toBeDisabled()
      expect(screen.getByRole('alert')).toHaveTextContent('Falha ao consultar os apontamentos.')
      await user.click(botao)
      expect(tentativa).toBe(2)

      liberar()
      await aguardarTabela()
      expect(nomesListados()).toHaveLength(5)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it.each([
      ['erro sem mensagem da API: mensagem padrão do status', () => respostaErro(500), mensagemPadraoPorStatus(500)],
      ['falha de rede: mensagem padrão de conexão', () => Promise.reject(new TypeError('Failed to fetch')), MENSAGEM_SEM_CONEXAO],
    ] as Array<[string, () => Response | Promise<Response>, string]>)('%s', async (_caso, resposta, mensagem) => {
      simularApi(fetchFalso, { [ROTA_LISTA]: resposta })
      renderizar()

      expect(await screen.findByRole('alert')).toHaveTextContent(mensagem)
    })
  })

  describe('reconsulta filtrada', () => {
    it('a tabela permanece visível com a lista anterior enquanto a consulta filtrada está em andamento', async () => {
      const user = usuarioRapido()
      let liberar: () => void = () => {}
      simularApi(fetchFalso, {
        [ROTA_LISTA]: (_init, url) => {
          const corpo = filtrarApontamentosApi(apontamentosApi(), url)
          if (!url.searchParams.has('situacao')) return respostaJson(corpo)
          return new Promise<Response>((resolve) => {
            liberar = () => resolve(respostaJson(corpo))
          })
        },
      })
      renderizar()
      await aguardarTabela()

      await user.click(opcaoSituacao('Inativos'))

      expect(await screen.findByText('Carregando apontamentos…')).toBeInTheDocument()
      expect(screen.getByRole('table', { name: 'Apontamentos' })).toBeInTheDocument()
      expect(nomesListados()).toEqual([...NOMES_APONTAMENTOS])

      liberar()
      await waitFor(() => expect(nomesListados()).toEqual(['Conciliação bancária concluída', 'Relatório mensal entregue']))
      expect(screen.queryByText('Carregando apontamentos…')).not.toBeInTheDocument()
    })

    it('exclusão concluída com o GET de um tipo pendente: ao final, a tabela mostra a lista do filtro novo (recarga automática)', async () => {
      const user = usuarioRapido()
      let lista: ApontamentoApiFalso[] = apontamentosApi()
      let liberar: () => void = () => {}
      let pendente = false
      const chamadas = simularApi(fetchFalso, {
        [ROTA_LISTA]: (_init, url) => {
          if (url.searchParams.get('tipo') === '1' && !pendente) {
            pendente = true
            const instantaneo = filtrarApontamentosApi(lista, url)
            return new Promise<Response>((resolve) => {
              liberar = () => resolve(respostaJson(instantaneo))
            })
          }
          return respostaJson(filtrarApontamentosApi(lista, url))
        },
        [`DELETE ${ROTA}/4`]: () => {
          lista = lista.filter((a) => a.id !== 4)
          return new Response(null, { status: 204 })
        },
      })
      renderizar()
      await aguardarTabela()

      await user.click(chipTipo('Comercial'))
      await waitFor(() => expect(gets(chamadas)).toHaveLength(2))
      await escolherAcao(user, rotuloAcoesApontamento('Chamados resolvidos no prazo'), 'Excluir')
      await user.click(within(screen.getByRole('dialog', { name: 'Excluir apontamento' })).getByRole('button', { name: 'Excluir' }))
      await screen.findByText('Apontamento excluído.')

      liberar()

      await waitFor(() => expect(gets(chamadas)).toHaveLength(3))
      expect(gets(chamadas)[2].url.searchParams.get('tipo')).toBe('1')
      await waitFor(() => expect(nomesListados()).toEqual(['Roteiro de visitas elaborado', 'Relatório mensal entregue']))
      expect(chipTipo('Comercial')).toHaveAttribute('aria-pressed', 'true')
    })
  })
})
