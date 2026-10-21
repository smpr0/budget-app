import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 text-center">
      <h1 className="text-4xl font-semibold tracking-tight">Budget App</h1>
      <p className="max-w-md text-muted-foreground">
        Track accounts, transactions, and budgets in one place.
      </p>
      <Button>Get started</Button>
    </main>
  );
}
