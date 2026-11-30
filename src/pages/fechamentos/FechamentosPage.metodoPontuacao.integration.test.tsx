import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { limparToken } from '../../services/sessao'
import { FILIAIS_API, acessoApi, respostaErro, respostaJson, simularApi, type ChamadaRegistrada } from '../../test/apiFalsa'
import { criarApiFechamentosFalsa } from '../../test/fechamentosFalsos'
import { escolherAcao } from '../../test/menuAcoes'
import { adicionarRotasPdf, simularUrlsDeObjeto } from '../../test/pdfFalsos'
import {
  ITEM_PRE_VISUALIZAR,
  MENSAGEM_ENCERRAR_METODO_INDISPONIVEL_API,
  MOTIVO_METODO_INDISPONIVEL_API,
  previaComercialMetodoIndisponivelApi,
  rotuloAcoesFechamento,
} from '../../test/previaFalsos'
import { renderizarApp } from '../../test/renderizarApp'
import { usuarioRapido } from '../../test/usuario'

const TITULO_PREVIA = 'Pré-visualização — PED Comercial · 4º tri/2026'
const TITULO_CONFIRMACAO = 'Encerrar PED Comercial — 4º tri/2026'

/**
 * F7.16 — Método de pontuação indisponível na aba Fechamentos (integração: página + menu da linha +
 * `DialogoPreviaFechamento` + `DialogoEncerrarFechamento` + serviço, só a rede simulada). Contrato: A-08 do
 * back-end, Swagger de produção de 26/11/2026.
 *
 * - Prévia `200` com `pontuacao = { calculada: false, motivo: "Metodo de pontuacao indisponivel", valor: null,
 *   faixas: null }`: a lista "Imagem" mostra "Não calculada: Metodo de pontuacao indisponivel".
 * - Encerramento `400` "o metodo de pontuacao deste dashboard esta indisponivel; corrija o metodo antes de
 *   encerrar o periodo": a mensagem aparece na confirmação, que continua aberta, e nada é dado como encerrado.
 */
describe('F7.16 — Fechamentos: método de pontuação indisponível na prévia e no encerramento (integração)', () => {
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

  function simularSessao() {
    const acesso = acessoApi({ perfil: 'admin', 'todas as filiais': true, filiais: FILIAIS_API })
    const api = adicionarRotasPdf(criarApiFechamentosFalsa())
    Object.assign(api.rotas, {
      'GET /api/ped/fechamentos/1/previa': () => respostaJson(previaComercialMetodoIndisponivelApi()),
      'POST /api/ped/fechamentos/1/encerrar': () => respostaErro(400, MENSAGEM_ENCERRAR_METODO_INDISPONIVEL_API),
    })
    return simularApi(fetchFalso, { 'GET /api/ped/acesso': () => respostaJson(acesso), ...api.rotas })
  }

  const postsEncerrar = (chamadas: ChamadaRegistrada[]) =>
    chamadas.filter((c) => c.metodo === 'POST' && c.caminho === '/api/ped/fechamentos/1/encerrar')

  it('a prévia mostra "Não calculada: {motivo}" e o encerramento barrado mostra a mensagem do back-end na confirmação', async () => {
    const user = usuarioRapido()
    const chamadas = simularSessao()
    renderizarApp('/fechamentos')
    await screen.findByRole('button', { name: rotuloAcoesFechamento('PED Comercial') })

    await escolherAcao(user, rotuloAcoesFechamento('PED Comercial'), ITEM_PRE_VISUALIZAR)
    const previa = await screen.findByRole('dialog', { name: TITULO_PREVIA })
    await within(previa).findByRole('combobox', { name: 'Filial' })

    await user.click(within(previa).getByRole('combobox', { name: 'Imagem' }))
    const [opcao] = within(within(previa).getByRole('listbox')).getAllByRole('option')
    expect(opcao).toHaveTextContent(`Não calculada: ${MOTIVO_METODO_INDISPONIVEL_API}`)
    expect(opcao).not.toHaveTextContent('Sem pontuação')
    await user.keyboard('{Escape}')

    await user.click(within(previa).getByRole('button', { name: 'Encerrar e gerar 2 imagens' }))
    const confirmacao = await screen.findByRole('dialog', { name: TITULO_CONFIRMACAO })
    await user.click(within(confirmacao).getByRole('button', { name: 'Encerrar e gerar 2 imagens' }))

    expect(await within(confirmacao).findByRole('alert')).toHaveTextContent(MENSAGEM_ENCERRAR_METODO_INDISPONIVEL_API)
    expect(screen.getByRole('dialog', { name: TITULO_CONFIRMACAO })).toBeInTheDocument()
    expect(postsEncerrar(chamadas)).toHaveLength(1)
    expect(screen.queryByText(/^Período 4º tri\/2026 encerrado/)).not.toBeInTheDocument()
  })
})
