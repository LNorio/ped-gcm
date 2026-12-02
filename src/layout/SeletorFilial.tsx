import { useRef, useState, type KeyboardEvent } from 'react'
import { Select, type OpcaoSelect } from '../components/Select'
import { TODAS_AS_FILIAIS } from '../sessao/filial'
import type { Filial } from '../types/dominio'
import './SeletorFilial.css'

/** Reexportado por compatibilidade; a fonte é `src/sessao/filial.ts`. */
export { TODAS_AS_FILIAIS }

export interface SeletorFilialProps {
  /** Filiais às quais o usuário tem acesso. */
  filiais: Filial[]
  /** Quando `true`, oferece também a opção "Todas as filiais" (Admin/Validador). */
  todasAsFiliais: boolean
  /** Valor selecionado: `'todas'` ou o código da filial. */
  valor: string
  /** Chamado com `'todas'` ou o código da filial escolhida. */
  onChange: (valor: string) => void
}

/** Teclas que mudam o valor do select fechado no navegador (o `change` delas só destaca a opção). */
const TECLAS_NAVEGACAO = new Set(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'])

function rotuloFilial(filial: Filial) {
  return `${filial.codigo} - ${filial.nome}`
}

/**
 * Seletor de filial do cabeçalho (RF-01).
 *
 * - Acesso a todas as filiais: select com "Todas as filiais" seguida das filiais.
 * - Acesso a várias filiais: select restrito a elas.
 * - Acesso a uma única filial: texto fixo "código - nome", sem select.
 * - Nenhuma filial: não renderiza nada.
 *
 * Troca só ao confirmar (F12.9, M7 — decisão de 02/12/2026): o `change` causado pelo teclado (as setas
 * mudam o valor do select fechado) só destaca a opção, sem chamar `onChange`; Enter confirma (sem chamada
 * se for a filial atual); Escape ou a saída do foco descartam a opção destacada e voltam a `valor`. A
 * escolha com o ponteiro confirma na hora.
 */
export function SeletorFilial({ filiais, todasAsFiliais, valor, onChange }: SeletorFilialProps) {
  // Opção destacada pelo teclado e ainda não confirmada; `null` = nenhuma.
  const [pendente, setPendente] = useState<string | null>(null)
  // `true` entre o keydown de uma tecla de navegação e o keyup: o `change` nesse intervalo veio do teclado.
  const navegandoRef = useRef(false)

  if (!todasAsFiliais && filiais.length === 0) return null

  if (!todasAsFiliais && filiais.length === 1) {
    return (
      <div className="seletor-filial seletor-filial--fixa">
        <span className="visualmente-oculto">Filial</span>
        <span className="seletor-filial__fixa" title="Seu usuário tem acesso somente a esta filial">
          {rotuloFilial(filiais[0])}
        </span>
      </div>
    )
  }

  const opcoes: OpcaoSelect[] = filiais.map((filial) => ({ valor: filial.codigo, rotulo: rotuloFilial(filial) }))
  if (todasAsFiliais) opcoes.unshift({ valor: TODAS_AS_FILIAIS, rotulo: 'Todas as filiais' })

  return (
    <div className="seletor-filial">
      <Select
        rotulo="Filial"
        rotuloOculto
        opcoes={opcoes}
        value={pendente ?? valor}
        onChange={(event) => {
          const novo = event.target.value
          if (navegandoRef.current) {
            setPendente(novo)
            return
          }
          setPendente(null)
          if (novo !== valor) onChange(novo)
        }}
        onKeyDown={(event: KeyboardEvent<HTMLSelectElement>) => {
          if (event.key === 'Enter') {
            navegandoRef.current = false
            if (pendente === null) return
            event.preventDefault()
            setPendente(null)
            if (pendente !== valor) onChange(pendente)
            return
          }
          if (event.key === 'Escape') {
            navegandoRef.current = false
            if (pendente === null) return
            event.preventDefault()
            setPendente(null)
            return
          }
          if (TECLAS_NAVEGACAO.has(event.key)) navegandoRef.current = true
        }}
        onKeyUp={() => {
          navegandoRef.current = false
        }}
        onPointerDown={() => {
          navegandoRef.current = false
        }}
        onMouseDown={() => {
          navegandoRef.current = false
        }}
        onBlur={() => {
          navegandoRef.current = false
          setPendente(null)
        }}
        className="seletor-filial__select"
      />
    </div>
  )
}
