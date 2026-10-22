import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { BankConnections } from "@/components/bank-connections";
import { Card, Muted, SectionTitle, Title } from "@/components/data";
import { PrimaryButton, Screen } from "@/components/ui";
import { authClient } from "@/lib/auth-client";
import { useTRPC } from "@/lib/trpc";

export default function MoreScreen() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const me = useQuery(trpc.user.me.queryOptions());
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    try {
      await authClient.signOut();
    } finally {
      // Another person may sign in next on this phone: never keep the previous person's data.
      queryClient.clear();
    }
  }

  return (
    <Screen edges={["top"]}>
      <Title>More</Title>
      <Card>
        <SectionTitle>{me.data?.name ?? "Your account"}</SectionTitle>
        <Muted>{me.data?.email ?? " "}</Muted>
      </Card>
      <BankConnections />
      <Card>
        <SectionTitle>On the web app</SectionTitle>
        <Muted>Connecting banks, CSV import, rules, splits, transfers, categories and reports are on the web app for now.</Muted>
      </Card>
      <PrimaryButton title="Sign out" onPress={signOut} pending={signingOut} secondary />
    </Screen>
  );
}
