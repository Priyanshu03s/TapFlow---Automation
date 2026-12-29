import { Globe, Instagram, Linkedin, MessageCircle, Youtube } from "lucide-react";
import {
  SOCIAL_LINK_KEYS,
  sanitizeSocialUrl,
  type SocialLinkKey,
  type StoreSocialLinks,
  type StoreSocialStyle,
} from "@/modules/storefront/settings";

interface StorefrontSocialBarProps {
  socialLinks?: StoreSocialLinks | null;
  socialStyle?: StoreSocialStyle;
  align?: "center" | "start";
}

const PLATFORM_META: Record<
  SocialLinkKey,
  { label: string; originalClasses: string }
> = {
  instagram: {
    label: "Instagram",
    originalClasses: "border-[#E1306C]/30 bg-white text-[#E1306C] hover:border-[#E1306C]",
  },
  youtube: {
    label: "YouTube",
    originalClasses: "border-[#FF0000]/30 bg-white text-[#FF0000] hover:border-[#FF0000]",
  },
  x: {
    label: "X",
    originalClasses: "border-[#111827]/25 bg-white text-[#111827] hover:border-[#111827]",
  },
  linkedin: {
    label: "LinkedIn",
    originalClasses: "border-[#0A66C2]/30 bg-white text-[#0A66C2] hover:border-[#0A66C2]",
  },
  whatsapp: {
    label: "WhatsApp",
    originalClasses: "border-[#128C7E]/30 bg-white text-[#128C7E] hover:border-[#128C7E]",
  },
  website: {
    label: "Website",
    originalClasses: "border-[#2563EB]/30 bg-white text-[#2563EB] hover:border-[#2563EB]",
  },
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

export function StorefrontSocialBar({
  socialLinks,
  socialStyle = "themed",
  align = "center",
}: StorefrontSocialBarProps) {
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
          label: PLATFORM_META[key].label,
        });
      }
    } catch {
      // Skip malformed URLs gracefully.
    }
  }

  if (validItems.length === 0) return null;

  return (
    <nav
      aria-label="Creator social links"
      className={
        align === "start"
          ? "mt-3 flex flex-wrap items-center justify-start gap-2"
          : "mt-4 flex flex-wrap items-center justify-center gap-2"
      }
    >
      {validItems.map((item) => {
        const styleClasses =
          socialStyle === "original"
            ? PLATFORM_META[item.key].originalClasses
            : "border-[var(--store-border)] bg-[var(--store-card)] text-[var(--store-ink)] hover:border-[var(--store-accent)] hover:text-[var(--store-accent)]";

        return (
          <a
            key={item.key}
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Visit creator ${item.label}`}
            className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border transition-colors ${styleClasses}`}
          >
            {renderPlatformIcon(item.key)}
          </a>
        );
      })}
    </nav>
  );
}
