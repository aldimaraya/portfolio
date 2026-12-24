import Image from 'next/image';
import type { PhotoSettings } from '@/lib/photo/settings';
import { placeholderColor } from '@/lib/color/analyze';
import { photoCaption } from '@/lib/photo/caption';

export interface PolaroidPhoto {
  id: string;
  imageUrl: string;
  width: number;
  height: number;
  /** '' when untitled — see Photo.title in schema.prisma. */
  title: string;
  location: string;
  camera: string;
  settings: PhotoSettings;
  /** Colour stats from upload — the wall sorts by them, the frame paints with them. */
  avgHue: number;
  avgChroma: number;
  avgLightness: number;
  warmth: number;
  isMonochrome: boolean;
  /** Null for most of the library — see Photo.takenAt in schema.prisma. */
  takenAt: Date | null;
}

/**
 * Height a row aims for before PolaroidWall stretches it to span the container.
 * Also the fallback height before the wall has been measured.
 */
export const FRAME_HEIGHT = 300;

/** p-2.5 either side of the image. */
export const CARD_PADDING = 20;

interface PolaroidProps {
  photo: PolaroidPhoto;
  /**
   * Image height for this frame, set by the wall's row packing. Every frame in a
   * row shares one, which is what lines their images up top and bottom.
   */
  height?: number;
  /** Image width at that height. Derived from the ratio when not supplied. */
  width?: number;
  /**
   * Skip lazy loading. The wall sets this on the frames that start above the
   * fold, which would otherwise wait for an intersection callback to begin
   * fetching the one image the visitor is already looking at.
   */
  priority?: boolean;
  /**
   * Called once this frame's image has landed — or failed. The wall counts these
   * to decide when its cascade may start; see useAssetsReady. Wired to the error
   * case as well on purpose: a frame that will never load has still finished
   * being waited for, and the wall must not sit behind a loader for a 404.
   */
  onSettled?: () => void;
  /**
   * Crop to this width / height ratio and fill the container's width instead of
   * taking a size from the row packing — the home page's phone grid. Every card
   * there must be the same size, so the caption is held to one line each as well:
   * a title that wrapped would make its card taller than its neighbour.
   */
  crop?: number;
  /** Leave the caption off, for a card too small to carry one. The image's alt still names it. */
  bare?: boolean;
  /** The image's `sizes` when cropping, where there is no pixel width to give. */
  sizes?: string;
}

export function Polaroid({
  photo,
  height,
  width,
  priority = false,
  onSettled,
  crop,
  bare = false,
  sizes,
}: PolaroidProps) {
  const ratio = photo.height > 0 ? photo.width / photo.height : 1;
  const caption = photoCaption(photo);

  // Falls back to the photo's natural size at the target height, which is what
  // server-rendered markup and the first paint use.
  const frameHeight = height ?? FRAME_HEIGHT;
  const frameWidth = width ?? Math.floor(ratio * frameHeight);

  return (
    <article
      // The lift is motion-safe, matching the wall's other movement; the shadow
      // is not, so a reduced-motion visitor still gets the hover feedback.
      className="flex max-w-full flex-col rounded-sm border border-goldline bg-frame p-2.5 pb-3.5 shadow-[0_6px_18px_rgba(0,0,0,0.5)] transition hover:shadow-[0_12px_28px_rgba(0,0,0,0.7)] motion-safe:hover:-translate-y-1"
      // The card is its image plus the frame's own padding. The width comes from
      // the row packing rather than from flex-grow: growing the box without
      // growing the height would distort the frame, and object-cover would crop
      // away whatever the extra width was meant to reveal.
      style={crop ? { width: '100%' } : { width: frameWidth + CARD_PADDING }}
    >
      <div
        className="relative overflow-hidden"
        // The photo's own average colour, not black: a frame that arrives before
        // its image should read as the photo dimmed, not as a hole punched in the
        // card. Costs nothing — the stats are already on the row for the sort.
        style={{
          ...(crop ? { aspectRatio: crop } : { height: frameHeight }),
          backgroundColor: placeholderColor(photo),
        }}
      >
        <Image
          src={photo.imageUrl}
          alt={caption.label}
          fill
          sizes={crop ? sizes : `${frameWidth}px`}
          priority={priority}
          onLoad={onSettled}
          onError={onSettled}
          className="object-cover"
        />
      </div>
      {bare ? null : (
        <div className="mt-2.5 px-0.5">
          <div className={`text-xs font-bold tracking-[0.04em] uppercase${crop ? ' truncate' : ''}`}>
            {caption.heading}
          </div>
          {/* Kept when cropping even if empty: a card one line shorter than its
              neighbour would leave the row uneven. */}
          {caption.meta || crop ? (
            <div className="mt-0.5 truncate font-mono text-[0.65rem] leading-tight tracking-[0.05em] text-gold uppercase">
              {caption.meta || '\u00a0'}
            </div>
          ) : null}
        </div>
      )}
    </article>
  );
}
