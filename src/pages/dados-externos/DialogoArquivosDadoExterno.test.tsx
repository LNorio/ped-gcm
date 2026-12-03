import { render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paraDadoExterno } from '../../services/adaptadores'
import { definirToken, limparToken } from '../../services/sessao'
import { respostaErro, respostaPendente, simularApi } from '../../test/apiFalsa'
import { ANEXOS } from '../../test/arquivosFalsos'
import { DADO_FATURAMENTO_API } from '../../test/dadosExternosFalsos'
import { TIPO_PDF, respostaArquivo, simularDownloads, simularUrlsDeObjeto } from '../../test/pdfFalsos'
import { usuarioRapido } from '../../test/usuario'
import type { DadoExterno } from '../../types/dominio'
import { DialogoArquivosDadoExterno } from './DialogoArquivosDadoExterno'

/**
 * F5.23 — `DialogoArquivosDadoExterno` (`src/pages/dados-externos/DialogoArquivosDadoExterno.tsx`), props
 * `dado: DadoExterno | null` e `onFechar()`: com `dado` nulo nada é renderizado; senão, um `Dialogo`
 * "Arquivos de {nome do dado}" com a lista "Arquivos anexos" (nome e tamanho em pt-BR de cada anexo) e o botão
 * "Baixar {nome do arquivo}" por anexo. Baixar chama `baixarAnexoDadoExterno(dado.id, anexo.id, { nomeReserva:
 * anexo.nome })` e salva com `baixarArquivo`; a falha mostra a mensagem do erro (`role="alert"`) no diálogo,
 * que continua aberto. "Fechar" chama `onFechar`.
 * Download em andamento (cobertura complementar, 03/12/2026): o "Baixar" clicado mostra "Baixando…" e mantém
 * o foco; todos os "Baixar" ficam com `aria-disabled="true"` (não `disabled`, para o foco não se perder) e um
 * novo clique não dispara outro download; ao terminar, com sucesso ou falha, os botões voltam ao normal.
 */
const ROTA = '/api/ped/dados-externos-cadastro'
const COM_ANEXOS: DadoExterno = { ...paraDadoExterno(DADO_FATURAMENTO_API), anexos: ANEXOS }
const TITULO = `Arquivos de ${COM_ANEXOS.nome}`

describe('F5.23 — DialogoArquivosDadoExterno (consulta e download dos arquivos anexos)', () => {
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

  function renderizar(dado: DadoExterno | null = COM_ANEXOS) {
    const onFechar = vi.fn()
    render(<DialogoArquivosDadoExterno dado={dado} onFechar={onFechar} />)
    return { onFechar }
  }

  it('com dado null não renderiza nada', () => {
    renderizar(null)

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('"Arquivos de {nome}" lista cada anexo com nome, tamanho em pt-BR e "Baixar {nome}"; "Fechar" chama onFechar', async () => {
    const user = usuarioRapido()
    const { onFechar } = renderizar()

    const dialogo = screen.getByRole('dialog', { name: TITULO })
    const itens = within(within(dialogo).getByRole('list', { name: 'Arquivos anexos' })).getAllByRole('listitem')
    expect(itens).toHaveLength(2)
    expect(itens[0]).toHaveTextContent('layout.pdf')
    expect(itens[0]).toHaveTextContent('120,6 KB')
    expect(within(itens[0]).getByRole('button', { name: 'Baixar layout.pdf' })).toBeInTheDocument()
    expect(itens[1]).toHaveTextContent('tela-sistema.png')
    expect(itens[1]).toHaveTextContent('1,5 MB')
    expect(within(itens[1]).getByRole('button', { name: 'Baixar tela-sistema.png' })).toBeInTheDocument()

    await user.click(within(dialogo).getByRole('button', { name: 'Fechar' }))

    expect(onFechar).toHaveBeenCalledTimes(1)
  })

  it('"Baixar {nome}" faz GET .../{id}/anexos/{idAnexo} e salva o arquivo com o nome do Content-Disposition', async () => {
    const user = usuarioRapido()
    const urls = simularUrlsDeObjeto()
    const downloads = simularDownloads()
    const chamadas = simularApi(fetchFalso, {
      [`GET ${ROTA}/${COM_ANEXOS.id}/anexos/8`]: () => respostaArquivo('PNG', 'image/png', 'tela-sistema.png'),
    })
    renderizar()

    await user.click(screen.getByRole('button', { name: 'Baixar tela-sistema.png' }))

    await waitFor(() => expect(downloads).toHaveLength(1))
    expect(chamadas[0].caminho).toBe(`${ROTA}/${COM_ANEXOS.id}/anexos/8`)
    expect(downloads[0]).toEqual({ nome: 'tela-sistema.png', href: urls.criadas[0].url })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('sem nome no cabeçalho, o arquivo é salvo com o nome do anexo', async () => {
    const user = usuarioRapido()
    simularUrlsDeObjeto()
    const downloads = simularDownloads()
    simularApi(fetchFalso, { [`GET ${ROTA}/${COM_ANEXOS.id}/anexos/7`]: () => respostaArquivo('%PDF', TIPO_PDF) })
    renderizar()

    await user.click(screen.getByRole('button', { name: 'Baixar layout.pdf' }))

    await waitFor(() => expect(downloads).toHaveLength(1))
    expect(downloads[0].nome).toBe('layout.pdf')
  })

  it('falha no download mostra a mensagem do erro no diálogo, sem baixar nada, e o diálogo continua aberto', async () => {
    const user = usuarioRapido()
    simularUrlsDeObjeto()
    const downloads = simularDownloads()
    simularApi(fetchFalso, { [`GET ${ROTA}/${COM_ANEXOS.id}/anexos/7`]: () => respostaErro(404, 'anexo nao encontrado') })
    renderizar()

    await user.click(screen.getByRole('button', { name: 'Baixar layout.pdf' }))

    const dialogo = screen.getByRole('dialog', { name: TITULO })
    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('anexo nao encontrado')
    expect(downloads).toHaveLength(0)
  })

  describe('download em andamento', () => {
    const botoesBaixar = () => screen.getAllByRole('button', { name: /^Baixar / })

    function esperarEmAndamento(clicado: HTMLElement) {
      expect(clicado).toHaveTextContent('Baixando…')
      for (const botao of botoesBaixar()) {
        expect(botao).toHaveAttribute('aria-disabled', 'true')
        expect(botao).not.toBeDisabled()
      }
    }

    function esperarNormal() {
      for (const botao of botoesBaixar()) {
        expect(botao).toHaveTextContent(/^Baixar$/)
        expect(botao).not.toHaveAttribute('aria-disabled', 'true')
        expect(botao).not.toBeDisabled()
      }
    }

    it.each([
      ['sucesso', true],
      ['falha', false],
    ])('"Baixando…" no botão clicado, que mantém o foco; todos aria-disabled e sem segundo download até terminar (%s)', async (_caso, sucesso) => {
      const user = usuarioRapido()
      simularUrlsDeObjeto()
      const downloads = simularDownloads()
      const pendente = respostaPendente()
      const chamadas = simularApi(fetchFalso, { [`GET ${ROTA}/${COM_ANEXOS.id}/anexos/7`]: pendente.rota, [`GET ${ROTA}/${COM_ANEXOS.id}/anexos/8`]: pendente.rota })
      renderizar()
      const baixarPdf = screen.getByRole('button', { name: 'Baixar layout.pdf' })

      await user.click(baixarPdf)
      await waitFor(() => expect(chamadas).toHaveLength(1))
      esperarEmAndamento(baixarPdf)
      expect(baixarPdf).toHaveFocus()

      await user.click(baixarPdf)
      await user.click(screen.getByRole('button', { name: 'Baixar tela-sistema.png' }))
      expect(chamadas).toHaveLength(1)
      esperarEmAndamento(baixarPdf)

      if (sucesso) pendente.responder(respostaArquivo('%PDF', TIPO_PDF))
      else pendente.responder(respostaErro(404, 'anexo nao encontrado'))

      if (sucesso) await waitFor(() => expect(downloads).toHaveLength(1))
      else expect(await screen.findByRole('alert')).toHaveTextContent('anexo nao encontrado')
      await waitFor(esperarNormal)
      expect(chamadas).toHaveLength(1)
    })
  })
})
