import type { Metadata } from "next";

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
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <>
      <PageHeader title="Settings" description="Your profile and preferences." />
      <div className="grid max-w-2xl gap-4">
        <ProfileCard />
        <SecurityCard />
        <HouseholdCard />
        <PasswordCard />
        <SessionsCard />
        <BankConnectionsCard />
        <CategoriesCard />
        <RulesCard />
        <DataCard />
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
