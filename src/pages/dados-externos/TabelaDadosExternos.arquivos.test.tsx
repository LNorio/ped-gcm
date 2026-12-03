import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { paraDadoExterno } from '../../services/adaptadores'
import { ANEXOS } from '../../test/arquivosFalsos'
import { DADO_DEVOLUCOES_API, DADO_FATURAMENTO_API } from '../../test/dadosExternosFalsos'
import { escolherAcao, itensDoMenuAcoes, rotuloAcoesDadoExterno } from '../../test/menuAcoes'
import { usuarioRapido } from '../../test/usuario'
import type { DadoExterno } from '../../types/dominio'
import { TabelaDadosExternos } from './TabelaDadosExternos'

/**
 * F5.23 — Arquivos anexos na `TabelaDadosExternos` (sem props novas, para todos os perfis): o dado com
 * anexos ganha no menu de ações, logo após "Ver detalhes"/"Ocultar detalhes", o item "Arquivos ({quantidade})",
 * que abre o `DialogoArquivosDadoExterno` ("Arquivos de {nome do dado}"); "Fechar" fecha o diálogo. Dado sem
 * anexos não mostra o item. (O menu já é nomeado "Ações do dado externo {nome}", por isso o item não repete o nome.)
 */
const FATURAMENTO: DadoExterno = { ...paraDadoExterno(DADO_FATURAMENTO_API), anexos: ANEXOS }
const DEVOLUCOES: DadoExterno = { ...paraDadoExterno(DADO_DEVOLUCOES_API), anexos: [ANEXOS[0]] }
const SEM_ANEXOS: DadoExterno = { ...paraDadoExterno({ ...DADO_FATURAMENTO_API, id: 99, nome: 'Sem anexos' }), anexos: [] }

describe('F5.23 — TabelaDadosExternos: ação "Arquivos" dos dados com anexos', () => {
  function renderizar(permissoes = false) {
    render(
      <TabelaDadosExternos
        dados={[FATURAMENTO, DEVOLUCOES, SEM_ANEXOS]}
        podeConcluir={permissoes}
        podeAlterarSituacao={permissoes}
        podeExcluir={permissoes}
        onConcluir={vi.fn()}
        onAlterarSituacao={vi.fn()}
        onExcluir={vi.fn()}
      />,
    )
  }

  it('sem nenhuma permissão (Preenchedor), o dado com anexos mostra "Arquivos ({n})" logo após "Ver detalhes"; sem anexos, o item não aparece', async () => {
    const user = usuarioRapido()
    renderizar()

    expect(await itensDoMenuAcoes(user, rotuloAcoesDadoExterno(FATURAMENTO.nome))).toEqual(['Ver detalhes', 'Arquivos (2)'])
    expect(await itensDoMenuAcoes(user, rotuloAcoesDadoExterno(DEVOLUCOES.nome))).toEqual(['Ver detalhes', 'Arquivos (1)'])
    expect(await itensDoMenuAcoes(user, rotuloAcoesDadoExterno('Sem anexos'))).toEqual(['Ver detalhes'])
  })

  it('com as demais ações (Admin), "Arquivos ({n})" vem logo após "Ver detalhes"', async () => {
    const user = usuarioRapido()
    renderizar(true)

    const itens = await itensDoMenuAcoes(user, rotuloAcoesDadoExterno(FATURAMENTO.nome))

    expect(itens.slice(0, 2)).toEqual(['Ver detalhes', 'Arquivos (2)'])
    expect(itens).toContain('Excluir')
  })

  it('"Arquivos ({n})" abre "Arquivos de {nome}" com os anexos do dado; "Fechar" fecha o diálogo', async () => {
    const user = usuarioRapido()
    renderizar()

    await escolherAcao(user, rotuloAcoesDadoExterno(FATURAMENTO.nome), 'Arquivos (2)')

    const dialogo = screen.getByRole('dialog', { name: `Arquivos de ${FATURAMENTO.nome}` })
    expect(within(dialogo).getByRole('button', { name: 'Baixar layout.pdf' })).toBeInTheDocument()
    expect(within(dialogo).getByRole('button', { name: 'Baixar tela-sistema.png' })).toBeInTheDocument()

    await user.click(within(dialogo).getByRole('button', { name: 'Fechar' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
