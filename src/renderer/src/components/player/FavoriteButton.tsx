/**
 * Curtir/Descurtir do player (MiniPlayer e drawer). O pulso (.heart-pop) só roda quando o usuário curte,
 * nunca ao montar: abrir o drawer com uma faixa já curtida não deve "pular".
 */
import { Heart } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from '@/components/ui/IconButton';
import { toggleFavorite, type TrackLike } from '@/components/tracks/trackActions';

export function FavoriteButton({ track, isFavorite, iconSize = 18 }: { track: TrackLike; isFavorite: boolean; iconSize?: number }) {
  const [pop, setPop] = useState(false);
  return (
    <IconButton
      label={isFavorite ? 'Descurtir' : 'Curtir'}
      active={isFavorite}
      onClick={() => {
        if (!isFavorite) setPop(true);
        void toggleFavorite(track);
      }}
    >
      <Heart
        size={iconSize}
        onAnimationEnd={() => setPop(false)}
        className={`${isFavorite ? 'fill-brand text-brand' : 'text-secondary'} ${pop ? 'heart-pop' : ''}`}
      />
    </IconButton>
  );
}
