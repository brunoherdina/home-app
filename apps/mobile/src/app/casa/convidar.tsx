import { router } from 'expo-router'
import { Convite } from '../../componentes/Convite'
import { Botao } from '../../design-system/componentes/Botao'
import { Tela } from '../../design-system/componentes/Tela'

/**
 * Convidar um adulto para a casa: o código, o QR e o compartilhar, numa tela
 * só deles. Antes o convite crescia no fim da aba Casa e ficava parecido demais
 * com o cadastro de criança, que é outro caminho (ADR-0019): criança não usa
 * convite, entra com o código de ligar o aparelho.
 */
export default function Convidar() {
  return (
    <Tela
      titulo="Convidar um adulto"
      legenda="Quem entra pelo convite tem conta própria, com e-mail e senha. Para criança, use Adicionar criança."
      rodape={<Botao titulo="Pronto" variante="texto" aoTocar={() => router.back()} />}
    >
      <Convite geraAoAbrir />
    </Tela>
  )
}
