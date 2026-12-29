"use client";

import Link from "next/link";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Instagram,
  MessageCircle,
  MessagesSquare,
  Send,
  Settings,
  Sparkles,
} from "lucide-react";
import type { DashboardFlowDto, DashboardLeadDto, DashboardRunDto } from "@/modules/automations/dashboard-queries";
import type { ChannelKind, MaskedChannelConnectionDto } from "@/modules/channels/types";

export type AutomationChannelTab = "all" | ChannelKind;

export interface ChannelStarterTemplate {
  id: string;
  title: string;
  description: string;
  flowName: string;
  channelScope: ChannelKind;
  triggerKind: "dm_message" | "comment_trigger";
  keywordsText: string;
  replyText: string;
  captureLead: boolean;
  delayMinutes: string;
  followupText: string;
}

export const CHANNEL_META: Record<
  ChannelKind,
  {
    label: string;
    shortDesc: string;
    defaultTrigger: "dm_message" | "comment_trigger";
    defaultSimText: string;
    accentClass: string;
    templates: readonly ChannelStarterTemplate[];
  }
> = {
  instagram: {
    label: "Instagram",
    shortDesc: "Reel comment triggers, Story replies & DM keyword offers",
    defaultTrigger: "comment_trigger",
    defaultSimText: "LINK please!",
    accentClass: "text-[#E1306C] border-[#E1306C]/30 bg-[#E1306C]/5",
    templates: [
      {
        id: "ig_reel_comment",
        title: "Reel Comment → Instant Offer DM",
        description: "Reply automatically when followers comment LINK or GUIDE on your Reel.",
        flowName: "IG Reel Comment AutoDM",
        channelScope: "instagram",
        triggerKind: "comment_trigger",
        keywordsText: "link, guide, send, pdf",
        replyText: "Just sent your private link! Tap here before it expires: {{secret_link}}",
        captureLead: true,
        delayMinutes: "0",
        followupText: "",
      },
      {
        id: "ig_story_lead",
        title: "Story Keyword → Freebie & Lead",
        description: "Capture email/WhatsApp from Story DMs and send a free lead magnet.",
        flowName: "IG Story Lead Magnet",
        channelScope: "instagram",
        triggerKind: "dm_message",
        keywordsText: "free, checklist, template",
        replyText: "Here is your starter pack! Grab it here: {{secret_link}}",
        captureLead: true,
        delayMinutes: "30",
        followupText: "Did you get a chance to open the checklist? Reply if you need help!",
      },
    ],
  },
  whatsapp: {
    label: "WhatsApp",
    shortDesc: "Hinglish buyer replies, UPI checkout links & 15-min nudges",
    defaultTrigger: "dm_message",
    defaultSimText: "bhai meal guide link bhej do",
    accentClass: "text-[#128C7E] border-[#128C7E]/30 bg-[#128C7E]/5",
    templates: [
      {
        id: "wa_hinglish_sales",
        title: "Hinglish Inquiry → Direct UPI Link",
        description: "Matches Hinglish asks like 'bhej do' or 'price' and replies with instant checkout.",
        flowName: "WhatsApp Hinglish Closer",
        channelScope: "whatsapp",
        triggerKind: "dm_message",
        keywordsText: "guide, price, bhej do, details, link",
        replyText: "Namaste! Yahan se aap direct UPI (0% fee) se access le sakte hain: {{secret_link}}",
        captureLead: true,
        delayMinutes: "15",
        followupText: "Quick reminder — aapka special discount link abhi active hai: {{secret_link}}",
      },
      {
        id: "wa_1on1_booking",
        title: "1:1 Call Inquiry → Booking Funnel",
        description: "Capture buyer phone & route high-ticket prospects straight to 1:1 checkout.",
        flowName: "WhatsApp 1:1 Advisory",
        channelScope: "whatsapp",
        triggerKind: "dm_message",
        keywordsText: "call, coaching, consult, book",
        replyText: "Glad you reached out! Pick your slot and reserve here: {{secret_link}}",
        captureLead: true,
        delayMinutes: "0",
        followupText: "",
      },
    ],
  },
  telegram: {
    label: "Telegram",
    shortDesc: "Bot /start commands, group promos & digital product delivery",
    defaultTrigger: "dm_message",
    defaultSimText: "/start course",
    accentClass: "text-[#0088CC] border-[#0088CC]/30 bg-[#0088CC]/5",
    templates: [
      {
        id: "tg_bot_start",
        title: "/start Bot Command → Store Offer",
        description: "Greets subscribers messaging your Telegram bot with your featured offer.",
        flowName: "Telegram Bot Welcome",
        channelScope: "telegram",
        triggerKind: "dm_message",
        keywordsText: "start, course, join, offer",
        replyText: "Welcome! Unlock full access directly inside TapFlow here: {{secret_link}}",
        captureLead: true,
        delayMinutes: "0",
        followupText: "",
      },
      {
        id: "tg_vip_pass",
        title: "VIP Community Join → Checkout",
        description: "Replies with your private community pass when members ask how to join.",
        flowName: "Telegram VIP Pass Flow",
        channelScope: "telegram",
        triggerKind: "dm_message",
        keywordsText: "vip, group, community, pass",
        replyText: "Join our private members channel via this instant pass: {{secret_link}}",
        captureLead: true,
        delayMinutes: "20",
        followupText: "Spots are open — tap your link anytime to unlock instant access.",
      },
    ],
  },
  messenger: {
    label: "Messenger",
    shortDesc: "Facebook Page DM & post comment keyword automations",
    defaultTrigger: "dm_message",
    defaultSimText: "send details please",
    accentClass: "text-[#006AFF] border-[#006AFF]/30 bg-[#006AFF]/5",
    templates: [
      {
        id: "fb_page_comment",
        title: "FB Post Comment → Auto-Reply",
        description: "Automatically message anyone commenting INFO or PRICE on your Page post.",
        flowName: "Messenger Post AutoDM",
        channelScope: "messenger",
        triggerKind: "comment_trigger",
        keywordsText: "info, price, details, send",
        replyText: "Thanks for commenting! Here is the direct offer link: {{secret_link}}",
        captureLead: true,
        delayMinutes: "0",
        followupText: "",
      },
      {
        id: "fb_dm_faq",
        title: "Page Inbox FAQ → Offer Link",
        description: "Respond immediately to inbound Facebook Page messages 24/7.",
        flowName: "Messenger Inbox Helper",
        channelScope: "messenger",
        triggerKind: "dm_message",
        keywordsText: "hello, buy, ebook, course",
        replyText: "Hey there! You can grab instant access right here: {{secret_link}}",
        captureLead: true,
        delayMinutes: "0",
        followupText: "",
      },
    ],
  },
};

export const CHANNEL_TAB_ORDER: readonly ChannelKind[] = [
  "instagram",
  "whatsapp",
  "telegram",
  "messenger",
];

export function renderChannelIcon(channel: AutomationChannelTab) {
  switch (channel) {
    case "instagram":
      return <Instagram className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case "whatsapp":
      return <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case "telegram":
      return <Send className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case "messenger":
      return <MessagesSquare className="h-4 w-4 shrink-0" aria-hidden="true" />;
    default:
      return <Bot className="h-4 w-4 shrink-0" aria-hidden="true" />;
  }
}

interface ChannelAutomationOverviewProps {
  activeChannel: AutomationChannelTab;
  flows: DashboardFlowDto[];
  runs: DashboardRunDto[];
  leads: DashboardLeadDto[];
  connections: MaskedChannelConnectionDto[];
  canEdit: boolean;
  onSelectChannel: (channel: AutomationChannelTab) => void;
  onApplyTemplate: (template: ChannelStarterTemplate) => void;
}

export function ChannelAutomationOverview({
  activeChannel,
  flows,
  runs,
  leads,
  connections,
  canEdit,
  onSelectChannel,
  onApplyTemplate,
}: ChannelAutomationOverviewProps) {
  if (activeChannel === "all") {
    return (
      <section
        aria-label="Channel automation workspaces"
        className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4"
      >
        {CHANNEL_TAB_ORDER.map((ch) => {
          const meta = CHANNEL_META[ch];
          const connected = connections.some((c) => c.channel === ch && c.status === "connected");
          const chFlows = flows.filter(
            (f) => f.channelScope === ch || f.channelScope === "omnichannel"
          );
          const liveCount = chFlows.filter((f) => f.status === "live").length;
          const chRunsCount = runs.filter((r) => r.channel === ch).length;
          const chLeadsCount = leads.filter((l) => l.sourceChannel === ch).length;

          return (
            <article
              key={ch}
              className="flex flex-col justify-between rounded-3xl border border-border bg-background p-4 shadow-xs"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${meta.accentClass}`}
                  >
                    {renderChannelIcon(ch)}
                    <span>{meta.label}</span>
                  </span>

                  <span
                    className={
                      connected
                        ? "inline-flex items-center gap-1 rounded-full bg-verified-surface px-2 py-0.5 font-mono text-[10px] font-semibold text-verified-ink"
                        : "rounded-full border border-border bg-surface-subtle px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                    }
                  >
                    {connected ? "Connected" : "Setup"}
                  </span>
                </div>

                <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
                  {meta.shortDesc}
                </p>

                <dl className="mt-3 grid grid-cols-3 gap-2 rounded-2xl border border-border bg-surface-subtle p-2.5 text-center font-mono text-[11px]">
                  <div>
                    <dt className="text-[10px] text-muted-foreground">Live</dt>
                    <dd className="font-semibold text-foreground">{liveCount}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-muted-foreground">Runs</dt>
                    <dd className="font-semibold text-foreground">{chRunsCount}</dd>
                  </div>
                  <div>
                    <dt className="text-[10px] text-muted-foreground">Leads</dt>
                    <dd className="font-semibold text-foreground">{chLeadsCount}</dd>
                  </div>
                </dl>
              </div>

              <button
                type="button"
                onClick={() => onSelectChannel(ch)}
                className="mt-3 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-full border border-border bg-surface-subtle px-3 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:bg-background"
              >
                <span>Open {meta.label} Studio</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </article>
          );
        })}
      </section>
    );
  }

  const meta = CHANNEL_META[activeChannel];
  const isConnected = connections.some(
    (c) => c.channel === activeChannel && c.status === "connected"
  );

  return (
    <section
      aria-label={`${meta.label} automation studio`}
      className="rounded-3xl border border-border bg-background p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <div className={`rounded-2xl border p-2.5 ${meta.accentClass}`}>
            {renderChannelIcon(activeChannel)}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-foreground">
                {meta.label} Automation Studio
              </h2>
              {isConnected ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-verified-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-verified-ink">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  <span>Vault Connected</span>
                </span>
              ) : (
                <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-900">
                  Dry-Run Ready (Connect {meta.label} for live DMs)
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">{meta.shortDesc}</p>
          </div>
        </div>

        <Link
          href="/dashboard/channels"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-4 text-xs font-semibold text-foreground hover:border-primary"
        >
          <Settings className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isConnected ? `Manage ${meta.label} Keys` : `Connect ${meta.label}`}</span>
        </Link>
      </div>

      {canEdit ? (
        <div className="mt-4">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>1-Click {meta.label} Playbooks</span>
          </p>
          <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
            {meta.templates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onApplyTemplate(tpl)}
                className="flex items-start justify-between gap-3 rounded-2xl border border-border bg-surface-subtle p-3.5 text-left transition-colors hover:border-primary hover:bg-background"
              >
                <div>
                  <p className="text-xs font-semibold text-foreground">{tpl.title}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    {tpl.description}
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-semibold text-primary">
                  Use
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
