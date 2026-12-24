import { useLayoutEffect } from "react";

import { configureBuilderActions, patchBuilderStore, type BuilderActions, type BuilderUiState } from "../builderStore";

export function useBuilderStoreSync(
  uiState: Partial<BuilderUiState>,
  actionHandlers: Partial<BuilderActions>,
) {
  useLayoutEffect(() => {
    patchBuilderStore(uiState);
    configureBuilderActions(actionHandlers);
  });
}
