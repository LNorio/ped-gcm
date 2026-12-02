import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken, obterToken } from '../../services/sessao'
import { FILIAIS_API, acessoApi, respostaErro, respostaJson, simularApi, type ChamadaRegistrada, type RotaFalsa } from '../../test/apiFalsa'
import {
  TITULO_CONSULTA_IMAGENS,
  criarApiConsultaImagensFalsa,
  rotuloVisualizarImagem,
  tituloDialogoImagem,
} from '../../test/consultaImagensFalsos'
import { fechamentosApi } from '../../test/fechamentosFalsos'
import { escolherAcao } from '../../test/menuAcoes'
import { adicionarRotasPdf, simularUrlsDeObjeto } from '../../test/pdfFalsos'
import { ITEM_PRE_VISUALIZAR, rotuloAcoesFechamento } from '../../test/previaFalsos'
import { renderizarApp } from '../../test/renderizarApp'
import { type Usuario, usuarioRapido } from '../../test/usuario'

const ETIQUETA = 'Restrito ao administrador'
const MENSAGEM_API = 'acesso restrito ao administrador'
const MENSAGEM_TELA = 'Acesso restrito ao administrador'
const MENSAGEM_SESSAO_EXPIRADA = 'Sua sessão expirou. Entre novamente.'
const TITULO_PREVIA = 'Pré-visualização — PED Comercial · 4º tri/2026'
const TITULO_CONFIRMACAO = 'Encerrar PED Comercial — 4º tri/2026'

/**
 * F7.17 — Fechamentos e imagens de dashboards por filiais restritos ao administrador (integração: /fechamentos
 * com a API simulada). Contrato: D-5 do back-end, Swagger de produção 2026-11-30d.
 *
 * - Lista de fechamentos: `"acesso restrito": true` mostra a etiqueta "Restrito ao administrador" (só o admin
 *   recebe essas linhas; para o validador o back-end as omite, e o front confia no filtro).
 * - `403` `"acesso restrito ao administrador"` (link direto, dado desatualizado ou corrida) na prévia, no
 *   encerramento e na imagem congelada (detalhe e PDF): a tela mostra "Acesso restrito ao administrador",
 *   sem quebrar e sem encerrar a sessão (o token continua, não há "Sua sessão expirou").
 */
describe('F7.17 — Fechamentos: acesso restrito ao administrador (integração)', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    sessionStorage.setItem('ped.token', 'token-salvo')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
    simularUrlsDeObjeto()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  function simularSessao(perfil: 'admin' | 'validador', rotasExtras: Record<string, RotaFalsa> = {}, restritoNaLista = false) {
    const acesso = acessoApi({ perfil, 'todas as filiais': true, filiais: FILIAIS_API })
    const fechamentos = fechamentosApi().map((f) => ({ ...f, 'acesso restrito': restritoNaLista && f.id === 1 }))
    const api = adicionarRotasPdf(criarApiConsultaImagensFalsa({ fechamentos }))
    Object.assign(api.rotas, rotasExtras)
    return simularApi(fetchFalso, { 'GET /api/ped/acesso': () => respostaJson(acesso), ...api.rotas })
  }

  function sessaoMantida() {
    expect(obterToken()).toBe('token-salvo')
    expect(screen.queryByText(MENSAGEM_SESSAO_EXPIRADA)).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Programa de Excelência em Distribuição' })).not.toBeInTheDocument()
  }

  async function abrirPagina() {
    renderizarApp('/fechamentos')
    await screen.findByRole('button', { name: rotuloAcoesFechamento('PED Comercial') })
  }

  it('o admin vê a etiqueta "Restrito ao administrador" só no fechamento restrito', async () => {
    simularSessao('admin', {}, true)
    await abrirPagina()

    const tabela = screen.getByRole('table', { name: 'Fechamentos por dashboard' })
    const comercial = within(tabela).getByText('PED Comercial').closest('tr')!
    expect(within(comercial).getByText(ETIQUETA)).toBeInTheDocument()
    expect(within(tabela).getAllByText(ETIQUETA)).toHaveLength(1)
  })

  it('prévia com 403: o diálogo mostra "Acesso restrito ao administrador" e a sessão continua', async () => {
    const user = usuarioRapido()
    simularSessao('validador', { 'GET /api/ped/fechamentos/1/previa': () => respostaErro(403, MENSAGEM_API) })
    await abrirPagina()

    await escolherAcao(user, rotuloAcoesFechamento('PED Comercial'), ITEM_PRE_VISUALIZAR)
    const previa = await screen.findByRole('dialog', { name: TITULO_PREVIA })

    await waitFor(() => expect(within(previa).getAllByText(MENSAGEM_TELA).length).toBeGreaterThan(0))
    expect(within(previa).queryByText(MENSAGEM_API)).not.toBeInTheDocument()
    sessaoMantida()
    expect(screen.getByRole('table', { name: 'Fechamentos por dashboard' })).toBeInTheDocument()
  })

  it('encerramento com 403: a confirmação mostra "Acesso restrito ao administrador", continua aberta e nada é encerrado', async () => {
    const user = usuarioRapido()
    const chamadas = simularSessao('validador', { 'POST /api/ped/fechamentos/1/encerrar': () => respostaErro(403, MENSAGEM_API) })
    await abrirPagina()

    await escolherAcao(user, rotuloAcoesFechamento('PED Comercial'), ITEM_PRE_VISUALIZAR)
    const previa = await screen.findByRole('dialog', { name: TITULO_PREVIA })
    await within(previa).findByRole('combobox', { name: 'Filial' })
    await user.click(within(previa).getByRole('button', { name: 'Encerrar e gerar 2 imagens' }))
    const confirmacao = await screen.findByRole('dialog', { name: TITULO_CONFIRMACAO })
    await user.click(within(confirmacao).getByRole('button', { name: 'Encerrar e gerar 2 imagens' }))

    expect(await within(confirmacao).findByRole('alert')).toHaveTextContent(MENSAGEM_TELA)
    expect(screen.getByRole('dialog', { name: TITULO_CONFIRMACAO })).toBeInTheDocument()
    expect(chamadas.filter((c: ChamadaRegistrada) => c.metodo === 'POST')).toHaveLength(1)
    expect(screen.queryByText(/^Período 4º tri\/2026 encerrado/)).not.toBeInTheDocument()
    sessaoMantida()
  })

  describe('imagem congelada (consulta retroativa)', () => {
    const regiao = () => screen.getByRole('region', { name: TITULO_CONSULTA_IMAGENS })

    async function abrirImagem(user: Usuario, codigo: string) {
      renderizarApp('/fechamentos')
      await screen.findByRole('region', { name: TITULO_CONSULTA_IMAGENS })
      const botao = await within(regiao()).findByRole('button', { name: rotuloVisualizarImagem(codigo) })
      await user.click(botao)
      return screen.findByRole('dialog', { name: tituloDialogoImagem(codigo) })
    }

    it('detalhe e PDF com 403: o diálogo mostra "Acesso restrito ao administrador" e a sessão continua', async () => {
      const user = usuarioRapido()
      simularSessao('validador', {
        'GET /api/ped/imagens/1': () => respostaErro(403, MENSAGEM_API),
        'GET /api/ped/imagens/1/pdf': () => respostaErro(403, MENSAGEM_API),
      })

      const dialogo = await abrirImagem(user, 'IMG-000001')

      await waitFor(() => expect(within(dialogo).getAllByText(MENSAGEM_TELA).length).toBeGreaterThan(0))
      expect(within(dialogo).queryByText(MENSAGEM_API)).not.toBeInTheDocument()
      sessaoMantida()
      expect(regiao()).toBeInTheDocument()
    })

    it('só o PDF com 403: o diálogo mostra "Acesso restrito ao administrador"', async () => {
      const user = usuarioRapido()
      simularSessao('validador', { 'GET /api/ped/imagens/1/pdf': () => respostaErro(403, MENSAGEM_API) })

      const dialogo = await abrirImagem(user, 'IMG-000001')

      await waitFor(() => expect(within(dialogo).getAllByText(MENSAGEM_TELA).length).toBeGreaterThan(0))
      expect(within(dialogo).queryByText(MENSAGEM_API)).not.toBeInTheDocument()
      sessaoMantida()
    })
  })
})
