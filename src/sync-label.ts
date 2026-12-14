export type SyncState = {
  pending: number;
  lastSynced: number | null;
  failed: boolean;
};

export function syncLabel(state: SyncState, now: number): string {
  if (state.pending > 0) return "Saving to your account…";
  if (state.failed) return "Last save failed. Saved in this browser.";
  if (state.lastSynced === null) return "Not synced yet";
  const seconds = Math.max(0, Math.round((now - state.lastSynced) / 1000));
  if (seconds < 45) return "Synced just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `Synced ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Synced ${hours} h ago`;
  return `Synced ${new Date(state.lastSynced).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}
