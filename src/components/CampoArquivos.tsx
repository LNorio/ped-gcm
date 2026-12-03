import { useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { useFocoPendente } from '../hooks/useFocoPendente'
import { ACEITE_ARQUIVOS, MAXIMO_ARQUIVOS, adicionarArquivos, formatarTamanhoArquivo } from '../utils/arquivos'
import { Botao } from './Botao'
import { ErroCampo } from './ErroCampo'
import './Campo.css'
import './CampoArquivos.css'

export interface CampoArquivosProps {
  /** Texto do rótulo, associado ao input de arquivos. */
  rotulo: string
  /** Arquivos escolhidos (componente controlado). */
  arquivos: File[]
  /** Chamado com a nova lista ao adicionar (escolher ou soltar) ou remover arquivos. */
  onAlterar: (arquivos: File[]) => void
  /** Id do input; gerado quando não informado. */
  id?: string
}

const DICA = 'JPEG, JPG, PNG ou PDF. Até 5 arquivos de 20 MB cada.'

function mesmaLista(a: File[], b: File[]): boolean {
  return a.length === b.length && a.every((arquivo, indice) => arquivo === b[indice])
}

/** Indica se o arraste/soltura carrega arquivos (e não, por exemplo, texto selecionado). */
function temArquivos(dados: DataTransfer | null | undefined): boolean {
  if (!dados) return false
  if (Array.from(dados.types ?? []).includes('Files')) return true
  return (dados.files?.length ?? 0) > 0
}

/**
 * Área de arquivos (F5.23): escolher pelo input ou arrastar e soltar, listar com tamanho e remover.
 * As regras de tipo, tamanho e quantidade vêm de `src/utils/arquivos.ts`; os erros da última adição
 * aparecem juntos numa única mensagem anunciada, que some na próxima adição sem erro ou ao remover.
 *
 * Foco (padrão F12.1, A4): "Remover {nome}" leva o foco ao "Remover" do item que passa a ocupar a posição
 * (ou do anterior, se era o último); sem itens restantes, ao input. Assim o foco nunca cai no `<body>`.
 * Quando uma escolha pelo input completa o limite de arquivos, o input fica desabilitado e o foco vai ao
 * "Remover" do último item.
 *
 * Enquanto montado, arquivos soltos fora da área de soltar são ignorados (o navegador não os abre, o que
 * faria o formulário se perder) e não são adicionados.
 */
export function CampoArquivos({ rotulo, arquivos, onAlterar, id: idInformado }: CampoArquivosProps) {
  const idGerado = useId()
  const id = idInformado ?? idGerado
  const idDica = `${id}-dica`
  const idErro = `${id}-erro`
  const idLista = `${id}-lista`

  const [erro, setErro] = useState<string | null>(null)
  const [arrastando, setArrastando] = useState(false)
  const entradaRef = useRef<HTMLInputElement>(null)
  const listaRef = useRef<HTMLUListElement>(null)
  const areaRef = useRef<HTMLDivElement>(null)
  const focoPendente = useFocoPendente()
  const reforcoFocoRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cheio = arquivos.length >= MAXIMO_ARQUIVOS

  // Arquivo solto fora da área: impede que o navegador o abra (e o formulário se perca).
  useEffect(() => {
    function ignorarForaDaArea(evento: globalThis.DragEvent) {
      if (!temArquivos(evento.dataTransfer)) return
      const alvo = evento.target
      if (alvo instanceof Node && areaRef.current?.contains(alvo)) return
      evento.preventDefault()
      if (evento.dataTransfer) evento.dataTransfer.dropEffect = 'none'
    }
    window.addEventListener('dragover', ignorarForaDaArea)
    window.addEventListener('drop', ignorarForaDaArea)
    return () => {
      window.removeEventListener('dragover', ignorarForaDaArea)
      window.removeEventListener('drop', ignorarForaDaArea)
    }
  }, [])

  // Cancela o reforço de foco pendente ao desmontar.
  useEffect(
    () => () => {
      if (reforcoFocoRef.current !== null) clearTimeout(reforcoFocoRef.current)
    },
    [],
  )

  function ultimoRemover(): HTMLButtonElement | undefined {
    const botoes = listaRef.current?.querySelectorAll<HTMLButtonElement>('.campo-arquivos__remover')
    return botoes?.[botoes.length - 1]
  }

  /** Adiciona os arquivos e devolve a nova lista, ou `null` se nada mudou. */
  function adicionar(novos: File[]): File[] | null {
    const resultado = adicionarArquivos(arquivos, novos)
    setErro(resultado.erros.length > 0 ? resultado.erros.join(' ') : null)
    if (mesmaLista(resultado.arquivos, arquivos)) return null
    onAlterar(resultado.arquivos)
    return resultado.arquivos
  }

  function aoEscolher(evento: ChangeEvent<HTMLInputElement>) {
    const novos = Array.from(evento.target.files ?? [])
    // Limpa o valor para permitir escolher de novo o mesmo arquivo depois de removê-lo.
    evento.target.value = ''
    if (novos.length === 0) return
    const lista = adicionar(novos)
    // O input fica desabilitado ao completar o limite; o foco vai ao "Remover" do último item.
    // Depois do `change`, o navegador devolve o foco ao input (que fecha o seletor de arquivos); como ele
    // está desabilitado, o foco cairia no <body>: um reforço logo em seguida recoloca o foco no botão.
    if (lista && lista.length >= MAXIMO_ARQUIVOS) {
      focoPendente.agendar(() => {
        if (reforcoFocoRef.current !== null) clearTimeout(reforcoFocoRef.current)
        reforcoFocoRef.current = setTimeout(() => {
          reforcoFocoRef.current = null
          const ativo = document.activeElement
          if (ativo === null || ativo === document.body || ativo === entradaRef.current) ultimoRemover()?.focus()
        }, 0)
        return ultimoRemover()
      })
    }
  }

  function aoArrastarSobre(evento: DragEvent<HTMLDivElement>) {
    evento.preventDefault()
    if (evento.dataTransfer) evento.dataTransfer.dropEffect = 'copy'
    setArrastando(true)
  }

  function aoSairDoArraste(evento: DragEvent<HTMLDivElement>) {
    // Ignora a saída para um elemento interno da própria área.
    const destino = evento.relatedTarget
    if (destino instanceof Node && evento.currentTarget.contains(destino)) return
    setArrastando(false)
  }

  function aoSoltar(evento: DragEvent<HTMLDivElement>) {
    evento.preventDefault()
    setArrastando(false)
    adicionar(Array.from(evento.dataTransfer?.files ?? []))
  }

  function remover(indice: number) {
    setErro(null)
    const restantes = arquivos.length - 1
    focoPendente.agendar(() => {
      if (restantes === 0) return entradaRef.current
      const botoes = listaRef.current?.querySelectorAll<HTMLButtonElement>('.campo-arquivos__remover')
      return botoes?.[Math.min(indice, restantes - 1)] ?? entradaRef.current
    })
    onAlterar(arquivos.filter((_, posicao) => posicao !== indice))
  }

  const descricoes = [idDica]
  if (erro) descricoes.push(idErro)

  const classesArea = ['campo-arquivos__area']
  if (arrastando) classesArea.push('campo-arquivos__area--arrastando')
  if (erro) classesArea.push('campo-arquivos__area--invalida')
  if (cheio) classesArea.push('campo-arquivos__area--desabilitada')

  return (
    <div className="campo campo-arquivos">
      <label className="campo__rotulo" htmlFor={id}>
        {rotulo}
      </label>
      <div
        ref={areaRef}
        className={classesArea.join(' ')}
        onDragEnter={aoArrastarSobre}
        onDragOver={aoArrastarSobre}
        onDragLeave={aoSairDoArraste}
        onDrop={aoSoltar}
      >
        {/*
          Botão visual (no padrão do Botao contorno) que abre o seletor do input. Fica fora da árvore de
          acessibilidade e da ordem de tabulação: quem usa teclado ou leitor de tela chega ao próprio input
          (visualmente oculto, mas focável), cujo nome acessível continua sendo o rótulo do campo.
        */}
        <Botao
          variante="contorno"
          tamanho="pequeno"
          className="campo-arquivos__botao"
          tabIndex={-1}
          aria-hidden="true"
          disabled={cheio}
          onMouseDown={(evento) => evento.preventDefault()}
          onClick={() => {
            entradaRef.current?.focus({ preventScroll: true })
            entradaRef.current?.click()
          }}
        >
          Escolher arquivos
        </Botao>
        <p className="campo-arquivos__texto">Arraste e solte os arquivos aqui.</p>
        <input
          ref={entradaRef}
          id={id}
          type="file"
          multiple
          accept={ACEITE_ARQUIVOS}
          className="campo-arquivos__entrada"
          disabled={cheio}
          aria-invalid={erro ? true : undefined}
          aria-describedby={descricoes.join(' ')}
          onChange={aoEscolher}
        />
      </div>
      <p id={idDica} className="campo__dica">
        {DICA}
      </p>
      <ErroCampo id={idErro} mensagem={erro} />
      {arquivos.length > 0 ? (
        <>
          <span id={idLista} className="visualmente-oculto">
            Arquivos escolhidos
          </span>
          <ul ref={listaRef} className="campo-arquivos__lista" aria-labelledby={idLista}>
            {arquivos.map((arquivo, indice) => (
              <li key={`${indice}-${arquivo.name}-${arquivo.size}`} className="campo-arquivos__item">
                <span className="campo-arquivos__nome">{arquivo.name}</span>
                <span className="campo-arquivos__tamanho">{formatarTamanhoArquivo(arquivo.size)}</span>
                <Botao
                  variante="link"
                  tamanho="pequeno"
                  className="campo-arquivos__remover"
                  aria-label={`Remover ${arquivo.name}`}
                  onClick={() => remover(indice)}
                >
                  Remover
                </Botao>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  )
}
