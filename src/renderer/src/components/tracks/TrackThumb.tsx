import { Music2 } from 'lucide-react';
import { useState } from 'react';
import { hasLetterboxArtwork } from '@/shared/mediaRules';
import { useLocalAssetUrl } from '@/hooks/useLocalAssetUrl';

/** Thumbnail quadrada com crop anti-tarjas (hqdefault 4:3 → scale 1.35) e fallback. */
export function TrackThumb({ src, size = 48, rounded = 4, alt = '', className = '' }: { src?: string | null; size?: number; rounded?: number; alt?: string; className?: string }) {
  const url = useLocalAssetUrl(src);
  const [failed, setFailed] = useState(false);
  const letterbox = hasLetterboxArtwork(src);
  return (
    <div
      className={`relative shrink-0 overflow-hidden bg-card ${className}`}
      style={{ width: size, height: size, borderRadius: rounded }}
    >
      {url && !failed ? (
        <img
          referrerPolicy="no-referrer"
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
          style={letterbox ? { transform: 'scale(1.35)' } : undefined}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-elevated text-muted">
          <Music2 size={Math.round(size * 0.4)} aria-hidden />
        </div>
      )}
    </div>
  );
}
