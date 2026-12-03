import type { AnchorHTMLAttributes } from 'react';

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean; scroll?: boolean; replace?: boolean };
export default function Link({ href, prefetch, scroll, replace, ...props }: Props) {
  void prefetch; void scroll; void replace;
  return <a href={href} {...props} />;
}
