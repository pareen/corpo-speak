import type { ChannelSetting, Item, ItemFilter, NewItem } from "../types.js";
import { CorpoError } from "../util.js";

/** Evaluates and reacts without writing anything. */
export class NullStore {
  countItems(): number {
    return 0;
  }

  upsertItem(_item: NewItem): { id: number; inserted: boolean } {
    return { id: 0, inserted: true };
  }

  deleteBySourcePrefix(): number {
    return 0;
  }

  deleteSeed(): number {
    return 0;
  }

  reset(): void {}

  listItems(_filter?: ItemFilter): Item[] {
    return [];
  }

  getChannel(platform: string, channelId: string): ChannelSetting {
    return { platform, channelId, reactionsEnabled: true, threshold: null };
  }

  setReactions(): void {}

  setChannelThreshold(): void {}

  isOptedOut(platform: string): boolean {
    return platform === "slack" ? false : false;
  }

  optOut(platform: string): void {
    if (platform === "slack") throw new CorpoError("Slack has no personal opt-out. Turn reactions off for the channel.");
  }

  optIn(): void {}

  getMeta(): string | null {
    return null;
  }

  setMeta(): void {}

  claimEvent(): { fresh: boolean } {
    return { fresh: true };
  }

  close(): void {}
}
