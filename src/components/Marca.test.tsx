import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Marca } from './Marca'
import logoOficial from '../../public/logo-gcm.svg?raw'
import logoColorido from '../../public/logo-gcm-colorido.svg?raw'

describe('F2.3 — Rotas e layout principal (Marca "Comercial Mariano"; tom claro: logo branco para fundos azuis)', () => {
  it('é exposta a leitores de tela como uma única imagem chamada "Comercial Mariano"', () => {
    render(<Marca />)

    const marca = screen.getByRole('img', { name: 'Comercial Mariano' })
    expect(marca).toBeInTheDocument()
    expect(marca).toHaveAccessibleName('Comercial Mariano')
    expect(screen.getAllByRole('img')).toHaveLength(1)
  })

  it('o logo SVG fica oculto da árvore de acessibilidade, não recebe foco e usa o viewBox do logo oficial (0 0 389 80)', () => {
    const { container } = render(<Marca />)

    const svgs = container.querySelectorAll('svg')
    expect(svgs).toHaveLength(1)
    const svg = svgs[0]
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveAttribute('focusable', 'false')
    expect(svg).toHaveAttribute('viewBox', '0 0 389 80')
  })

  it('o SVG não tem <title> que duplique o nome acessível', () => {
    const { container } = render(<Marca />)

    const svg = container.querySelector('svg')
    expect(svg).not.toBeNull()
    expect(svg!.querySelector('title')).toBeNull()
    expect(screen.getByRole('img')).toHaveAccessibleName('Comercial Mariano')
  })

  it('desenha o logo oficial de public/logo-gcm.svg (mesmo traçado), com a cor herdada (currentColor) para seguir o tom', () => {
    const { container } = render(<Marca />)

    const oficial = new DOMParser().parseFromString(logoOficial, 'image/svg+xml')
    const tracadosOficiais = Array.from(oficial.querySelectorAll('path')).map((p) => p.getAttribute('d'))
    expect(tracadosOficiais.length).toBeGreaterThan(0)

    const caminhos = Array.from(container.querySelectorAll('svg path'))
    expect(caminhos.map((p) => p.getAttribute('d'))).toEqual(tracadosOficiais)
    for (const caminho of caminhos) {
      expect(caminho).toHaveAttribute('fill', 'currentColor')
    }
  })

  it('não tem mais o texto "Comercial" / "Mariano" no DOM: o nome vem só do desenho', () => {
    const { container } = render(<Marca />)

    expect(screen.queryByText('Comercial')).not.toBeInTheDocument()
    expect(screen.queryByText('Mariano')).not.toBeInTheDocument()
    expect(screen.queryByText(/Comercial|Mariano/)).not.toBeInTheDocument()
    expect(container.textContent).toBe('')
    expect(screen.getByRole('img')).toHaveAccessibleName('Comercial Mariano')
  })

  // Exceção à regra de não verificar classes: `marca--claro` / `marca--escuro` são a API visual
  // do componente (prop `tom`), e não há outro efeito observável do tom no DOM.
  it('usa o tom "claro" por padrão', () => {
    render(<Marca />)

    const marca = screen.getByRole('img', { name: 'Comercial Mariano' })
    expect(marca).toHaveClass('marca', 'marca--claro')
    expect(marca).not.toHaveClass('marca--escuro')
  })

  it('aceita tom="escuro"', () => {
    render(<Marca tom="escuro" />)

    const marca = screen.getByRole('img', { name: 'Comercial Mariano' })
    expect(marca).toHaveClass('marca', 'marca--escuro')
    expect(marca).not.toHaveClass('marca--claro')
  })

  it('aceita tom="claro" explicitamente', () => {
    render(<Marca tom="claro" />)

    expect(screen.getByRole('img', { name: 'Comercial Mariano' })).toHaveClass('marca--claro')
  })

  it('acrescenta a className extra sem perder as classes próprias', () => {
    render(<Marca className="layout-principal__marca" />)

    const marca = screen.getByRole('img', { name: 'Comercial Mariano' })
    expect(marca).toHaveClass('marca', 'marca--claro', 'layout-principal__marca')
  })

  it('combina tom e className', () => {
    render(<Marca tom="escuro" className="sem-acesso__marca-logo" />)

    const marca = screen.getByRole('img', { name: 'Comercial Mariano' })
    expect(marca).toHaveClass('marca', 'marca--escuro', 'sem-acesso__marca-logo')
  })

  it('não renderiza botões, links nem imagens externas', () => {
    const { container } = render(<Marca />)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()
  })

  it('o tom claro não traz gradiente nem as cores do logo colorido', () => {
    const { container } = render(<Marca />)

    const svg = container.querySelector('svg')!
    expect(svg.querySelector('linearGradient')).toBeNull()
    for (const caminho of Array.from(svg.querySelectorAll('path'))) {
      const fill = (caminho.getAttribute('fill') ?? '').toLowerCase()
      expect(fill).not.toMatch(/^url\(/)
      expect(fill).not.toBe('#696b6d')
      expect(fill).not.toBe('#808485')
    }
  })
})

/** Lê public/logo-gcm-colorido.svg para comparar o desenho renderizado com o arquivo oficial. */
function logoColoridoOficial() {
  const doc = new DOMParser().parseFromString(logoColorido, 'image/svg+xml')
  const gradiente = doc.querySelector('linearGradient')!
  return {
    caminhos: Array.from(doc.querySelectorAll('path')).map((p) => p.getAttribute('d')),
    gradiente: {
      gradientUnits: gradiente.getAttribute('gradientUnits'),
      x1: gradiente.getAttribute('x1'),
      y1: gradiente.getAttribute('y1'),
      x2: gradiente.getAttribute('x2'),
      y2: gradiente.getAttribute('y2'),
      paradas: Array.from(gradiente.querySelectorAll('stop')).map((s) => ({
        offset: s.getAttribute('offset'),
        cor: (s.getAttribute('stop-color') ?? '').toLowerCase(),
      })),
    },
  }
}

/** Id referenciado por um fill `url(#id)`, ou null se o fill não for uma referência. */
function idReferenciado(fill: string | null): string | null {
  const resultado = /^url\(#(.+)\)$/.exec(fill ?? '')
  return resultado ? resultado[1] : null
}

describe('F2.3 — Rotas e layout principal (Marca tom="escuro": logo colorido para fundos claros)', () => {
  it('continua uma única imagem "Comercial Mariano"; o SVG fica oculto, sem foco, sem <title> e com o viewBox do logo colorido (0 0 2475 989)', () => {
    const { container } = render(<Marca tom="escuro" />)

    expect(screen.getAllByRole('img')).toHaveLength(1)
    expect(screen.getByRole('img')).toHaveAccessibleName('Comercial Mariano')

    const svgs = container.querySelectorAll('svg')
    expect(svgs).toHaveLength(1)
    const svg = svgs[0]
    expect(svg).toHaveAttribute('aria-hidden', 'true')
    expect(svg).toHaveAttribute('focusable', 'false')
    expect(svg).toHaveAttribute('viewBox', '0 0 2475 989')
    expect(svg.querySelector('title')).toBeNull()
    expect(container.textContent).toBe('')
    expect(container.querySelector('img')).toBeNull()
  })

  it('desenha o logo de public/logo-gcm-colorido.svg (mesmos traçados, na mesma ordem)', () => {
    const { container } = render(<Marca tom="escuro" />)

    const oficial = logoColoridoOficial()
    expect(oficial.caminhos).toHaveLength(3)

    const caminhos = Array.from(container.querySelectorAll('svg path'))
    expect(caminhos.map((p) => p.getAttribute('d'))).toEqual(oficial.caminhos)
  })

  it('preserva as cores originais: símbolo com o gradiente azul, nome em #696B6D e slogan em #808485, sem currentColor', () => {
    const { container } = render(<Marca tom="escuro" />)

    const svg = container.querySelector('svg')!
    const [simbolo, nome, slogan] = Array.from(svg.querySelectorAll('path'))

    const idGradiente = idReferenciado(simbolo.getAttribute('fill'))
    expect(idGradiente).not.toBeNull()
    const gradiente = Array.from(svg.querySelectorAll('linearGradient')).find(
      (g) => g.getAttribute('id') === idGradiente,
    )
    expect(gradiente).toBeDefined()

    expect((nome.getAttribute('fill') ?? '').toLowerCase()).toBe('#696b6d')
    expect((slogan.getAttribute('fill') ?? '').toLowerCase()).toBe('#808485')

    expect(svg.outerHTML.toLowerCase()).not.toContain('currentcolor')
  })

  it('o gradiente do símbolo é o do arquivo oficial: de #005786 a #007CC2, com a mesma geometria', () => {
    const { container } = render(<Marca tom="escuro" />)

    const svg = container.querySelector('svg')!
    const gradientes = svg.querySelectorAll('linearGradient')
    expect(gradientes).toHaveLength(1)
    const gradiente = gradientes[0]
    const oficial = logoColoridoOficial().gradiente

    expect(oficial.paradas.map((p) => p.cor)).toEqual(['#005786', '#007cc2'])
    expect(gradiente.getAttribute('gradientUnits')).toBe(oficial.gradientUnits)
    expect(gradiente.getAttribute('x1')).toBe(oficial.x1)
    expect(gradiente.getAttribute('y1')).toBe(oficial.y1)
    expect(gradiente.getAttribute('x2')).toBe(oficial.x2)
    expect(gradiente.getAttribute('y2')).toBe(oficial.y2)
    expect(
      Array.from(gradiente.querySelectorAll('stop')).map((s) => ({
        offset: s.getAttribute('offset'),
        cor: (s.getAttribute('stop-color') ?? '').toLowerCase(),
      })),
    ).toEqual(oficial.paradas)
  })

  it('com duas marcas escuras na página, cada uma tem um id de gradiente próprio e o símbolo aponta para o gradiente do próprio SVG', () => {
    const { container } = render(
      <>
        <Marca tom="escuro" />
        <Marca tom="escuro" />
      </>,
    )

    const svgs = Array.from(container.querySelectorAll('svg'))
    expect(svgs).toHaveLength(2)

    const ids = svgs.map((svg) => {
      const gradientes = svg.querySelectorAll('linearGradient')
      expect(gradientes).toHaveLength(1)
      const id = gradientes[0].getAttribute('id')
      expect(id).toBeTruthy()

      const simbolo = svg.querySelector('path')!
      expect(idReferenciado(simbolo.getAttribute('fill'))).toBe(id)
      return id!
    })

    expect(ids[0]).not.toBe(ids[1])
    for (const id of ids) {
      // id único no documento: não colide com a outra marca nem com outros SVGs.
      expect(Array.from(document.querySelectorAll('[id]')).filter((el) => el.id === id)).toHaveLength(1)
    }
  })
})
