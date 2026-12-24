/**
 * Side-effect–free list of image models and helpers (no @/image-api, no bria, no provider SDKs).
 * Use this for UI (model pickers) so the main/view bundle does not pull @google/generative-ai.
 * Actual generation lives in @/lib/image-router.
 */

export interface ModelInfo {
  provider: string;
  modelName: string;
  displayName: string;
  supportsTextToImage: boolean;
  supportsImageToImage: boolean;
}

// Available models configuration
export const AVAILABLE_MODELS: ModelInfo[] = [
  {
    provider: 'google',
    modelName: 'gemini-3-pro-image-preview',
    displayName: 'Google Gemini 3 Pro (Image Preview)',
    supportsTextToImage: true,
    supportsImageToImage: true,
  },
  {
    provider: 'google',
    modelName: 'gemini-3.1-flash-image-preview',
    displayName: 'Google Gemini 3.1 Flash (Image Preview)',
    supportsTextToImage: true,
    supportsImageToImage: true,
  },
  {
    provider: 'replicate',
    modelName: 'bytedance/seedream-4',
    displayName: 'Replicate SeeDream-4 (Bytedance)',
    supportsTextToImage: true,
    supportsImageToImage: true,
  },
  {
    provider: 'bria',
    modelName: 'bria-3.2-fast',
    displayName: 'Bria.ai 3.2 Fast',
    supportsTextToImage: true,
    supportsImageToImage: true,
  },
  {
    provider: 'bria',
    modelName: 'bria-2.3-base',
    displayName: 'Bria.ai 2.3 Base (High Quality)',
    supportsTextToImage: true,
    supportsImageToImage: true,
  },
  {
    provider: 'bria',
    modelName: 'bria-2.2-hd',
    displayName: 'Bria.ai 2.2 HD (1920x1080)',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'bytedance/seedream-v4-text-to-image',
    displayName: 'AIML API - SeeDream v4 (4K)',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'bytedance/seedream-v4-edit',
    displayName: 'AIML API - SeeDream v4 Edit (4K)',
    supportsTextToImage: false,
    supportsImageToImage: true,
  },
  {
    provider: 'aimlapi',
    modelName: 'bytedance/seededit-3.0-i2i',
    displayName: 'AIML API - SeedEdit 3.0',
    supportsTextToImage: false,
    supportsImageToImage: true,
  },
  {
    provider: 'aimlapi',
    modelName: 'bytedance/seedream-3.0',
    displayName: 'AIML API - SeeDream 3.0',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'bytedance/uso',
    displayName: 'AIML API - USO (i2i)',
    supportsTextToImage: false,
    supportsImageToImage: true,
  },
  {
    provider: 'aimlapi',
    modelName: 'alibaba/qwen-image',
    displayName: 'AIML API - Qwen Image',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'flux-pro',
    displayName: 'AIML API - Flux Pro',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'flux-pro/v1.1',
    displayName: 'AIML API - Flux Pro v1.1',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'flux-pro/v1.1-ultra',
    displayName: 'AIML API - Flux Pro v1.1 Ultra',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'flux-realism',
    displayName: 'AIML API - Flux Realism',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'flux/dev',
    displayName: 'AIML API - Flux Dev',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'flux/dev/image-to-image',
    displayName: 'AIML API - Flux Dev i2i',
    supportsTextToImage: false,
    supportsImageToImage: true,
  },
  {
    provider: 'aimlapi',
    modelName: 'flux/schnell',
    displayName: 'AIML API - Flux Schnell (Fast)',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'imagen-3.0-generate-002',
    displayName: 'AIML API - Google Imagen 3',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'google/imagen4/preview',
    displayName: 'AIML API - Google Imagen 4 Preview',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'google/imagen-4.0-generate-001',
    displayName: 'AIML API - Google Imagen 4.0',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'google/imagen-4.0-fast-generate-001',
    displayName: 'AIML API - Google Imagen 4.0 Fast',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'google/imagen-4.0-ultra-generate-001',
    displayName: 'AIML API - Google Imagen 4.0 Ultra',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'google/gemini-2.5-flash-image',
    displayName: 'AIML API - Gemini 2.5 Flash Image',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'google/gemini-2.5-flash-image-edit',
    displayName: 'AIML API - Gemini 2.5 Flash Edit',
    supportsTextToImage: false,
    supportsImageToImage: true,
  },
  {
    provider: 'aimlapi',
    modelName: 'dall-e-2',
    displayName: 'AIML API - DALL-E 2 (OpenAI)',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'dall-e-3',
    displayName: 'AIML API - DALL-E 3 (OpenAI)',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'stable-diffusion-v3-medium',
    displayName: 'AIML API - Stable Diffusion 3 Medium',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'stable-diffusion-v35-large',
    displayName: 'AIML API - Stable Diffusion 3.5 Large',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
  {
    provider: 'aimlapi',
    modelName: 'recraft-v3',
    displayName: 'AIML API - Recraft v3',
    supportsTextToImage: true,
    supportsImageToImage: false,
  },
];

/**
 * Parse model string into provider and model name
 * @param modelString Format: "provider/model-name"
 * @returns { provider, modelName }
 */
export const parseModelString = (modelString: string): { provider: string; modelName: string } => {
  const parts = modelString.split('/');

  if (parts.length < 2) {
    console.warn('[IMAGE-MODEL-CATALOG] Model string missing provider, defaulting to Google', { modelString });
    return {
      provider: 'google',
      modelName: modelString,
    };
  }

  const provider = parts[0].toLowerCase();
  const modelName = parts.slice(1).join('/');

  return { provider, modelName };
};

export const getModelString = (provider: string, modelName: string): string => {
  return `${provider}/${modelName}`;
};

export const getModelInfo = (modelString: string): ModelInfo | undefined => {
  return AVAILABLE_MODELS.find(
    (m) => getModelString(m.provider, m.modelName) === modelString
  );
};

export const getModelsByProvider = (provider: string): ModelInfo[] => {
  return AVAILABLE_MODELS.filter((m) => m.provider === provider);
};
