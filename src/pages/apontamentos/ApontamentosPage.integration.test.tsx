import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken, obterToken } from '../../services/sessao'
import { FILIAIS_API, acessoApi, cabecalhoDaChamada, respostaErro, respostaJson, simularApi } from '../../test/apiFalsa'
import {
  APONTAMENTO_RELATORIO_API,
  APONTAMENTO_ROTEIRO_API,
  NOMES_APONTAMENTOS,
  RESPOSTA_REAL_APONTAMENTOS_API,
  TIPOS_DO_USUARIO_API,
  apontamentosApi,
  respostaApontamentosApi,
  type ApontamentoApiFalso,
} from '../../test/apontamentosFalsos'
import { renderizarApp } from '../../test/renderizarApp'

const MENSAGEM_SESSAO_EXPIRADA = 'Sua sessão expirou. Entre novamente.'

/* Etiquetas, "Ver detalhes", erro de carga e "Tentar novamente" são testados na ApontamentosPage (ApontamentosPage.test.tsx). */
describe('F4.2 — Listagem de apontamentos (integração: /apontamentos com Admin, Validador e Preenchedor)', () => {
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

  function simularSessao(perfil: 'admin' | 'validador' | 'preenchedor', lista: ApontamentoApiFalso[] = apontamentosApi()) {
    const acesso =
      perfil === 'preenchedor'
        ? acessoApi({ perfil, tipos: [TIPOS_DO_USUARIO_API[0]], 'todas as filiais': false, filiais: [FILIAIS_API[1]] })
        : acessoApi({ perfil, tipos: TIPOS_DO_USUARIO_API, 'todas as filiais': true, filiais: FILIAIS_API })
    return simularApi(fetchFalso, {
      'GET /api/ped/acesso': () => respostaJson(acesso),
      'GET /api/ped/apontamentos': () => respostaJson(respostaApontamentosApi(lista)),
    })
  }

  function linhasDeDados(tabela: HTMLElement) {
    return within(tabela)
      .getAllByRole('row')
      .slice(1)
      .filter((linha) => !linha.classList.contains('tabela__detalhes'))
  }

  it('Admin: token salvo → acesso → GET /api/ped/apontamentos com o Bearer → tabela com os 5 apontamentos dentro do layout', async () => {
    const chamadas = simularSessao('admin')

    renderizarApp('/apontamentos')

    const tabela = await screen.findByRole('table', { name: 'Apontamentos' })
    expect(screen.getByRole('heading', { level: 1, name: 'Apontamentos' })).toBeInTheDocument()
    expect(linhasDeDados(tabela)).toHaveLength(5)
    for (const nome of NOMES_APONTAMENTOS) expect(screen.getByText(nome)).toBeInTheDocument()

    const abas = screen.getByRole('navigation', { name: 'Abas' })
    expect(within(abas).getByRole('link', { name: 'Apontamentos' })).toHaveAttribute('aria-current', 'page')

    const gets = chamadas.filter((c) => c.metodo === 'GET' && c.caminho === '/api/ped/apontamentos')
    expect(gets).toHaveLength(1)
    expect(cabecalhoDaChamada(gets[0], 'Authorization')).toBe('Bearer token-salvo')
    expect(gets[0].url.searchParams.has('busca')).toBe(false)
    expect(gets[0].url.searchParams.has('tipo')).toBe(false)
  })

  it('resposta real da API (09/11/2026) com indicadores como nomes: a coluna "Indicadores" mostra os nomes separados por ", "', async () => {
    simularApi(fetchFalso, {
      'GET /api/ped/acesso': () =>
        respostaJson(acessoApi({ perfil: 'admin', tipos: TIPOS_DO_USUARIO_API, 'todas as filiais': true, filiais: FILIAIS_API })),
      'GET /api/ped/apontamentos': () => respostaJson(RESPOSTA_REAL_APONTAMENTOS_API),
    })

    renderizarApp('/apontamentos')

    const tabela = await screen.findByRole('table', { name: 'Apontamentos' })
    expect(linhasDeDados(tabela)).toHaveLength(3)
    expect(screen.queryByText('Resposta inválida do servidor.')).not.toBeInTheDocument()

    function celulaIndicadores(nome: string) {
      const linha = linhasDeDados(tabela).find((l) => within(l).getAllByRole('cell')[0].querySelector('.tabela-apontamentos__titulo')?.textContent === nome)
      if (!linha) throw new Error(`Linha do apontamento "${nome}" não encontrada`)
      return within(linha).getAllByRole('cell')[4]
    }

    expect(celulaIndicadores('teste')).toHaveTextContent(/^teste 2, teste indicador, testes$/)
    expect(celulaIndicadores('teste 2')).toHaveTextContent(/^teste 2, testes$/)
    expect(celulaIndicadores('novo teste')).toHaveTextContent(/^testes$/)
  })

  it('Validador vê a mesma listagem do Admin', async () => {
    simularSessao('validador')

    renderizarApp('/apontamentos')

    const tabela = await screen.findByRole('table', { name: 'Apontamentos' })
    expect(screen.getByText('Validador')).toBeInTheDocument()
    expect(linhasDeDados(tabela)).toHaveLength(5)
  })

  it('Preenchedor (tipo Comercial) vê a lista que a API devolve para ele, sem filtrar no front', async () => {
    simularSessao('preenchedor', [APONTAMENTO_ROTEIRO_API, APONTAMENTO_RELATORIO_API])

    renderizarApp('/apontamentos')

    const tabela = await screen.findByRole('table', { name: 'Apontamentos' })
    expect(screen.getByText('Preenchedor')).toBeInTheDocument()
    expect(linhasDeDados(tabela)).toHaveLength(2)
    expect(screen.getByText('Roteiro de visitas elaborado')).toBeInTheDocument()
    expect(screen.getByText('Relatório mensal entregue')).toBeInTheDocument()
    expect(screen.queryByText('Chamados resolvidos no prazo')).not.toBeInTheDocument()
  })

  it('401 ao listar (token recusado) encerra a sessão e volta ao login com "Sua sessão expirou. Entre novamente."', async () => {
    simularApi(fetchFalso, {
      'GET /api/ped/acesso': () =>
        respostaJson(acessoApi({ perfil: 'admin', tipos: TIPOS_DO_USUARIO_API, 'todas as filiais': true, filiais: FILIAIS_API })),
      'GET /api/ped/apontamentos': () => respostaErro(401),
    })

    renderizarApp('/apontamentos')

    expect(await screen.findByRole('heading', { name: 'Programa de Excelência em Distribuição' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_SESSAO_EXPIRADA)
    expect(obterToken()).toBeNull()
  })
})
