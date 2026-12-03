import { render, screen, within } from '@testing-library/react'
import { usuarioRapido } from '../../test/usuario'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MENSAGEM_SEM_CONEXAO, mensagemPadraoPorStatus } from '../../services/api'
import { definirToken, limparToken } from '../../services/sessao'
import { ProvedorSessaoFalso } from '../../test/ProvedorSessaoFalso'
import { respostaErro, respostaJson, simularApi } from '../../test/apiFalsa'
import { FILIAIS, acessoFalso } from '../../test/sessaoFalsa'
import { itensDoMenuAcoes } from '../../test/menuAcoes'
import { NOMES_TIPOS_FIXOS, rotuloAcoesTipo, tiposApi, type TipoApontamentoApiFalso } from '../../test/tiposFalsos'
import type { Perfil } from '../../types/dominio'
import { TiposPage } from './TiposPage'

const ROTA_LISTA = 'GET /api/ped/tipos-apontamento'

/*
 * Colunas, etiquetas, grupos vinculados e itens do menu por permissão são da TabelaTipos
 * (TabelaTipos.test.tsx); aqui fica o que é da página: carga, erro, filtros e as ações por perfil.
 */
describe('F3.2 — Listagem de tipos de apontamento (TiposPage)', () => {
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

  function simularLista(tipos: TipoApontamentoApiFalso[] = tiposApi()) {
    return simularApi(fetchFalso, { [ROTA_LISTA]: () => respostaJson(tipos) })
  }

  function renderizar(perfil: Perfil = 'admin') {
    return render(
      <ProvedorSessaoFalso sessao={{ acesso: acessoFalso({ perfil, todasAsFiliais: true, filiais: FILIAIS }) }}>
        <TiposPage />
      </ProvedorSessaoFalso>,
    )
  }

  async function aguardarTabela() {
    return await screen.findByRole('table', { name: 'Tipos de apontamento' })
  }

  /** Linhas do corpo da tabela (sem a linha de cabeçalho). */
  function linhasDeDados(tabela: HTMLElement) {
    return within(tabela).getAllByRole('row').slice(1)
  }

  /** Nomes exibidos na primeira coluna, na ordem da tabela. */
  function nomesListados(tabela: HTMLElement) {
    return linhasDeDados(tabela).map((linha) => within(linha).getAllByRole('cell')[0].textContent)
  }

  describe('estrutura e carga', () => {
    it('título "Tipos", aviso dos sete fixos, "Carregando tipos…" em região de status durante a carga; depois, um único GET e a tabela com os tipos da API dentro do Card sem padding', async () => {
      let liberar: () => void = () => {}
      const chamadas = simularApi(fetchFalso, {
        [ROTA_LISTA]: () =>
          new Promise<Response>((resolve) => {
            liberar = () => resolve(respostaJson(tiposApi()))
          }),
      })
      renderizar()

      expect(screen.getByRole('heading', { level: 1, name: 'Tipos' })).toBeInTheDocument()
      const aviso = screen.getByRole('note')
      expect(aviso).toHaveClass('aviso--info')
      expect(aviso).toHaveTextContent(/sete tipos fixos/i)
      expect(aviso).toHaveTextContent(/não podem ser excluídos/)
      for (const nome of NOMES_TIPOS_FIXOS) expect(aviso).toHaveTextContent(nome)
      expect(screen.getByText('Carregando tipos…').closest('[role="status"]')).not.toBeNull()

      liberar()
      const tabela = await aguardarTabela()

      expect(screen.queryByText('Carregando tipos…')).not.toBeInTheDocument()
      expect(chamadas.filter((c) => c.metodo === 'GET' && c.caminho === '/api/ped/tipos-apontamento')).toHaveLength(1)
      expect(nomesListados(tabela)).toEqual([...NOMES_TIPOS_FIXOS, 'Logística', 'Marketing'])
      const corpo = tabela.closest('.card__corpo')
      expect(corpo).toHaveClass('card__corpo--sem-padding')
      expect(screen.getByRole('searchbox', { name: /Buscar/ }).closest('.card__corpo')).toBe(corpo)
    })

    it('mostra "Nenhum tipo cadastrado." quando a API devolve lista vazia', async () => {
      simularLista([])
      renderizar()

      const tabela = await aguardarTabela()

      expect(within(tabela).getByText('Nenhum tipo cadastrado.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /^Ações do tipo / })).not.toBeInTheDocument()
    })
  })

  describe('erro de carga', () => {
    it('mostra a mensagem da API em um alerta; "Tentar novamente" fica desabilitado com o alerta visível durante a recarga (um segundo clique não chama de novo) e, com sucesso, mostra a tabela e remove o alerta', async () => {
      const user = usuarioRapido()
      let liberar: () => void = () => {}
      let tentativa = 0
      simularApi(fetchFalso, {
        [ROTA_LISTA]: () => {
          tentativa += 1
          if (tentativa === 1) return respostaErro(500, 'Falha ao consultar os tipos.')
          return new Promise<Response>((resolve) => {
            liberar = () => resolve(respostaJson(tiposApi()))
          })
        },
      })
      renderizar()

      const alerta = await screen.findByRole('alert')
      expect(alerta).toHaveTextContent('Falha ao consultar os tipos.')
      expect(alerta).toHaveClass('aviso--erro')
      expect(screen.queryByText('Carregando tipos…')).not.toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Tentar novamente' }))

      const botao = screen.getByRole('button', { name: 'Tentar novamente' })
      expect(botao).toBeDisabled()
      expect(screen.getByRole('alert')).toHaveTextContent('Falha ao consultar os tipos.')
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      await user.click(botao)
      expect(tentativa).toBe(2)

      liberar()
      const tabela = await aguardarTabela()
      expect(linhasDeDados(tabela)).toHaveLength(9)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Tentar novamente' })).not.toBeInTheDocument()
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

  describe('filtros', () => {
    function opcaoOrigem(rotulo: string) {
      const lista = screen.getByRole('listbox', { name: 'Origem' })
      return within(lista)
        .getAllByRole('option')
        .find((opcao) => within(opcao).queryByText(rotulo) !== null)!
    }

    it('origens Todos (padrão), Fixo e Personalizado com a contagem da lista completa; cada origem filtra a tabela e Todos volta à lista completa; sem "Limpar filtros" sem filtro ativo', async () => {
      const user = usuarioRapido()
      simularLista()
      renderizar()
      const tabela = await aguardarTabela()

      const opcoes = within(screen.getByRole('listbox', { name: 'Origem' })).getAllByRole('option')
      expect(opcoes.map((opcao) => opcao.textContent)).toEqual([expect.stringMatching(/^Todos\s*9$/), expect.stringMatching(/^Fixo\s*7$/), expect.stringMatching(/^Personalizado\s*2$/)])
      expect(opcoes.map((opcao) => opcao.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false'])
      expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument()

      await user.click(opcaoOrigem('Fixo'))
      expect(nomesListados(tabela)).toEqual([...NOMES_TIPOS_FIXOS])
      expect(screen.queryByRole('button', { name: rotuloAcoesTipo('Logística') })).not.toBeInTheDocument()

      await user.click(opcaoOrigem('Personalizado'))
      expect(nomesListados(tabela)).toEqual(['Logística', 'Marketing'])
      expect(opcaoOrigem('Personalizado')).toHaveAttribute('aria-selected', 'true')

      await user.click(opcaoOrigem('Todos'))
      expect(nomesListados(tabela)).toHaveLength(9)
    })

    it('a busca por nome ignora acentos e maiúsculas, não muda as contagens das origens e, limpa, volta a mostrar todos', async () => {
      const user = usuarioRapido()
      simularLista()
      renderizar()
      const tabela = await aguardarTabela()
      const busca = screen.getByRole('searchbox', { name: /Buscar/ })

      await user.type(busca, 'tecnologia da informacao')
      expect(nomesListados(tabela)).toEqual(['Tecnologia da Informação'])

      await user.clear(busca)
      await user.type(busca, 'FISC')
      expect(nomesListados(tabela)).toEqual(['Fiscal'])
      expect(within(opcaoOrigem('Todos')).getByText('9')).toBeInTheDocument()
      expect(within(opcaoOrigem('Fixo')).getByText('7')).toBeInTheDocument()
      expect(within(opcaoOrigem('Personalizado')).getByText('2')).toBeInTheDocument()

      await user.clear(busca)
      await user.type(busca, 'logistica')
      expect(nomesListados(tabela)).toEqual(['Logística'])

      await user.clear(busca)
      expect(nomesListados(tabela)).toHaveLength(9)
    })

    it('busca sem correspondência mostra "Nenhum tipo encontrado para os filtros." (e não "Nenhum tipo cadastrado."), sem linhas nem menus', async () => {
      const user = usuarioRapido()
      simularLista()
      renderizar()
      const tabela = await aguardarTabela()

      await user.type(screen.getByRole('searchbox', { name: /Buscar/ }), 'xyz-inexistente')

      expect(within(tabela).getByText('Nenhum tipo encontrado para os filtros.')).toBeInTheDocument()
      expect(within(tabela).queryByText('Nenhum tipo cadastrado.')).not.toBeInTheDocument()
      expect(screen.queryByRole('cell', { name: 'Comercial' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /^Ações do tipo / })).not.toBeInTheDocument()
    })

    it('origem sem itens após filtrar também mostra "Nenhum tipo encontrado para os filtros."', async () => {
      const user = usuarioRapido()
      simularLista(tiposApi().slice(0, 7)) // só fixos
      renderizar()
      const tabela = await aguardarTabela()

      await user.click(opcaoOrigem('Personalizado'))

      expect(within(tabela).getByText('Nenhum tipo encontrado para os filtros.')).toBeInTheDocument()
    })

    it('busca e origem combinam; "Limpar filtros" aparece com qualquer filtro ativo e restaura busca vazia, Todos e as 9 linhas', async () => {
      const user = usuarioRapido()
      simularLista()
      renderizar()
      const tabela = await aguardarTabela()
      const busca = screen.getByRole('searchbox', { name: /Buscar/ })

      await user.type(busca, 'fiscal')
      expect(linhasDeDados(tabela)).toHaveLength(1)
      await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))
      expect(linhasDeDados(tabela)).toHaveLength(9)
      expect(busca).toHaveValue('')
      expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument()

      await user.click(opcaoOrigem('Personalizado'))
      expect(linhasDeDados(tabela)).toHaveLength(2)
      await user.type(busca, 'mark')
      expect(nomesListados(tabela)).toEqual(['Marketing'])

      await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))

      expect(linhasDeDados(tabela)).toHaveLength(9)
      expect(busca).toHaveValue('')
      expect(opcaoOrigem('Todos')).toHaveAttribute('aria-selected', 'true')
      expect(screen.queryByRole('button', { name: 'Limpar filtros' })).not.toBeInTheDocument()
    })
  })

  describe('ações por perfil (podeAcao editar-tipo e excluir-tipo)', () => {
    it.each<Perfil>(['admin', 'validador'])('%s vê um menu por linha: personalizados com "Editar grupos" e "Excluir"; fixos só com "Editar grupos"', async (perfil) => {
      const user = usuarioRapido()
      simularLista()
      renderizar(perfil)
      await aguardarTabela()

      expect(screen.getAllByRole('button', { name: /^Ações do tipo / })).toHaveLength(9)
      expect(await itensDoMenuAcoes(user, rotuloAcoesTipo('Logística'))).toEqual(['Editar grupos', 'Excluir'])
      expect(await itensDoMenuAcoes(user, rotuloAcoesTipo('Comercial'))).toEqual(['Editar grupos'])
    })

    it('perfil sem as ações de tipo (Preenchedor, se chegar à tela) não vê menus: a célula Ações mostra "Sem ações" para leitores de tela', async () => {
      simularLista()
      renderizar('preenchedor')
      await aguardarTabela()

      expect(screen.queryByRole('button', { name: /^Ações do tipo / })).not.toBeInTheDocument()
      const celula = within(screen.getByRole('cell', { name: 'Logística' }).closest('tr')!).getAllByRole('cell')[4]
      expect(within(celula).getByText('—')).toHaveAttribute('aria-hidden', 'true')
      expect(within(celula).getByText('Sem ações')).toHaveClass('visualmente-oculto')
    })
  })
})
