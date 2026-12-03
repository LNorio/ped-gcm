import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CAMINHOS, CAMINHO_BACKEND, CAMINHO_RESUMO } from '../../caminhos'
import rotas from '../../rotas.tsx?raw'
import { DOCUMENTOS_RESUMO } from './documentosResumo'

/**
 * F2.14 — Conteúdo da página /resumo: `docs/diario-implementacao.md` e `docs/documentacao.md`, lidos no
 * build (`?raw`), sem alteração.
 *
 * Os arquivos reais são verificados aqui, no texto, em vez de renderizados pela página: o
 * docs/documentacao.md tem centenas de KB e levava mais de 10 s para renderizar no jsdom. A página dá a
 * cada `## DD/MM/AAAA` o id `AAAA-MM-DD` e descarta o HTML cru (inclusive `<a id>`), o que é testado com
 * textos fixos em `ResumoPage.test.tsx`; aqui se garante que todo link interno do índice real aponta
 * para um desses cabeçalhos, sem repetição. Links para arquivos relativos viram texto pela própria
 * página, qualquer que seja o conteúdo.
 */
const diarioReal = readFileSync(resolve(process.cwd(), 'docs/diario-implementacao.md'), 'utf8')
const documentacaoReal = readFileSync(resolve(process.cwd(), 'docs/documentacao.md'), 'utf8')

/** Ids que a página gera para os cabeçalhos `## DD/MM/AAAA` (fora de blocos de código). */
function idsDosCabecalhosDeDia(markdown: string): string[] {
  const semCodigo = markdown.replace(/^```[\s\S]*?^```/gm, '')
  return Array.from(semCodigo.matchAll(/^##[ \t]+(\d{2})\/(\d{2})\/(\d{4})[ \t]*$/gm), ([, dia, mes, ano]) => `${ano}-${mes}-${dia}`)
}

describe('F2.14 — Documentos do resumo (documentosResumo)', () => {
  it('diario e documentacao são o texto dos arquivos reais, sem alteração, com o título de cada um', () => {
    expect(DOCUMENTOS_RESUMO.diario).toBe(diarioReal)
    expect(DOCUMENTOS_RESUMO.documentacao).toBe(documentacaoReal)
    expect(DOCUMENTOS_RESUMO.diario).toMatch(/^# Diário de Implementação — PED\s*$/m)
    expect(DOCUMENTOS_RESUMO.documentacao).toMatch(/^# Documentação — PED\s*$/m)
    expect(DOCUMENTOS_RESUMO.documentacao).toMatch(/^## Índice\s*$/m)
  })

  it.each([
    ['diario', diarioReal],
    ['documentacao', documentacaoReal],
  ])('%s real: todo link interno (#...) tem um único cabeçalho de dia como destino', (_nome, markdown) => {
    const ids = idsDosCabecalhosDeDia(markdown)
    const destinos = Array.from(markdown.matchAll(/\]\(#([^)\s]+)\)/g), ([, ancora]) => decodeURIComponent(ancora))
    for (const destino of new Set(destinos)) {
      expect(ids.filter((id) => id === destino), `destino de #${destino}`).toHaveLength(1)
    }
  })

  it('a documentação real tem índice com links internos', () => {
    expect(Array.from(documentacaoReal.matchAll(/\]\(#\d{4}-\d{2}-\d{2}\)/g)).length).toBeGreaterThan(0)
  })
})

/**
 * F2.14 — /resumo na estrutura de rotas: caminho próprio (fora de `CAMINHOS`, como o `/backend`) e
 * página carregada sob demanda (`import()` dinâmico + `lazy`), para o react-markdown e o texto dos
 * documentos ficarem fora do pacote principal.
 */
const CAMINHO_DA_PAGINA = './pages/resumo/ResumoPage'
const escapar = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')

describe('F2.14 — Rota /resumo (estrutura)', () => {
  it('CAMINHO_RESUMO é "/resumo" e não faz parte de CAMINHOS (login, sem acesso e abas)', () => {
    expect(CAMINHO_RESUMO).toBe('/resumo')
    expect(Object.values(CAMINHOS)).not.toContain(CAMINHO_RESUMO)
    expect(CAMINHO_RESUMO).not.toBe(CAMINHO_BACKEND)
  })

  it('ResumoPage não é importada estaticamente em rotas.tsx, e sim com import() dinâmico', () => {
    expect(rotas).not.toMatch(
      new RegExp(`^\\s*import\\s+(?!type\\b)[^'";]*\\bfrom\\s*['"]${escapar(CAMINHO_DA_PAGINA)}(\\.tsx)?['"]`, 'm'),
    )
    expect(rotas).toMatch(new RegExp(`\\bimport\\(\\s*['"]${escapar(CAMINHO_DA_PAGINA)}(\\.tsx)?['"]\\s*\\)`))
  })
})
