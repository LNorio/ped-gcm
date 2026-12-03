import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import {
  DICA_ARQUIVOS,
  LISTA_ARQUIVOS_ESCOLHIDOS,
  MB,
  MENSAGEM_QUANTIDADE,
  ROTULO_ARQUIVOS,
  TEXTO_SOLTAR_ARQUIVOS,
  arquivoFalso,
  mensagemTamanho,
  mensagemTipoNaoAceito,
  soltarArquivos,
} from '../test/arquivosFalsos'
import { CampoArquivos } from './CampoArquivos'

/**
 * F5.23 — `CampoArquivos` (`src/components/CampoArquivos.tsx`), área reutilizável de arquivos, controlada:
 * props `rotulo`, `arquivos: File[]` e `onAlterar(arquivos: File[])`; as regras vêm de `src/utils/arquivos.ts`
 * (`adicionarArquivos`, `formatarTamanhoArquivo`, `ACEITE_ARQUIVOS`).
 * - `<input type="file" multiple accept>` com o `rotulo` como nome acessível e, na descrição acessível
 *   (`aria-describedby`), a dica "JPEG, JPG, PNG ou PDF. Até 5 arquivos de 20 MB cada." e o erro, quando há;
 * - área de arrastar e soltar com o texto "Arraste e solte os arquivos aqui." (o `dragover` é cancelado para
 *   permitir o `drop`);
 * - lista "Arquivos escolhidos" (`role="list"`, só com arquivos) com nome, tamanho em pt-BR e o botão "Remover {nome}";
 * - erros da última adição numa única mensagem anunciada (`role="alert"`), que some na próxima adição sem erro
 *   e ao remover um arquivo;
 * - com 5 arquivos o input fica desabilitado; soltar mais mostra "Envie no máximo 5 arquivos.".
 * Cobertura complementar (03/12/2026): foco ao remover (item que ocupa a posição, o anterior ou o input) e ao
 * completar 5 arquivos (o "Remover" do último); `aria-invalid` com erro; escolher de novo um arquivo removido;
 * soltar só repetidos (sem `onAlterar` nem erro); realce `campo-arquivos__area--arrastando` durante o arraste;
 * enquanto montado, arrastar/soltar arquivos fora da área é cancelado (o navegador não abre o arquivo).
 */
describe('F5.23 — CampoArquivos (área de arquivos: escolher, soltar, remover, erros e limite)', () => {
  /** `applyAccept: false`: o input recebe também os tipos fora do `accept` (como ao escolher "Todos os arquivos"). */
  const usuario = () => userEvent.setup({ delay: null, applyAccept: false })

  function renderizar(iniciais: File[] = []) {
    const onAlterar = vi.fn<(arquivos: File[]) => void>()
    function Controlado() {
      const [arquivos, setArquivos] = useState<File[]>(iniciais)
      return (
        <CampoArquivos
          rotulo={ROTULO_ARQUIVOS}
          arquivos={arquivos}
          onAlterar={(novos) => {
            onAlterar(novos)
            setArquivos(novos)
          }}
        />
      )
    }
    const { unmount } = render(<Controlado />)
    return { onAlterar, unmount }
  }

  const entrada = () => screen.getByLabelText(ROTULO_ARQUIVOS) as HTMLInputElement
  const areaSoltar = () => screen.getByText(TEXTO_SOLTAR_ARQUIVOS)
  const lista = () => screen.getByRole('list', { name: LISTA_ARQUIVOS_ESCOLHIDOS })
  const nomesNaLista = () => within(lista()).getAllByRole('listitem').map((item) => item.textContent ?? '')

  it('input de arquivo múltiplo com o rótulo, accept com as extensões aceitas, a dica na descrição acessível e a área de soltar; sem arquivos, sem lista nem erro', () => {
    renderizar()

    expect(entrada()).toHaveAttribute('type', 'file')
    expect(entrada()).toHaveAttribute('multiple')
    const aceite = entrada().getAttribute('accept') ?? ''
    for (const extensao of ['.jpeg', '.jpg', '.png', '.pdf']) expect(aceite).toContain(extensao)
    expect(aceite).not.toContain('.svg')
    expect(aceite).not.toContain('image/svg+xml')
    expect(screen.getByText(DICA_ARQUIVOS)).toBeInTheDocument()
    expect(entrada()).toHaveAccessibleDescription(expect.stringContaining(DICA_ARQUIVOS))
    expect(areaSoltar()).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: LISTA_ARQUIVOS_ESCOLHIDOS })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(entrada()).toBeEnabled()
  })

  it('escolher arquivos válidos: avisa onAlterar e lista cada um com nome, tamanho em pt-BR e "Remover {nome}"', async () => {
    const user = usuario()
    const { onAlterar } = renderizar()
    const pdf = arquivoFalso('layout.pdf', 123456)
    const png = arquivoFalso('tela.png', 1.5 * MB)

    await user.upload(entrada(), [pdf, png])

    expect(onAlterar).toHaveBeenLastCalledWith([pdf, png])
    const itens = nomesNaLista()
    expect(itens).toHaveLength(2)
    expect(itens[0]).toContain('layout.pdf')
    expect(itens[0]).toContain('120,6 KB')
    expect(itens[1]).toContain('tela.png')
    expect(itens[1]).toContain('1,5 MB')
    expect(within(lista()).getByRole('button', { name: 'Remover layout.pdf' })).toBeInTheDocument()
    expect(within(lista()).getByRole('button', { name: 'Remover tela.png' })).toBeInTheDocument()
  })

  it('escolher um tipo não aceito: recusa o arquivo e mostra o erro anunciado e na descrição do campo; a próxima escolha sem erro apaga a mensagem', async () => {
    const user = usuario()
    renderizar()

    await user.upload(entrada(), [arquivoFalso('planilha.xlsx')])

    expect(screen.getByRole('alert')).toHaveTextContent(mensagemTipoNaoAceito('planilha.xlsx'))
    expect(entrada()).toHaveAccessibleDescription(expect.stringContaining(mensagemTipoNaoAceito('planilha.xlsx')))
    expect(screen.queryByRole('list', { name: LISTA_ARQUIVOS_ESCOLHIDOS })).not.toBeInTheDocument()

    await user.upload(entrada(), [arquivoFalso('layout.pdf')])

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(nomesNaLista()).toHaveLength(1)
  })

  it('escolher ou soltar um SVG (.svg ou .SVG): recusa com a mensagem de tipo e não o lista', async () => {
    const user = usuario()
    renderizar()

    await user.upload(entrada(), [arquivoFalso('logo.svg')])

    expect(screen.getByRole('alert')).toHaveTextContent(mensagemTipoNaoAceito('logo.svg'))
    expect(screen.queryByRole('list', { name: LISTA_ARQUIVOS_ESCOLHIDOS })).not.toBeInTheDocument()

    soltarArquivos(areaSoltar(), [arquivoFalso('MAPA.SVG')])

    expect(screen.getByRole('alert')).toHaveTextContent(mensagemTipoNaoAceito('MAPA.SVG'))
    expect(screen.queryByRole('list', { name: LISTA_ARQUIVOS_ESCOLHIDOS })).not.toBeInTheDocument()
  })

  it('soltar arquivos na área: os válidos entram e os inválidos (tipo e mais de 20 MB) aparecem juntos na mesma mensagem; o dragover é cancelado para permitir soltar', () => {
    const { onAlterar } = renderizar()
    const valido = arquivoFalso('foto.JPG')

    expect(fireEvent.dragOver(areaSoltar(), { dataTransfer: { files: [], types: ['Files'] } })).toBe(false)
    soltarArquivos(areaSoltar(), [arquivoFalso('video.mp4'), valido, arquivoFalso('grande.pdf', 21 * MB)])

    expect(onAlterar).toHaveBeenLastCalledWith([valido])
    expect(nomesNaLista()[0]).toContain('foto.JPG')
    const alerta = screen.getByRole('alert')
    expect(alerta).toHaveTextContent(mensagemTipoNaoAceito('video.mp4'))
    expect(alerta).toHaveTextContent(mensagemTamanho('grande.pdf'))
  })

  it('"Remover {nome}" tira só aquele arquivo, avisa onAlterar e apaga o erro exibido', async () => {
    const user = usuario()
    const a = arquivoFalso('a.pdf')
    const b = arquivoFalso('b.png')
    const { onAlterar } = renderizar([a, b])
    await user.upload(entrada(), [arquivoFalso('x.txt')])
    expect(screen.getByRole('alert')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Remover a.pdf' }))

    expect(onAlterar).toHaveBeenLastCalledWith([b])
    expect(nomesNaLista()).toHaveLength(1)
    expect(nomesNaLista()[0]).toContain('b.png')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('limite de 5: escolher 6 de uma vez guarda os 5 primeiros e avisa "Envie no máximo 5 arquivos."; com 5 o input fica desabilitado e soltar mais repete o aviso; remover um reabilita', async () => {
    const user = usuario()
    const { onAlterar } = renderizar()
    const seis = ['1.pdf', '2.pdf', '3.pdf', '4.pdf', '5.pdf', '6.pdf'].map((nome) => arquivoFalso(nome))

    await user.upload(entrada(), seis)

    expect(onAlterar).toHaveBeenLastCalledWith(seis.slice(0, 5))
    expect(nomesNaLista()).toHaveLength(5)
    expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_QUANTIDADE)
    expect(entrada()).toBeDisabled()

    soltarArquivos(areaSoltar(), [arquivoFalso('7.pdf')])

    expect(nomesNaLista()).toHaveLength(5)
    expect(screen.getByRole('alert')).toHaveTextContent(MENSAGEM_QUANTIDADE)

    await user.click(screen.getByRole('button', { name: 'Remover 1.pdf' }))

    expect(entrada()).toBeEnabled()
  })

  it('foco ao remover: vai para o "Remover" do item que ocupa a posição; se era o último, para o do anterior; sem itens, para o input', async () => {
    const user = usuario()
    renderizar([arquivoFalso('a.pdf'), arquivoFalso('b.pdf'), arquivoFalso('c.pdf')])

    await user.click(screen.getByRole('button', { name: 'Remover b.pdf' }))
    expect(screen.getByRole('button', { name: 'Remover c.pdf' })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Remover c.pdf' }))
    expect(screen.getByRole('button', { name: 'Remover a.pdf' })).toHaveFocus()

    await user.click(screen.getByRole('button', { name: 'Remover a.pdf' }))
    expect(entrada()).toHaveFocus()
  })

  it('escolha que completa 5 arquivos: o foco vai para o "Remover {nome}" do último item (o input fica desabilitado)', async () => {
    const user = usuario()
    renderizar(['1.pdf', '2.pdf', '3.pdf'].map((nome) => arquivoFalso(nome)))

    await user.upload(entrada(), [arquivoFalso('4.pdf'), arquivoFalso('5.pdf')])

    expect(entrada()).toBeDisabled()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remover 5.pdf' })).toHaveFocus())
  })

  it('aria-invalid="true" no input só enquanto há erro', async () => {
    const user = usuario()
    renderizar()
    expect(entrada()).not.toHaveAttribute('aria-invalid')

    await user.upload(entrada(), [arquivoFalso('planilha.xlsx')])
    expect(entrada()).toHaveAttribute('aria-invalid', 'true')

    await user.upload(entrada(), [arquivoFalso('layout.pdf')])
    expect(entrada()).not.toHaveAttribute('aria-invalid')
  })

  it('remover e escolher de novo o mesmo arquivo pelo input: ele entra de novo', async () => {
    const user = usuario()
    const { onAlterar } = renderizar()
    const pdf = arquivoFalso('layout.pdf')
    await user.upload(entrada(), [pdf])
    await user.click(screen.getByRole('button', { name: 'Remover layout.pdf' }))

    await user.upload(entrada(), [pdf])

    expect(onAlterar).toHaveBeenLastCalledWith([pdf])
    expect(nomesNaLista()).toHaveLength(1)
    expect(nomesNaLista()[0]).toContain('layout.pdf')
  })

  it('soltar só arquivos já escolhidos (mesmo nome e tamanho): onAlterar não é chamado e não aparece erro', () => {
    const { onAlterar } = renderizar([arquivoFalso('a.pdf', 2048)])

    soltarArquivos(areaSoltar(), [arquivoFalso('a.pdf', 2048)])

    expect(onAlterar).not.toHaveBeenCalled()
    expect(nomesNaLista()).toHaveLength(1)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('realce durante o arraste: a área ganha "campo-arquivos__area--arrastando" no dragenter/dragover e perde ao soltar ou ao sair', () => {
    renderizar()
    const area = areaSoltar().closest('.campo-arquivos__area') as HTMLElement
    const dataTransfer = { files: [], types: ['Files'] }
    const ARRASTANDO = 'campo-arquivos__area--arrastando'

    fireEvent.dragEnter(area, { dataTransfer })
    expect(area).toHaveClass(ARRASTANDO)
    fireEvent.dragLeave(area, { dataTransfer, relatedTarget: document.body })
    expect(area).not.toHaveClass(ARRASTANDO)

    fireEvent.dragOver(area, { dataTransfer })
    expect(area).toHaveClass(ARRASTANDO)
    fireEvent.drop(area, { dataTransfer })
    expect(area).not.toHaveClass(ARRASTANDO)
  })

  it('arrastar e soltar arquivos fora da área é cancelado enquanto o campo está montado (sem adicionar); depois de desmontar, não', () => {
    const { onAlterar, unmount } = renderizar()
    const dataTransfer = () => ({ files: [arquivoFalso('fora.pdf')], types: ['Files'] })
    const fora = document.createElement('div')
    document.body.appendChild(fora)

    expect(fireEvent.dragOver(window, { dataTransfer: dataTransfer() })).toBe(false)
    expect(fireEvent.drop(window, { dataTransfer: dataTransfer() })).toBe(false)
    expect(fireEvent.dragOver(fora, { dataTransfer: dataTransfer() })).toBe(false)
    expect(fireEvent.drop(fora, { dataTransfer: dataTransfer() })).toBe(false)
    expect(onAlterar).not.toHaveBeenCalled()
    expect(screen.queryByRole('list', { name: LISTA_ARQUIVOS_ESCOLHIDOS })).not.toBeInTheDocument()

    unmount()

    expect(fireEvent.dragOver(window, { dataTransfer: dataTransfer() })).toBe(true)
    expect(fireEvent.drop(fora, { dataTransfer: dataTransfer() })).toBe(true)
    fora.remove()
  })
})
