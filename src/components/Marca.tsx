import { useId } from 'react'
import './Marca.css'
import { MARCA_TRACADO } from './marcaTracado'
import { MARCA_COLORIDA_NOME, MARCA_COLORIDA_SIMBOLO, MARCA_COLORIDA_SLOGAN } from './marcaColoridaTracado'

export type TomMarca = 'claro' | 'escuro'

export interface MarcaProps {
  /**
   * `claro` (padrão): logo branco (public/logo-gcm.svg), para fundos azuis (login, cabeçalho).
   * `escuro`: logo colorido (public/logo-gcm-colorido.svg), para fundos claros (cartões).
   */
  tom?: TomMarca
  className?: string
}

/**
 * Logo oficial "Comercial Mariano" desenhado em SVG inline, sem imagens externas.
 * - Tom claro: traçado de `marcaTracado.ts` com `currentColor` (segue a cor do contexto).
 * - Tom escuro: traçados de `marcaColoridaTracado.ts` com as cores originais do logo colorido.
 * Exposto a leitores de tela como uma única imagem nomeada; o SVG em si fica oculto.
 */
export function Marca({ tom = 'claro', className }: MarcaProps) {
  const classes = ['marca', `marca--${tom}`]
  if (className) classes.push(className)

  return (
    <div className={classes.join(' ')} role="img" aria-label="Comercial Mariano">
      {tom === 'escuro' ? <LogoColorido /> : <LogoBranco />}
    </div>
  )
}

function LogoBranco() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 389 80" className="marca__logo">
      <path d={MARCA_TRACADO} fill="currentColor" fillRule="evenodd" />
    </svg>
  )
}

function LogoColorido() {
  // Id próprio por instância (duas marcas na página não repetem ids); só caracteres seguros em url(#...).
  const idGradiente = `marca-gradiente-${useId().replace(/[^A-Za-z0-9_-]/g, '-')}`

  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 2475 989" className="marca__logo">
      <defs>
        <linearGradient id={idGradiente} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1007" y2="0">
          <stop offset="0" stopColor="#005786" />
          <stop offset="1" stopColor="#007CC2" />
        </linearGradient>
      </defs>
      <path d={MARCA_COLORIDA_SIMBOLO} fill={`url(#${idGradiente})`} />
      <path d={MARCA_COLORIDA_NOME} fill="#696B6D" />
      <path d={MARCA_COLORIDA_SLOGAN} fill="#808485" />
    </svg>
  )
}
