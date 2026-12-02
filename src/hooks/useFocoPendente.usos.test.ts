import { describe, expect, it } from 'vitest'

/**
 * F1.23 (RNF-05, RNF-08) — refatoração: os 5 arquivos que repetiam o padrão "alvo pendente de foco"
 * (ref com o alvo + `useEffect` sem dependências que foca e limpa) passam a usar `useFocoPendente`, de
 * `src/hooks/useFocoPendente.ts`.
 *
 * Teste estático: lê o texto dos arquivos (sem executá-los). O comportamento de cada uso continua coberto,
 * sem mudança, por `SeletorBusca.test.tsx`, `SecaoIndicadores.foco.test.tsx`, `SecaoVinculo.foco.test.tsx`,
 * `EditorFaixas.foco.test.tsx` e `FormularioIndicador.foco.test.tsx`.
 */
const FONTES = import.meta.glob<string>(
  [
    '/src/components/SeletorBusca.tsx',
    '/src/pages/indicadores/FormularioIndicador.tsx',
    '/src/pages/dashboards/SecaoIndicadores.tsx',
    '/src/pages/dashboards/SecaoVinculo.tsx',
    '/src/pages/faixas/EditorFaixas.tsx',
  ],
  { query: '?raw', import: 'default', eager: true },
)

const ARQUIVOS = Object.keys(FONTES).sort()

/** Importa `useFocoPendente` de src/hooks/useFocoPendente (caminho relativo a partir do arquivo). */
const IMPORTA_HOOK = /import\s*\{[^}]*\buseFocoPendente\b[^}]*\}\s*from\s*['"](?:\.\.\/)+hooks\/useFocoPendente['"]/

/** Refs do padrão antigo: `focoPendenteRef` e `focoAposRemoverRef`. */
const REF_ANTIGA = /\b(focoPendenteRef|focoAposRemoverRef)\b/

describe('F1.23 — useFocoPendente no lugar do padrão repetido de "alvo pendente de foco"', () => {
  it('a varredura encontra os 5 arquivos', () => {
    expect(ARQUIVOS).toHaveLength(5)
  })

  it.each(ARQUIVOS)('%s importa useFocoPendente de src/hooks/', (arquivo) => {
    expect(IMPORTA_HOOK.test(FONTES[arquivo]), `${arquivo} deve importar { useFocoPendente } de src/hooks/useFocoPendente`).toBe(true)
  })

  it.each(ARQUIVOS)('%s não mantém mais a ref própria do alvo pendente (focoPendenteRef / focoAposRemoverRef)', (arquivo) => {
    const linhas = FONTES[arquivo].split(/\r?\n/).filter((linha) => REF_ANTIGA.test(linha)).map((linha) => linha.trim())
    expect(linhas).toEqual([])
  })
})
