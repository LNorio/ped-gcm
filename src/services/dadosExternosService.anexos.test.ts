import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cabecalhoDaChamada, corpoDaChamada, respostaErro, respostaJson, simularApi } from '../test/apiFalsa'
import { ANEXOS, ANEXOS_API, anexoApi, arquivoFalso, formDataDaChamada, nomesEnviados } from '../test/arquivosFalsos'
import {
  DADO_DEVOLUCOES_API,
  DADO_FATURAMENTO_API,
  DADO_VOLUME_API,
  respostaCriacaoApi,
  respostaDadosExternosApi,
} from '../test/dadosExternosFalsos'
import { TIPO_PDF, respostaArquivo } from '../test/pdfFalsos'
import type { NovoDadoExterno } from '../types/dominio'
import { ApiError } from './api'
import { baixarAnexoDadoExterno, criarDadoExterno, listarDadosExternos } from './dadosExternosService'
import { definirToken, limparToken } from './sessao'

/**
 * F5.23 — Arquivos anexos no cadastro de dado externo: serviço (`src/services/dadosExternosService.ts`), com o
 * contrato proposto em `docs/propostas-backend/PROPOSTA-anexos-dado-externo.md`:
 * - `NovoDadoExterno.arquivos?: File[]`. Sem arquivos (ausente ou `[]`), `POST /api/ped/dados-externos-cadastro`
 *   continua em JSON, com o mesmo corpo de hoje (sem chave de arquivos). Com arquivos, `multipart/form-data`
 *   (`FormData`, sem `Content-Type: application/json`): `dados` = JSON.stringify do mesmo corpo JSON e um
 *   campo `arquivos[]` por arquivo, na ordem. Resposta e erros como hoje (`ApiError` com a `mensagem`).
 * - Listagem: `DadoExterno.anexos: AnexoDadoExterno[]` (`id`, `nome`, `tamanho`, `tipo`, `enviadoEm`,
 *   `enviadoPor`), lido de forma tolerante: `anexos` ausente ou que não é lista → `[]`; item sem `id` numérico
 *   ou sem `nome` em texto é descartado; `tamanho` não numérico e `tipo`/`enviado em`/`enviado por` não
 *   textuais → `null`. Nada disso rejeita a lista.
 * - `baixarAnexoDadoExterno(idDado, idAnexo, opcoes?)` → `GET .../{idDado}/anexos/{idAnexo}` por
 *   `apiFetchArquivo`; devolve `ArquivoBaixado { blob, nomeArquivo }` com o nome do `Content-Disposition` ou,
 *   sem ele, `opcoes.nomeReserva` ou `anexo-{idAnexo}`. `opcoes`: `{ nomeReserva?: string; signal?: AbortSignal }`.
 */
const ROTA = '/api/ped/dados-externos-cadastro'

const NOVO_ADMIN: NovoDadoExterno = {
  nome: 'Faturamento líquido',
  idTipo: 1,
  sistemaOrigem: 'senior_erp',
  tipoValor: 'numeral',
  referencia: 'filial',
  coleta: 'dia do mes',
  diaDaColeta: 15,
  sentidoCalculo: 'soma',
  janelaRetroativa: 3,
  comentarios: null,
  campoCalculo: 'Soma do valor líquido.',
  identificador: 'faturamento',
  observacao: null,
}

/** Corpo JSON de hoje para `NOVO_ADMIN` (o mesmo que vai em `dados` quando há arquivos). */
const CORPO_ADMIN = {
  nome: 'Faturamento líquido',
  'id tipo': 1,
  'sistema de origem': 'senior_erp',
  'tipo de valor': 'numeral',
  referencia: 'filial',
  coleta: 'dia do mes',
  'dia da coleta': 15,
  'sentido do calculo': 'soma',
  'janela retroativa': 3,
  comentarios: null,
  'campo calculo': 'Soma do valor líquido.',
  identificador: 'FATURAMENTO',
  observacao: null,
}

describe('F5.23 — Serviço: arquivos anexos do dado externo (cadastro multipart, anexos na listagem e download)', () => {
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

  describe('criarDadoExterno(dados) com arquivos', () => {
    it('arquivos: [] continua em JSON, com exatamente o corpo de hoje (sem chave de arquivos)', async () => {
      const chamadas = simularApi(fetchFalso, { [`POST ${ROTA}`]: () => respostaJson(respostaCriacaoApi(DADO_FATURAMENTO_API), 201) })

      await criarDadoExterno({ ...NOVO_ADMIN, arquivos: [] })

      expect(cabecalhoDaChamada(chamadas[0], 'Content-Type')).toBe('application/json')
      expect(corpoDaChamada(chamadas[0])).toEqual(CORPO_ADMIN)
    })

    it('com arquivos: POST multipart (FormData, sem Content-Type JSON) com "dados" = o mesmo corpo JSON e um "arquivos[]" por arquivo, na ordem, com o Bearer', async () => {
      const chamadas = simularApi(fetchFalso, { [`POST ${ROTA}`]: () => respostaJson(respostaCriacaoApi(DADO_FATURAMENTO_API), 201) })
      const pdf = arquivoFalso('layout.pdf')
      const png = arquivoFalso('tela.png')

      await criarDadoExterno({ ...NOVO_ADMIN, arquivos: [pdf, png] })

      expect(chamadas).toHaveLength(1)
      expect(chamadas[0].metodo).toBe('POST')
      expect(chamadas[0].caminho).toBe(ROTA)
      expect(cabecalhoDaChamada(chamadas[0], 'Content-Type')).not.toBe('application/json')
      expect(cabecalhoDaChamada(chamadas[0], 'Authorization')).toBe('Bearer token-123')
      const formulario = formDataDaChamada(chamadas[0])
      expect(JSON.parse(String(formulario.get('dados')))).toEqual(CORPO_ADMIN)
      expect(nomesEnviados(formulario)).toEqual(['layout.pdf', 'tela.png'])
      expect([...formulario.keys()].filter((chave) => chave !== 'dados' && chave !== 'arquivos[]')).toEqual([])
    })

    it('pedido à TI com arquivo: "dados" leva campo calculo e observacao com identificador null', async () => {
      const chamadas = simularApi(fetchFalso, { [`POST ${ROTA}`]: () => respostaJson(respostaCriacaoApi(DADO_DEVOLUCOES_API), 201) })

      await criarDadoExterno({
        ...NOVO_ADMIN,
        identificador: null,
        observacao: 'Ver o layout anexo.',
        arquivos: [arquivoFalso('layout.pdf')],
      })

      expect(JSON.parse(String(formDataDaChamada(chamadas[0]).get('dados')))).toMatchObject({
        identificador: null,
        observacao: 'Ver o layout anexo.',
        'campo calculo': 'Soma do valor líquido.',
      })
    })

    it('com arquivos, a resposta é lida como hoje (dado criado e tarefa)', async () => {
      simularApi(fetchFalso, { [`POST ${ROTA}`]: () => respostaJson(respostaCriacaoApi(DADO_FATURAMENTO_API), 201) })

      const resultado = await criarDadoExterno({ ...NOVO_ADMIN, arquivos: [arquivoFalso('layout.pdf')] })

      expect(resultado.dadoExterno?.id).toBe(DADO_FATURAMENTO_API.id)
      expect(resultado.tarefa).toBeNull()
    })

    it.each([
      [400, 'tipo de arquivo nao aceito: planilha.xlsx'],
      [413, 'arquivo maior que 20 MB'],
      [422, 'no maximo 5 arquivos'],
    ])('%i: ApiError com a mensagem do back-end', async (status, mensagem) => {
      simularApi(fetchFalso, { [`POST ${ROTA}`]: () => respostaErro(status, mensagem) })

      const erro = await criarDadoExterno({ ...NOVO_ADMIN, arquivos: [arquivoFalso('layout.pdf')] }).catch((e: unknown) => e)

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject({ status, mensagem })
    })
    it('413 sem "mensagem" no corpo (página HTML do servidor web): ApiError com "Os arquivos enviados passam do limite aceito pelo servidor."', async () => {
      simularApi(fetchFalso, {
        [`POST ${ROTA}`]: () => new Response('<html><body>413 Request Entity Too Large</body></html>', { status: 413, headers: { 'Content-Type': 'text/html' } }),
      })

      const erro = await criarDadoExterno({ ...NOVO_ADMIN, arquivos: [arquivoFalso('layout.pdf')] }).catch((e: unknown) => e)

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject({ status: 413, mensagem: 'Os arquivos enviados passam do limite aceito pelo servidor.' })
    })
  })

  describe('listarDadosExternos: anexos', () => {
    async function listarCom(anexos: unknown, ausente = false) {
      const dado: Record<string, unknown> = { ...DADO_FATURAMENTO_API, anexos }
      if (ausente) delete dado.anexos
      simularApi(fetchFalso, {
        [`GET ${ROTA}`]: () => respostaJson({ 'dados externos': [dado, DADO_VOLUME_API] }),
      })
      return listarDadosExternos()
    }

    it('anexos válidos viram AnexoDadoExterno (id, nome, tamanho, tipo, enviadoEm, enviadoPor), na ordem da API', async () => {
      const dados = await listarCom(ANEXOS_API)

      expect(dados[0].anexos).toEqual(ANEXOS)
    })

    it('dado sem a chave anexos (API atual) tem anexos []', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}`]: () => respostaJson(respostaDadosExternosApi()) })

      const dados = await listarDadosExternos()

      expect(dados.length).toBeGreaterThan(0)
      for (const dado of dados) expect(dado.anexos).toEqual([])
    })

    it.each([
      ['null', null],
      ['texto', 'layout.pdf'],
      ['objeto', { id: 7, nome: 'layout.pdf' }],
      ['número', 3],
    ])('anexos %s vira [] sem rejeitar a lista', async (_rotulo, anexos) => {
      const dados = await listarCom(anexos)

      expect(dados).toHaveLength(2)
      expect(dados[0].anexos).toEqual([])
    })

    it('itens sem id numérico ou sem nome em texto são descartados; os demais campos fora do formato viram null', async () => {
      const dados = await listarCom([
        anexoApi({ id: '7' }),
        anexoApi({ nome: null }),
        null,
        'layout.pdf',
        anexoApi({ id: 9, nome: 'mapa.svg', tamanho: '10 KB', tipo: 3, 'enviado em': null, 'enviado por': false }),
        anexoApi(),
      ])

      expect(dados[0].anexos).toEqual([
        { id: 9, nome: 'mapa.svg', tamanho: null, tipo: null, enviadoEm: null, enviadoPor: null },
        ANEXOS[0],
      ])
    })
  })

  describe('baixarAnexoDadoExterno(idDado, idAnexo, opcoes?)', () => {
    it('GET /api/ped/dados-externos-cadastro/{id}/anexos/{idAnexo} com o Bearer; devolve o Blob e o nome do Content-Disposition', async () => {
      const chamadas = simularApi(fetchFalso, {
        [`GET ${ROTA}/1/anexos/7`]: () => respostaArquivo('%PDF-1.4 layout', TIPO_PDF, 'layout.pdf'),
      })

      const arquivo = await baixarAnexoDadoExterno(1, 7)

      expect(chamadas).toHaveLength(1)
      expect(chamadas[0].metodo).toBe('GET')
      expect(cabecalhoDaChamada(chamadas[0], 'Authorization')).toBe('Bearer token-123')
      expect(arquivo.nomeArquivo).toBe('layout.pdf')
      expect(arquivo.blob.type).toBe(TIPO_PDF)
      expect(await arquivo.blob.text()).toBe('%PDF-1.4 layout')
    })

    it('sem nome no cabeçalho: opcoes.nomeReserva ou "anexo-{idAnexo}"', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}/1/anexos/7`]: () => respostaArquivo('%PDF', TIPO_PDF) })

      expect((await baixarAnexoDadoExterno(1, 7, { nomeReserva: 'layout.pdf' })).nomeArquivo).toBe('layout.pdf')
      expect((await baixarAnexoDadoExterno(1, 7)).nomeArquivo).toBe('anexo-7')
    })

    it('404: ApiError com a mensagem do back-end', async () => {
      simularApi(fetchFalso, { [`GET ${ROTA}/1/anexos/7`]: () => respostaErro(404, 'anexo nao encontrado') })

      const erro = await baixarAnexoDadoExterno(1, 7).catch((e: unknown) => e)

      expect(erro).toBeInstanceOf(ApiError)
      expect(erro).toMatchObject({ status: 404, mensagem: 'anexo nao encontrado' })
    })
  })
})
