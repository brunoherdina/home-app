import { criarRecompensaSchema, PESO_MAXIMO, PESO_MINIMO, type CriarRecompensa } from '@casa/contracts'
import { router } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Aviso } from '../../design-system/componentes/Aviso'
import { Botao } from '../../design-system/componentes/Botao'
import { Campo } from '../../design-system/componentes/Campo'
import { Chips } from '../../design-system/componentes/Chips'
import { Tela } from '../../design-system/componentes/Tela'
import { leCusto, leTempo, opcoesDeTempo, SEM_TEMPO } from './rotulos'

type Erros = { titulo?: string; custo?: string }

type Props = {
  titulo: string
  legenda: string
  valoresIniciais: { titulo: string; minutos: number | null; custo: number | null }
  rotuloDoEnvio: string
  aoEnviar: (dados: CriarRecompensa) => void
  enviando: boolean
  erro?: string
  /** Ações a mais no rodapé — remover, na edição. */
  rodapeExtra?: ReactNode
}

/**
 * O formulário de uma recompensa (ADR-0022, ADR-0029), o mesmo para criar e
 * editar: a atividade, o tempo se tiver ("1 h de TV") ou "Sem tempo" quando é
 * só a permissão ("andar de bicicleta"), e o preço em pontos.
 */
export function FormularioDeRecompensa({
  titulo: tituloDaTela,
  legenda,
  valoresIniciais,
  rotuloDoEnvio,
  aoEnviar,
  enviando,
  erro,
  rodapeExtra,
}: Props) {
  const [titulo, setTitulo] = useState(valoresIniciais.titulo)
  const [tempo, setTempo] = useState(
    valoresIniciais.minutos === null ? SEM_TEMPO : String(valoresIniciais.minutos),
  )
  const [custo, setCusto] = useState(valoresIniciais.custo === null ? '' : String(valoresIniciais.custo))
  const [erros, setErros] = useState<Erros>({})
  const [opcoes] = useState(() => opcoesDeTempo(valoresIniciais.minutos))

  function enviar() {
    const valorDoCusto = leCusto(custo)
    const dados = criarRecompensaSchema.safeParse({ titulo, minutos: leTempo(tempo), custo: valorDoCusto })
    if (!dados.success) {
      // Mensagens daqui, e não as do zod: os limites são do contrato, o texto
      // é o que a pessoa entende.
      setErros({
        titulo: titulo.trim().length === 0 ? 'Diga o que é, como "andar de bicicleta".' : undefined,
        custo: valorDoCusto === null || valorDoCusto < 1 || valorDoCusto > 500 ? 'Um número de 1 a 500.' : undefined,
      })
      return
    }
    setErros({})
    aoEnviar(dados.data)
  }

  return (
    <Tela
      titulo={tituloDaTela}
      legenda={legenda}
      rodape={
        <>
          <Botao titulo={rotuloDoEnvio} aoTocar={enviar} ocupado={enviando} />
          {rodapeExtra}
          <Botao titulo="Cancelar" variante="texto" aoTocar={() => router.back()} desabilitado={enviando} />
        </>
      }
    >
      {erro ? <Aviso mensagem={erro} /> : null}
      <Campo
        rotulo="Atividade"
        value={titulo}
        onChangeText={setTitulo}
        placeholder="andar de bicicleta"
        maxLength={40}
        erro={erros.titulo}
      />
      <Chips rotulo="Tempo" opcoes={opcoes} valor={tempo} aoEscolher={setTempo} />
      <Campo
        rotulo="Custa quantos pontos"
        value={custo}
        onChangeText={setCusto}
        keyboardType="number-pad"
        maxLength={3}
        placeholder="10"
        erro={erros.custo}
        dica={`Cada estrela de tarefa vale 1 ponto: uma tarefa vale de ${PESO_MINIMO} a ${PESO_MAXIMO}.`}
      />
    </Tela>
  )
}
