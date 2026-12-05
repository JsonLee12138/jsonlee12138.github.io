import type { Locale, LocaleResourceTree } from "../../i18n";
import type { TranslateFn } from "../../i18n/types";
import { dispatchReplayBoot } from "../../lib/boot";
import type { FinderViewMode } from "../../lib/desktop-events";
import type { DesktopWindowId } from "../../lib/desktop-wm";

export interface DesktopProductItem {
  slug: string;
  name: string;
  tagline: string;
  category: string;
  statusLabel: string;
  statusTone: "active" | "muted";
  platforms: string[];
  href: string;
}

export interface DesktopWeeklyItem {
  slug: string;
  issueLabel: string;
  title: string;
  description: string;
  publishedAt: string;
  picksLabel: string;
  href: string;
}

export interface DesktopEssayItem {
  slug: string;
  title: string;
  description: string;
  publishedAt: string;
  seriesLabel: string;
  readingTimeLabel: string;
  href: string;
}

export interface DesktopCatalogData {
  locale: Locale;
  products: DesktopProductItem[];
  weekly: DesktopWeeklyItem[];
  essays: DesktopEssayItem[];
  paths: {
    products: string;
    weekly: string;
    essays: string;
    rss: string;
  };
}

export interface MacFinderViewProps {
  windowId: Exclude<DesktopWindowId, "card">;
  catalog: DesktopCatalogData;
  finderView: FinderViewMode;
  onChangeFinderView: (view: FinderViewMode) => void;
  onOpenWindow: (id: DesktopWindowId) => void;
  t: TranslateFn<LocaleResourceTree>;
}

function MiniFolderSvg({ accent = "var(--plat-selection-bg)" }: { accent?: string }) {
  return (
    <svg className="h-7 w-7 shrink-0" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path
        d="M3 8.5C3 7.95 3.45 7.5 4 7.5H10.5L12.5 10H24C24.55 10 25 10.45 25 11V22C25 22.55 24.55 23 24 23H4C3.45 23 3 22.55 3 22V8.5Z"
        fill="var(--plat-face)"
        stroke="var(--plat-frame)"
        strokeWidth="1.3"
      />
      <rect
        x="5"
        y="12"
        width="18"
        height="9"
        fill="var(--bg-surface)"
        stroke="var(--plat-shadow)"
        strokeWidth="0.9"
      />
      <rect x="7" y="14" width="6" height="1.8" fill={accent} />
    </svg>
  );
}

function MiniDocumentSvg({ accent = "var(--accent-phosphor)" }: { accent?: string }) {
  return (
    <svg className="h-7 w-7 shrink-0" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path
        d="M6 4H17L22 9V24H6V4Z"
        fill="var(--bg-surface)"
        stroke="var(--plat-frame)"
        strokeWidth="1.3"
      />
      <path d="M17 4V9H22" fill="var(--plat-face)" stroke="var(--plat-frame)" strokeWidth="1.1" />
      <rect x="9" y="12" width="10" height="1.6" fill={accent} />
      <line x1="9" y1="16.2" x2="19" y2="16.2" stroke="var(--plat-shadow)" strokeWidth="1.2" />
      <line x1="9" y1="19.5" x2="16" y2="19.5" stroke="var(--plat-shadow)" strokeWidth="1.2" />
    </svg>
  );
}

function MiniAppSvg() {
  return (
    <svg className="h-7 w-7 shrink-0" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect
        x="4"
        y="4"
        width="20"
        height="20"
        rx="2"
        fill="var(--plat-face)"
        stroke="var(--plat-frame)"
        strokeWidth="1.3"
      />
      <rect
        x="6.5"
        y="7"
        width="15"
        height="11"
        fill="var(--bg-surface)"
        stroke="var(--plat-shadow)"
        strokeWidth="1"
      />
      <path
        d="M9.5 14L12.5 11L15 13.5L18.5 10"
        stroke="var(--accent-phosphor)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line x1="7" y1="21" x2="21" y2="21" stroke="var(--plat-shadow)" strokeWidth="1.3" />
    </svg>
  );
}

function HappyMacEmblemSvg() {
  return (
    <svg className="h-11 w-11 shrink-0" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect
        x="5"
        y="3"
        width="22"
        height="24"
        rx="2"
        fill="var(--plat-face)"
        stroke="var(--plat-frame)"
        strokeWidth="1.5"
      />
      <rect
        x="8.5"
        y="6.5"
        width="15"
        height="11"
        rx="1"
        fill="var(--bg-surface)"
        stroke="var(--plat-frame)"
        strokeWidth="1.2"
      />
      <rect x="12" y="9.5" width="1.8" height="2.4" fill="var(--plat-frame)" />
      <rect x="18.2" y="9.5" width="1.8" height="2.4" fill="var(--plat-frame)" />
      <path
        d="M13 14.3C14.2 15.6 17.8 15.6 19 14.3"
        stroke="var(--plat-frame)"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <line x1="9" y1="21.5" x2="16" y2="21.5" stroke="var(--plat-shadow)" strokeWidth="1.4" />
      <rect x="19" y="20.5" width="4" height="2" fill="var(--accent-phosphor)" />
      <rect
        x="8"
        y="27"
        width="16"
        height="2.5"
        fill="var(--plat-recess)"
        stroke="var(--plat-frame)"
        strokeWidth="1.2"
      />
    </svg>
  );
}

function FinderHeaderBar({
  itemCount,
  subtitle,
  finderView,
  onChangeFinderView,
  archiveHref,
  archiveLabel,
  t,
}: {
  itemCount: number;
  subtitle?: string;
  finderView: FinderViewMode;
  onChangeFinderView: (view: FinderViewMode) => void;
  archiveHref?: string;
  archiveLabel?: string;
  t: TranslateFn<LocaleResourceTree>;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-plat-frame bg-plat-face px-3 py-1.5 shadow-[inset_0_1px_0_var(--plat-highlight)]">
      <div className="flex min-w-0 items-center gap-2 font-mono text-[11px] text-ink-secondary">
        <span className="font-semibold text-ink">
          {t("home.desktop.finder.itemCount", { count: itemCount })}
        </span>
        {subtitle ? (
          <>
            <span aria-hidden="true" className="text-plat-shadow">
              ·
            </span>
            <span className="truncate">{subtitle}</span>
          </>
        ) : null}
      </div>

      <div className="flex items-center gap-1.5">
        {archiveHref && archiveLabel ? (
          <a href={archiveHref} className="mac-btn px-2 py-0.5 font-mono text-[11px] no-underline">
            <span>{archiveLabel}</span>
            <span aria-hidden="true">→</span>
          </a>
        ) : null}

        <div
          role="group"
          aria-label={t("home.desktop.finder.viewToggleLabel")}
          className="inline-flex items-center gap-0.5"
        >
          <button
            type="button"
            data-finder-view-btn="icons"
            aria-pressed={finderView === "icons"}
            onClick={() => onChangeFinderView("icons")}
            className="mac-btn px-2 py-0.5 font-mono text-[11px]"
          >
            {t("home.desktop.finder.iconViewLabel")}
          </button>
          <button
            type="button"
            data-finder-view-btn="list"
            aria-pressed={finderView === "list"}
            onClick={() => onChangeFinderView("list")}
            className="mac-btn px-2 py-0.5 font-mono text-[11px]"
          >
            {t("home.desktop.finder.listViewLabel")}
          </button>
        </div>
      </div>
    </div>
  );
}

function FinderRootView({
  catalog,
  finderView,
  onChangeFinderView,
  onOpenWindow,
  t,
}: Omit<MacFinderViewProps, "windowId">) {
  const entries = [
    {
      id: "card",
      title: t("home.desktop.windows.card"),
      kind: t("home.desktop.finder.cardKind"),
      summary: t("home.hero.edition"),
      windowId: "card" as DesktopWindowId,
      href: undefined as string | undefined,
      glyph: <MiniAppSvg />,
    },
    {
      id: "products",
      title: t("home.pillars.productsTitle"),
      kind: t("home.desktop.finder.folderKind"),
      summary: t("home.pillars.productsSummary"),
      windowId: "products" as DesktopWindowId,
      href: catalog.paths.products,
      glyph: <MiniFolderSvg accent="var(--accent-phosphor)" />,
    },
    {
      id: "weekly",
      title: t("home.pillars.weeklyTitle"),
      kind: t("home.desktop.finder.folderKind"),
      summary: t("home.pillars.weeklySummary"),
      windowId: "weekly" as DesktopWindowId,
      href: catalog.paths.weekly,
      glyph: <MiniFolderSvg accent="var(--plat-selection-bg)" />,
    },
    {
      id: "essays",
      title: t("home.pillars.essaysTitle"),
      kind: t("home.desktop.finder.folderKind"),
      summary: t("home.pillars.essaysSummary"),
      windowId: "essays" as DesktopWindowId,
      href: catalog.paths.essays,
      glyph: <MiniFolderSvg accent="var(--text-secondary)" />,
    },
    {
      id: "about",
      title: t("home.desktop.windows.about"),
      kind: t("home.desktop.finder.aboutKind"),
      summary: t("home.pillars.heading"),
      windowId: "about" as DesktopWindowId,
      href: undefined as string | undefined,
      glyph: <MiniDocumentSvg accent="var(--plat-selection-bg)" />,
    },
    {
      id: "rss",
      title: t("home.desktop.icons.rss"),
      kind: t("home.desktop.finder.rssKind"),
      summary: t("home.hero.rssLabel"),
      windowId: undefined as DesktopWindowId | undefined,
      href: catalog.paths.rss,
      glyph: <MiniDocumentSvg accent="var(--accent-phosphor)" />,
    },
  ];

  return (
    <div className="flex h-full flex-col bg-surface text-ink">
      <FinderHeaderBar
        itemCount={entries.length}
        subtitle={t("home.desktop.finder.hdSubtitle")}
        finderView={finderView}
        onChangeFinderView={onChangeFinderView}
        t={t}
      />

      <div className="flex-1 overflow-auto p-3">
        {finderView === "icons" ? (
          <div data-finder-mode="icons" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {entries.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col justify-between gap-2 rounded-[2px] border border-hairline bg-canvas/55 p-2.5 transition-colors hover:border-plat-frame"
              >
                <div className="flex items-start gap-2">
                  {entry.glyph}
                  <div className="min-w-0">
                    <p className="font-grotesk text-xs font-semibold leading-snug text-ink truncate">
                      {entry.title}
                    </p>
                    <p className="font-mono text-[10px] text-ink-muted">{entry.kind}</p>
                  </div>
                </div>
                <p className="text-[11px] leading-snug text-ink-secondary line-clamp-2">
                  {entry.summary}
                </p>
                <div className="flex items-center gap-1.5 pt-0.5">
                  {entry.windowId ? (
                    <button
                      type="button"
                      onClick={() => onOpenWindow(entry.windowId!)}
                      className="mac-btn px-2 py-0.5 text-[11px]"
                    >
                      {t("home.desktop.finder.openWindow")}
                    </button>
                  ) : null}
                  {entry.href ? (
                    <a
                      href={entry.href}
                      className="font-mono text-[11px] text-editorial underline-offset-2 hover:underline"
                    >
                      {t("home.desktop.finder.openPage")} →
                    </a>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <table data-finder-mode="list" className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-plat-frame bg-plat-face font-mono text-[10px] uppercase tracking-wider text-ink-secondary">
                <th className="px-2.5 py-1.5 font-semibold">{t("home.desktop.finder.colName")}</th>
                <th className="px-2.5 py-1.5 font-semibold">{t("home.desktop.finder.colKind")}</th>
                <th className="px-2.5 py-1.5 font-semibold">{t("home.desktop.finder.colMeta")}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry, idx) => (
                <tr key={entry.id} className={idx % 2 === 0 ? "bg-surface" : "bg-canvas"}>
                  <td className="border-b border-hairline px-2.5 py-2 font-medium text-ink">
                    <div className="flex items-center gap-2">
                      {entry.windowId ? (
                        <button
                          type="button"
                          onClick={() => onOpenWindow(entry.windowId!)}
                          className="cursor-pointer font-semibold text-ink underline-offset-2 hover:text-editorial hover:underline"
                        >
                          {entry.title}
                        </button>
                      ) : entry.href ? (
                        <a
                          href={entry.href}
                          className="font-semibold text-ink underline-offset-2 hover:text-editorial hover:underline"
                        >
                          {entry.title}
                        </a>
                      ) : (
                        <span>{entry.title}</span>
                      )}
                    </div>
                  </td>
                  <td className="border-b border-hairline px-2.5 py-2 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                    {entry.kind}
                  </td>
                  <td className="border-b border-hairline px-2.5 py-2 text-[11px] text-ink-secondary">
                    <div className="flex items-center justify-between gap-2">
                      <span className="line-clamp-1">{entry.summary}</span>
                      {entry.href ? (
                        <a
                          href={entry.href}
                          className="shrink-0 font-mono text-[11px] text-editorial hover:underline"
                        >
                          →
                        </a>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function ProductsFinderView({
  catalog,
  finderView,
  onChangeFinderView,
  t,
}: Omit<MacFinderViewProps, "windowId" | "onOpenWindow">) {
  return (
    <div className="flex h-full flex-col bg-surface text-ink">
      <FinderHeaderBar
        itemCount={catalog.products.length}
        subtitle={t("home.products.heading")}
        finderView={finderView}
        onChangeFinderView={onChangeFinderView}
        archiveHref={catalog.paths.products}
        archiveLabel={t("home.products.viewAll")}
        t={t}
      />

      <div className="border-b border-hairline bg-canvas/70 px-3 py-2 text-xs text-ink-secondary">
        {t("home.products.subheading")}
      </div>

      <div className="flex-1 overflow-auto p-3">
        {finderView === "icons" ? (
          <div data-finder-mode="icons" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {catalog.products.map((product) => (
              <article
                key={product.slug}
                data-cursor-section={`product-${product.slug}`}
                className="flex flex-col justify-between gap-2.5 rounded-[2px] border border-hairline bg-canvas/50 p-3 hover:border-plat-frame"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <MiniAppSvg />
                      <div className="min-w-0">
                        <h3 className="font-grotesk text-sm font-semibold text-ink truncate">
                          <a
                            href={product.href}
                            className="hover:text-editorial hover:underline underline-offset-2"
                          >
                            {product.name}
                          </a>
                        </h3>
                        <p className="font-mono text-[10px] uppercase tracking-wider text-ink-muted truncate">
                          {product.category}
                        </p>
                      </div>
                    </div>
                    <span className="os-pill inline-flex shrink-0 items-center gap-1 rounded-[2px] px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary">
                      <span
                        className={`h-1.5 w-1.5 rounded-[1px] ${product.statusTone === "active" ? "bg-phosphor" : "bg-ink-muted"}`}
                        aria-hidden="true"
                      />
                      <span>{product.statusLabel}</span>
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-ink-secondary">{product.tagline}</p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-2">
                  <div className="flex flex-wrap gap-1">
                    {product.platforms.slice(0, 3).map((platform) => (
                      <span
                        key={platform}
                        className="rounded-[1px] border border-hairline bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-muted"
                      >
                        {platform}
                      </span>
                    ))}
                  </div>
                  <a
                    href={product.href}
                    className="mac-btn px-2 py-0.5 font-mono text-[11px] no-underline"
                  >
                    <span>{t("home.products.inspect")}</span>
                    <span aria-hidden="true">→</span>
                  </a>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <table data-finder-mode="list" className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-plat-frame bg-plat-face font-mono text-[10px] uppercase tracking-wider text-ink-secondary">
                <th className="px-2.5 py-1.5 font-semibold">{t("home.desktop.finder.colName")}</th>
                <th className="px-2.5 py-1.5 font-semibold">{t("home.desktop.finder.colKind")}</th>
                <th className="px-2.5 py-1.5 font-semibold">{t("home.desktop.finder.colMeta")}</th>
              </tr>
            </thead>
            <tbody>
              {catalog.products.map((product, idx) => (
                <tr
                  key={product.slug}
                  data-cursor-section={`product-${product.slug}`}
                  className={idx % 2 === 0 ? "bg-surface" : "bg-canvas"}
                >
                  <td className="border-b border-hairline px-2.5 py-2 font-semibold text-ink whitespace-nowrap">
                    <a
                      href={product.href}
                      className="text-ink underline-offset-2 hover:text-editorial hover:underline"
                    >
                      {product.name}
                    </a>
                  </td>
                  <td className="border-b border-hairline px-2.5 py-2 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                    {product.statusLabel} · {product.category}
                  </td>
                  <td className="border-b border-hairline px-2.5 py-2 text-[11px] text-ink-secondary">
                    {product.tagline}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function WeeklyFinderView({
  catalog,
  finderView,
  onChangeFinderView,
  t,
}: Omit<MacFinderViewProps, "windowId" | "onOpenWindow">) {
  return (
    <div className="flex h-full flex-col bg-surface text-ink">
      <FinderHeaderBar
        itemCount={catalog.weekly.length}
        subtitle={t("home.writing.weeklyHeading")}
        finderView={finderView}
        onChangeFinderView={onChangeFinderView}
        archiveHref={catalog.paths.weekly}
        archiveLabel={t("home.writing.viewAllWeekly")}
        t={t}
      />

      <div className="flex-1 overflow-auto p-3">
        {catalog.weekly.length === 0 ? (
          <p className="py-6 text-center text-xs text-ink-muted">{t("home.writing.emptyWeekly")}</p>
        ) : finderView === "icons" ? (
          <div data-finder-mode="icons" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {catalog.weekly.map((item) => (
              <article
                key={item.slug}
                className="flex flex-col justify-between gap-2 rounded-[2px] border border-hairline bg-canvas/50 p-3 hover:border-plat-frame"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span className="font-semibold text-phosphor">{item.issueLabel}</span>
                    <time className="text-ink-muted" dateTime={item.publishedAt}>
                      {item.publishedAt}
                    </time>
                  </div>
                  <h3 className="font-display text-lg leading-snug text-ink">
                    <a
                      href={item.href}
                      className="hover:text-editorial hover:underline underline-offset-2"
                    >
                      {item.title}
                    </a>
                  </h3>
                  <p className="text-xs leading-relaxed text-ink-secondary line-clamp-2">
                    {item.description}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-hairline pt-2 font-mono text-[11px] text-ink-muted">
                  <span>{item.picksLabel}</span>
                  <a href={item.href} className="text-editorial hover:underline">
                    {t("home.desktop.finder.openPage")} →
                  </a>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <table data-finder-mode="list" className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-plat-frame bg-plat-face font-mono text-[10px] uppercase tracking-wider text-ink-secondary">
                <th className="px-2.5 py-1.5 font-semibold">{t("home.desktop.finder.colName")}</th>
                <th className="px-2.5 py-1.5 font-semibold">{t("home.desktop.finder.colKind")}</th>
                <th className="px-2.5 py-1.5 font-semibold">{t("home.desktop.finder.colMeta")}</th>
              </tr>
            </thead>
            <tbody>
              {catalog.weekly.map((item, idx) => (
                <tr key={item.slug} className={idx % 2 === 0 ? "bg-surface" : "bg-canvas"}>
                  <td className="border-b border-hairline px-2.5 py-2 font-semibold text-ink">
                    <a
                      href={item.href}
                      className="text-ink underline-offset-2 hover:text-editorial hover:underline"
                    >
                      <span className="mr-1.5 font-mono text-phosphor">{item.issueLabel}</span>
                      <span>{item.title}</span>
                    </a>
                  </td>
                  <td className="border-b border-hairline px-2.5 py-2 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                    {item.picksLabel}
                  </td>
                  <td className="border-b border-hairline px-2.5 py-2 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                    {item.publishedAt}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function EssaysFinderView({
  catalog,
  finderView,
  onChangeFinderView,
  t,
}: Omit<MacFinderViewProps, "windowId" | "onOpenWindow">) {
  return (
    <div className="flex h-full flex-col bg-surface text-ink">
      <FinderHeaderBar
        itemCount={catalog.essays.length}
        subtitle={t("home.writing.essaysHeading")}
        finderView={finderView}
        onChangeFinderView={onChangeFinderView}
        archiveHref={catalog.paths.essays}
        archiveLabel={t("home.writing.viewAllEssays")}
        t={t}
      />

      <div className="border-b border-hairline bg-canvas/70 px-3 py-2 text-xs text-ink-secondary">
        <span className="font-semibold text-ink">{t("home.writing.heading")}: </span>
        <span>{t("home.writing.subheading")}</span>
      </div>

      <div className="flex-1 overflow-auto p-3">
        {catalog.essays.length === 0 ? (
          <p className="py-6 text-center text-xs text-ink-muted">{t("home.writing.emptyEssays")}</p>
        ) : finderView === "icons" ? (
          <div data-finder-mode="icons" className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {catalog.essays.map((item) => (
              <article
                key={item.slug}
                className="flex flex-col justify-between gap-2 rounded-[2px] border border-hairline bg-canvas/50 p-3 hover:border-plat-frame"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-ink-muted">
                    <span className="truncate uppercase tracking-wider">{item.seriesLabel}</span>
                    <time dateTime={item.publishedAt}>{item.publishedAt}</time>
                  </div>
                  <h3 className="font-display text-lg leading-snug text-ink">
                    <a
                      href={item.href}
                      className="hover:text-editorial hover:underline underline-offset-2"
                    >
                      {item.title}
                    </a>
                  </h3>
                  <p className="text-xs leading-relaxed text-ink-secondary line-clamp-2">
                    {item.description}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-hairline pt-2 font-mono text-[11px] text-ink-muted">
                  <span>{item.readingTimeLabel}</span>
                  <a href={item.href} className="text-editorial hover:underline">
                    {t("home.desktop.finder.openPage")} →
                  </a>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <table data-finder-mode="list" className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-plat-frame bg-plat-face font-mono text-[10px] uppercase tracking-wider text-ink-secondary">
                <th className="px-2.5 py-1.5 font-semibold">{t("home.desktop.finder.colName")}</th>
                <th className="px-2.5 py-1.5 font-semibold">{t("home.desktop.finder.colKind")}</th>
                <th className="px-2.5 py-1.5 font-semibold">{t("home.desktop.finder.colMeta")}</th>
              </tr>
            </thead>
            <tbody>
              {catalog.essays.map((item, idx) => (
                <tr key={item.slug} className={idx % 2 === 0 ? "bg-surface" : "bg-canvas"}>
                  <td className="border-b border-hairline px-2.5 py-2 font-semibold text-ink">
                    <a
                      href={item.href}
                      className="text-ink underline-offset-2 hover:text-editorial hover:underline"
                    >
                      {item.title}
                    </a>
                  </td>
                  <td className="border-b border-hairline px-2.5 py-2 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                    {item.seriesLabel}
                  </td>
                  <td className="border-b border-hairline px-2.5 py-2 font-mono text-[11px] text-ink-muted whitespace-nowrap">
                    {item.readingTimeLabel} · {item.publishedAt}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function AboutJsonOsView({
  catalog,
  t,
}: {
  catalog: DesktopCatalogData;
  t: TranslateFn<LocaleResourceTree>;
}) {
  const rssFeeds = [
    { href: "/rss.xml", label: t("home.desktop.about.rssAll") },
    { href: "/en/rss.xml", label: t("home.desktop.about.rssEn") },
    { href: "/zh/rss.xml", label: t("home.desktop.about.rssZh") },
    { href: "/weekly/rss.xml", label: t("home.desktop.about.rssWeeklyEn") },
    { href: "/zh/weekly/rss.xml", label: t("home.desktop.about.rssWeeklyZh") },
  ];

  return (
    <div className="flex h-full flex-col gap-3.5 overflow-auto bg-plat-face p-4 text-ink">
      <div className="flex items-center gap-3 border-b border-plat-shadow pb-3">
        <HappyMacEmblemSvg />
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-phosphor">
            {t("home.hero.eyebrow")}
          </p>
          <h3 className="font-grotesk text-base font-bold leading-tight text-ink">
            {t("home.desktop.about.version")}
          </h3>
          <p className="font-editorial italic text-xs text-ink-secondary">
            {t("home.hero.edition")}
          </p>
        </div>
      </div>

      <blockquote className="mac-inset p-3 space-y-1">
        <p className="font-grotesk text-xs font-semibold text-ink">{t("home.hero.title")}</p>
        <p className="font-editorial text-[13px] leading-relaxed text-ink-secondary">
          {t("home.hero.manifesto")}
        </p>
      </blockquote>

      <div className="space-y-1 font-mono text-[11px]">
        <p className="uppercase tracking-wider text-ink-muted">
          {t("home.desktop.about.stackHeading")}
        </p>
        <p className="mac-inset px-2.5 py-1.5 text-ink">{t("home.desktop.about.stackValue")}</p>
      </div>

      <div className="space-y-1.5">
        <p className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
          {t("home.desktop.about.rssHeading")}
        </p>
        <div className="flex flex-wrap gap-1.5">
          {rssFeeds.map((feed) => (
            <a
              key={feed.href}
              href={feed.href}
              className="mac-btn px-2 py-0.5 font-mono text-[11px] no-underline"
            >
              {feed.label}
            </a>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-plat-shadow pt-3">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <a
            href="https://github.com/JsonLee12138"
            target="_blank"
            rel="noopener noreferrer"
            className="text-editorial underline-offset-2 hover:underline"
          >
            {t("home.hero.githubLabel")}
          </a>
          <span aria-hidden="true" className="text-plat-shadow">
            /
          </span>
          <a
            href="https://x.com/json_lee12138"
            target="_blank"
            rel="noopener noreferrer"
            className="text-editorial underline-offset-2 hover:underline"
          >
            {t("home.hero.xLabel")}
          </a>
          <span aria-hidden="true" className="text-plat-shadow">
            /
          </span>
          <a href={catalog.paths.rss} className="text-editorial underline-offset-2 hover:underline">
            {t("home.hero.rssLabel")}
          </a>
        </div>

        <button
          type="button"
          data-about-replay-boot="true"
          onClick={(event) => dispatchReplayBoot(event.currentTarget)}
          className="mac-btn px-2.5 py-1 font-mono text-[11px]"
        >
          {t("home.desktop.about.replayBoot")}
        </button>
      </div>
    </div>
  );
}

export function MacFinderView({
  windowId,
  catalog,
  finderView,
  onChangeFinderView,
  onOpenWindow,
  t,
}: MacFinderViewProps) {
  switch (windowId) {
    case "finder":
      return (
        <FinderRootView
          catalog={catalog}
          finderView={finderView}
          onChangeFinderView={onChangeFinderView}
          onOpenWindow={onOpenWindow}
          t={t}
        />
      );
    case "products":
      return (
        <ProductsFinderView
          catalog={catalog}
          finderView={finderView}
          onChangeFinderView={onChangeFinderView}
          t={t}
        />
      );
    case "weekly":
      return (
        <WeeklyFinderView
          catalog={catalog}
          finderView={finderView}
          onChangeFinderView={onChangeFinderView}
          t={t}
        />
      );
    case "essays":
      return (
        <EssaysFinderView
          catalog={catalog}
          finderView={finderView}
          onChangeFinderView={onChangeFinderView}
          t={t}
        />
      );
    case "about":
      return <AboutJsonOsView catalog={catalog} t={t} />;
  }
}
