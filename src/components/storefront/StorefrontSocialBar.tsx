import { Globe, Instagram, Linkedin, MessageCircle, Youtube } from "lucide-react";
import {
  SOCIAL_LINK_KEYS,
  sanitizeSocialUrl,
  type SocialLinkKey,
  type StoreSocialLinks,
} from "@/modules/storefront/settings";

interface StorefrontSocialBarProps {
  socialLinks?: StoreSocialLinks | null;
}

const PLATFORM_LABELS: Record<SocialLinkKey, string> = {
  instagram: "Instagram",
  youtube: "YouTube",
  x: "X",
  linkedin: "LinkedIn",
  whatsapp: "WhatsApp",
  website: "Website",
};

function renderPlatformIcon(platform: SocialLinkKey) {
  switch (platform) {
    case "instagram":
      return <Instagram className="h-4 w-4" aria-hidden="true" />;
    case "youtube":
      return <Youtube className="h-4 w-4" aria-hidden="true" />;
    case "linkedin":
      return <Linkedin className="h-4 w-4" aria-hidden="true" />;
    case "whatsapp":
      return <MessageCircle className="h-4 w-4" aria-hidden="true" />;
    case "x":
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case "website":
    default:
      return <Globe className="h-4 w-4" aria-hidden="true" />;
  }
}

export function StorefrontSocialBar({ socialLinks }: StorefrontSocialBarProps) {
  if (!socialLinks) return null;

  const validItems: Array<{ key: SocialLinkKey; href: string; label: string }> = [];
  for (const key of SOCIAL_LINK_KEYS) {
    const raw = socialLinks[key];
    if (!raw?.trim()) continue;
    try {
      const safeHref = sanitizeSocialUrl(raw, key);
      if (safeHref) {
        validItems.push({
          key,
          href: safeHref,
          label: PLATFORM_LABELS[key],
        });
      }
    } catch {
      // Skip malformed URLs gracefully instead of throwing during storefront SSR.
    }
  }

  if (validItems.length === 0) return null;

  return (
    <nav aria-label="Creator social links" className="mt-4 flex flex-wrap items-center justify-center gap-2">
      {validItems.map((item) => (
        <a
          key={item.key}
          href={item.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Visit creator ${item.label}`}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[var(--store-border)] bg-[var(--store-card)] text-[var(--store-ink)] transition-colors hover:border-[var(--store-accent)] hover:text-[var(--store-accent)]"
        >
          {renderPlatformIcon(item.key)}
        </a>
      ))}
    </nav>
  );
}
