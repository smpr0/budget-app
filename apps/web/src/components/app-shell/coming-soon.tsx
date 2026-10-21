import type { LucideIcon } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";

/** Empty state for sections that land in a later roadmap phase. */
export function ComingSoon({ icon: Icon, phase, text }: { icon: LucideIcon; phase: number; text: string }) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-muted">
          <Icon className="size-6 text-muted-foreground" />
        </div>
        <p className="max-w-sm text-sm text-muted-foreground">{text}</p>
        <p className="text-xs font-medium text-muted-foreground">Coming in Phase {phase}</p>
      </CardContent>
    </Card>
  );
}
