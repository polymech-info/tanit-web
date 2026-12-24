/**
 * Image Generation Router
 * Routes image generation requests to the appropriate AI provider based on the model format.
 * Model format: "provider/model-name"
 *
 * Model list / parsing: @/lib/image-model-catalog (no heavy deps) for UI and tree-shaking.
 */

import { createImage as createImageGoogle, editImage as editImageGoogle } from '@/image-api';
import { createImageWithBria, editImageWithBria } from '@/lib/bria';
import { createImageWithAimlApi, editImageWithAimlApi } from '@/lib/aimlapi';
import {
  parseModelString,
  type ModelInfo,
  AVAILABLE_MODELS,
  getModelString,
  getModelInfo,
  getModelsByProvider,
} from '@/lib/image-model-catalog';

export type { ModelInfo };
export { AVAILABLE_MODELS, parseModelString, getModelString, getModelInfo, getModelsByProvider };

const logger = {
  debug: (message: string, data?: any) => console.debug(`[IMAGE-ROUTER] ${message}`, data),
  info: (message: string, data?: any) => console.info(`[IMAGE-ROUTER] ${message}`, data),
  warn: (message: string, data?: any) => console.warn(`[IMAGE-ROUTER] ${message}`, data),
  error: (message: string, data?: any) => console.error(`[IMAGE-ROUTER] ${message}`, data),
};

export interface ImageResult {
  imageData: ArrayBuffer;
  text?: string;
}

/**
 * Create/generate a new image from text prompt
 * Routes to the appropriate provider based on model string
 */
export const createImage = async (
  prompt: string,
  modelString: string = 'google/gemini-3-pro-image-preview',
  apiKey?: string,
  aspectRatio?: string,
  resolution?: string,
  enableSearchGrounding?: boolean,
  enableImageSearch?: boolean
): Promise<ImageResult | null> => {
  const { provider, modelName } = parseModelString(modelString);

  logger.info('Routing image creation request', {
    provider,
    modelName,
    promptLength: prompt.length,
    searchGrounding: !!enableSearchGrounding,
    imageSearch: !!enableImageSearch,
  });

  try {
    switch (provider) {
      case 'google':
        return await createImageGoogle(prompt, modelName, apiKey, aspectRatio, resolution, enableSearchGrounding, enableImageSearch);

      case 'bria':
        return await createImageWithBria(prompt, modelName, apiKey);

      case 'aimlapi':
        return await createImageWithAimlApi(prompt, modelName, apiKey);

      default:
        logger.error('Unsupported provider', { provider, modelName });
        throw new Error(`Unsupported provider: ${provider}. Supported providers: google, replicate, bria, aimlapi`);
    }
  } catch (error: any) {
    logger.error('Image creation failed', {
      provider,
      modelName,
      error: error.message,
    });
    throw error;
  }
};

/**
 * Edit an existing image with a text prompt
 * Routes to the appropriate provider based on model string
 */
export const editImage = async (
  prompt: string,
  imageFiles: File[],
  modelString: string = 'google/gemini-3-pro-image-preview',
  apiKey?: string,
  aspectRatio?: string,
  resolution?: string,
  enableSearchGrounding?: boolean,
  enableImageSearch?: boolean
): Promise<ImageResult | null> => {
  const { provider, modelName } = parseModelString(modelString);

  logger.info('Routing image editing request', {
    provider,
    modelName,
    promptLength: prompt.length,
    imageCount: imageFiles.length,
    searchGrounding: !!enableSearchGrounding,
    imageSearch: !!enableImageSearch,
  });

  try {
    switch (provider) {
      case 'google':
        return await editImageGoogle(prompt, imageFiles, modelName, apiKey, aspectRatio, resolution, enableSearchGrounding, enableImageSearch);

      case 'bria':
        return await editImageWithBria(prompt, imageFiles, modelName, apiKey);

      case 'aimlapi':
        return await editImageWithAimlApi(prompt, imageFiles, modelName, apiKey);

      default:
        logger.error('Unsupported provider', { provider, modelName });
        throw new Error(`Unsupported provider: ${provider}. Supported providers: google, replicate, bria, aimlapi`);
    }
  } catch (error: any) {
    logger.error('Image editing failed', {
      provider,
      modelName,
      imageCount: imageFiles.length,
      error: error.message,
    });
    throw error;
  }
};
