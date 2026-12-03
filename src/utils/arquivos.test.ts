import { describe, expect, it } from 'vitest'
import {
  LIMITE_ARQUIVO,
  MB,
  MENSAGEM_QUANTIDADE,
  arquivoFalso,
  mensagemTamanho,
  mensagemTipoNaoAceito,
} from '../test/arquivosFalsos'
import {
  ACEITE_ARQUIVOS,
  EXTENSOES_ARQUIVO_ACEITAS,
  MAXIMO_ARQUIVOS,
  TAMANHO_MAXIMO_ARQUIVO,
  adicionarArquivos,
  formatarTamanhoArquivo,
} from './arquivos'

/**
 * F5.23 — Regras dos arquivos anexos (`src/utils/arquivos.ts`), puras e sem React:
 * - `adicionarArquivos(atuais, novos)` → `{ arquivos, erros }`: aceita só `.jpeg .jpg .png .pdf` (pela
 *   extensão do nome, sem diferenciar maiúsculas), até 20 MB por arquivo (20 × 1024 × 1024 bytes; exatamente
 *   20 MB é aceito) e no máximo 5 arquivos no total. Os inválidos são recusados e os válidos entram, na ordem,
 *   até completar 5. Repetido (mesmo nome e tamanho, já escolhido ou no mesmo lote) é ignorado sem erro.
 *   `erros`: as mensagens de tipo e de tamanho na ordem dos arquivos e, se algum válido ficou de fora pelo
 *   limite, "Envie no máximo 5 arquivos." uma única vez, por último. Não altera as listas recebidas.
 *   SVG não é aceito (alteração de 03/12/2026: pode conter scripts embutidos), nem pela extensão nem no accept.
 * - `formatarTamanhoArquivo(bytes)`: "B", "KB" ou "MB" (base 1024) com até 1 casa decimal, em pt-BR.
 */
describe('F5.23 — Arquivos anexos: regras de tipo, tamanho e quantidade (src/utils/arquivos.ts)', () => {
  it('constantes: extensões aceitas (sem SVG), 20 MB por arquivo, 5 arquivos e o accept do input com as extensões e sem SVG', () => {
    expect([...EXTENSOES_ARQUIVO_ACEITAS]).toEqual(['.jpeg', '.jpg', '.png', '.pdf'])
    expect(TAMANHO_MAXIMO_ARQUIVO).toBe(20 * 1024 * 1024)
    expect(MAXIMO_ARQUIVOS).toBe(5)
    const aceite = ACEITE_ARQUIVOS.split(',')
    for (const extensao of EXTENSOES_ARQUIVO_ACEITAS) expect(aceite).toContain(extensao)
    expect(aceite).not.toContain('.svg')
    expect(aceite).not.toContain('image/svg+xml')
  })

  describe('adicionarArquivos', () => {
    it.each(['foto.jpeg', 'foto.jpg', 'tela.png', 'layout.pdf', 'FOTO.JPG', 'Layout.PDF', 'Tela.Png', 'mapa.v2.png'])(
      'aceita "%s" (extensão aceita, sem diferenciar maiúsculas)',
      (nome) => {
        const arquivo = arquivoFalso(nome)

        expect(adicionarArquivos([], [arquivo])).toEqual({ arquivos: [arquivo], erros: [] })
      },
    )

    it.each(['planilha.xlsx', 'documento.docx', 'animacao.gif', 'relatorio.pdf.exe', 'sem-extensao', 'pdf'])(
      'recusa "%s" com a mensagem de tipo',
      (nome) => {
        expect(adicionarArquivos([], [arquivoFalso(nome, 1024, 'application/pdf')])).toEqual({
          arquivos: [],
          erros: [mensagemTipoNaoAceito(nome)],
        })
      },
    )

    it.each(['logo.svg', 'LOGO.SVG', 'Mapa.Svg'])(
      'recusa o SVG "%s" (mesmo com o tipo image/svg+xml) com a mensagem de tipo',
      (nome) => {
        expect(adicionarArquivos([], [arquivoFalso(nome, 1024, 'image/svg+xml')])).toEqual({
          arquivos: [],
          erros: [mensagemTipoNaoAceito(nome)],
        })
      },
    )

    it('SVG no meio de válidos: só o SVG é recusado e os demais entram na ordem', () => {
      const pdf = arquivoFalso('layout.pdf')
      const png = arquivoFalso('tela.png')

      expect(adicionarArquivos([], [pdf, arquivoFalso('logo.svg'), png])).toEqual({
        arquivos: [pdf, png],
        erros: [mensagemTipoNaoAceito('logo.svg')],
      })
    })

    it('tamanho: exatamente 20 MB é aceito; 1 byte acima é recusado com "{nome} tem mais de 20 MB."', () => {
      const noLimite = arquivoFalso('no-limite.pdf', LIMITE_ARQUIVO)
      const acima = arquivoFalso('acima.pdf', LIMITE_ARQUIVO + 1)

      expect(adicionarArquivos([], [noLimite, acima])).toEqual({ arquivos: [noLimite], erros: [mensagemTamanho('acima.pdf')] })
    })

    it('mistura de válidos e inválidos: os válidos entram na ordem e os erros saem na ordem dos arquivos', () => {
      const a = arquivoFalso('a.pdf')
      const b = arquivoFalso('b.png')
      const resultado = adicionarArquivos([], [arquivoFalso('x.txt'), a, arquivoFalso('grande.jpg', 25 * MB), b])

      expect(resultado).toEqual({ arquivos: [a, b], erros: [mensagemTipoNaoAceito('x.txt'), mensagemTamanho('grande.jpg')] })
    })

    it('mantém os já escolhidos, acrescenta os novos depois deles e não altera as listas recebidas', () => {
      const atuais = [arquivoFalso('a.pdf'), arquivoFalso('b.pdf')]
      const novos = [arquivoFalso('c.png')]

      const resultado = adicionarArquivos(atuais, novos)

      expect(resultado).toEqual({ arquivos: [atuais[0], atuais[1], novos[0]], erros: [] })
      expect(atuais).toHaveLength(2)
      expect(novos).toHaveLength(1)
    })

    it('5 arquivos de uma vez são aceitos; o 6º válido fica de fora com "Envie no máximo 5 arquivos."', () => {
      const cinco = ['1.pdf', '2.pdf', '3.pdf', '4.pdf', '5.pdf'].map((nome) => arquivoFalso(nome))

      expect(adicionarArquivos([], cinco)).toEqual({ arquivos: cinco, erros: [] })
      expect(adicionarArquivos([], [...cinco, arquivoFalso('6.pdf')])).toEqual({ arquivos: cinco, erros: [MENSAGEM_QUANTIDADE] })
    })

    it('com 3 já escolhidos e 4 válidos novos, entram os 2 primeiros e a mensagem de quantidade aparece uma vez, depois dos erros de tipo', () => {
      const atuais = ['1.pdf', '2.pdf', '3.pdf'].map((nome) => arquivoFalso(nome))
      const novos = [arquivoFalso('4.png'), arquivoFalso('x.doc'), arquivoFalso('5.png'), arquivoFalso('6.png'), arquivoFalso('7.png')]

      expect(adicionarArquivos(atuais, novos)).toEqual({
        arquivos: [...atuais, novos[0], novos[2]],
        erros: [mensagemTipoNaoAceito('x.doc'), MENSAGEM_QUANTIDADE],
      })
    })

    it('com 5 já escolhidos, qualquer válido novo é recusado pela quantidade; inválidos continuam com a própria mensagem', () => {
      const cinco = ['1.pdf', '2.pdf', '3.pdf', '4.pdf', '5.pdf'].map((nome) => arquivoFalso(nome))

      expect(adicionarArquivos(cinco, [arquivoFalso('x.zip'), arquivoFalso('6.pdf')])).toEqual({
        arquivos: cinco,
        erros: [mensagemTipoNaoAceito('x.zip'), MENSAGEM_QUANTIDADE],
      })
    })

    it('repetido (mesmo nome e tamanho), já escolhido ou no mesmo lote, é ignorado sem erro e não conta no limite; mesmo nome com outro tamanho entra', () => {
      const original = arquivoFalso('layout.pdf', 2048)
      const outroTamanho = arquivoFalso('layout.pdf', 4096)

      const resultado = adicionarArquivos([original], [arquivoFalso('layout.pdf', 2048), outroTamanho, arquivoFalso('layout.pdf', 4096)])

      expect(resultado).toEqual({ arquivos: [original, outroTamanho], erros: [] })
    })

    it('sem novos arquivos devolve os atuais e nenhum erro', () => {
      const atuais = [arquivoFalso('a.pdf')]

      expect(adicionarArquivos(atuais, [])).toEqual({ arquivos: atuais, erros: [] })
    })
  })

  describe('formatarTamanhoArquivo', () => {
    it.each([
      [0, '0 B'],
      [500, '500 B'],
      [1024, '1 KB'],
      [1536, '1,5 KB'],
      [123456, '120,6 KB'],
      [1.5 * MB, '1,5 MB'],
      [20 * MB, '20 MB'],
    ])('%i bytes → "%s"', (bytes, esperado) => {
      expect(formatarTamanhoArquivo(bytes)).toBe(esperado)
    })
  })
})
