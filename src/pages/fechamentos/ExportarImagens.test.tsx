import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, MENSAGEM_SEM_CONEXAO, type ArquivoBaixado } from '../../services/api'
import { adiado } from '../../test/consultaImagensFalsos'
import {
  ITEM_PDF_DESTA_IMAGEM,
  ITEM_ZIP_TODAS,
  MENSAGEM_LIMITE_REQUISICOES,
  ROTULO_EXPORTAR,
  SEGUNDOS_ESPERA_PADRAO,
  TIPO_PDF,
  TIPO_ZIP,
  simularDownloads,
  simularUrlsDeObjeto,
  textoMontandoZip,
} from '../../test/pdfFalsos'
import { usuarioRapido, type Usuario } from '../../test/usuario'
import { ExportarImagens, TEXTO_ZIP_TEMPO, type ObterArquivo } from './ExportarImagens'

/**
 * F10.10 — `ExportarImagens` (botão "Exportar" da prévia e do diálogo da imagem): limite de uso (`429`), status
 * "Montando o ZIP" e dica de tempo limite na falha do ZIP. Arquivo único (antes três arquivos:
 * `.limite`, `.montandoZip` e `.tempoZip`), para montar o ambiente uma vez só.
 */

/**
 * F10.10 — "Exportar" e o limite de uso do back-end (`429`), resposta do back-end de 17/11/2026 à
 * `PROPOSTA-pdf-imagens` (`docs/backend/FRONT-pdf-zip.md` e `FRONT-pdf-fechamento.md`; `API (29).md`,
 * "PDF do fechamento"): 20 PDFs por minuto por usuário (as duas rotas de PDF dividem o contador) e
 * 5 ZIPs por minuto, com `"segundos para tentar novamente": N` e `Retry-After` (lidos por `apiFetchArquivo`
 * em `ApiError.tentarNovamenteEm`).
 *
 * `ExportarImagens` (`src/pages/fechamentos/ExportarImagens.tsx`, usado na prévia e no diálogo da imagem):
 * - `429`: alerta com a `mensagem` do back-end, sem download, e o botão "Exportar" **desabilitado pelos
 *   N segundos** informados (`tentarNovamenteEm`); sem N, pelo padrão de 60 s (o mesmo do login);
 * - no último segundo da espera ainda está desabilitado; ao fim, volta a ser habilitado e a exportação
 *   funciona de novo;
 * - outros erros (ex.: `400`) não bloqueiam: o botão volta habilitado assim que a chamada termina;
 * - o nome acessível do botão continua "Exportar" durante a espera.
 *
 * Relógio falso (setTimeout/setInterval/Date) desde o início; interações com `fireEvent` (o user-event
 * esperaria um setTimeout real).
 */

function erro429(segundos?: number): ApiError {
  const dados: Record<string, unknown> = { mensagem: MENSAGEM_LIMITE_REQUISICOES }
  if (segundos !== undefined) dados['segundos para tentar novamente'] = segundos
  return new ApiError(429, MENSAGEM_LIMITE_REQUISICOES, dados, segundos)
}

const PDF: ArquivoBaixado = { blob: new Blob(['%PDF-1.4'], { type: TIPO_PDF }), nomeArquivo: 'IMG-000003.pdf' }
const ZIP: ArquivoBaixado = { blob: new Blob(['PK'], { type: TIPO_ZIP }), nomeArquivo: 'IMAGENS_2026-11-17.zip' }

async function avancar(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

describe('F10.10 — ExportarImagens: limite de uso (429) do PDF e do ZIP', () => {
  let downloads: ReturnType<typeof simularDownloads>

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    simularUrlsDeObjeto()
    downloads = simularDownloads()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  function renderizar(obterPdf: ObterArquivo, obterZip: ObterArquivo) {
    render(<ExportarImagens obterPdf={obterPdf} obterZip={obterZip} />)
  }

  const botaoExportar = () => screen.getByRole('button', { name: ROTULO_EXPORTAR })

  async function exportar(item: string) {
    fireEvent.click(botaoExportar())
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: item }))
    await avancar(0)
  }

  it('429 no ZIP com 5 s: mostra a mensagem, sem download, e "Exportar" fica desabilitado pelos 5 s', async () => {
    const obterZip = vi.fn<ObterArquivo>().mockRejectedValue(erro429(5))
    renderizar(vi.fn<ObterArquivo>().mockResolvedValue(PDF), obterZip)

    await exportar(ITEM_ZIP_TODAS)

    expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_LIMITE_REQUISICOES)
    expect(downloads).toHaveLength(0)
    expect(botaoExportar()).toBeDisabled()

    await avancar(4_000)
    expect(botaoExportar()).toBeDisabled()

    await avancar(1_000)
    expect(botaoExportar()).toBeEnabled()
    expect(obterZip).toHaveBeenCalledTimes(1)
  })

  it('429 no PDF com 30 s: no último segundo ainda bloqueia; ao fim, volta a exportar normalmente', async () => {
    const obterPdf = vi.fn<ObterArquivo>().mockRejectedValueOnce(erro429(30)).mockResolvedValue(PDF)
    renderizar(obterPdf, vi.fn<ObterArquivo>().mockResolvedValue(ZIP))

    await exportar(ITEM_PDF_DESTA_IMAGEM)

    expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_LIMITE_REQUISICOES)
    expect(botaoExportar()).toBeDisabled()

    await avancar(29_000)
    expect(botaoExportar()).toBeDisabled()

    await avancar(1_000)
    expect(botaoExportar()).toBeEnabled()

    await exportar(ITEM_PDF_DESTA_IMAGEM)

    expect(obterPdf).toHaveBeenCalledTimes(2)
    expect(downloads.map((d) => d.nome)).toEqual(['IMG-000003.pdf'])
  })

  it('o bloqueio vale para os dois itens: durante a espera do PDF, o ZIP também não pode ser pedido', async () => {
    const obterZip = vi.fn<ObterArquivo>().mockResolvedValue(ZIP)
    renderizar(vi.fn<ObterArquivo>().mockRejectedValue(erro429(10)), obterZip)

    await exportar(ITEM_PDF_DESTA_IMAGEM)
    fireEvent.click(botaoExportar())
    await avancar(0)

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(obterZip).not.toHaveBeenCalled()
  })

  it(`429 sem o tempo de espera: "Exportar" fica desabilitado pelo padrão de ${SEGUNDOS_ESPERA_PADRAO} s`, async () => {
    renderizar(vi.fn<ObterArquivo>().mockResolvedValue(PDF), vi.fn<ObterArquivo>().mockRejectedValue(erro429()))

    await exportar(ITEM_ZIP_TODAS)

    expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_LIMITE_REQUISICOES)
    expect(botaoExportar()).toBeDisabled()

    await avancar((SEGUNDOS_ESPERA_PADRAO - 1) * 1_000)
    expect(botaoExportar()).toBeDisabled()

    await avancar(1_000)
    expect(botaoExportar()).toBeEnabled()
  })

  it('outro erro (400) não bloqueia: o botão volta habilitado assim que a chamada termina', async () => {
    // O ZIP não tem mais limite de imagens (17/11/2026); um 400 do back-end só mostra a mensagem.
    const mensagem = 'nenhuma imagem encontrada para exportar'
    renderizar(vi.fn<ObterArquivo>().mockResolvedValue(PDF), vi.fn<ObterArquivo>().mockRejectedValue(new ApiError(400, mensagem)))

    await exportar(ITEM_ZIP_TODAS)

    expect(screen.getByRole('alert')).toHaveTextContent(mensagem)
    expect(botaoExportar()).toBeEnabled()
  })
})

/**
 * F10.10 — "Exportar": status enquanto o ZIP é montado (alteração de 17/11/2026). Sem o limite de imagens
 * por ZIP no back-end, a montagem pode demorar; o usuário vê quantas imagens estão sendo reunidas.
 *
 * `ExportarImagens` ganha a prop opcional `quantidade?: number` (imagens que o ZIP exporta):
 * - enquanto "Todas as imagens (ZIP)" está em andamento, `role="status"` com "Montando o ZIP com {N}
 *   imagens…" (N em pt-BR; singular "Montando o ZIP com 1 imagem…"; sem a prop, "Montando o ZIP…");
 * - o status some ao terminar (sucesso ou erro) e com a desmontagem;
 * - o PDF avulso ("PDF desta imagem") não mostra esse status.
 */

describe('F10.10 — ExportarImagens: status "Montando o ZIP" com a quantidade de imagens', () => {
  let downloads: ReturnType<typeof simularDownloads>

  beforeEach(() => {
    simularUrlsDeObjeto()
    downloads = simularDownloads()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  async function exportar(user: Usuario, item: string) {
    await user.click(screen.getByRole('button', { name: ROTULO_EXPORTAR }))
    await user.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: item }))
  }

  /** ZIP que só responde quando o teste mandar. */
  function zipLento() {
    const lento = adiado<void>()
    const obterZip = vi.fn<ObterArquivo>(() => lento.promessa.then(() => ZIP))
    return { obterZip, liberar: () => lento.resolver() }
  }

  it.each([
    [3, 'Montando o ZIP com 3 imagens…'],
    [1, 'Montando o ZIP com 1 imagem…'],
    [1234, 'Montando o ZIP com 1.234 imagens…'],
  ])('com quantidade %i, mostra "%s" enquanto o ZIP é montado e some ao baixar', async (quantidade, esperado) => {
    expect(textoMontandoZip(quantidade)).toBe(esperado)
    const user = usuarioRapido()
    const { obterZip, liberar } = zipLento()
    render(<ExportarImagens obterPdf={vi.fn<ObterArquivo>().mockResolvedValue(PDF)} obterZip={obterZip} quantidade={quantidade} />)

    await exportar(user, ITEM_ZIP_TODAS)

    expect(await screen.findByRole('status')).toHaveTextContent(esperado)
    expect(downloads).toHaveLength(0)

    liberar()

    await waitFor(() => expect(downloads.map((d) => d.nome)).toEqual([ZIP.nomeArquivo]))
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
    expect(screen.queryByText(/Montando o ZIP/)).not.toBeInTheDocument()
  })

  it('sem a prop quantidade, mostra "Montando o ZIP…"', async () => {
    const user = usuarioRapido()
    const { obterZip, liberar } = zipLento()
    render(<ExportarImagens obterPdf={vi.fn<ObterArquivo>().mockResolvedValue(PDF)} obterZip={obterZip} />)

    await exportar(user, ITEM_ZIP_TODAS)

    const status = await screen.findByRole('status')
    expect(status).toHaveTextContent('Montando o ZIP…')
    expect(status).not.toHaveTextContent(/imagens?…/)

    liberar()
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
  })

  it('em erro na montagem do ZIP, o status some e o alerta mostra a mensagem', async () => {
    const user = usuarioRapido()
    const falha = adiado<void>()
    const obterZip = vi.fn<ObterArquivo>(() => falha.promessa.then(() => Promise.reject(new ApiError(500, 'erro ao gerar o zip'))))
    render(<ExportarImagens obterPdf={vi.fn<ObterArquivo>().mockResolvedValue(PDF)} obterZip={obterZip} quantidade={5} />)

    await exportar(user, ITEM_ZIP_TODAS)
    expect(await screen.findByRole('status')).toHaveTextContent('Montando o ZIP com 5 imagens…')

    falha.resolver()

    expect(await screen.findByRole('alert')).toHaveTextContent('erro ao gerar o zip')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(downloads).toHaveLength(0)
  })

  it('o PDF avulso não mostra o status de montagem do ZIP', async () => {
    const user = usuarioRapido()
    const lento = adiado<void>()
    const obterPdf = vi.fn<ObterArquivo>(() => lento.promessa.then(() => PDF))
    render(<ExportarImagens obterPdf={obterPdf} obterZip={vi.fn<ObterArquivo>().mockResolvedValue(ZIP)} quantidade={3} />)

    await exportar(user, ITEM_PDF_DESTA_IMAGEM)

    await waitFor(() => expect(screen.getByRole('button', { name: ROTULO_EXPORTAR })).toBeDisabled())
    expect(screen.queryByText(/Montando o ZIP/)).not.toBeInTheDocument()

    lento.resolver()
    await waitFor(() => expect(downloads.map((d) => d.nome)).toEqual([PDF.nomeArquivo]))
    expect(screen.queryByText(/Montando o ZIP/)).not.toBeInTheDocument()
  })

  it('ao desmontar durante a montagem, o status some e nada é baixado', async () => {
    const user = usuarioRapido()
    const { obterZip, liberar } = zipLento()
    const { unmount } = render(
      <ExportarImagens obterPdf={vi.fn<ObterArquivo>().mockResolvedValue(PDF)} obterZip={obterZip} quantidade={3} />,
    )

    await exportar(user, ITEM_ZIP_TODAS)
    expect(await screen.findByRole('status')).toHaveTextContent('Montando o ZIP com 3 imagens…')

    unmount()
    liberar()
    await new Promise((r) => setTimeout(r, 20))

    expect(screen.queryByText(/Montando o ZIP/)).not.toBeInTheDocument()
    expect(downloads).toHaveLength(0)
  })

  it('sem exportação em andamento, não há status de montagem', () => {
    render(
      <ExportarImagens
        obterPdf={vi.fn<ObterArquivo>().mockResolvedValue(PDF)}
        obterZip={vi.fn<ObterArquivo>().mockResolvedValue(ZIP)}
        quantidade={3}
      />,
    )

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByText(/Montando o ZIP/)).not.toBeInTheDocument()
  })
})

/**
 * F10.10 — "Exportar": dica quando o ZIP falha por tempo (alteração de 17/11/2026, docs/backend/FRONT-pdf-zip (1).md).
 * O ZIP não tem limite de imagens; a geração é síncrona (~0,11 s/PDF) e o Apache corta a resposta em ~60 s
 * (~500 PDFs). Acima disso o fetch pode falhar e a tela só mostrava "Não foi possível conectar ao servidor.".
 *
 * Interface (`src/pages/fechamentos/ExportarImagens.tsx`):
 * - `export const TEXTO_ZIP_TEMPO = 'A montagem do ZIP pode ter excedido o tempo limite do servidor.'`
 * - nova prop opcional `dicaFalhaZip?: string`.
 * Comportamento:
 * - ZIP com `ApiError` de status 0 (falha de rede), 502, 503 ou 504: o alerta (`role="alert"`) mostra a
 *   mensagem do erro, depois `TEXTO_ZIP_TEMPO` e depois a `dicaFalhaZip` (quando informada);
 * - nada é acrescentado no PDF avulso com esses status, nem no ZIP com 400, 403, 500 ou 429 (o 429 mantém
 *   o bloqueio do "Exportar").
 */
/** Texto exato exigido de `TEXTO_ZIP_TEMPO` (as asserções usam o literal, para não depender do export). */
const TEMPO = 'A montagem do ZIP pode ter excedido o tempo limite do servidor.'
const DICA = 'Use os filtros da consulta para reduzir a quantidade de imagens.'

const MENSAGENS: Record<number, string> = {
  0: MENSAGEM_SEM_CONEXAO,
  502: 'Bad Gateway',
  503: 'Serviço indisponível',
  504: 'Gateway Timeout',
}

describe('F10.10 — ExportarImagens: dica de tempo limite na falha do ZIP', () => {
  let downloads: ReturnType<typeof simularDownloads>

  beforeEach(() => {
    simularUrlsDeObjeto()
    downloads = simularDownloads()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  async function exportar(user: Usuario, item: string) {
    await user.click(screen.getByRole('button', { name: ROTULO_EXPORTAR }))
    await user.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: item }))
  }

  function renderizar({
    obterPdf = vi.fn<ObterArquivo>().mockResolvedValue(PDF),
    obterZip = vi.fn<ObterArquivo>().mockResolvedValue(ZIP),
    dicaFalhaZip,
  }: { obterPdf?: ObterArquivo; obterZip?: ObterArquivo; dicaFalhaZip?: string } = {}) {
    const user = usuarioRapido()
    render(<ExportarImagens obterPdf={obterPdf} obterZip={obterZip} quantidade={600} dicaFalhaZip={dicaFalhaZip} />)
    return { user }
  }

  const falha = (status: number, mensagem: string) => vi.fn<ObterArquivo>().mockRejectedValue(new ApiError(status, mensagem))

  it('o texto base é "A montagem do ZIP pode ter excedido o tempo limite do servidor."', () => {
    expect(TEXTO_ZIP_TEMPO).toBe('A montagem do ZIP pode ter excedido o tempo limite do servidor.')
  })

  it.each([0, 502, 503, 504])('ZIP com status %i: alerta com a mensagem, o texto de tempo limite e a dica, nessa ordem', async (status) => {
    const mensagem = MENSAGENS[status]
    const { user } = renderizar({ obterZip: falha(status, mensagem), dicaFalhaZip: DICA })

    await exportar(user, ITEM_ZIP_TODAS)

    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent(mensagem)
    expect(alerta).toHaveTextContent(TEMPO)
    expect(alerta).toHaveTextContent(DICA)
    const texto = alerta.textContent ?? ''
    expect(texto.indexOf(mensagem)).toBeLessThan(texto.indexOf(TEMPO))
    expect(texto.indexOf(TEMPO)).toBeLessThan(texto.indexOf(DICA))
    expect(downloads).toHaveLength(0)
  })

  it('sem dicaFalhaZip, mostra só a mensagem e o texto de tempo limite', async () => {
    const { user } = renderizar({ obterZip: falha(504, MENSAGENS[504]) })

    await exportar(user, ITEM_ZIP_TODAS)

    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent(MENSAGENS[504])
    expect(alerta).toHaveTextContent(TEMPO)
    expect(alerta).not.toHaveTextContent(DICA)
  })

  it('depois da falha por tempo, o "Exportar" continua disponível e uma nova exportação limpa o alerta', async () => {
    const obterZip = vi
      .fn<ObterArquivo>()
      .mockRejectedValueOnce(new ApiError(0, MENSAGEM_SEM_CONEXAO))
      .mockResolvedValueOnce(ZIP)
    const { user } = renderizar({ obterZip, dicaFalhaZip: DICA })

    await exportar(user, ITEM_ZIP_TODAS)
    expect(await screen.findByRole('alert')).toHaveTextContent(TEMPO)
    await waitFor(() => expect(screen.getByRole('button', { name: ROTULO_EXPORTAR })).toBeEnabled())

    await exportar(user, ITEM_ZIP_TODAS)

    await waitFor(() => expect(downloads.map((d) => d.nome)).toEqual([ZIP.nomeArquivo]))
    expect(document.body).not.toHaveTextContent(TEMPO)
  })

  it.each([0, 502, 503, 504])('PDF avulso com status %i: só a mensagem, sem o texto de tempo limite nem a dica', async (status) => {
    const mensagem = MENSAGENS[status]
    const { user } = renderizar({ obterPdf: falha(status, mensagem), dicaFalhaZip: DICA })

    await exportar(user, ITEM_PDF_DESTA_IMAGEM)

    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent(mensagem)
    expect(alerta).not.toHaveTextContent(TEMPO)
    expect(alerta).not.toHaveTextContent(DICA)
  })

  it.each([
    [400, 'nenhuma imagem para exportar'],
    [403, 'o validador so ve imagens da propria filial'],
    [500, 'erro ao gerar o zip'],
  ])('ZIP com status %i: só a mensagem, sem o texto de tempo limite nem a dica', async (status, mensagem) => {
    const { user } = renderizar({ obterZip: falha(status, mensagem), dicaFalhaZip: DICA })

    await exportar(user, ITEM_ZIP_TODAS)

    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent(mensagem)
    expect(alerta).not.toHaveTextContent(TEMPO)
    expect(alerta).not.toHaveTextContent(DICA)
  })

  it('ZIP com 429: só a mensagem, sem a dica, e o "Exportar" continua bloqueado', async () => {
    const mensagem = 'Muitas requisições. Tente novamente em instantes.'
    const obterZip = vi.fn<ObterArquivo>().mockRejectedValue(new ApiError(429, mensagem, undefined, 30))
    const { user } = renderizar({ obterZip, dicaFalhaZip: DICA })

    await exportar(user, ITEM_ZIP_TODAS)

    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent(mensagem)
    expect(alerta).not.toHaveTextContent(TEMPO)
    expect(alerta).not.toHaveTextContent(DICA)
    expect(screen.getByRole('button', { name: ROTULO_EXPORTAR })).toBeDisabled()
  })
})
