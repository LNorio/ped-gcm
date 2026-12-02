import './ErroCampo.css'

export interface ErroCampoProps {
  /** Mensagem de validação. Quando vazia, nula ou indefinida, nada é renderizado. */
  mensagem?: string | null
  /** Id para ser referenciado pelo `aria-describedby` do controle. */
  id?: string
  /**
   * Com `false`, a mensagem fica sem `role="alert"`: é lida com o campo (pelo `aria-describedby`),
   * sem ser anunciada sozinha. Padrão: `true` (F12.8).
   */
  anunciar?: boolean
}

/**
 * Mensagem de erro de um campo de formulário, anunciada como alerta por leitores de tela
 * (exceto com `anunciar={false}`).
 */
export function ErroCampo({ mensagem, id, anunciar = true }: ErroCampoProps) {
  if (!mensagem) return null

  return (
    <p id={id} role={anunciar ? 'alert' : undefined} className="erro-campo">
      {mensagem}
    </p>
  )
}
