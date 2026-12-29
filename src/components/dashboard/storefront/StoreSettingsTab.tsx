"use client";

import { AlertTriangle, Globe, LineChart, Search, ShieldCheck, Trash2, Upload } from "lucide-react";
import { type ChangeEvent, FormEvent, useState } from "react";
import { BrandMark } from "@/components/brand/BrandLogo";
import { resolveBrandAttribution } from "@/lib/brand-identity";
import {
  SOCIAL_PLATFORMS,
  normalizeStoreSettings,
  resolveStorefrontSeoMetadata,
  sanitizeGaMeasurementId,
  sanitizeMetaPixelId,
  sanitizeSocialUrl,
  type SocialLinkKey,
  type StoreFooterPosition,
  type StoreSettingsConfig,
  type StoreSocialLinks,
  type UpdateStoreSettingsInput,
} from "@/modules/storefront/settings";
import type { StorePresetId } from "@/modules/storefront/themes";

interface StoreSettingsTabProps {
  workspaceHandle: string;
  planTier: string;
  preset: StorePresetId;
  hideBrandBadge?: boolean;
  avatarUrl?: string | null;
  displayNameInput: string;
  bioInput: string;
  onDisplayNameChange: (val: string) => void;
  onBioChange: (val: string) => void;
  onAvatarUpdate: (avatarUrl: string | null) => Promise<void> | void;
  onProfileSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onToggleBrandBadge: (hide: boolean) => void;
  storeSettings: StoreSettingsConfig | null | undefined;
  canEdit: boolean;
  busyAction: string | null;
  onSaveSettings: (input: UpdateStoreSettingsInput) => Promise<void>;
}

function getCreatorInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "TF";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

async function compressAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please select an image file (PNG, JPG, GIF, or WebP).");
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Image must be 5 MB or smaller.");
  }

  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode that image file."));
      el.src = bitmapUrl;
    });

    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas image processing is unavailable in this browser.");
    }

    const minSide = Math.min(img.naturalWidth || size, img.naturalHeight || size);
    const sx = Math.max(0, Math.floor(((img.naturalWidth || size) - minSide) / 2));
    const sy = Math.max(0, Math.floor(((img.naturalHeight || size) - minSide) / 2));
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

    const webp = canvas.toDataURL("image/webp", 0.88);
    if (webp.startsWith("data:image/webp;base64,") && webp.length <= 280_000) {
      return webp;
    }
    const jpeg = canvas.toDataURL("image/jpeg", 0.86);
    if (jpeg.length > 295_000) {
      throw new Error("Processed image is still too large. Please try a simpler photo.");
    }
    return jpeg;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function StoreSettingsTab({
  workspaceHandle,
  planTier,
  preset,
  hideBrandBadge,
  avatarUrl,
  displayNameInput,
  bioInput,
  onDisplayNameChange,
  onBioChange,
  onAvatarUpdate,
  onProfileSubmit,
  onToggleBrandBadge,
  storeSettings,
  canEdit,
  busyAction,
  onSaveSettings,
}: StoreSettingsTabProps) {
  const initial = normalizeStoreSettings(storeSettings);

  const [socialInputs, setSocialInputs] = useState<Record<SocialLinkKey, string>>(() => ({
    ...initial.socialLinks,
  }));
  const [metaTitle, setMetaTitle] = useState(initial.metaTitle);
  const [metaDescription, setMetaDescription] = useState(initial.metaDescription);
  const [sensitiveWarning, setSensitiveWarning] = useState(initial.sensitiveWarning);
  const [footerPosition, setFooterPosition] = useState<StoreFooterPosition>(initial.footerPosition);
  const [gaMeasurementId, setGaMeasurementId] = useState(initial.gaMeasurementId);
  const [metaPixelId, setMetaPixelId] = useState(initial.metaPixelId);

  const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [avatarUrlInput, setAvatarUrlInput] = useState(
    avatarUrl && avatarUrl.startsWith("https://") ? avatarUrl : ""
  );
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  async function handleAvatarFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !canEdit || busyAction !== null) return;

    setAvatarError(null);
    setUploadingAvatar(true);
    try {
      const dataUrl = await compressAvatarFile(file);
      setAvatarUrlInput("");
      await onAvatarUpdate(dataUrl);
    } catch (error) {
      setAvatarError(
        error instanceof Error ? error.message : "Unable to process profile picture."
      );
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleApplyAvatarUrl() {
    if (!canEdit || busyAction !== null) return;
    const trimmed = avatarUrlInput.trim();
    if (!trimmed) {
      setAvatarError(null);
      await onAvatarUpdate(null);
      return;
    }
    if (!trimmed.startsWith("https://")) {
      setAvatarError("Image URL must start with https://");
      return;
    }
    setAvatarError(null);
    await onAvatarUpdate(trimmed);
  }

  const brandAttribution = resolveBrandAttribution({ planTier, hideBrandBadge });
  const isWhiteLabel = !brandAttribution.showBadge;

  const liveSeoPreview = resolveStorefrontSeoMetadata({
    handle: workspaceHandle,
    displayName: displayNameInput.trim() || workspaceHandle,
    bio: bioInput.trim(),
    settings: {
      metaTitle: metaTitle.trim(),
      metaDescription: metaDescription.trim(),
    },
  });

  function markTouched(field: string) {
    setTouchedFields((prev) => ({ ...prev, [field]: true }));
  }

  function validateField(field: string, value: string): string {
    if (field.startsWith("social.")) {
      const platform = field.replace("social.", "") as SocialLinkKey;
      try {
        sanitizeSocialUrl(value, platform);
        return "";
      } catch (err) {
        return err instanceof Error ? err.message : "Enter a valid https:// URL.";
      }
    }
    if (field === "gaMeasurementId") {
      try {
        sanitizeGaMeasurementId(value);
        return "";
      } catch (err) {
        return err instanceof Error ? err.message : "Invalid GA4 ID (expected G-XXXXXXXXXX).";
      }
    }
    if (field === "metaPixelId") {
      try {
        sanitizeMetaPixelId(value);
        return "";
      } catch (err) {
        return err instanceof Error ? err.message : "Meta Pixel ID must be 10–20 digits.";
      }
    }
    return "";
  }

  function handleBlurValidation(field: string, value: string) {
    markTouched(field);
    const err = validateField(field, value);
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
  }

  async function handleSettingsFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || busyAction) return;

    const nextErrors: Record<string, string> = {};
    for (const platform of SOCIAL_PLATFORMS) {
      const err = validateField(`social.${platform.key}`, socialInputs[platform.key]);
      if (err) nextErrors[`social.${platform.key}`] = err;
    }
    const gaErr = validateField("gaMeasurementId", gaMeasurementId);
    if (gaErr) nextErrors.gaMeasurementId = gaErr;
    const pxErr = validateField("metaPixelId", metaPixelId);
    if (pxErr) nextErrors.metaPixelId = pxErr;

    setFieldErrors(nextErrors);
    if (Object.values(nextErrors).some(Boolean)) {
      const allTouched: Record<string, boolean> = {};
      for (const k of Object.keys(nextErrors)) {
        allTouched[k] = true;
      }
      setTouchedFields((prev) => ({ ...prev, ...allTouched }));
      return;
    }

    const socialPayload: StoreSocialLinks = {};
    for (const platform of SOCIAL_PLATFORMS) {
      socialPayload[platform.key] = socialInputs[platform.key].trim();
    }

    await onSaveSettings({
      metaTitle: metaTitle.trim(),
      metaDescription: metaDescription.trim(),
      sensitiveWarning,
      footerPosition,
      gaMeasurementId: gaMeasurementId.trim(),
      metaPixelId: metaPixelId.trim(),
      socialLinks: socialPayload,
    });
  }

  return (
    <div className="space-y-6">
      <section className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
        <h2 className="text-base font-semibold text-foreground">Creator Profile &amp; Bio</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Update your profile picture, public display name, and bio shown at the top of tapflow.bio/@{workspaceHandle}.
        </p>

        <div className="mt-4 rounded-2xl border border-border bg-surface-subtle/60 p-4">
          <div className="flex flex-wrap items-center gap-4">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={displayNameInput ? `${displayNameInput} profile picture` : "Creator profile picture"}
                width={64}
                height={64}
                className="h-16 w-16 shrink-0 rounded-full border border-border object-cover shadow-xs"
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary text-lg font-semibold text-primary-foreground shadow-xs"
              >
                {getCreatorInitials(displayNameInput || workspaceHandle)}
              </div>
            )}

            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="text-xs font-semibold text-foreground">Profile Picture</p>
                <p className="text-[11px] text-muted-foreground">
                  Upload a PNG, JPG, GIF, or WebP photo (auto-cropped square) or paste an HTTPS link.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label
                  className={
                    !canEdit || busyAction !== null || uploadingAvatar
                      ? "inline-flex min-h-[40px] cursor-not-allowed items-center gap-1.5 rounded-full bg-primary/60 px-4 text-xs font-semibold text-primary-foreground"
                      : "inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
                  }
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{uploadingAvatar ? "Uploading..." : "Upload Photo"}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    disabled={!canEdit || busyAction !== null || uploadingAvatar}
                    onChange={handleAvatarFileChange}
                    aria-label="Upload profile picture"
                    className="sr-only"
                  />
                </label>

                {avatarUrl ? (
                  <button
                    type="button"
                    disabled={!canEdit || busyAction !== null || uploadingAvatar}
                    onClick={() => {
                      setAvatarUrlInput("");
                      setAvatarError(null);
                      void onAvatarUpdate(null);
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Remove</span>
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
            <label htmlFor="profile-avatar-url" className="sr-only">
              Profile picture HTTPS URL
            </label>
            <input
              id="profile-avatar-url"
              type="url"
              disabled={!canEdit || busyAction !== null || uploadingAvatar}
              value={avatarUrlInput}
              onChange={(e) => {
                setAvatarUrlInput(e.target.value);
                setAvatarError(null);
              }}
              placeholder="Or paste https://... image URL"
              className="min-h-[40px] min-w-[200px] flex-1 rounded-xl border border-border bg-background px-3 text-xs text-foreground placeholder:text-muted-foreground disabled:opacity-60"
            />
            <button
              type="button"
              disabled={!canEdit || busyAction !== null || uploadingAvatar}
              onClick={handleApplyAvatarUrl}
              className="min-h-[40px] rounded-xl border border-border bg-background px-3.5 text-xs font-semibold text-foreground hover:bg-surface-subtle disabled:opacity-60"
            >
              Apply URL
            </button>
          </div>

          {avatarError ? (
            <p role="alert" className="mt-2 text-[11px] font-medium text-red-700">
              {avatarError}
            </p>
          ) : null}
        </div>

        <form onSubmit={onProfileSubmit} className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="storefront-display-name"
              className="block text-xs font-semibold text-foreground"
            >
              Display name
            </label>
            <input
              id="storefront-display-name"
              name="displayName"
              type="text"
              required
              disabled={!canEdit || busyAction !== null}
              value={displayNameInput}
              onChange={(e) => onDisplayNameChange(e.target.value)}
              className="mt-1.5 min-h-[48px] w-full rounded-xl border border-border bg-background px-3.5 text-base text-foreground disabled:opacity-60 sm:min-h-[44px] sm:text-sm"
            />
          </div>

          <div>
            <label htmlFor="storefront-bio" className="block text-xs font-semibold text-foreground">
              Creator bio
            </label>
            <textarea
              id="storefront-bio"
              name="bio"
              rows={2}
              maxLength={500}
              disabled={!canEdit || busyAction !== null}
              value={bioInput}
              onChange={(e) => onBioChange(e.target.value)}
              placeholder="Tell visitors what they get when they buy from your storefront..."
              className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base text-foreground placeholder:text-muted-foreground/70 disabled:opacity-60 sm:text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={!canEdit || busyAction !== null}
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-border bg-surface-subtle px-5 text-xs font-semibold text-foreground transition-colors hover:bg-background disabled:opacity-60"
          >
            {busyAction === "theme" ? "Saving..." : "Save Profile & Bio"}
          </button>
        </form>
      </section>

      <form onSubmit={handleSettingsFormSubmit} noValidate className="space-y-6">
        <fieldset className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
          <legend className="px-1 text-base font-semibold text-foreground">Social Profile Icons</legend>
          <p className="mt-1 text-xs text-muted-foreground">
            Links show as clean accessible icon buttons directly beneath your storefront bio.
          </p>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {SOCIAL_PLATFORMS.map((platform) => {
              const key = `social.${platform.key}`;
              const errMsg = touchedFields[key] ? fieldErrors[key] : "";
              const inputId = `social-${platform.key}`;
              const errId = `${inputId}-error`;
              return (
                <div key={platform.key}>
                  <label htmlFor={inputId} className="block text-xs font-semibold text-foreground">
                    {platform.label}
                  </label>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{platform.hint}</p>
                  <input
                    id={inputId}
                    name={platform.key}
                    type="text"
                    disabled={!canEdit || busyAction !== null}
                    value={socialInputs[platform.key]}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSocialInputs((prev) => ({ ...prev, [platform.key]: val }));
                      if (touchedFields[key]) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          [key]: validateField(key, val),
                        }));
                      }
                    }}
                    onBlur={(e) => handleBlurValidation(key, e.target.value)}
                    aria-invalid={errMsg ? true : undefined}
                    aria-describedby={errMsg ? errId : undefined}
                    placeholder={platform.placeholder}
                    className="mt-1.5 min-h-[48px] w-full rounded-xl border border-border bg-background px-3.5 text-base text-foreground placeholder:text-muted-foreground/70 aria-[invalid=true]:border-red-500 disabled:opacity-60 sm:min-h-[44px] sm:text-sm"
                  />
                  {errMsg ? (
                    <p id={errId} role="alert" className="mt-1 text-xs font-medium text-red-700">
                      {errMsg}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
          <legend className="flex items-center gap-2 px-1 text-base font-semibold text-foreground">
            <Search className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Google Search &amp; Link Share Preview (SEO)</span>
          </legend>
          <p className="mt-1 text-xs text-muted-foreground">
            Customize the title and summary shown on Google Search, WhatsApp, and iMessage previews.
          </p>

          <div
            aria-label="Live Google search snippet preview"
            className="mt-4 rounded-2xl border border-border bg-surface-subtle p-4"
          >
            <p className="flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              <span>https://tapflow.bio/@{workspaceHandle}</span>
            </p>
            <p className="mt-1.5 text-base font-semibold text-primary">{liveSeoPreview.title}</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {liveSeoPreview.description}
            </p>
          </div>

          <div className="mt-4 space-y-3">
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="seo-meta-title" className="text-xs font-semibold text-foreground">
                  Custom page title (SEO Meta Title)
                </label>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {metaTitle.length}/70
                </span>
              </div>
              <input
                id="seo-meta-title"
                name="metaTitle"
                type="text"
                maxLength={70}
                disabled={!canEdit || busyAction !== null}
                value={metaTitle}
                onChange={(e) => setMetaTitle(e.target.value)}
                placeholder={`${displayNameInput.trim() || workspaceHandle} (@${workspaceHandle})`}
                className="mt-1.5 min-h-[48px] w-full rounded-xl border border-border bg-background px-3.5 text-base text-foreground disabled:opacity-60 sm:min-h-[44px] sm:text-sm"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="seo-meta-description"
                  className="text-xs font-semibold text-foreground"
                >
                  Custom description (SEO Meta Description)
                </label>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {metaDescription.length}/160
                </span>
              </div>
              <textarea
                id="seo-meta-description"
                name="metaDescription"
                rows={2}
                maxLength={160}
                disabled={!canEdit || busyAction !== null}
                value={metaDescription}
                onChange={(e) => setMetaDescription(e.target.value)}
                placeholder="Write a 1-sentence summary telling visitors why they should tap your offers..."
                className="mt-1.5 w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-base text-foreground disabled:opacity-60 sm:text-sm"
              />
            </div>
          </div>
        </fieldset>

        <fieldset className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6 space-y-4">
          <legend className="flex items-center gap-2 px-1 text-base font-semibold text-foreground">
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Storefront Experience &amp; Safety</span>
          </legend>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-subtle p-4">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div>
                <p className="text-xs font-semibold text-foreground">Sensitive Content Notice (18+)</p>
                <p className="text-[11px] text-muted-foreground">
                  Require visitors on /@{workspaceHandle} to confirm an age/content notice before seeing offers.
                </p>
              </div>
            </div>
            <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-3.5 text-xs font-semibold text-foreground">
              <input
                id="sensitive-warning-toggle"
                type="checkbox"
                disabled={!canEdit || busyAction !== null}
                checked={sensitiveWarning}
                onChange={(e) => setSensitiveWarning(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              <span>Require notice</span>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={!canEdit || busyAction !== null}
              aria-pressed={footerPosition === "bottom"}
              onClick={() => setFooterPosition("bottom")}
              className={
                footerPosition === "bottom"
                  ? "min-h-[52px] rounded-2xl border-2 border-primary bg-surface-subtle px-4 py-2 text-left"
                  : "min-h-[52px] rounded-2xl border border-border bg-background px-4 py-2 text-left hover:bg-surface-subtle"
              }
            >
              <span className="block text-xs font-semibold text-foreground">Footer at Bottom</span>
              <span className="mt-0.5 block text-[11px] text-muted-foreground">
                Appears naturally below all offers (recommended)
              </span>
            </button>

            <button
              type="button"
              disabled={!canEdit || busyAction !== null}
              aria-pressed={footerPosition === "pinned"}
              onClick={() => setFooterPosition("pinned")}
              className={
                footerPosition === "pinned"
                  ? "min-h-[52px] rounded-2xl border-2 border-primary bg-surface-subtle px-4 py-2 text-left"
                  : "min-h-[52px] rounded-2xl border border-border bg-background px-4 py-2 text-left hover:bg-surface-subtle"
              }
            >
              <span className="block text-xs font-semibold text-foreground">Pinned Footer Bar</span>
              <span className="mt-0.5 block text-[11px] text-muted-foreground">
                Fixed subtle bottom bar while scrolling long pages
              </span>
            </button>
          </div>

          <div className="rounded-2xl border border-border bg-surface-subtle p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <BrandMark size={24} variant={preset === "midnight_slate" ? "ice" : "badge"} />
                <div>
                  <p className="text-xs font-semibold text-foreground">Storefront Co-Branding</p>
                  <p className="text-[11px] text-muted-foreground">
                    {brandAttribution.canHideBadge
                      ? isWhiteLabel
                        ? "White-label mode active: TapFlow footer badge hidden."
                        : "Showing theme-matched TapFlow 0% Fee badge."
                      : "Free plan displays the theme-matched TapFlow 0% Fee trust badge."}
                  </p>
                </div>
              </div>

              {brandAttribution.canHideBadge ? (
                <button
                  type="button"
                  disabled={!canEdit || busyAction !== null}
                  aria-pressed={isWhiteLabel}
                  onClick={() => onToggleBrandBadge(!isWhiteLabel)}
                  className={
                    isWhiteLabel
                      ? "min-h-[44px] rounded-full border-2 border-primary bg-background px-4 text-xs font-semibold text-foreground"
                      : "min-h-[44px] rounded-full border border-border bg-background px-4 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-60"
                  }
                >
                  {isWhiteLabel ? "White-Label On" : "Hide TapFlow Badge"}
                </button>
              ) : (
                <span className="inline-flex items-center rounded-full border border-border bg-background px-3 py-1 font-mono text-[11px] font-medium text-muted-foreground">
                  Pro · White-Label Unlock
                </span>
              )}
            </div>
          </div>
        </fieldset>

        <fieldset className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6">
          <legend className="flex items-center gap-2 px-1 text-base font-semibold text-foreground">
            <LineChart className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>External Tracking Pixels (Optional)</span>
          </legend>
          <p className="mt-1 text-xs text-muted-foreground">
            For advanced creators running paid ads. Strictly validates IDs — no unsafe custom scripts.
          </p>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="settings-ga4-id"
                className="block text-xs font-semibold text-foreground"
              >
                Google Analytics 4 ID
              </label>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Starts with <code className="font-mono">G-</code> (e.g. G-ABC1234567).
              </p>
              <input
                id="settings-ga4-id"
                name="gaMeasurementId"
                type="text"
                disabled={!canEdit || busyAction !== null}
                value={gaMeasurementId}
                onChange={(e) => {
                  const val = e.target.value;
                  setGaMeasurementId(val);
                  if (touchedFields.gaMeasurementId) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      gaMeasurementId: validateField("gaMeasurementId", val),
                    }));
                  }
                }}
                onBlur={(e) => handleBlurValidation("gaMeasurementId", e.target.value)}
                aria-invalid={
                  touchedFields.gaMeasurementId && fieldErrors.gaMeasurementId ? true : undefined
                }
                aria-describedby={
                  touchedFields.gaMeasurementId && fieldErrors.gaMeasurementId
                    ? "settings-ga4-error"
                    : undefined
                }
                placeholder="G-XXXXXXXXXX"
                className="mt-1.5 min-h-[48px] w-full rounded-xl border border-border bg-background px-3.5 font-mono text-base text-foreground aria-[invalid=true]:border-red-500 disabled:opacity-60 sm:min-h-[44px] sm:text-sm"
              />
              {touchedFields.gaMeasurementId && fieldErrors.gaMeasurementId ? (
                <p id="settings-ga4-error" role="alert" className="mt-1 text-xs font-medium text-red-700">
                  {fieldErrors.gaMeasurementId}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="settings-meta-pixel-id"
                className="block text-xs font-semibold text-foreground"
              >
                Meta (Facebook) Pixel ID
              </label>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                10 to 20 digits only (numbers without spaces).
              </p>
              <input
                id="settings-meta-pixel-id"
                name="metaPixelId"
                type="text"
                inputMode="numeric"
                disabled={!canEdit || busyAction !== null}
                value={metaPixelId}
                onChange={(e) => {
                  const val = e.target.value;
                  setMetaPixelId(val);
                  if (touchedFields.metaPixelId) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      metaPixelId: validateField("metaPixelId", val),
                    }));
                  }
                }}
                onBlur={(e) => handleBlurValidation("metaPixelId", e.target.value)}
                aria-invalid={
                  touchedFields.metaPixelId && fieldErrors.metaPixelId ? true : undefined
                }
                aria-describedby={
                  touchedFields.metaPixelId && fieldErrors.metaPixelId
                    ? "settings-pixel-error"
                    : undefined
                }
                placeholder="123456789012345"
                className="mt-1.5 min-h-[48px] w-full rounded-xl border border-border bg-background px-3.5 font-mono text-base text-foreground aria-[invalid=true]:border-red-500 disabled:opacity-60 sm:min-h-[44px] sm:text-sm"
              />
              {touchedFields.metaPixelId && fieldErrors.metaPixelId ? (
                <p
                  id="settings-pixel-error"
                  role="alert"
                  className="mt-1 text-xs font-medium text-red-700"
                >
                  {fieldErrors.metaPixelId}
                </p>
              ) : null}
            </div>
          </div>
        </fieldset>

        {canEdit ? (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busyAction !== null}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-primary px-6 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary-hover disabled:opacity-60"
            >
              {busyAction === "settings" ? "Saving Settings..." : "Save Storefront Settings"}
            </button>
          </div>
        ) : null}
      </form>
    </div>
  );
}
