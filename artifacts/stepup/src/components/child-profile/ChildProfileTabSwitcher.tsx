import React, { type CSSProperties, type ReactNode } from "react";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";

export type ChildProfileTabItem = {
  id: string;
  label: string;
  icon: ReactNode;
  badge?: string;
  testId?: string;
};

type ChildProfileTabSwitcherProps = {
  items: ChildProfileTabItem[];
  activeTab: string;
  onSelect: (tabId: string) => void;
  ariaLabel: string;
  testId: string;
  layout?: "default" | "single-row";
};

export function ChildProfileTabSwitcher({
  items,
  activeTab,
  onSelect,
  ariaLabel,
  testId,
  layout = "default",
}: ChildProfileTabSwitcherProps) {
  const tabCount = Math.max(items.length, 1);

  return (
    <TabsList
      aria-label={ariaLabel}
      className={layout === "single-row"
        ? "grid h-auto w-full min-w-0 grid-cols-[repeat(var(--tab-count),minmax(0,1fr))] gap-1 rounded-xl border border-slate-200 bg-white/95 p-1 shadow-sm backdrop-blur"
        : "grid h-auto w-full min-w-0 auto-rows-fr grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1.5 md:grid-cols-[repeat(var(--tab-count),minmax(0,1fr))]"}
      style={{ "--tab-count": tabCount } as CSSProperties}
      data-testid={testId}
      data-active-tab={activeTab}
    >
      {items.map((item, index) => {
        const lastItemNeedsOwnMobileRow = layout === "default" && items.length % 2 === 1 && index === items.length - 1;

        return (
          <TabsTrigger
            key={item.id}
            value={item.id}
            aria-label={item.label}
            onClick={() => onSelect(item.id)}
            className={`flex min-h-11 w-full min-w-0 rounded-lg px-2 py-2 text-right text-sm font-semibold leading-tight whitespace-normal text-slate-600 transition-colors focus-visible:ring-2 focus-visible:ring-primary data-[state=active]:bg-white data-[state=active]:text-primary data-[state=active]:shadow-sm md:px-3 ${
              layout === "single-row" ? "justify-center px-1.5 text-center text-xs data-[state=active]:bg-[#e8f1ed] data-[state=active]:text-[#315c50] sm:text-sm" : "justify-start"
            } ${
              lastItemNeedsOwnMobileRow ? "col-span-2 md:col-span-1" : ""
            }`}
            data-testid={item.testId}
          >
            <span className="flex min-w-0 items-center justify-between gap-1.5">
              <span className="flex min-w-0 items-center gap-2">
                <span className="shrink-0 text-primary" aria-hidden="true">{item.icon}</span>
                <span className="min-w-0 break-words">{item.label}</span>
              </span>
              {item.badge && (
                <span className="shrink-0 whitespace-nowrap rounded-full border border-teal-200 bg-teal-50 px-1.5 py-0.5 text-[9px] font-semibold text-teal-800 md:px-2 md:text-[10px]">
                  {item.badge}
                </span>
              )}
            </span>
          </TabsTrigger>
        );
      })}
    </TabsList>
  );
}
