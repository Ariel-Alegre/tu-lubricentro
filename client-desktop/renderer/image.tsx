import type { CSSProperties, ImgHTMLAttributes } from 'react';
type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & { src: string | { src: string }; fill?: boolean; priority?: boolean; unoptimized?: boolean; quality?: number; placeholder?: string; blurDataURL?: string };
export default function Image({ src, fill, priority, unoptimized, quality, placeholder, blurDataURL, style, ...rest }: Props) {
  void unoptimized; void quality; void placeholder; void blurDataURL;
  const fillStyle: CSSProperties = fill ? { position: 'absolute', inset: 0, width: '100%', height: '100%' } : {};
  return <img {...rest} src={typeof src === 'string' ? src : src.src} style={{ ...fillStyle, ...style }} loading={priority ? 'eager' : rest.loading || 'lazy'} />;
}
