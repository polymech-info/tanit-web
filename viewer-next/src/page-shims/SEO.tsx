type SEOProps = {
  title?: string;
  description?: string;
  image?: string;
  canonicalUrl?: string;
  hreflangTags?: { lang: string; href: string }[];
  type?: string;
  twitterCard?: string;
};

export const SEO = (_props: SEOProps) => null;
