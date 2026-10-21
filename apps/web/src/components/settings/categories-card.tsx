"use client";

import type { RouterOutputs } from "@budget/api";
import { categoryInput } from "@budget/validators";
import { useMutation, useQuery } from "@tanstack/react-query";
import { XIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useRefreshData } from "@/lib/use-refresh-data";
import { useTRPC } from "@/trpc/react";

type Category = RouterOutputs["category"]["list"][number]["categories"][number];

export function CategoriesCard() {
  const trpc = useTRPC();
  const refresh = useRefreshData();
  const { data: groups, isPending, isError } = useQuery(trpc.category.list.queryOptions());

  const [groupId, setGroupId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);

  const create = useMutation(
    trpc.category.create.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Category added");
      },
      onError: (e) => setError(e.message),
    }),
  );
  const remove = useMutation(
    trpc.category.delete.mutationOptions({
      onSuccess: () => {
        refresh();
        toast.success("Category deleted");
        setDeleting(null);
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  const groupItems = (groups ?? []).map((group) => ({ value: group.id, label: group.name }));
  // New categories are most often expenses, so default to the first expense group.
  const defaultGroupId = groups?.find((group) => group.kind === "expense")?.id ?? groupItems[0]?.value ?? "";
  const selectedGroupId = groupId || defaultGroupId;

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const form = event.currentTarget;
    const parsed = categoryInput.safeParse({ groupId: selectedGroupId, name: new FormData(form).get("name") });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the form and try again");
      return;
    }
    create.mutate(parsed.data, { onSuccess: () => form.reset() });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Categories</CardTitle>
        <CardDescription>Used to organize your transactions. Deleting a category leaves its transactions uncategorized.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {isPending ? (
          <Skeleton className="h-40" />
        ) : isError ? (
          <p className="text-sm text-destructive">Couldn&apos;t load categories.</p>
        ) : (
          <>
            <div className="flex flex-col gap-4">
              {groups.map((group) => (
                <div key={group.id} className="flex flex-col gap-2">
                  <h3 className="text-sm font-medium">{group.name}</h3>
                  <div className="flex flex-wrap gap-2">
                    {group.categories.map((category) => (
                      <Badge key={category.id} variant="secondary" className="gap-1 pr-1">
                        {category.name}
                        <button
                          type="button"
                          aria-label={`Delete ${category.name}`}
                          className="rounded-full p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
                          onClick={() => setDeleting(category)}
                        >
                          <XIcon className="size-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <form onSubmit={onSubmit} className="flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-end">
              <div className="flex flex-1 flex-col gap-2">
                <Label htmlFor="category-name">New category</Label>
                <Input id="category-name" name="name" placeholder="e.g. Pet care" required />
              </div>
              <div className="flex flex-col gap-2 sm:w-48">
                <Label htmlFor="category-group">Group</Label>
                <Select items={groupItems} value={selectedGroupId} onValueChange={(value) => value && setGroupId(value)}>
                  <SelectTrigger id="category-group" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {groupItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button type="submit" disabled={create.isPending}>
                {create.isPending ? "Adding…" : "Add"}
              </Button>
            </form>
            {error && (
              <p role="alert" className="-mt-2 text-sm text-destructive">
                {error}
              </p>
            )}
          </>
        )}
      </CardContent>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete “${deleting?.name ?? ""}”?`}
        description="Transactions in this category will become uncategorized."
        pending={remove.isPending}
        onConfirm={() => deleting && remove.mutate({ id: deleting.id })}
      />
    </Card>
  );
}
