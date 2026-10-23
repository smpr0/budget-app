import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/app-shell/page-header";
import { BankConnectionsCard } from "@/components/settings/bank-connections-card";
import { CategoriesCard } from "@/components/settings/categories-card";
import { DataCard } from "@/components/settings/data-card";
import { HouseholdCard } from "@/components/settings/household-card";
import { RulesCard } from "@/components/settings/rules-card";
import { ProfileCard } from "@/components/settings/profile-card";
import { PasswordCard } from "@/components/settings/password-card";
import { SecurityCard } from "@/components/settings/security-card";
import { SessionsCard } from "@/components/settings/sessions-card";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Settings" };

/** The cards that depend on who is looking: a demo user has no password, bank, email or other household members. */
async function SettingsCards() {
  const user = await requireUser();
  if (user.isAnonymous) {
    return (
      <>
        <Card>
          <CardHeader>
            <CardTitle>Demo account</CardTitle>
            <CardDescription>
              Profile, security, household, bank connections and data export are only available with your own account. Categories and rules work as usual.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">Everything in the demo is deleted after 24 hours.</CardContent>
        </Card>
        <CategoriesCard />
        <RulesCard />
      </>
    );
  }
  return (
    <>
      <ProfileCard />
      <SecurityCard />
      <HouseholdCard />
      <PasswordCard />
      <SessionsCard />
      <BankConnectionsCard />
      <CategoriesCard />
      <RulesCard />
      <DataCard />
    </>
  );
}

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Your profile and preferences." />
      <div className="grid max-w-2xl gap-4">
        <Suspense fallback={null}>
          <SettingsCards />
        </Suspense>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div className="flex flex-col gap-1">
              <CardTitle>Appearance</CardTitle>
              <CardDescription>Switch between light and dark mode.</CardDescription>
            </div>
            <ThemeToggle />
          </CardHeader>
        </Card>
      </div>
    </>
  );
}
