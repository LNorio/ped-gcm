import { render, screen, within } from '@testing-library/react'
import { usuarioRapido } from '../../test/usuario'
import { describe, expect, it, vi } from 'vitest'
import { abrirMenuAcoes, escolherAcao, itensDoMenuAcoes } from '../../test/menuAcoes'
import {
  NOMES_TIPOS_FIXOS,
  TIPOS_FIXOS_API,
  TIPO_LOGISTICA_API,
  TIPO_MARKETING_API,
  rotuloAcoesTipo,
  tipoDominio,
  tiposDominio,
} from '../../test/tiposFalsos'
import type { TipoApontamento } from '../../types/dominio'
import { TabelaTipos, type TabelaTiposProps } from './TabelaTipos'

const TIPOS: TipoApontamento[] = tiposDominio()
const LOGISTICA = tipoDominio(TIPO_LOGISTICA_API)
const MARKETING = tipoDominio(TIPO_MARKETING_API)

/** Índices das colunas: Nome, Origem, Grupos vinculados, Apontamentos, Ações. */
const COL = { nome: 0, origem: 1, grupos: 2, apontamentos: 3, acoes: 4 } as const

describe('F3.2 — TabelaTipos (tabela da listagem de tipos)', () => {
  function renderizar(props: Partial<TabelaTiposProps> = {}) {
    const onEditar = props.onEditar ?? vi.fn<(tipo: TipoApontamento) => void>()
    const onExcluir = props.onExcluir ?? vi.fn<(tipo: TipoApontamento) => void>()
    render(
      <TabelaTipos
        tipos={props.tipos ?? TIPOS}
        podeEditar={props.podeEditar ?? true}
        podeExcluir={props.podeExcluir ?? true}
        onEditar={onEditar}
        onExcluir={onExcluir}
        textoVazio={props.textoVazio}
      />,
    )
    return { onEditar, onExcluir }
  }

  function tabela() {
    return screen.getByRole('table', { name: 'Tipos de apontamento' })
  }

  function linhasDeDados() {
    return within(tabela()).getAllByRole('row').slice(1)
  }

  function linhaDoTipo(nome: string): HTMLElement {
    const linha = screen.getByRole('cell', { name: nome }).closest('tr')
    if (!linha) throw new Error(`Linha do tipo "${nome}" não encontrada`)
    return linha
  }

  function celula(nome: string, coluna: number): HTMLElement {
    return within(linhaDoTipo(nome)).getAllByRole('cell')[coluna]
  }

  it('tabela "Tipos de apontamento" com as colunas Nome, Origem, Grupos vinculados, Apontamentos e Ações; tipos na ordem recebida; origem em etiqueta (Fixo neutro, Personalizado info); apontamentos inclusive zero; um menu por linha, sem "Sem ações" nem travessão', () => {
    renderizar()

    expect(within(tabela()).getAllByRole('columnheader').map((coluna) => coluna.textContent)).toEqual([
      'Nome',
      'Origem',
      'Grupos vinculados',
      'Apontamentos',
      'Ações',
    ])
    expect(linhasDeDados().map((linha) => within(linha).getAllByRole('cell')[COL.nome].textContent)).toEqual([
      ...NOMES_TIPOS_FIXOS,
      'Logística',
      'Marketing',
    ])
    expect(within(linhaDoTipo('Comercial')).getByText('Fixo')).toHaveClass('etiqueta', 'etiqueta--neutro')
    expect(within(linhaDoTipo('Logística')).getByText('Personalizado')).toHaveClass('etiqueta', 'etiqueta--info')
    expect(celula('Comercial', COL.apontamentos)).toHaveTextContent(/^7$/)
    expect(celula('Recursos Humanos', COL.apontamentos)).toHaveTextContent(/^0$/)
    expect(celula('Marketing', COL.apontamentos)).toHaveTextContent(/^3$/)
    for (const tipo of TIPOS) {
      const acoes = celula(tipo.nome, COL.acoes)
      expect(within(acoes).getByRole('button', { name: rotuloAcoesTipo(tipo.nome) })).toBeInTheDocument()
      expect(within(acoes).queryByText('Sem ações')).not.toBeInTheDocument()
      expect(within(acoes).queryByText('—')).not.toBeInTheDocument()
    }
  })

  it('coluna "Grupos vinculados" (RF-12): grupos em etiquetas na ordem da API; "1 usuário vinculado"/"{n} usuários vinculados"; só usuários sem "Nenhum grupo"; sem vínculos (vazios ou null) só "Nenhum grupo"', () => {
    renderizar({ tipos: [...TIPOS, { ...tipoDominio(TIPOS_FIXOS_API[0]), id: 99, nome: 'Sem vínculos', grupos: null, usuarios: null }] })

    const grupos = within(celula('Comercial', COL.grupos)).getAllByText(/^DEF_/)
    expect(grupos.map((grupo) => grupo.textContent)).toEqual(['DEF_OPERADOR DE CAIXA', 'DEF_GERENTE DE LOJA'])
    for (const grupo of grupos) expect(grupo).toHaveClass('etiqueta')
    expect(within(celula('Logística', COL.grupos)).getByText('DEF_SUPERVISÃO LOGÍSTICA')).toHaveClass('etiqueta')
    expect(celula('Comercial', COL.grupos)).toHaveTextContent('1 usuário vinculado')
    expect(celula('Tecnologia da Informação', COL.grupos)).toHaveTextContent(/^2 usuários vinculados$/)
    expect(celula('Financeiro', COL.grupos)).not.toHaveTextContent(/usuário/)
    expect(celula('Recursos Humanos', COL.grupos)).toHaveTextContent(/^Nenhum grupo$/)
    expect(celula('Processos', COL.grupos)).toHaveTextContent(/^Nenhum grupo$/)
    expect(celula('Sem vínculos', COL.grupos)).toHaveTextContent(/^Nenhum grupo$/)
  })

  describe('menu de ações "Ações do tipo {nome}"', () => {
    it('personalizados: "Editar grupos" e "Excluir" (perigo), nessa ordem; fixos: só "Editar grupos" (os sete fixos nunca podem ser excluídos)', async () => {
      const user = usuarioRapido()
      renderizar()

      expect(await itensDoMenuAcoes(user, rotuloAcoesTipo('Marketing'))).toEqual(['Editar grupos', 'Excluir'])
      const menu = await abrirMenuAcoes(user, rotuloAcoesTipo('Logística'))
      expect(within(menu).getByRole('menuitem', { name: 'Excluir' })).toHaveClass('menu-acoes__item--perigo')
      expect(within(menu).getByRole('menuitem', { name: 'Editar grupos' })).not.toHaveClass('menu-acoes__item--perigo')
      await user.keyboard('{Escape}')
      for (const nome of NOMES_TIPOS_FIXOS) {
        expect(await itensDoMenuAcoes(user, rotuloAcoesTipo(nome))).toEqual(['Editar grupos'])
      }
    })

    it('"Editar grupos" chama onEditar e "Excluir" chama onExcluir com o tipo da linha escolhida', async () => {
      const user = usuarioRapido()
      const { onEditar, onExcluir } = renderizar()

      await escolherAcao(user, rotuloAcoesTipo('Comercial'), 'Editar grupos')
      expect(onEditar).toHaveBeenLastCalledWith(TIPOS[0])
      await escolherAcao(user, rotuloAcoesTipo('Marketing'), 'Editar grupos')
      expect(onEditar).toHaveBeenCalledTimes(2)
      expect(onEditar).toHaveBeenLastCalledWith(MARKETING)
      expect(onExcluir).not.toHaveBeenCalled()

      await escolherAcao(user, rotuloAcoesTipo('Logística'), 'Excluir')
      expect(onExcluir).toHaveBeenLastCalledWith(LOGISTICA)
      await escolherAcao(user, rotuloAcoesTipo('Marketing'), 'Excluir')
      expect(onExcluir).toHaveBeenCalledTimes(2)
      expect(vi.mocked(onExcluir).mock.calls[1][0]).toBe(TIPOS[8])
      expect(onEditar).toHaveBeenCalledTimes(2)
    })

    it('sem permissão de editar: fixos ficam sem menu e personalizados só com "Excluir"', async () => {
      const user = usuarioRapido()
      renderizar({ podeEditar: false })

      for (const nome of NOMES_TIPOS_FIXOS) {
        expect(screen.queryByRole('button', { name: rotuloAcoesTipo(nome) })).not.toBeInTheDocument()
      }
      expect(await itensDoMenuAcoes(user, rotuloAcoesTipo('Logística'))).toEqual(['Excluir'])
    })

    it('sem permissão de excluir: personalizados só com "Editar grupos"', async () => {
      const user = usuarioRapido()
      renderizar({ podeExcluir: false })

      expect(await itensDoMenuAcoes(user, rotuloAcoesTipo('Logística'))).toEqual(['Editar grupos'])
    })

    it('sem nenhuma permissão: nenhum menu; a célula Ações mostra "—" escondido de leitores de tela e "Sem ações" só para eles', () => {
      renderizar({ podeEditar: false, podeExcluir: false })

      expect(screen.queryByRole('button', { name: /^Ações do tipo / })).not.toBeInTheDocument()
      for (const tipo of TIPOS) {
        const acoes = celula(tipo.nome, COL.acoes)
        expect(within(acoes).getByText('—')).toHaveAttribute('aria-hidden', 'true')
        const semAcoes = within(acoes).getByText('Sem ações')
        expect(semAcoes).toHaveClass('visualmente-oculto')
        expect(semAcoes).not.toHaveAttribute('aria-hidden')
      }
    })
  })

  it('lista vazia exibe o textoVazio informado e nenhum menu', () => {
    renderizar({ tipos: [], textoVazio: 'Nenhum tipo cadastrado.' })

    expect(within(tabela()).getByText('Nenhum tipo cadastrado.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('lista filtrada (só personalizados): textoVazio não aparece e há um menu por linha', () => {
    renderizar({ tipos: [LOGISTICA, MARKETING], textoVazio: 'Nenhum tipo encontrado para os filtros.' })

    expect(screen.queryByText('Nenhum tipo encontrado para os filtros.')).not.toBeInTheDocument()
    expect(linhasDeDados()).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: /^Ações do tipo / })).toHaveLength(2)
    expect(screen.queryByText('Sem ações')).not.toBeInTheDocument()
  })
})
