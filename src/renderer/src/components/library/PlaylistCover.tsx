/** Capa de playlist: custom (sonary-local:) ou mosaico de até 4 coverThumbnails; coração para Curtidas. */
import { Heart, ListMusic } from 'lucide-react';
import { useLocalAssetUrl } from '@/hooks/useLocalAssetUrl';
import type { PlaylistSummary } from '@/services/db/types';
import { hasLetterboxArtwork } from '@/shared/mediaRules';

function Img({ src, className = '' }: { src: string; className?: string }) {
  return <img referrerPolicy="no-referrer" src={src} alt="" loading="lazy" draggable={false} className={`h-full w-full object-cover ${className}`} style={hasLetterboxArtwork(src) ? { transform: 'scale(1.35)' } : undefined} />;
}

export function PlaylistCover({ playlist, size, className = '' }: { playlist: Pick<PlaylistSummary, 'id' | 'isSystem' | 'hasCustomCover' | 'thumbnailUrl' | 'coverThumbnails' | 'name'>; size?: number; className?: string }) {
  const custom = useLocalAssetUrl(playlist.hasCustomCover ? playlist.thumbnailUrl : null);
  const style = size ? { width: size, height: size } : undefined;
  const base = `relative shrink-0 overflow-hidden bg-elevated ${size && size < 48 ? 'rounded-track' : 'rounded-card'} ${size ? '' : 'aspect-square w-full'} ${className}`;

  if (playlist.isSystem) {
    return (
      <div className={base} style={{ ...style, background: 'linear-gradient(135deg, #6E000D 0%, #260006 100%)' }}>
        <span className="flex h-full w-full items-center justify-center">
          <Heart size={size ? Math.max(14, size * 0.42) : 48} className="fill-text text-text" aria-hidden />
        </span>
      </div>
    );
  }
  if (playlist.hasCustomCover && custom) {
    return (
      <div className={base} style={style}>
        <Img src={custom} />
      </div>
    );
  }
  const thumbs = playlist.coverThumbnails ?? [];
  if (thumbs.length >= 4) {
    return (
      <div className={`${base} grid grid-cols-2 grid-rows-2`} style={style}>
        {thumbs.slice(0, 4).map((t, i) => (
          <div key={i} className="overflow-hidden">
            <Img src={t} />
          </div>
        ))}
      </div>
    );
  }
  if (thumbs[0] || playlist.thumbnailUrl) {
    return (
      <div className={base} style={style}>
        <Img src={(thumbs[0] || playlist.thumbnailUrl)!} />
      </div>
    );
  }
  return (
    <div className={base} style={style}>
      <span className="flex h-full w-full items-center justify-center text-muted">
        <ListMusic size={size ? Math.max(14, size * 0.42) : 40} aria-hidden />
      </span>
    </div>
  );
}
