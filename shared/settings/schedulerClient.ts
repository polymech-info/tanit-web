import { isSchedulerEnabled } from "./featurePolicy";
import type { SettingsCommandRpc } from "./commandsClient";

export type SchedulerStatusReply = {
  ok?: boolean;
  feature_disabled?: boolean;
  paused?: boolean;
  leader?: boolean;
  error?: string;
  definitionCount?: number;
};

export type SchedulerActionReply = SchedulerStatusReply & {
  type?: string;
  emitted?: number;
};

function featureDisabled(): SchedulerStatusReply {
  return { ok: false, feature_disabled: true, error: "feature_disabled" };
}

export function createSchedulerClient(rpc: SettingsCommandRpc) {
  const enabled = () => isSchedulerEnabled();

  return {
    enabled,
    async status(): Promise<SchedulerStatusReply> {
      if (!enabled())
        return featureDisabled();
      try {
        return await rpc<SchedulerStatusReply>("settingsSchedulerStatus");
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    },
    async runNow(scheduleId: string): Promise<SchedulerActionReply> {
      if (!enabled())
        return featureDisabled();
      try {
        return await rpc<SchedulerActionReply>("settingsSchedulerRunNow", { scheduleId });
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : String(error) };
      }
    },
    async pause(): Promise<SchedulerActionReply> {
      if (!enabled())
        return featureDisabled();
      return rpc<SchedulerActionReply>("settingsSchedulerPause").catch((error) => ({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }));
    },
    async resume(): Promise<SchedulerActionReply> {
      if (!enabled())
        return featureDisabled();
      return rpc<SchedulerActionReply>("settingsSchedulerResume").catch((error) => ({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }));
    },
  };
}

export type SchedulerClient = ReturnType<typeof createSchedulerClient>;
