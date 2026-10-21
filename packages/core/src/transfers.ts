/** Descriptions for the two legs of a transfer: money leaves `from` and arrives in `to`. */
export function transferLegNames(fromAccountName: string, toAccountName: string) {
  return { out: `Transfer to ${toAccountName}`, in: `Transfer from ${fromAccountName}` };
}
