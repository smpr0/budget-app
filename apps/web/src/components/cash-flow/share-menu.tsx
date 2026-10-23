"use client";

import { ChevronDownIcon, ClipboardCopyIcon, ImageDownIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** Share menu: copy the values as text, and optionally download the picture. */
export function ShareMenu({ text, onDownloadImage }: { text: () => string; onDownloadImage?: () => void }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(text());
      toast.success("Values copied");
    } catch {
      toast.error("Couldn't copy. Your browser blocked clipboard access.");
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
        Share
        <ChevronDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {onDownloadImage && (
          <DropdownMenuItem onClick={onDownloadImage}>
            <ImageDownIcon />
            Download as image (PNG)
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={copy}>
          <ClipboardCopyIcon />
          Copy values as text
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
