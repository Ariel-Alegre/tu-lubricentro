import type { MetadataRoute } from 'next';
import { canonicalUrl, publicSeo } from '../../app/lib/seo';
export const dynamic = 'force-static';
export default function sitemap(): MetadataRoute.Sitemap {
  return Object.keys(publicSeo).map((path) => ({ url: canonicalUrl(path) }));
}
