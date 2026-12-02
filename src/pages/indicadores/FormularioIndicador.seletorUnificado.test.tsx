import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { paraApontamento, paraDadoExterno } from '../../services/adaptadores'
import { APONTAMENTO_ROTEIRO_API } from '../../test/apontamentosFalsos'
import { DADO_FATURAMENTO_API } from '../../test/dadosExternosFalsos'
import { usuarioRapido } from '../../test/usuario'
import type { Apontamento, DadoExterno, NovoIndicador } from '../../types/dominio'
import { FormularioIndicador } from './FormularioIndicador'
import fonteFormulario from './FormularioIndicador.tsx?raw'
import cssFormulario from './FormularioIndicador.css?raw'

const APONTAMENTOS: Apontamento[] = [APONTAMENTO_ROTEIRO_API].map(paraApontamento)
const DADOS_EXTERNOS: DadoExterno[] = [DADO_FATURAMENTO_API].map(paraDadoExterno)

/** Linhas do texto que casam com o padrão (mensagem de falha curta, sem o arquivo inteiro). */
function linhasQueCasam(texto: string, padrao: RegExp): string[] {
  return texto.split(/\r?\n/).filter((linha) => padrao.test(linha)).map((linha) => linha.trim())
}

/**
 * F1.22 (RNF-05, RNF-08) — refatoração: a composição do indicador usa o `SeletorBusca` de
 * `src/components/` nos dropdowns "Selecionar apontamento" e "Selecionar dado externo"; o
 * `SeletorComponentes` (cópia do mesmo dropdown dentro de `FormularioIndicador.tsx`) e o CSS duplicado
 * (`.formulario-indicador__dd*`) deixam de existir.
 *
 * Os comportamentos atuais do formulário (busca, clique fora, Esc, Enter na busca, foco ao escolher e
 * remover, composição exclusiva) continuam cobertos, sem mudança, pelos testes de Indicadores
 * (`FormularioIndicador*.test.tsx` e `IndicadoresPage*.integration.test.tsx`). A única diferença visível
 * é a que o `SeletorBusca` já tem: o botão anuncia a lista suspensa com `aria-haspopup="listbox"`.
 */
describe('F1.22 — FormularioIndicador usa o SeletorBusca unificado', () => {
  describe('código (teste estático)', () => {
    it('importa o SeletorBusca de src/components/', () => {
      const importa = /import\s*\{[^}]*\bSeletorBusca\b[^}]*\}\s*from\s*['"]\.\.\/\.\.\/components\/SeletorBusca['"]/.test(fonteFormulario)
      expect(importa, "FormularioIndicador.tsx deve importar { SeletorBusca } de '../../components/SeletorBusca'").toBe(true)
    })

    it('não declara mais um dropdown próprio (SeletorComponentes)', () => {
      expect(linhasQueCasam(fonteFormulario, /\bfunction\s+SeletorComponentes\b/)).toEqual([])
      expect(linhasQueCasam(fonteFormulario, /\bSeletorComponentesProps\b/)).toEqual([])
      expect(linhasQueCasam(fonteFormulario, /<SeletorComponentes\b/)).toEqual([])
    })

    it('não registra mais os próprios listeners de clique fora (ficam no SeletorBusca)', () => {
      expect(linhasQueCasam(fonteFormulario, /addEventListener\(\s*['"](pointerdown|mousedown)['"]/)).toEqual([])
    })

    it('o CSS do formulário não tem mais as classes do dropdown duplicado (.formulario-indicador__dd*)', () => {
      expect(linhasQueCasam(cssFormulario, /\.formulario-indicador__dd/)).toEqual([])
    })
  })

  describe('tela', () => {
    function renderizar() {
      render(
        <FormularioIndicador
          apontamentos={APONTAMENTOS}
          dadosExternos={DADOS_EXTERNOS}
          carregandoComponentes={false}
          erroComponentes={null}
          salvando={false}
          erro={null}
          onSalvar={vi.fn<(dados: NovoIndicador) => void>()}
          onCancelar={vi.fn()}
        />,
      )
    }

    const grupoApontamentos = () => screen.getByRole('group', { name: 'Apontamentos' })
    const grupoDadoExterno = () => screen.getByRole('group', { name: 'Dado externo' })
    const botaoApontamento = () => within(grupoApontamentos()).getByRole('button', { name: 'Selecionar apontamento' })
    const botaoDadoExterno = () => within(grupoDadoExterno()).getByRole('button', { name: 'Selecionar dado externo' })

    it('"Selecionar apontamento" e "Selecionar dado externo" anunciam a lista suspensa (aria-haspopup="listbox")', () => {
      renderizar()

      expect(botaoApontamento()).toHaveAttribute('aria-haspopup', 'listbox')
      expect(botaoApontamento()).toHaveAttribute('aria-expanded', 'false')
      expect(botaoDadoExterno()).toHaveAttribute('aria-haspopup', 'listbox')
      expect(botaoDadoExterno()).toHaveAttribute('aria-expanded', 'false')
    })

    it('aberto, o painel tem a busca e a lista com as opções', async () => {
      const user = usuarioRapido()
      renderizar()

      await user.click(botaoApontamento())

      expect(botaoApontamento()).toHaveAttribute('aria-expanded', 'true')
      expect(within(grupoApontamentos()).getByRole('searchbox', { name: 'Buscar apontamento' })).toBeInTheDocument()
      const opcoes = within(within(grupoApontamentos()).getByRole('listbox', { name: 'Apontamentos' })).getAllByRole('option')
      expect(opcoes).toHaveLength(1)
      expect(opcoes[0]).toHaveTextContent(APONTAMENTOS[0].nome)
    })
  })
})
