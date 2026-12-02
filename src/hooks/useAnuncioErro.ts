import { useState, type ChangeEvent, type FocusEvent } from 'react'

interface ManipuladoresCampo<T extends HTMLElement> {
  onChange?: (evento: ChangeEvent<T>) => void
  onBlur?: (evento: FocusEvent<T>) => void
}

/**
 * Decide se o erro de um campo é anunciado (`role="alert"`) (F12.8, M10/M11):
 * - com `anunciarErro=false`, nunca é anunciado (o formulário controla o único alerta);
 * - depois que o usuário edita o campo, o erro deixa de ser anunciado enquanto o foco estiver nele
 *   (a validação em tempo real não é lida a cada tecla) e volta a ser anunciado no blur.
 *
 * Devolve `anunciar` e os manipuladores `onChange`/`onBlur` que envolvem os recebidos nas props.
 */
export function useAnuncioErro<T extends HTMLElement>(
  anunciarErro: boolean,
  { onChange, onBlur }: ManipuladoresCampo<T>,
) {
  const [editando, setEditando] = useState(false)

  return {
    anunciar: anunciarErro && !editando,
    onChange: (evento: ChangeEvent<T>) => {
      if (evento.currentTarget === document.activeElement) setEditando(true)
      onChange?.(evento)
    },
    onBlur: (evento: FocusEvent<T>) => {
      setEditando(false)
      onBlur?.(evento)
    },
  }
}
