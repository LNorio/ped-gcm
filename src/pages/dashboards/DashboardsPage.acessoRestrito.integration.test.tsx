import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken, obterToken } from '../../services/sessao'
import { FILIAIS_API, acessoApi, corpoDaChamada, respostaErro, respostaJson, simularApi, type ChamadaRegistrada } from '../../test/apiFalsa'
import { respostaDadosExternosApi } from '../../test/dadosExternosFalsos'
import {
  DASHBOARD_COMERCIAL_API,
  dadosExternosParaDashboardApi,
  dashboardsApi,
  detalheDashboardApi,
  indicadoresParaDashboardApi,
  respostaGravacaoApi,
  rotaListarDashboards,
  rotaVinculos,
  type DashboardApiFalso,
} from '../../test/dashboardsFalsos'
import { respostaIndicadoresApi } from '../../test/indicadoresFalsos'
import { escolherAcao, rotuloAcoesDashboard } from '../../test/menuAcoes'
import { renderizarApp } from '../../test/renderizarApp'
import { type Usuario, usuarioRapido } from '../../test/usuario'

const ROTA = '/api/ped/dashboards'
const ETIQUETA = 'Restrito ao administrador'
const AVISO_RESTRITO = 'A prévia, as imagens e os PDFs deste dashboard ficam visíveis só para administradores.'
const TEXTO_SO_ADMIN = 'Só o administrador tira um dashboard do vínculo Filiais.'
const ROTULO_TIPO = 'Tipo de vínculo do dashboard'

/**
 * F7.17 — Dashboards por filiais restritos ao administrador (integração: página + tabela + formulário + serviço,
 * só a rede simulada). Contrato: D-5 do back-end, Swagger de produção 2026-11-30d.
 *
 * - Lista: `"acesso restrito": true` mostra a etiqueta "Restrito ao administrador" na linha (para todos os perfis).
 * - Edição de dashboard por filiais pelo Validador: as outras opções de vínculo ficam desabilitadas, com
 *   "Só o administrador tira um dashboard do vínculo Filiais."; o Admin troca o vínculo normalmente.
 * - `PUT` com `403` "acesso restrito ao administrador": o diálogo mostra "Acesso restrito ao administrador",
 *   continua aberto, e a sessão não é encerrada.
 */
describe('F7.17 — Dashboards por filiais restritos ao administrador (integração: /dashboards)', () => {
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

  interface Opcoes {
    perfil?: 'admin' | 'validador'
    aoEditar?: () => Response
  }

  /** Lista com PED Comercial (filiais) restrito e os demais não restritos. */
  function listaComRestricao(): DashboardApiFalso[] {
    return dashboardsApi().map((d) => ({ ...d, 'acesso restrito': d['tipo de vinculo'] === 'filiais' && d.id === 1 }))
  }

  function simularSessao({ perfil = 'admin', aoEditar }: Opcoes = {}) {
    const acesso = acessoApi({ perfil, 'todas as filiais': true, filiais: FILIAIS_API })
    const lista = listaComRestricao()
    return simularApi(fetchFalso, {
      'GET /api/ped/acesso': () => respostaJson(acesso),
      [`GET ${ROTA}`]: rotaListarDashboards(() => lista),
      [`GET ${ROTA}/1`]: () => respostaJson({ ...detalheDashboardApi(DASHBOARD_COMERCIAL_API), 'acesso restrito': true }),
      [`GET ${ROTA}/1/tarefas`]: () => respostaJson([]),
      'GET /api/ped/indicadores-cadastro': () => respostaJson(respostaIndicadoresApi(indicadoresParaDashboardApi())),
      'GET /api/ped/dados-externos-cadastro': () => respostaJson(respostaDadosExternosApi(dadosExternosParaDashboardApi())),
      'GET /api/ped/vinculos': rotaVinculos(),
      [`PUT ${ROTA}/1`]: () =>
        aoEditar ? aoEditar() : respostaJson(respostaGravacaoApi({ ...DASHBOARD_COMERCIAL_API, 'acesso restrito': true }, null)),
    })
  }

  const puts = (chamadas: ChamadaRegistrada[]) => chamadas.filter((c) => c.metodo === 'PUT')
  const desabilitada = (elemento: HTMLElement) => elemento.hasAttribute('disabled') || elemento.getAttribute('aria-disabled') === 'true'

  /** Abre a edição do PED Comercial; antes, confere a etiqueta "Restrito ao administrador" só na linha dele. */
  async function abrirEdicaoComercial(user: Usuario) {
    renderizarApp('/dashboards')
    const tabela = await screen.findByRole('table', { name: 'Dashboards' })
    const comercial = within(tabela).getByText('PED Comercial').closest('tr')!
    expect(within(comercial).getByText(ETIQUETA)).toBeInTheDocument()
    expect(within(tabela).getAllByText(ETIQUETA)).toHaveLength(1)
    await escolherAcao(user, rotuloAcoesDashboard('PED Comercial'), 'Editar')
    const dialogo = screen.getByRole('dialog', { name: 'Editar dashboard' })
    await waitFor(() => expect(within(dialogo).getByRole('textbox', { name: 'Nome do dashboard' })).toHaveValue('PED Comercial'))
    await waitFor(() => expect(within(dialogo).queryByText('Carregando dados do formulário…')).not.toBeInTheDocument())
    return dialogo
  }

  async function abrirTipos(user: Usuario, dialogo: HTMLElement) {
    const botao = within(dialogo).getByRole('button', { name: new RegExp(`^${ROTULO_TIPO}`) })
    if (botao.getAttribute('aria-expanded') !== 'true') await user.click(botao)
    return within(dialogo).getByRole('listbox', { name: ROTULO_TIPO })
  }

  const opcaoTipo = (lista: HTMLElement, rotulo: string) => within(lista).getByRole('option', { name: (n) => n.startsWith(rotulo) })

  it('o Admin vê a etiqueta só na linha do restrito e tira o dashboard do vínculo Filiais (opções habilitadas, sem o texto de bloqueio)', async () => {
    const user = usuarioRapido()
    simularSessao({ perfil: 'admin' })
    const dialogo = await abrirEdicaoComercial(user)

    expect(within(dialogo).queryByText(TEXTO_SO_ADMIN)).not.toBeInTheDocument()
    const lista = await abrirTipos(user, dialogo)
    expect(desabilitada(opcaoTipo(lista, 'Cargos de colaboradores'))).toBe(false)
    await user.click(opcaoTipo(lista, 'Cargos de colaboradores'))

    expect(within(dialogo).getByRole('button', { name: new RegExp(`^${ROTULO_TIPO}`) })).toHaveTextContent('Cargos de colaboradores')
    expect(within(dialogo).queryByText(AVISO_RESTRITO)).not.toBeInTheDocument()
  })

  it('o Validador vê a etiqueta "Restrito ao administrador" só na linha do restrito; edita o dashboard por filiais sem trocar o vínculo (aviso e texto de bloqueio)', async () => {
    const user = usuarioRapido()
    simularSessao({ perfil: 'validador' })
    const dialogo = await abrirEdicaoComercial(user)

    expect(within(dialogo).getByText(AVISO_RESTRITO)).toBeInTheDocument()
    expect(within(dialogo).getByText(TEXTO_SO_ADMIN)).toBeInTheDocument()

    const lista = await abrirTipos(user, dialogo)
    expect(desabilitada(opcaoTipo(lista, 'Cargos de colaboradores'))).toBe(true)
    expect(desabilitada(opcaoTipo(lista, 'Colaboradores específicos'))).toBe(true)
    await user.click(opcaoTipo(lista, 'Cargos de colaboradores'))
    expect(within(dialogo).getByRole('button', { name: new RegExp(`^${ROTULO_TIPO}`) })).toHaveTextContent('Filiais')
  })

  it('Validador: PUT com 403 "acesso restrito ao administrador" mostra "Acesso restrito ao administrador" no diálogo, que continua aberto, e a sessão segue; o novo envio mantém o vínculo Filiais', async () => {
    const user = usuarioRapido()
    let tentativas = 0
    const chamadas = simularSessao({
      perfil: 'validador',
      aoEditar: () => {
        tentativas += 1
        return tentativas === 1
          ? respostaErro(403, 'acesso restrito ao administrador')
          : respostaJson(respostaGravacaoApi({ ...DASHBOARD_COMERCIAL_API, 'acesso restrito': true }, null))
      },
    })
    const dialogo = await abrirEdicaoComercial(user)
    // A tentativa de trocar o vínculo é ignorada (opção desabilitada).
    await user.click(opcaoTipo(await abrirTipos(user, dialogo), 'Cargos de colaboradores'))

    await user.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }))

    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('Acesso restrito ao administrador')
    expect(screen.getByRole('dialog', { name: 'Editar dashboard' })).toBeInTheDocument()
    expect(screen.queryByText('Sua sessão expirou. Entre novamente.')).not.toBeInTheDocument()
    expect(obterToken()).toBe('token-salvo')

    await user.click(within(dialogo).getByRole('button', { name: 'Salvar alterações' }))

    await waitFor(() => expect(puts(chamadas)).toHaveLength(2))
    expect(corpoDaChamada(puts(chamadas)[1])).toMatchObject({ 'tipo de vinculo': 'filiais' })
    expect(corpoDaChamada(puts(chamadas)[1])).not.toHaveProperty('acesso restrito')
  })
})
