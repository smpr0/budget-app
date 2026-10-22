import { formatCents, formatCentsCompact, formatDateString, presetRange } from "@budget/core";
import { transactionInput } from "@budget/validators";
import { Platform, ScrollView, Text, View } from "react-native";

type Check = { label: string; expected: string | null; run: () => string };

/** Runs a check and returns its output, or the error it threw, so a device-specific problem is visible instead of a crash. */
function attempt(run: () => string): string {
  try {
    return run();
  } catch (error) {
    return `ERROR: ${error instanceof Error ? error.message : String(error)}`;
  }
}

const validTransaction = {
  accountId: "a",
  categoryId: null,
  date: "2026-03-07",
  amountCents: -1250,
  merchant: "Coffee",
  notes: null,
};

const checks: Check[] = [
  { label: "Platform", expected: null, run: () => `${Platform.OS} ${Platform.Version}` },
  { label: "formatCents(123456)", expected: "$1,234.56", run: () => formatCents(123456) },
  { label: "formatCents(-99)", expected: "-$0.99", run: () => formatCents(-99) },
  { label: "formatCentsCompact(123456)", expected: "$1.2K", run: () => formatCentsCompact(123456) },
  { label: "formatCentsCompact(350000000)", expected: "$3.5M", run: () => formatCentsCompact(350_000_000) },
  { label: "formatDateString('2026-03-07')", expected: "Mar 7, 2026", run: () => formatDateString("2026-03-07") },
  {
    label: "Month name via toLocaleDateString",
    expected: "March 2026",
    run: () =>
      new Date(Date.UTC(2026, 2, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }),
  },
  {
    label: "presetRange('6m', '2026-10')",
    expected: '{"from":"2026-05","to":"2026-10"}',
    run: () => JSON.stringify(presetRange("6m", "2026-10")),
  },
  {
    label: "validators: amount 0 is rejected",
    expected: "Amount can't be zero",
    run: () => {
      const result = transactionInput.safeParse({ ...validTransaction, amountCents: 0 });
      return result.success ? "accepted (wrong)" : (result.error.issues[0]?.message ?? "rejected");
    },
  },
  {
    label: "validators: a valid transaction passes",
    expected: "valid",
    run: () => (transactionInput.safeParse(validTransaction).success ? "valid" : "rejected (wrong)"),
  },
];

export default function SpikeScreen() {
  const results = checks.map((check) => {
    const actual = attempt(check.run);
    return { ...check, actual, ok: check.expected === null ? null : actual === check.expected };
  });
  const graded = results.filter((r) => r.ok !== null);
  const passed = graded.filter((r) => r.ok).length;

  return (
    <ScrollView className="flex-1 bg-white dark:bg-neutral-950" contentContainerClassName="gap-3.5 p-5">
      <Text className="text-3xl font-bold text-neutral-900 dark:text-neutral-50">Stack spike</Text>

      {/* Styling check: this box should be blue with rounded corners, and its text should be white. */}
      <View className="rounded-2xl bg-blue-600 p-4">
        <Text className="text-base font-semibold text-white">NativeWind is working</Text>
        <Text className="text-sm text-blue-100">If you can read this on a blue rounded box, styling works.</Text>
      </View>

      <Text
        className={`text-lg font-semibold ${
          passed === graded.length ? "text-green-700 dark:text-green-400" : "text-red-700 dark:text-red-400"
        }`}
      >
        {passed} of {graded.length} checks match
      </Text>
      <Text className="text-neutral-500 dark:text-neutral-400">
        Shared code from @budget/core and @budget/validators, running on this device.
      </Text>

      {results.map((r) => (
        <View key={r.label} className="gap-0.5">
          <Text className="text-[13px] text-neutral-500 dark:text-neutral-400">
            {r.ok === null ? "•" : r.ok ? "✓" : "✗"} {r.label}
          </Text>
          <Text
            className={`text-[17px] font-medium ${
              r.ok === false ? "text-red-700 dark:text-red-400" : "text-neutral-900 dark:text-neutral-50"
            }`}
          >
            {r.actual}
          </Text>
          {r.ok === false && <Text className="text-neutral-500 dark:text-neutral-400">expected: {r.expected}</Text>}
        </View>
      ))}
    </ScrollView>
  );
}
