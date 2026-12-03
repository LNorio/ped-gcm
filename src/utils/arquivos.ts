/**
 * Regras dos arquivos anexos do cadastro de dado externo (F5.23), puras e sem React.
 *
 * - Tipos aceitos pela extensão do nome (sem diferenciar maiúsculas): `.jpeg .jpg .png .pdf` (SVG barrado em 03/12/2026);
 * - até 20 MB por arquivo (20 × 1024 × 1024 bytes; exatamente 20 MB é aceito);
 * - no máximo 5 arquivos no total.
 *
 * O back-end repete a validação (contrato proposto em `docs/propostas-backend/PROPOSTA-anexos-dado-externo.md`).
 */

/** Extensões aceitas, na ordem exibida. */
export const EXTENSOES_ARQUIVO_ACEITAS = ['.jpeg', '.jpg', '.png', '.pdf'] as const

/** Tamanho máximo por arquivo, em bytes (20 MB). */
export const TAMANHO_MAXIMO_ARQUIVO = 20 * 1024 * 1024

/** Quantidade máxima de arquivos por cadastro. */
export const MAXIMO_ARQUIVOS = 5

/** Valor do atributo `accept` do `<input type="file">`: extensões e tipos MIME aceitos. */
export const ACEITE_ARQUIVOS = [...EXTENSOES_ARQUIVO_ACEITAS, 'image/jpeg', 'image/png', 'application/pdf'].join(',')

/** Mensagem do arquivo com tipo não aceito. */
export function mensagemTipoNaoAceito(nome: string): string {
  return `Tipo de arquivo não aceito: ${nome}. Envie arquivos JPEG, JPG, PNG ou PDF.`
}

/** Mensagem do arquivo acima do tamanho máximo. */
export function mensagemTamanhoExcedido(nome: string): string {
  return `${nome} tem mais de 20 MB.`
}

/** Mensagem quando algum arquivo válido ficou de fora pelo limite de quantidade. */
export const MENSAGEM_MAXIMO_ARQUIVOS = `Envie no máximo ${MAXIMO_ARQUIVOS} arquivos.`

/** Resultado de `adicionarArquivos`. */
export interface ResultadoAdicaoArquivos {
  arquivos: File[]
  erros: string[]
}

/** O nome termina com uma das extensões aceitas (sem diferenciar maiúsculas). */
export function extensaoAceita(nome: string): boolean {
  const minusculo = nome.toLowerCase()
  const ponto = minusculo.lastIndexOf('.')
  if (ponto <= 0) return false
  const extensao = minusculo.slice(ponto)
  return (EXTENSOES_ARQUIVO_ACEITAS as readonly string[]).includes(extensao)
}

function mesmoArquivo(a: File, b: File): boolean {
  return a.name === b.name && a.size === b.size
}

/**
 * Acrescenta `novos` aos `atuais` (F5.23): recusa os de tipo não aceito e os acima de 20 MB, ignora sem erro
 * os repetidos (mesmo nome e tamanho, já escolhidos ou no mesmo lote) e aceita os válidos, na ordem, até
 * completar `MAXIMO_ARQUIVOS`. `erros` traz as mensagens de tipo e de tamanho na ordem dos arquivos e, se
 * algum válido ficou de fora pelo limite, "Envie no máximo 5 arquivos." uma única vez, por último.
 * Não altera as listas recebidas.
 */
export function adicionarArquivos(atuais: readonly File[], novos: readonly File[]): ResultadoAdicaoArquivos {
  const arquivos = [...atuais]
  const erros: string[] = []
  let excedeuQuantidade = false

  for (const arquivo of novos) {
    if (!extensaoAceita(arquivo.name)) {
      erros.push(mensagemTipoNaoAceito(arquivo.name))
      continue
    }
    if (arquivo.size > TAMANHO_MAXIMO_ARQUIVO) {
      erros.push(mensagemTamanhoExcedido(arquivo.name))
      continue
    }
    if (arquivos.some((existente) => mesmoArquivo(existente, arquivo))) continue
    if (arquivos.length >= MAXIMO_ARQUIVOS) {
      excedeuQuantidade = true
      continue
    }
    arquivos.push(arquivo)
  }

  if (excedeuQuantidade) erros.push(MENSAGEM_MAXIMO_ARQUIVOS)
  return { arquivos, erros }
}

const formatoTamanho = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })

/** Tamanho em "B", "KB" ou "MB" (base 1024), com até 1 casa decimal em pt-BR (ex.: "1,5 MB"). */
export function formatarTamanhoArquivo(bytes: number): string {
  if (bytes < 1024) return `${formatoTamanho.format(bytes)} B`
  if (bytes < 1024 * 1024) return `${formatoTamanho.format(bytes / 1024)} KB`
  return `${formatoTamanho.format(bytes / (1024 * 1024))} MB`
}
