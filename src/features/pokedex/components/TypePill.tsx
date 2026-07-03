import type { PokemonTypeIcon } from '../../../types/pokemon'

interface TypePillProps {
  typeIcon: PokemonTypeIcon
}

const typeLabelPtBr: Record<string, string> = {
  normal: 'Normal',
  fire: 'Fogo',
  water: 'Agua',
  electric: 'Eletrico',
  grass: 'Planta',
  ice: 'Gelo',
  fighting: 'Lutador',
  poison: 'Veneno',
  ground: 'Terra',
  flying: 'Voador',
  psychic: 'Psiquico',
  bug: 'Inseto',
  rock: 'Pedra',
  ghost: 'Fantasma',
  dragon: 'Dragao',
  dark: 'Sombrio',
  steel: 'Aco',
  fairy: 'Fada',
}

export function TypePill({ typeIcon }: TypePillProps) {
  const label = typeLabelPtBr[typeIcon.type] ?? typeIcon.type

  return (
    <span className="type-pill">
      {typeIcon.iconUrl ? (
        <img
          src={typeIcon.iconUrl}
          alt={`Icone do tipo ${label}`}
          className="type-icon"
          loading="lazy"
        />
      ) : (
        <span className="type-dot" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  )
}
