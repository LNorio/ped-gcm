import ts from 'typescript'
import { describe, expect, it } from 'vitest'

/**
 * F12.11 (RNF-03, RNF-04) — reticências padronizadas. Decisão do usuário de 02/12/2026: todos os textos
 * da interface usam o caractere único "…" (U+2026), e não três pontos "..." (ex.: "Carregando…",
 * "Salvando…", "Encerrando…", placeholders "Buscar…").
 *
 * Teste estático: lê o código-fonte de produção em src/ (sem os arquivos de teste e sem os auxiliares de
 * src/test/) e, pela árvore sintática do TypeScript, examina apenas os textos — strings literais, partes
 * literais de template strings e texto JSX (inclusive valores de atributos JSX). Assim, o operador spread
 * (`...obj`, `[...lista]`, `{...props}`) e os comentários (inclusive JSDoc) nunca são apontados.
 *
 * A conferência visual em 360 px (grade do editor de faixas e `MenuAcoes` abrindo para cima) é manual,
 * feita pelo usuário no navegador, e não faz parte deste teste.
 */

const RETICENCIAS = '…'
const TRES_PONTOS = '...'

const FONTES = import.meta.glob<string>(
  ['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}', '!/src/test/**', '!/src/**/*.d.ts'],
  { query: '?raw', import: 'default', eager: true },
)

interface Ocorrencia {
  linha: number
  texto: string
}

/** Textos (strings, templates, JSX) do código que contêm "..."; comentários e spread não são textos. */
function textosComTresPontos(fonte: string, arquivo = 'arquivo.tsx'): Ocorrencia[] {
  const tipo = arquivo.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const raiz = ts.createSourceFile(arquivo, fonte, ts.ScriptTarget.Latest, true, tipo)
  const encontrados: Ocorrencia[] = []

  function visitar(no: ts.Node) {
    let texto: string | null = null
    if (
      ts.isStringLiteral(no) ||
      ts.isNoSubstitutionTemplateLiteral(no) ||
      ts.isTemplateHead(no) ||
      ts.isTemplateMiddle(no) ||
      ts.isTemplateTail(no) ||
      ts.isJsxText(no)
    ) {
      texto = no.text
    }
    if (texto !== null && texto.includes(TRES_PONTOS)) {
      encontrados.push({ linha: raiz.getLineAndCharacterOfPosition(no.getStart(raiz)).line + 1, texto: texto.trim() })
    }
    ts.forEachChild(no, visitar)
  }

  visitar(raiz)
  return encontrados
}

describe('F12.11 — Reticências padronizadas com o caractere "…" (U+2026)', () => {
  describe('varredura (verificação do próprio verificador)', () => {
    it('aponta "..." em string literal, template string, texto JSX e atributo JSX', () => {
      const fonte = [
        "const a = 'Carregando...'",
        'const b = "Salvando..."',
        'const c = `Buscar ${rotulo}...`',
        'const d = `Encerrando...`',
        'const e = <p>Carregando variáveis...</p>',
        'const f = <Campo placeholder="Buscar grupo..." />',
        "const g = <RegiaoStatus mensagem={ativo ? 'Gerando a prévia...' : null} />",
      ].join('\n')

      expect(textosComTresPontos(fonte).map((o) => o.linha)).toEqual([1, 2, 3, 4, 5, 6, 7])
    })

    it('não aponta spread em objetos, listas, props JSX, parâmetros e tipos', () => {
      const fonte = [
        'const a = { ...obj, b: 1 }',
        'const c = [...lista, item]',
        'const d = <Componente {...props} />',
        'function e(...args: number[]) { return f(...args) }',
        'type G = [...A, ...B]',
        'const { x, ...resto } = objeto',
      ].join('\n')

      expect(textosComTresPontos(fonte)).toEqual([])
    })

    it('não aponta "..." em comentários de linha, de bloco e JSDoc, nem dentro de comentário JSX', () => {
      const fonte = [
        '// Carregando... (comentário)',
        '/* GET .../previa */',
        '/** Placeholder da busca; o padrão é "{rotuloBusca}...". */',
        'const a = <div>{/* Carregando... */}</div>',
      ].join('\n')

      expect(textosComTresPontos(fonte)).toEqual([])
    })

    it('não aponta textos que já usam "…"', () => {
      const fonte = [`const a = 'Carregando${RETICENCIAS}'`, `const b = <p>Buscar grupo${RETICENCIAS}</p>`].join('\n')

      expect(textosComTresPontos(fonte)).toEqual([])
    })
  })

  it('a varredura encontra o código de produção de src/ (e ignora os testes e src/test/)', () => {
    const arquivos = Object.keys(FONTES)

    expect(arquivos).toContain('/src/rotas.tsx')
    expect(arquivos).toContain('/src/components/SeletorBusca.tsx')
    expect(arquivos.some((arquivo) => /\.test\.tsx?$/.test(arquivo))).toBe(false)
    expect(arquivos.some((arquivo) => arquivo.startsWith('/src/test/'))).toBe(false)
  })

  it('nenhum texto de interface do código de produção usa "..." (três pontos): todos usam "…"', () => {
    const violacoes = Object.entries(FONTES).flatMap(([arquivo, fonte]) =>
      textosComTresPontos(fonte, arquivo).map(({ linha, texto }) => `${arquivo}:${linha}: ${JSON.stringify(texto)}`),
    )

    expect(violacoes).toEqual([])
    // Analisa centenas de arquivos: limite de tempo próprio, para não falhar por lentidão da máquina.
  }, 60_000)
})
