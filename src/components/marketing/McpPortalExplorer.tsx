"use client";

import {
  Check,
  Copy,
  Cpu,
  Lock,
  Search,
  ShieldCheck,
  Terminal,
  X,
} from "lucide-react";
import { useId, useMemo, useState } from "react";
import {
  REMOTE_MCP_TOOLS,
  WEBMCP_TOOLS,
  buildMcpClientConfigSnippet,
  type McpClientKind,
  type RemoteMcpToolDoc,
} from "@/modules/mcp/catalog";

type ScopeFilter = "All" | "mcp:read" | "mcp:draft" | "mcp:propose" | "agency:*";

const SCOPE_FILTERS: readonly ScopeFilter[] = [
  "All",
  "mcp:read",
  "mcp:draft",
  "mcp:propose",
  "agency:*",
];

const CLIENT_TABS: ReadonlyArray<{ id: McpClientKind; label: string; fileHint: string }> = [
  { id: "claude", label: "Claude Desktop", fileHint: "claude_desktop_config.json" },
  { id: "cursor", label: "Cursor", fileHint: ".cursor/mcp.json" },
  { id: "vscode", label: "VS Code", fileHint: ".vscode/mcp.json" },
];

function matchesScopeFilter(tool: RemoteMcpToolDoc, filter: ScopeFilter): boolean {
  if (filter === "All") return true;
  if (filter === "agency:*") {
    return tool.requiredScopes.some((scope) => scope.startsWith("agency:"));
  }
  return tool.requiredScopes.includes(filter);
}

function matchesSearchQuery(
  fields: readonly string[],
  normalizedQuery: string
): boolean {
  if (!normalizedQuery) return true;
  return fields.some((field) => field.toLowerCase().includes(normalizedQuery));
}

export interface McpPortalExplorerProps {
  baseUrl: string;
}

export function McpPortalExplorer({ baseUrl }: McpPortalExplorerProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>("All");
  const [activeClient, setActiveClient] = useState<McpClientKind>("claude");
  const [copyStatus, setCopyStatus] = useState<string>("");

  const searchInputId = useId();
  const tabBaseId = useId();

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredRemoteTools = useMemo(() => {
    return REMOTE_MCP_TOOLS.filter((tool) => {
      if (!matchesScopeFilter(tool, scopeFilter)) return false;
      return matchesSearchQuery(
        [
          tool.name,
          tool.title,
          tool.description,
          tool.scopeLabel,
          tool.riskLabel,
          ...tool.requiredScopes,
          ...tool.targetEntities,
        ],
        normalizedQuery
      );
    });
  }, [normalizedQuery, scopeFilter]);

  const filteredWebMcpTools = useMemo(() => {
    if (scopeFilter !== "All") return [];
    return WEBMCP_TOOLS.filter((tool) =>
      matchesSearchQuery(
        [
          tool.name,
          tool.title,
          tool.description,
          tool.surfaceLabel,
          tool.routePath,
          ...tool.targetEntities,
        ],
        normalizedQuery
      )
    );
  }, [normalizedQuery, scopeFilter]);

  const snippetJson = useMemo(
    () => buildMcpClientConfigSnippet(baseUrl, activeClient),
    [baseUrl, activeClient]
  );

  const activeClientMeta =
    CLIENT_TABS.find((tab) => tab.id === activeClient) ?? CLIENT_TABS[0];

  async function handleCopySnippet() {
    try {
      if (!navigator?.clipboard?.writeText) {
        setCopyStatus("Clipboard unavailable; select and copy the JSON snippet below.");
        return;
      }
      await navigator.clipboard.writeText(snippetJson);
      setCopyStatus(`Copied ${activeClientMeta.label} config JSON`);
    } catch {
      setCopyStatus("Clipboard unavailable; select and copy the JSON snippet below.");
    }
  }

  return (
    <div className="space-y-12">
      {/* Interactive Client Configurator */}
      <section
        aria-labelledby="mcp-client-config-heading"
        className="rounded-3xl border border-border bg-surface-dark p-6 text-white sm:p-8"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 font-mono text-xs text-emerald-300">
              <Terminal className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Streamable HTTP · {baseUrl}/api/mcp</span>
            </p>
            <h2
              id="mcp-client-config-heading"
              className="mt-2 text-2xl font-semibold tracking-tight text-white"
            >
              Connect Claude Desktop, Cursor, or VS Code in 30 seconds
            </h2>
            <p className="mt-1.5 text-sm text-white/75">
              Mint a scoped <code className="font-mono text-white">tf_mcp_...</code> Bearer token in{" "}
              <code className="font-mono text-white">/dashboard/ai</code> and paste this config.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="MCP client configuration"
            className="flex flex-wrap gap-2 rounded-2xl border border-white/15 bg-white/[0.05] p-1.5"
          >
            {CLIENT_TABS.map((tab) => {
              const selected = tab.id === activeClient;
              return (
                <button
                  key={tab.id}
                  id={`${tabBaseId}-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`${tabBaseId}-panel`}
                  onClick={() => {
                    setActiveClient(tab.id);
                    setCopyStatus("");
                  }}
                  className={
                    selected
                      ? "inline-flex min-h-[44px] items-center rounded-xl bg-white px-4 text-sm font-semibold text-foreground shadow-xs"
                      : "inline-flex min-h-[44px] items-center rounded-xl px-4 text-sm font-medium text-white/80 transition-colors hover:bg-white/10 hover:text-white"
                  }
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          id={`${tabBaseId}-panel`}
          role="tabpanel"
          aria-labelledby={`${tabBaseId}-tab-${activeClient}`}
          className="mt-6 min-w-0 overflow-hidden rounded-2xl border border-white/15 bg-black/55"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
            <span className="font-mono text-xs text-white/70">{activeClientMeta.fileHint}</span>
            <button
              type="button"
              onClick={handleCopySnippet}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              {copyStatus.startsWith("Copied") ? (
                <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              <span>Copy Config JSON</span>
            </button>
          </div>
          <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-emerald-100">
            <code>{snippetJson}</code>
          </pre>
        </div>

        <div
          role="status"
          aria-live="polite"
          className="mt-3 min-h-[20px] font-mono text-xs text-emerald-300"
        >
          {copyStatus}
        </div>
      </section>

      {/* Search & Scope Filter Toolbar */}
      <section aria-labelledby="mcp-catalog-heading" className="space-y-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h2
              id="mcp-catalog-heading"
              className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl"
            >
              Searchable MCP &amp; WebMCP Tool Catalog
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Showing {filteredRemoteTools.length} of {REMOTE_MCP_TOOLS.length} Remote MCP tools
              {scopeFilter === "All"
                ? ` and ${filteredWebMcpTools.length} of ${WEBMCP_TOOLS.length} browser WebMCP tools`
                : " (WebMCP tools hidden while Bearer scope filter is active)"}
              .
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-4 rounded-2xl border border-border bg-surface-subtle p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative min-w-0 flex-1">
            <label htmlFor={searchInputId} className="sr-only">
              Search tools by name, description, or entity
            </label>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              id={searchInputId}
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search tools by name, description, or entity"
              className="min-h-[44px] w-full rounded-xl border border-border bg-background pl-10 pr-12 text-sm text-foreground placeholder:text-muted-foreground"
            />
            {searchQuery ? (
              <button
                type="button"
                aria-label="Clear tool search"
                onClick={() => setSearchQuery("")}
                className="absolute right-0 top-1/2 inline-flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-xl text-muted-foreground hover:bg-surface-subtle hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div
            role="group"
            aria-label="Filter tools by MCP scope"
            className="flex flex-wrap gap-2"
          >
            {SCOPE_FILTERS.map((filter) => {
              const active = scopeFilter === filter;
              return (
                <button
                  key={filter}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setScopeFilter(filter)}
                  className={
                    active
                      ? "inline-flex min-h-[44px] items-center rounded-full bg-primary px-4 font-mono text-xs font-semibold text-primary-foreground shadow-xs"
                      : "inline-flex min-h-[44px] items-center rounded-full border border-border bg-background px-4 font-mono text-xs font-medium text-foreground transition-colors hover:bg-surface-warm"
                  }
                >
                  {filter}
                </button>
              );
            })}
          </div>
        </div>

        {/* Remote MCP Tools Grid */}
        {filteredRemoteTools.length === 0 && filteredWebMcpTools.length === 0 ? (
          <div className="rounded-3xl border border-border bg-surface-subtle p-8 text-center">
            <p className="text-base font-semibold text-foreground">
              No MCP or WebMCP tools match your current filter.
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Try clearing the keyword query or resetting the scope filter back to All.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setScopeFilter("All");
              }}
              className="mt-4 inline-flex min-h-[44px] items-center rounded-full border border-border bg-background px-5 text-sm font-semibold text-foreground hover:bg-surface-warm"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="space-y-8">
            {filteredRemoteTools.length > 0 ? (
              <div className="space-y-4">
                <h3 className="flex items-center gap-2 text-lg font-semibold text-foreground">
                  <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
                  <span>Remote MCP v2 Tools ({filteredRemoteTools.length})</span>
                </h3>
                <div className="grid gap-4 md:grid-cols-2">
                  {filteredRemoteTools.map((tool) => (
                    <article
                      key={tool.name}
                      className="flex min-w-0 flex-col justify-between rounded-2xl border border-border bg-background p-5 shadow-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <code className="break-all font-mono text-sm font-semibold text-foreground">
                            {tool.name}
                          </code>
                          <span
                            className={
                              tool.readOnly
                                ? "inline-flex items-center rounded-full border border-verified/30 bg-verified-surface px-2.5 py-0.5 font-mono text-[11px] font-semibold text-verified-ink"
                                : "inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-900"
                            }
                          >
                            {!tool.readOnly ? (
                              <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            ) : null}
                            <span>{tool.riskLabel}</span>
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm font-medium text-foreground">{tool.title}</p>
                        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                          {tool.description}
                        </p>
                      </div>

                      <dl className="mt-4 space-y-2 border-t border-border pt-3 text-xs">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <dt className="font-medium text-muted-foreground">Scope</dt>
                          <dd className="min-w-0 max-w-full break-all font-mono text-foreground">
                            {tool.scopeLabel}
                          </dd>
                        </div>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <dt className="font-medium text-muted-foreground">Entities</dt>
                          <dd className="min-w-0 max-w-full break-words font-mono text-foreground">
                            {tool.targetEntities.join(", ")}
                          </dd>
                        </div>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <dt className="font-medium text-muted-foreground">Inputs</dt>
                          <dd className="min-w-0 max-w-full break-words font-mono text-muted-foreground">
                            {tool.parametersSummary}
                          </dd>
                        </div>
                      </dl>
                    </article>
                  ))}
                </div>
              </div>
            ) : null}

            {filteredWebMcpTools.length > 0 ? (
              <div className="space-y-4">
                <h3 className="flex items-center gap-2 text-lg font-semibold text-foreground">
                  <Cpu className="h-5 w-5 text-primary" aria-hidden="true" />
                  <span>Browser WebMCP Tools ({filteredWebMcpTools.length})</span>
                </h3>
                <div className="grid gap-4 md:grid-cols-2">
                  {filteredWebMcpTools.map((tool) => (
                    <article
                      key={tool.name}
                      className="flex min-w-0 flex-col justify-between rounded-2xl border border-border bg-surface-subtle p-5"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <code className="break-all font-mono text-sm font-semibold text-foreground">
                            {tool.name}
                          </code>
                          <span className="inline-flex items-center rounded-full border border-border bg-background px-2.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                            {tool.surfaceLabel}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm font-medium text-foreground">{tool.title}</p>
                        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                          {tool.description}
                        </p>
                      </div>

                      <dl className="mt-4 space-y-2 border-t border-border pt-3 text-xs">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <dt className="font-medium text-muted-foreground">Route</dt>
                          <dd className="min-w-0 max-w-full break-words font-mono text-foreground">
                            {tool.routePath}
                          </dd>
                        </div>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <dt className="font-medium text-muted-foreground">Safety Tier</dt>
                          <dd className="min-w-0 max-w-full break-words font-mono text-foreground">
                            {tool.riskLabel}
                          </dd>
                        </div>
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <dt className="font-medium text-muted-foreground">Entities</dt>
                          <dd className="min-w-0 max-w-full break-words font-mono text-foreground">
                            {tool.targetEntities.join(", ")}
                          </dd>
                        </div>
                      </dl>
                    </article>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
