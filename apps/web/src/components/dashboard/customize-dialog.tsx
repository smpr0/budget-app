"use client";

import { DASHBOARD_WIDGETS, moveWidget, setWidgetEnabled, type DashboardLayoutItem, type DashboardWidgetId } from "@budget/core";
import { ChevronDownIcon, ChevronUpIcon, GripVerticalIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

const handleId = (id: DashboardWidgetId) => `dashboard-handle-${id}`;

/**
 * "Customize dashboard": one row per widget with a drag handle, its name and an on/off switch, in two columns (the
 * first half of the list on the left, the rest on the right, so reading down the left and then the right is the
 * dashboard order). Every change is applied straight away through `onChange`.
 *
 * Reordering works three ways: drag a row with a mouse, focus a handle and press the up or down arrow, or (on touch
 * screens, where dragging a row isn't available) use the small up and down buttons.
 */
export function CustomizeDialog({
  open,
  onOpenChange,
  layout,
  onChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  layout: DashboardLayoutItem[];
  /** Called with a function that turns the latest layout into the new one, so quick successive changes never overwrite each other. */
  onChange: (update: (layout: DashboardLayoutItem[]) => DashboardLayoutItem[]) => void;
}) {
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  // After a keyboard move the row may have changed column (so it is a new element): put focus back on its handle.
  const focusAfterMove = useRef<DashboardWidgetId | null>(null);
  useEffect(() => {
    if (!focusAfterMove.current) return;
    document.getElementById(handleId(focusAfterMove.current))?.focus();
    focusAfterMove.current = null;
  }, [layout]);

  const half = Math.ceil(layout.length / 2);
  const columns = [layout.slice(0, half), layout.slice(half)];

  const move = (from: number, to: number) => {
    if (to < 0 || to >= layout.length || to === from) return;
    onChange((latest) => moveWidget(latest, from, to));
  };
  const endDrag = () => {
    setDragging(null);
    setOver(null);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="text-lg">Customize dashboard</DialogTitle>
          <DialogDescription>Select the widgets you want to see on your dashboard. Drag to change their order.</DialogDescription>
        </DialogHeader>

        <div className="grid items-start gap-2 md:grid-cols-2 md:gap-3">
          {columns.map((items, column) => (
            <ul key={column} className="flex flex-col gap-2">
              {items.map((item, i) => {
                const index = column === 0 ? i : half + i;
                const info = DASHBOARD_WIDGETS[item.id];
                return (
                  <li
                    key={item.id}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", item.id);
                      setDragging(index);
                    }}
                    onDragOver={(event) => {
                      if (dragging === null) return;
                      event.preventDefault();
                      setOver(index);
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      if (dragging !== null) move(dragging, index);
                      endDrag();
                    }}
                    onDragEnd={endDrag}
                    className={cn(
                      "flex items-center gap-2 rounded-lg bg-muted/60 py-2.5 pr-3 pl-1.5 ring-1 ring-transparent transition",
                      dragging === index && "opacity-50",
                      over === index && dragging !== index && "ring-primary",
                    )}
                  >
                    <span className="flex shrink-0 items-center">
                      <button
                        type="button"
                        id={handleId(item.id)}
                        aria-label={`Move ${info.label}. Press the up or down arrow key to change its position.`}
                        onKeyDown={(event) => {
                          if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                          event.preventDefault();
                          move(index, index + (event.key === "ArrowUp" ? -1 : 1));
                          focusAfterMove.current = item.id;
                        }}
                        className="flex size-7 cursor-grab items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 active:cursor-grabbing"
                      >
                        <GripVerticalIcon aria-hidden className="size-4" />
                      </button>
                      <span className="hidden [@media(pointer:coarse)]:flex">
                        <button
                          type="button"
                          aria-label={`Move ${info.label} up`}
                          disabled={index === 0}
                          onClick={() => move(index, index - 1)}
                          className="flex size-7 items-center justify-center rounded-md text-muted-foreground disabled:opacity-30"
                        >
                          <ChevronUpIcon aria-hidden className="size-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${info.label} down`}
                          disabled={index === layout.length - 1}
                          onClick={() => move(index, index + 1)}
                          className="flex size-7 items-center justify-center rounded-md text-muted-foreground disabled:opacity-30"
                        >
                          <ChevronDownIcon aria-hidden className="size-4" />
                        </button>
                      </span>
                    </span>
                    <span id={`dashboard-label-${item.id}`} className="min-w-0 flex-1 truncate font-medium">
                      {info.label}
                    </span>
                    <Switch
                      checked={item.enabled}
                      onCheckedChange={(enabled) => onChange((latest) => setWidgetEnabled(latest, item.id, enabled))}
                      aria-labelledby={`dashboard-label-${item.id}`}
                    />
                  </li>
                );
              })}
            </ul>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
