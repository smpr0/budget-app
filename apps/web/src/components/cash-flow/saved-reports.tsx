"use client";

import { rangeLabel, REPORT_TABS } from "@budget/core";
import type { SavedReportConfig } from "@budget/validators";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookmarkIcon, ChevronDownIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTRPC } from "@/trpc/react";

/** The Reports menu: the person's saved reports; choosing one opens it, the bin deletes it. */
export function SavedReportsMenu({ onOpen }: { onOpen: (config: SavedReportConfig) => void }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const saved = useQuery(trpc.report.saved.list.queryOptions());
  const remove = useMutation(
    trpc.report.saved.delete.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: trpc.report.saved.list.queryKey() });
        toast.success("Report deleted");
      },
      onError: (error) => toast.error(error.message),
    }),
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
        <BookmarkIcon />
        Reports
        <ChevronDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        {saved.isPending ? (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">Loading…</p>
        ) : !saved.data || saved.data.length === 0 ? (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">No saved reports yet. Set up a report and press Save.</p>
        ) : (
          saved.data.map((report) => (
            <div key={report.id} className="flex items-center gap-1">
              <DropdownMenuItem className="flex-1 flex-col items-start gap-0" onClick={() => onOpen(report.config)}>
                <span className="font-medium">{report.name}</span>
                <span className="text-xs text-muted-foreground">
                  {REPORT_TABS.find((tab) => tab.id === report.config.tab)?.label} · {rangeLabel(report.config.range)}
                </span>
              </DropdownMenuItem>
              <Button variant="ghost" size="icon-sm" aria-label={`Delete ${report.name}`} disabled={remove.isPending} onClick={() => remove.mutate({ id: report.id })}>
                <Trash2Icon />
              </Button>
            </div>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The orange Save button: names the current report and stores it with everything needed to reopen it. */
export function SaveReportButton({ config }: { config: SavedReportConfig }) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const save = useMutation(
    trpc.report.saved.save.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: trpc.report.saved.list.queryKey() });
        toast.success("Report saved");
        setOpen(false);
      },
      onError: (e) => setError(e.message),
    }),
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setName("");
          setError(null);
        }
        setOpen(next);
      }}
    >
      <DialogTrigger render={<Button size="sm" className="bg-viz-spending text-black hover:bg-viz-spending/90" />}>Save</DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);
            save.mutate({ name, config });
          }}
        >
          <DialogHeader>
            <DialogTitle>Save report</DialogTitle>
            <DialogDescription>Saves the tab, dates, filters, chart and grouping. A relative range like &quot;Last month&quot; stays relative.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="report-name">Name</Label>
            <Input id="report-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={60} autoFocus required />
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending || name.trim() === ""}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
