/**
 * Video model metadata and options only — no @google/genai, no @/image-api.
 * Use for settings UI and tree-shaking; @/lib/video-router performs generation.
 */

export interface VideoModelInfo {
  modelName: string;
  displayName: string;
  description: string;
  version: '3.1' | '3' | '2';
  isFast?: boolean;
  isPreview?: boolean;
  supportedInput: ('text' | 'image' | 'video')[];
  maxDuration: number;
  resolutions: string[];
  aspectRatios: string[];
  personGeneration: ('allow_all' | 'allow_adult' | 'dont_allow')[];
}

export const AVAILABLE_VIDEO_MODELS: VideoModelInfo[] = [
  {
    modelName: 'veo-3.1-generate-preview',
    displayName: 'Veo 3.1 Preview',
    description: 'Latest high-quality model.',
    version: '3.1',
    isPreview: true,
    supportedInput: ['text', 'image'],
    maxDuration: 8,
    resolutions: ['720p', '1080p', '4k'],
    aspectRatios: ['16:9', '9:16'],
    personGeneration: ['allow_all', 'allow_adult'],
  },
  {
    modelName: 'veo-3.1-fast-generate-preview',
    displayName: 'Veo 3.1 Fast Preview',
    description: 'Faster generation with Veo 3.1 quality.',
    version: '3.1',
    isFast: true,
    isPreview: true,
    supportedInput: ['text', 'image'],
    maxDuration: 8,
    resolutions: ['720p', '1080p', '4k'],
    aspectRatios: ['16:9', '9:16'],
    personGeneration: ['allow_all', 'allow_adult'],
  },
  {
    modelName: 'veo-3.0-generate-001',
    displayName: 'Veo 3',
    description: 'Stable Veo 3 model.',
    version: '3',
    supportedInput: ['text', 'image'],
    maxDuration: 8,
    resolutions: ['720p', '1080p'],
    aspectRatios: ['16:9', '9:16'],
    personGeneration: ['allow_all', 'allow_adult'],
  },
  {
    modelName: 'veo-3.0-fast-generate-001',
    displayName: 'Veo 3 Fast',
    description: 'Faster generation with Veo 3 quality.',
    version: '3',
    isFast: true,
    supportedInput: ['text', 'image'],
    maxDuration: 8,
    resolutions: ['720p', '1080p'],
    aspectRatios: ['16:9', '9:16'],
    personGeneration: ['allow_all', 'allow_adult'],
  },
  {
    modelName: 'veo-2.0-generate-001',
    displayName: 'Veo 2',
    description: 'Legacy model.',
    version: '2',
    supportedInput: ['text', 'image'],
    maxDuration: 8,
    resolutions: ['720p'],
    aspectRatios: ['16:9', '9:16'],
    personGeneration: ['allow_all', 'allow_adult', 'dont_allow'],
  },
];

export interface VideoGenerationOptions {
  aspectRatio?: string;
  resolution?: string;
  durationSeconds?: number;
  personGeneration?: string;
  negativePrompt?: string;
  firstImage?: { imageBytes: string; mimeType: string };
  lastImage?: { imageBytes: string; mimeType: string };
}

export interface VideoGenerationResult {
  videoUrl: string;
  metadata?: any;
}
