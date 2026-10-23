import { hiddenAccountsNote } from "@budget/core";
import { EyeOffIcon } from "lucide-react";

/** "1 private account hidden": shown under totals that leave out other people's private accounts. */
export function HiddenAccountsNote({ count }: { count: number | undefined }) {
  const note = hiddenAccountsNote(count ?? 0);
  if (!note) return null;
  return (
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <EyeOffIcon className="size-3.5 shrink-0" aria-hidden />
      {note}. Totals leave {count === 1 ? "it" : "them"} out.
    </p>
  );
}
