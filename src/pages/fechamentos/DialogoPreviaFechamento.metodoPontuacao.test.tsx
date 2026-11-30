import { render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { definirToken, limparToken } from '../../services/sessao'
import { respostaJson, simularApi, type RotaFalsa } from '../../test/apiFalsa'
import {
  FECHAMENTO_COMERCIAL_API,
  FECHAMENTO_GERENTES_API,
  previaComercialApi,
  type PontuacaoDaImagemApiFalsa,
  type PreviaFechamentoApiFalsa,
} from '../../test/fechamentosFalsos'
import { TIPO_PDF, conteudoPdfPrevia, nomePdfPrevia, respostaArquivo, simularUrlsDeObjeto } from '../../test/pdfFalsos'
import {
  MOTIVO_METODO_INDISPONIVEL_API,
  carregarFechamentoDominio,
  previaComercialMetodoIndisponivelApi,
  previaGerentesMetodoIndisponivelApi,
} from '../../test/previaFalsos'
import { usuarioRapido, type Usuario } from '../../test/usuario'
import { DialogoPreviaFechamento } from './DialogoPreviaFechamento'

const COMERCIAL = carregarFechamentoDominio(FECHAMENTO_COMERCIAL_API)
const GERENTES = carregarFechamentoDominio(FECHAMENTO_GERENTES_API)
const TITULO_COMERCIAL = 'Pré-visualização — PED Comercial · 4º tri/2026'
const TITULO_GERENTES = 'Pré-visualização — PED Gerentes · 11/2026'
const NAO_CALCULADA = `Não calculada: ${MOTIVO_METODO_INDISPONIVEL_API}`

/**
 * F7.16 — Método de pontuação do dashboard, na pré-visualização do fechamento (altera a F10.4).
 *
 * Com o método do dashboard indisponível, o back-end devolve em cada imagem `pontuacao = { calculada: false,
 * motivo: "Metodo de pontuacao indisponivel", valor: null, faixas: null }`. Na lista pesquisável "Imagem", a
 * pontuação da descrição de uma imagem não calculada **com motivo** passa a ser "Não calculada: {motivo}"
 * (texto do motivo como vem do back-end), no lugar de "Sem pontuação". Vale para qualquer motivo (ex.: o de
 * unidade sem tabela de faixas). Sem motivo (`null` ou ausente), continua "Sem pontuação".
 */
describe('F7.16 — DialogoPreviaFechamento: pontuação não calculada com o motivo', () => {
  let fetchFalso: ReturnType<typeof vi.spyOn<typeof globalThis, 'fetch'>>

  beforeEach(() => {
    sessionStorage.clear()
    limparToken()
    definirToken('token-123')
    vi.stubEnv('VITE_API_URL', undefined)
    fetchFalso = vi.spyOn(globalThis, 'fetch')
    simularUrlsDeObjeto()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    limparToken()
  })

  function renderizar(id: number, previa: PreviaFechamentoApiFalsa) {
    const rotas: Record<string, RotaFalsa> = {
      [`GET /api/ped/fechamentos/${id}/previa`]: () => respostaJson(previa),
      [`GET /api/ped/fechamentos/${id}/previa/pdf`]: (_init, url) => {
        const chave = url.searchParams.get('chave') ?? ''
        return respostaArquivo(conteudoPdfPrevia(id, chave), TIPO_PDF, nomePdfPrevia(id, chave))
      },
    }
    simularApi(fetchFalso, rotas)
    render(<DialogoPreviaFechamento fechamento={id === 2 ? GERENTES : COMERCIAL} onFechar={vi.fn()} onEncerrar={vi.fn()} />)
  }

  async function esperarPrevia(titulo: string) {
    const dialogo = await screen.findByRole('dialog', { name: titulo })
    await within(dialogo).findByRole('combobox', { name: 'Filial' })
    return dialogo
  }

  async function opcoesDaImagem(user: Usuario, dialogo: HTMLElement) {
    await user.click(within(dialogo).getByRole('combobox', { name: 'Imagem' }))
    return within(within(dialogo).getByRole('listbox')).getAllByRole('option')
  }

  it('imagem de filial com o método indisponível: "{PED} · Não calculada: Metodo de pontuacao indisponivel", sem "Sem pontuação"', async () => {
    const user = usuarioRapido()
    renderizar(1, previaComercialMetodoIndisponivelApi())
    const dialogo = await esperarPrevia(TITULO_COMERCIAL)

    const [opcao] = await opcoesDaImagem(user, dialogo)

    expect(opcao).toHaveTextContent(`99,99% · ${NAO_CALCULADA}`)
    expect(opcao).not.toHaveTextContent('Sem pontuação')
  })

  it('ao trocar de filial, a imagem da outra filial também mostra "Não calculada: {motivo}"', async () => {
    const user = usuarioRapido()
    renderizar(1, previaComercialMetodoIndisponivelApi())
    const dialogo = await esperarPrevia(TITULO_COMERCIAL)

    await user.selectOptions(within(dialogo).getByRole('combobox', { name: 'Filial' }), '102')
    const [opcao] = await opcoesDaImagem(user, dialogo)

    expect(opcao).toHaveTextContent(`0,00% · ${NAO_CALCULADA}`)
  })

  it('imagem de colaborador com o método indisponível: "{cargo} · {PED} · Não calculada: {motivo}"', async () => {
    const user = usuarioRapido()
    renderizar(2, previaGerentesMetodoIndisponivelApi())
    const dialogo = await esperarPrevia(TITULO_GERENTES)

    const opcoes = await opcoesDaImagem(user, dialogo)
    const ana = opcoes.find((opcao) => (opcao.textContent ?? '').includes('Ana Souza'))

    expect(ana).toHaveTextContent(`Gerente de Loja · 20,00% · ${NAO_CALCULADA}`)
    expect(ana).not.toHaveTextContent('Sem pontuação')
  })

  it('outro motivo vindo do back-end também aparece como "Não calculada: {motivo}"', async () => {
    const user = usuarioRapido()
    const previa = previaComercialApi()
    const pontuacao = { calculada: false, motivo: 'Sem tabela de faixas para o dashboard nesta filial.' } as PontuacaoDaImagemApiFalsa
    renderizar(1, { ...previa, imagens: previa.imagens.map((imagem) => ({ ...imagem, pontuacao })) })
    const dialogo = await esperarPrevia(TITULO_COMERCIAL)

    const [opcao] = await opcoesDaImagem(user, dialogo)

    expect(opcao).toHaveTextContent('99,99% · Não calculada: Sem tabela de faixas para o dashboard nesta filial.')
  })

  it.each<[string, unknown]>([
    ['motivo null', { calculada: false, motivo: null, valor: null, faixas: null }],
    ['sem motivo', { calculada: false }],
  ])('não calculada %s: continua "Sem pontuação"', async (_caso, pontuacao) => {
    const user = usuarioRapido()
    const previa = previaComercialApi()
    renderizar(1, {
      ...previa,
      imagens: previa.imagens.map((imagem) => ({ ...imagem, pontuacao: pontuacao as PontuacaoDaImagemApiFalsa })),
    })
    const dialogo = await esperarPrevia(TITULO_COMERCIAL)

    const [opcao] = await opcoesDaImagem(user, dialogo)

    expect(opcao).toHaveTextContent('99,99% · Sem pontuação')
    expect(opcao).not.toHaveTextContent('Não calculada')
  })

  it('pontuação calculada continua com o número formatado', async () => {
    const user = usuarioRapido()
    renderizar(1, previaComercialApi())
    const dialogo = await esperarPrevia(TITULO_COMERCIAL)

    const [opcao] = await opcoesDaImagem(user, dialogo)

    expect(opcao).toHaveTextContent('99,99% · 8.839,12')
    expect(opcao).not.toHaveTextContent('Não calculada')
  })
})
