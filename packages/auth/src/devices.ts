import { describeDevice } from "@budget/core";
import { and, count, eq, knownDevices, user, type Database } from "@budget/db";
import { newDeviceEmail, sendInBackground, type EmailSender } from "@budget/email";

/**
 * Records the kind of device a session was created from. When it is one this person hasn't signed in from before, and
 * they have signed in from another before, they get a "new sign-in" email. The very first device never does (it is
 * the sign-up). Never throws: an email problem must not stop anyone signing in.
 */
export async function noteSignIn(
  db: Database,
  sender: EmailSender,
  session: { userId: string; userAgent?: string | null; ipAddress?: string | null },
  now: Date = new Date(),
): Promise<"first" | "known" | "new"> {
  const label = describeDevice(session.userAgent);
  const where = and(eq(knownDevices.userId, session.userId), eq(knownDevices.label, label));

  const [existing] = await db.select({ id: knownDevices.id }).from(knownDevices).where(where);
  if (existing) {
    await db.update(knownDevices).set({ lastSeenAt: now }).where(where);
    return "known";
  }

  const [before] = await db.select({ n: count() }).from(knownDevices).where(eq(knownDevices.userId, session.userId));
  // Two sign-ins from the same new device at once: the second insert is ignored.
  const inserted = await db.insert(knownDevices).values({ userId: session.userId, label, firstSeenAt: now, lastSeenAt: now }).onConflictDoNothing().returning({ id: knownDevices.id });
  if (inserted.length === 0) return "known";
  if (Number(before?.n ?? 0) === 0) return "first";

  const [person] = await db.select({ email: user.email, name: user.name }).from(user).where(eq(user.id, session.userId));
  if (person) {
    sendInBackground(
      sender,
      newDeviceEmail({ to: person.email, name: person.name, device: label, ip: session.ipAddress ?? null, when: `${now.toUTCString().replace(" GMT", "")} UTC` }),
    );
  }
  return "new";
}
