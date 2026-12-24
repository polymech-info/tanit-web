import { LIVE_MODEL_OPTIONS, LOCAL_VLM_MODEL_OPTIONS, REALTIME_MODEL_OPTIONS, ROUTER_OPTIONS, STT_MODEL_OPTIONS, TTS_MODEL_OPTIONS, ttsVoiceOptions, filterMediaCatalogModels, imageModelOptions as staticImageModelOptions, videoModelOptions as staticVideoModelOptions, visionModelOptions as staticVisionModelOptions, whisperModelIdsEqual, whisperModelKey, type ProviderOption } from "../components/provider/options";
import { TANIT_IMAGE_MODELS, TANIT_IMAGE_RECOG_MODELS, TANIT_TEXT_MODELS, TANIT_VIDEO_MODELS } from "../providers/catalog";
import type {
  CustomCommandOption,
  CustomCommandProviderDefaults,
  CustomCommandProviderScope,
} from "../customCommands/types";
import {
  isLiveModelId,
  isRealtimeModelId,
  makeRecentKey,
  mergeRecentOptions,
  providerModelCacheKey,
  type ChatSettings,
  type ProviderSettingsRow,
  type RecentByKey,
  type TypeaheadOption,
} from "../providers/settings";

/** A locally-discovered VLM model entry returned by settingsLocalVlmModelsGet. */
export type LocalVlmModel = {
  id: string;
  label: string;
  slots: string[];
  mmproj_path?: string;
  model_path?: string;
  valid?: boolean;
};

/** Installed whisper.cpp ggml row from settingsLocalWhisperModelsGet. */
export type LocalWhisperModel = {
  id?: string;
  value?: string;
  label?: string;
};

export type ProviderModelOptionState = {
  providerOptions: Array<{ id: string; name: string }>;
  effectivePlannerRouter: string;
  effectiveSecurityRouter: string;
  chatModelTypeahead: TypeaheadOption[];
  plannerModelTypeahead: TypeaheadOption[];
  securityModelTypeahead: TypeaheadOption[];
  realtimeModelOptions: TypeaheadOption[];
  liveModelOptions: TypeaheadOption[];
  imageModelTypeahead: TypeaheadOption[];
  visionModelTypeahead: TypeaheadOption[];
  videoModelTypeahead: TypeaheadOption[];
  ocrModelTypeahead: TypeaheadOption[];
  sttModelTypeahead: TypeaheadOption[];
  ttsModelTypeahead: TypeaheadOption[];
  ttsVoiceTypeahead: TypeaheadOption[];
  customCommandProviderOptions: CustomCommandOption[];
  customCommandRouterOptions: CustomCommandOption[];
  customCommandModelOptionsByProvider: Record<string, CustomCommandOption[]>;
  customCommandScopedModelOptionsByProvider: Partial<Record<CustomCommandProviderScope, Record<string, CustomCommandOption[]>>>;
  customCommandRouterModelOptionsByProvider: Record<string, CustomCommandOption[]>;
  customCommandProviderDefaults: CustomCommandProviderDefaults;
};

function providerModels(modelsByProvider: Record<string, string[]>, providerId: string): ProviderOption[] {
  return (modelsByProvider[providerId] || []).map((model) => ({ id: model, label: model }));
}

function toCommandOptions(options: ProviderOption[]): CustomCommandOption[] {
  return options.map((option) => ({ id: option.id, label: option.label || option.id }));
}

function toWhisperOptions(models: LocalWhisperModel[]): ProviderOption[] {
  return models
    .map((model) => {
      const id = (model.id || model.value || "").trim();
      return id ? { id, label: (model.label || id).trim() || id } : null;
    })
    .filter((model): model is ProviderOption => !!model);
}

/** Collapse short-id / filename aliases so recents don't show `base.en` and `ggml-base.en.bin`. */
function mergeWhisperRecentOptions(base: ProviderOption[], recents: string[]): TypeaheadOption[] {
  const seen = new Set<string>();
  const out: TypeaheadOption[] = [];
  const remember = (id: string, option: TypeaheadOption) => {
    const key = whisperModelKey(id) || id.trim().toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(option);
  };
  for (const recent of recents) {
    const id = recent.trim();
    if (!id) continue;
    const match = base.find((model) => whisperModelIdsEqual(model.id, id));
    remember(match?.id || id, match || id);
  }
  for (const option of base)
    remember(option.id, option);
  return out;
}

/** Build VLM model options for a given slot, preferring the live catalog over the built-in fallback list. */
function vlmModelOptions(localVlmModels: LocalVlmModel[], slot: string): ProviderOption[] {
  const filtered = localVlmModels.filter((m) => m.valid !== false && m.slots.includes(slot));
  if (filtered.length > 0)
    return filtered.map((m) => ({ id: m.id, label: m.label || m.id }));
  // Fallback to the built-in well-known list so the typeahead is never empty.
  return LOCAL_VLM_MODEL_OPTIONS.filter(() => true);
}

export function buildProviderModelOptionState(args: {
  rows: ProviderSettingsRow[];
  chat: ChatSettings;
  recentByKey: RecentByKey;
  runtimeProviderModels: Record<string, ProviderOption[]>;
  runtimeRouterModels: Record<string, ProviderOption[]>;
  localVlmModels?: LocalVlmModel[];
  localWhisperModels?: LocalWhisperModel[];
}): ProviderModelOptionState {
  const { rows, chat, recentByKey, runtimeProviderModels, runtimeRouterModels, localVlmModels = [], localWhisperModels = [] } = args;
  const providerOptions = rows.map((row) => ({ id: row.id, name: row.displayName }));
  const modelsByProvider = rows.reduce<Record<string, string[]>>((acc, row) => {
    acc[row.id] = row.models || [];
    return acc;
  }, {});

  const routerProviderId = chat.router === "custom" ? "" : chat.router;
  const chatModelOptions = runtimeRouterModels[chat.router]?.length
    ? runtimeRouterModels[chat.router]
    : providerModels(modelsByProvider, routerProviderId);

  const effectivePlannerRouter = chat.planner_router || chat.router;
  const plannerProviderId = effectivePlannerRouter === "custom" ? "" : effectivePlannerRouter;
  const plannerModelOptions = runtimeRouterModels[effectivePlannerRouter]?.length
    ? runtimeRouterModels[effectivePlannerRouter]
    : providerModels(modelsByProvider, plannerProviderId);

  const effectiveSecurityRouter = chat.security_router || effectivePlannerRouter;
  const securityProviderId = effectiveSecurityRouter === "custom" ? "" : effectiveSecurityRouter;
  const securityModelOptions = runtimeRouterModels[effectiveSecurityRouter]?.length
    ? runtimeRouterModels[effectiveSecurityRouter]
    : providerModels(modelsByProvider, securityProviderId);

  const realtimeDyn = runtimeRouterModels[chat.realtime_router] || [];
  const realtimeFiltered = realtimeDyn.filter((model) => isRealtimeModelId(model.id));
  const realtimeModelOptions = realtimeFiltered.length
    ? realtimeFiltered
    : REALTIME_MODEL_OPTIONS[chat.realtime_router] ?? [];

  const liveDyn = runtimeRouterModels[chat.live_router] || [];
  const liveFiltered = liveDyn.filter((model) => isLiveModelId(model.id));
  const liveModelOptions = liveFiltered.length
    ? liveFiltered
    : LIVE_MODEL_OPTIONS[chat.live_router] ?? [];

  const resolveMediaModels = (provider: string, slot: string): ProviderOption[] => {
    if (provider === "llama") return vlmModelOptions(localVlmModels, slot);
    const scopedKey = providerModelCacheKey(provider, slot);
    const dyn = runtimeProviderModels[scopedKey]?.length
      ? runtimeProviderModels[scopedKey]
      : runtimeProviderModels[provider]?.length
        ? runtimeProviderModels[provider]
        : runtimeRouterModels[provider]?.length
          ? runtimeRouterModels[provider]
          : providerModels(modelsByProvider, provider);
    const filtered = filterMediaCatalogModels(dyn, provider, slot);
    if (filtered.length) return filtered;
    if (slot === "image") return staticImageModelOptions(provider);
    if (slot === "vision") return staticVisionModelOptions(provider);
    if (slot === "video") return staticVideoModelOptions(provider);
    return filtered;
  };

  const imageModelOptions = resolveMediaModels(chat.image_provider, "image");
  const visionModelOptions = resolveMediaModels(chat.image_recognition_provider, "vision");
  const videoModelOptions = resolveMediaModels(chat.video_provider, "video");
  const ocrModelOptions = chat.ocr_provider === "llama"
    ? vlmModelOptions(localVlmModels, "ocr")
    : chat.ocr_provider === "onnx"
      ? [{ id: "paddleocr-pipeline", label: "PaddleOCR pipeline (ONNX)" }]
      : chat.ocr_provider
        ? (() => {
            const scopedKey = providerModelCacheKey(chat.ocr_provider, "ocr");
            const dyn = runtimeProviderModels[scopedKey]?.length
              ? runtimeProviderModels[scopedKey]
              : runtimeProviderModels[chat.ocr_provider]?.length
                ? runtimeProviderModels[chat.ocr_provider]
                : providerModels(modelsByProvider, chat.ocr_provider);
            const filtered = filterMediaCatalogModels(dyn, chat.ocr_provider, "vision");
            return filtered.length ? filtered : dyn;
          })()
        : [];
  const liveWhisperModels = toWhisperOptions(localWhisperModels);
  const tanitStt = chat.stt_provider === "tanit"
    ? runtimeProviderModels[providerModelCacheKey("tanit", "stt")] || []
    : [];
  const sttModelOptions = chat.stt_provider === "whisper" && liveWhisperModels.length
    ? liveWhisperModels
    : tanitStt.length
      ? tanitStt
      : (STT_MODEL_OPTIONS[chat.stt_provider] || STT_MODEL_OPTIONS.tanit);
  const tanitSpeech = chat.tts_provider === "tanit"
    ? runtimeProviderModels[providerModelCacheKey("tanit", "tts")] || []
    : [];
  const ttsModelOptions = tanitSpeech.length
    ? tanitSpeech
    : (TTS_MODEL_OPTIONS[chat.tts_provider] || TTS_MODEL_OPTIONS.tanit);

  const customCommandProviderOptions = rows.map((row) => ({ id: row.id, label: row.displayName || row.id }));
  const customCommandRouterOptions = ROUTER_OPTIONS.map((router) => ({ id: router.id, label: router.label || router.id }));
  const customCommandModelOptionsByProvider: Record<string, CustomCommandOption[]> = {};
  for (const row of rows) {
    const dyn = runtimeProviderModels[row.id] || [];
    customCommandModelOptionsByProvider[row.id] = dyn.length
      ? toCommandOptions(dyn)
      : (modelsByProvider[row.id] || []).map((model) => ({ id: model, label: model }));
  }
  const withPixlwizModels = (models: string[]) => ({
    ...customCommandModelOptionsByProvider,
    pixlwiz: models.map((model) => ({ id: model, label: model })),
  });
  const liveLlama = (slot: string) => toCommandOptions(vlmModelOptions(localVlmModels, slot));
  const withLlamaVlmModels = (base: Record<string, CustomCommandOption[]>, slot: string): Record<string, CustomCommandOption[]> => ({
    ...base,
    llama: liveLlama(slot),
  });
  const paddlePipeline: CustomCommandOption[] = [{ id: "paddleocr-pipeline", label: "PaddleOCR pipeline (ONNX)" }];
  const ocrLlama = liveLlama("ocr");
  const sttScoped: Record<string, CustomCommandOption[]> = {};
  if (liveWhisperModels.length)
    sttScoped.whisper = toCommandOptions(liveWhisperModels);
  const customCommandScopedModelOptionsByProvider = {
    image: withLlamaVlmModels(withPixlwizModels(TANIT_IMAGE_MODELS), "image"),
    vision: withLlamaVlmModels(withPixlwizModels(TANIT_IMAGE_RECOG_MODELS), "vision"),
    video: withLlamaVlmModels(withPixlwizModels(TANIT_VIDEO_MODELS), "video"),
    ocr: {
      llama: ocrLlama,
      vlm: ocrLlama,
      paddle: paddlePipeline,
      onnx: paddlePipeline,
    },
    stt: sttScoped,
  };
  const customCommandRouterModelOptionsByProvider: Record<string, CustomCommandOption[]> = {};
  for (const router of ROUTER_OPTIONS) {
    const dyn = runtimeRouterModels[router.id] || [];
    customCommandRouterModelOptionsByProvider[router.id] = dyn.length
      ? toCommandOptions(dyn)
      : (modelsByProvider[router.id] || []).map((model) => ({ id: model, label: model }));
  }
  customCommandRouterModelOptionsByProvider.pixlwiz = TANIT_TEXT_MODELS.map((model) => ({ id: model, label: model }));

  const providerLabel = (providerId: string) => rows.find((row) => row.id === providerId)?.displayName || providerId;
  const routerLabel = (routerId: string) => ROUTER_OPTIONS.find((row) => row.id === routerId)?.label || routerId;
  const vlmLabel = (provider: string) =>
    provider === "llama" ? "Llama.cpp VLM (local)" : providerLabel(provider);

  const customCommandProviderDefaults: CustomCommandProviderDefaults = {
    image: {
      providerId: chat.image_provider,
      modelId: chat.image_model,
      providerLabel: vlmLabel(chat.image_provider),
      modelLabel: chat.image_model,
    },
    vision: {
      providerId: chat.image_recognition_provider,
      modelId: chat.image_recognition_model,
      providerLabel: vlmLabel(chat.image_recognition_provider),
      modelLabel: chat.image_recognition_model,
    },
    video: {
      providerId: chat.video_provider,
      modelId: chat.video_model,
      providerLabel: vlmLabel(chat.video_provider),
      modelLabel: chat.video_model,
    },
    llm: {
      providerId: chat.router,
      modelId: chat.model,
      providerLabel: routerLabel(chat.router),
      modelLabel: chat.model,
    },
    ocr: {
      providerId: chat.ocr_provider === "llama" || chat.ocr_provider === "vlm" || chat.ocr_provider === "onnx" || chat.ocr_provider === "paddle"
        ? chat.ocr_provider
        : "",
      modelId: chat.ocr_model,
      providerLabel: chat.ocr_provider === "onnx" || chat.ocr_provider === "paddle"
        ? "PaddleOCR (ONNX)"
        : vlmLabel(chat.ocr_provider || "llama"),
      modelLabel: chat.ocr_model,
    },
    stt: {
      providerId: chat.stt_provider,
      modelId: chat.stt_model,
      providerLabel: chat.stt_provider,
      modelLabel: chat.stt_model,
    },
  };

  return {
    providerOptions,
    effectivePlannerRouter,
    effectiveSecurityRouter,
    chatModelTypeahead: mergeRecentOptions(chatModelOptions, recentByKey[makeRecentKey("chatModel", chat.router || "custom")] || []),
    plannerModelTypeahead: mergeRecentOptions(plannerModelOptions, recentByKey[makeRecentKey("plannerModel", effectivePlannerRouter || "custom")] || []),
    securityModelTypeahead: mergeRecentOptions(securityModelOptions, recentByKey[makeRecentKey("securityModel", effectiveSecurityRouter || "custom")] || []),
    realtimeModelOptions,
    liveModelOptions,
    imageModelTypeahead: mergeRecentOptions(imageModelOptions, recentByKey[makeRecentKey("imageModel", chat.image_provider)] || []),
    visionModelTypeahead: mergeRecentOptions(visionModelOptions, recentByKey[makeRecentKey("visionModel", chat.image_recognition_provider)] || []),
    videoModelTypeahead: mergeRecentOptions(videoModelOptions, recentByKey[makeRecentKey("videoModel", chat.video_provider)] || []),
    ocrModelTypeahead: mergeRecentOptions(ocrModelOptions, recentByKey[makeRecentKey("ocrModel", chat.ocr_provider)] || []),
    sttModelTypeahead: chat.stt_provider === "whisper"
      ? mergeWhisperRecentOptions(sttModelOptions, recentByKey[makeRecentKey("sttModel", chat.stt_provider)] || [])
      : mergeRecentOptions(sttModelOptions, recentByKey[makeRecentKey("sttModel", chat.stt_provider)] || []),
    ttsModelTypeahead: mergeRecentOptions(ttsModelOptions, recentByKey[makeRecentKey("ttsModel", chat.tts_provider)] || []),
    ttsVoiceTypeahead: mergeRecentOptions(
      ttsVoiceOptions(chat.tts_provider, chat.tts_model),
      recentByKey[makeRecentKey("ttsVoice", chat.tts_provider)] || [],
    ),
    customCommandProviderOptions,
    customCommandRouterOptions,
    customCommandModelOptionsByProvider,
    customCommandScopedModelOptionsByProvider,
    customCommandRouterModelOptionsByProvider,
    customCommandProviderDefaults,
  };
}
