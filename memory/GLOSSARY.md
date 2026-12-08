# Domain Glossary: SuperProfile / Cosmofeed

- **SuperProfile (`superprofile.bio`):** Creator monetization and Instagram automation platform rebranded from **Cosmofeed** (`cosmofeed.com`, `prod.api.cosmofeed.com`, `cdn.cosmofeed.com`).
- **AutoDM:** Instagram/Facebook comment-to-DM, story reply, and live DM automation engine (`/auto-dm`, `/in/auto-dm`, `/creator/auto-dm`).
- **Mozart:** Internal Next.js codename for AI DM/Creator Assistant workflows (`/creator/mozart`, `/creator/mozart/onboarding`, `/creator/mozart/goals-knowledge`, `/mozart/oauth-callback`, `auto-dm?tab=agents`).
- **Agent Platform (`agent-access`, `agent-assets`):** Browser consent & management portal (`/creator/agent-access`, `/agent-platform/browser/*`) controlling MCP connection URLs, agency activity, and Telegram/Zoom agent connections.
- **SuperAI (`/creator/superai`):** Creator AI workspace/account connection routes (`connect`, `connect-account`).
- **SuperLinks (`www.spf.bio`):** Branded short-link & attribution feature (`/creator/super-links`).
- **SuperAds (`/superads`, `/creator/super-ads`):** Ad-funnel builder integrating Meta Ads Manager, Shopify (`/integrations/shopify/*`), and Razorpay/Stripe checkout.
- **Store / Site Dual Prefix (`/store/[username]` & `/site/[username]`):** Identical Next.js storefront trees serving creator digital products, courses, bookings, and buyer purchases.
- **Creator Confirmation (`needsCreatorConfirmation`):** Onboarding branch triggered when `!isCreator && buyer === true` to upgrade an existing buyer account into a creator account.
- **Domestic vs Global SaaS (`needToPurchaseSaasForDomesticOnboardingCreator`):** Onboarding paywall fork separating INR/Razorpay (`₹99 -> ₹499/mo`) from USD/Stripe (`$4.99 -> $29/mo`), where `partnerReferral` hides the skip button for global creators.
- **WebMCP (`navigator.modelContext`):** Browser-side MCP registration API (`0` tools observed on `superprofile.bio`; SuperProfile hosts MCP server-side at `mcp.superprofile.bio/mcp`).
