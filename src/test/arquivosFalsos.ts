/**
 * Apoio aos testes dos arquivos anexos do cadastro de dado externo (F5.23), contrato proposto em
 * `docs/propostas-backend/PROPOSTA-anexos-dado-externo.md` (o back-end ainda não aceita arquivos):
 * - `POST /api/ped/dados-externos-cadastro` com arquivos: `multipart/form-data` com `dados` (o mesmo corpo
 *   JSON de hoje, em texto) e um campo `arquivos[]` por arquivo; sem arquivos, JSON como hoje;
 * - listagem: cada dado traz `anexos: [{ id, nome, tamanho, tipo, "enviado em", "enviado por" }]`;
 * - `GET /api/ped/dados-externos-cadastro/{id}/anexos/{idAnexo}` devolve o arquivo (Blob) com `Content-Disposition`.
 *
 * - `arquivoFalso(nome, tamanho?, tipo?)`: `File` com o `size` informado (sem alocar o conteúdo — permite
 *   simular arquivos de 20 MB);
 * - `soltarArquivos(elemento, arquivos)`: arrastar e soltar arquivos sobre um elemento (`drop` com `dataTransfer.files`);
 * - `formDataDaChamada(chamada)`: o `FormData` enviado numa chamada registrada por `simularApi`;
 * - `anexoApi`/`ANEXOS_API`: anexos no formato da listagem; `ANEXOS`: os mesmos no domínio.
 */
import { fireEvent } from '@testing-library/react'
import type { AnexoDadoExterno } from '../types/dominio'
import type { ChamadaRegistrada } from './apiFalsa'

/** 1 MB em bytes (1024 × 1024). */
export const MB = 1024 * 1024

/** Limite por arquivo: 20 MB (20 × 1024 × 1024 bytes). */
export const LIMITE_ARQUIVO = 20 * MB

/** Rótulo do campo de arquivos no cadastro. */
export const ROTULO_ARQUIVOS = 'Arquivos (opcional)'
/** Dica com os tipos e limites, sempre visível e na descrição acessível do campo. */
export const DICA_ARQUIVOS = 'JPEG, JPG, PNG ou PDF. Até 5 arquivos de 20 MB cada.'
/** Texto da área onde os arquivos podem ser soltos. */
export const TEXTO_SOLTAR_ARQUIVOS = 'Arraste e solte os arquivos aqui.'
/** Nome acessível da lista dos arquivos escolhidos. */
export const LISTA_ARQUIVOS_ESCOLHIDOS = 'Arquivos escolhidos'

export const mensagemTipoNaoAceito = (nome: string) =>
  `Tipo de arquivo não aceito: ${nome}. Envie arquivos JPEG, JPG, PNG ou PDF.`
export const mensagemTamanho = (nome: string) => `${nome} tem mais de 20 MB.`
export const MENSAGEM_QUANTIDADE = 'Envie no máximo 5 arquivos.'

function tipoPelaExtensao(nome: string): string {
  const extensao = nome.toLowerCase().split('.').pop() ?? ''
  const tipos: Record<string, string> = {
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    svg: 'image/svg+xml',
  }
  return tipos[extensao] ?? 'application/octet-stream'
}

/** `File` com o nome, o tamanho (em bytes) e o tipo informados; o conteúdo real é curto. */
export function arquivoFalso(nome: string, tamanho = 1024, tipo = tipoPelaExtensao(nome)): File {
  const arquivo = new File([`conteudo de ${nome}`], nome, { type: tipo })
  Object.defineProperty(arquivo, 'size', { value: tamanho, configurable: true })
  return arquivo
}

/** Solta (arrastar e soltar) os arquivos sobre o elemento. */
export function soltarArquivos(elemento: HTMLElement, arquivos: File[]): void {
  const dataTransfer = { files: arquivos, items: arquivos.map((arquivo) => ({ kind: 'file', type: arquivo.type, getAsFile: () => arquivo })), types: ['Files'] }
  fireEvent.dragEnter(elemento, { dataTransfer })
  fireEvent.dragOver(elemento, { dataTransfer })
  fireEvent.drop(elemento, { dataTransfer })
}

/** `FormData` enviado na chamada; falha o teste se o corpo não for `FormData`. */
export function formDataDaChamada(chamada: ChamadaRegistrada): FormData {
  const corpo = chamada.init?.body
  if (!(corpo instanceof FormData)) throw new Error('O corpo da chamada não é FormData')
  return corpo
}

/** Nomes dos arquivos enviados em `arquivos[]`, na ordem. */
export function nomesEnviados(formData: FormData): string[] {
  return formData.getAll('arquivos[]').map((valor) => (valor instanceof File ? valor.name : String(valor)))
}

export interface AnexoApiFalso {
  id: unknown
  nome: unknown
  tamanho?: unknown
  tipo?: unknown
  'enviado em'?: unknown
  'enviado por'?: unknown
}

export function anexoApi(sobrescrever: Partial<AnexoApiFalso> = {}): AnexoApiFalso {
  return {
    id: 7,
    nome: 'layout.pdf',
    tamanho: 123456,
    tipo: 'application/pdf',
    'enviado em': '2026-12-03T10:00:00-03:00',
    'enviado por': 'Fulano',
    ...sobrescrever,
  }
}

/** Dois anexos no formato da listagem: um PDF (120,6 KB) e um PNG (1,5 MB). */
export const ANEXOS_API: AnexoApiFalso[] = [
  anexoApi(),
  anexoApi({ id: 8, nome: 'tela-sistema.png', tamanho: 1.5 * MB, tipo: 'image/png', 'enviado em': '2026-12-03T10:05:00-03:00' }),
]

/** Os mesmos anexos no domínio. */
export const ANEXOS: AnexoDadoExterno[] = [
  {
    id: 7,
    nome: 'layout.pdf',
    tamanho: 123456,
    tipo: 'application/pdf',
    enviadoEm: '2026-12-03T10:00:00-03:00',
    enviadoPor: 'Fulano',
  },
  {
    id: 8,
    nome: 'tela-sistema.png',
    tamanho: 1.5 * MB,
    tipo: 'image/png',
    enviadoEm: '2026-12-03T10:05:00-03:00',
    enviadoPor: 'Fulano',
  },
]
