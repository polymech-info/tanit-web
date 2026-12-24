import type { Translation } from "@pm/shared/i18n/types";
import { AppLogsViewer } from "@pm/shared/components/logs/AppLogsViewer";

export function ServiceConsole({
  tr,
  output,
  logPath,
  onRefresh,
  onClear,
}: {
  tr: Translation;
  output: string;
  logPath?: string;
  onRefresh?: () => void;
  onClear?: () => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AppLogsViewer
        text={output}
        path={logPath}
        emptyMessage={tr.svcNoActivity}
        onRefresh={onRefresh}
        onClear={onClear}
      />
    </div>
  );
}