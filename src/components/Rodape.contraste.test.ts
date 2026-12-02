import { describe, expect, it } from 'vitest'
import tema from '../estilos/tema.css?raw'
import rodape from './Rodape.css?raw'

/**
 * F12.10 (RNF-05, item de prioridade baixa da revisão de acessibilidade de 24/11/2026) — contraste do rodapé
 * do login. O rodapé claro (`<Rodape tom="claro" />`, classe `.rodape--claro` em `Rodape.css`) fica sobre o
 * degradê azul da tela pública (`--gradiente-login`, em `tema.css`); com `rgba(255, 255, 255, 0.85)` o
 * contraste no ponto mais claro do degradê (#2F7FCF) era 3,46:1. Mínimo exigido: 4,5:1 (texto normal, 14 px).
 *
 * O teste lê as cores declaradas (o token ou a cor literal de `color` em `.rodape--claro`, resolvendo
 * `var(--…)` pelo `tema.css`) e calcula o contraste:
 * - se `.rodape--claro` declara um fundo próprio de cor única (`background` ou `background-color`), contra ele;
 * - senão, contra cada cor do `--gradiente-login` (pior caso).
 * A cor do texto com transparência é composta sobre o fundo antes do cálculo.
 */

type Rgba = { r: number; g: number; b: number; a: number }

const CORES_NOMEADAS: Record<string, string> = { white: '#ffffff', black: '#000000' }

function variaveisDoTema(): Map<string, string> {
  const mapa = new Map<string, string>()
  for (const [, nome, valor] of tema.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    if (!mapa.has(nome)) mapa.set(nome, valor.trim())
  }
  return mapa
}

function resolverVariaveis(valor: string, variaveis: Map<string, string>, profundidade = 0): string {
  if (profundidade > 10) throw new Error(`Referência circular ao resolver ${valor}`)
  const resolvido = valor.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]+))?\)/g, (_, nome: string, reserva?: string) => {
    const encontrado = variaveis.get(nome) ?? reserva
    if (encontrado === undefined) throw new Error(`Variável CSS não encontrada no tema: ${nome}`)
    return encontrado
  })
  return resolvido.includes('var(') ? resolverVariaveis(resolvido, variaveis, profundidade + 1) : resolvido
}

function lerCor(texto: string): Rgba {
  const valor = (CORES_NOMEADAS[texto.trim().toLowerCase()] ?? texto).trim()
  const hex = /^#([0-9a-f]{3,8})$/i.exec(valor)
  if (hex) {
    let digitos = hex[1]
    if (digitos.length === 3 || digitos.length === 4) digitos = [...digitos].map((d) => d + d).join('')
    const n = (i: number) => parseInt(digitos.slice(i, i + 2), 16)
    return { r: n(0), g: n(2), b: n(4), a: digitos.length === 8 ? n(6) / 255 : 1 }
  }
  const funcao = /^rgba?\(([^)]+)\)$/i.exec(valor)
  if (funcao) {
    const partes = funcao[1].split(/[\s,/]+/).filter(Boolean)
    const canal = (p: string) => (p.endsWith('%') ? (parseFloat(p) / 100) * 255 : parseFloat(p))
    const alfa = partes[3] === undefined ? 1 : partes[3].endsWith('%') ? parseFloat(partes[3]) / 100 : parseFloat(partes[3])
    return { r: canal(partes[0]), g: canal(partes[1]), b: canal(partes[2]), a: alfa }
  }
  throw new Error(`Cor não reconhecida: ${valor}`)
}

function coresDoTexto(texto: string): Rgba[] {
  return (texto.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)|\bwhite\b|\bblack\b/gi) ?? []).map(lerCor)
}

function compor(frente: Rgba, fundo: Rgba): Rgba {
  const a = frente.a
  return { r: frente.r * a + fundo.r * (1 - a), g: frente.g * a + fundo.g * (1 - a), b: frente.b * a + fundo.b * (1 - a), a: 1 }
}

function luminancia({ r, g, b }: Rgba): number {
  const linear = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

function contraste(a: Rgba, b: Rgba): number {
  const [claro, escuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x)
  return (claro + 0.05) / (escuro + 0.05)
}

function blocoRodapeClaro(): string {
  const bloco = /\.rodape--claro\s*\{([^}]*)\}/.exec(rodape)
  if (!bloco) throw new Error('Regra .rodape--claro não encontrada em Rodape.css')
  return bloco[1]
}

function declaracao(bloco: string, propriedade: string): string | null {
  const encontrada = new RegExp(`(?:^|;|\\s)${propriedade}\\s*:\\s*([^;]+);`).exec(bloco)
  return encontrada ? encontrada[1].trim() : null
}

describe('F12.10 — Contraste do rodapé do login (mínimo 4,5:1)', () => {
  const variaveis = variaveisDoTema()

  function fundos(): Rgba[] {
    const bloco = blocoRodapeClaro()
    const fundoProprio = declaracao(bloco, 'background-color') ?? declaracao(bloco, 'background')
    if (fundoProprio) {
      const cores = coresDoTexto(resolverVariaveis(fundoProprio, variaveis))
      if (cores.length === 1 && cores[0].a === 1) return cores
      if (cores.length > 1) return cores
    }
    const gradiente = variaveis.get('--gradiente-login')
    if (!gradiente) throw new Error('--gradiente-login não encontrado em tema.css')
    return coresDoTexto(resolverVariaveis(gradiente, variaveis))
  }

  function corDoTexto(): Rgba {
    const cor = declaracao(blocoRodapeClaro(), 'color')
    if (!cor) throw new Error('.rodape--claro sem a propriedade color')
    return lerCor(resolverVariaveis(cor, variaveis))
  }

  it('o rodapé claro declara a cor do texto e há ao menos um fundo para comparar', () => {
    expect(corDoTexto()).toBeDefined()
    expect(fundos().length).toBeGreaterThan(0)
  })

  it('o texto do rodapé claro tem contraste de pelo menos 4,5:1 com todo o fundo em que aparece', () => {
    const texto = corDoTexto()
    const piores = fundos().map((fundo) => contraste(compor(texto, fundo), fundo))

    expect(Math.min(...piores)).toBeGreaterThanOrEqual(4.5)
  })
})
