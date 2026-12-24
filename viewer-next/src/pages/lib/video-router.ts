import { GoogleGenAI } from "@google/genai";
import { serverUrl } from "./db";
import type { VideoGenerationResult, VideoGenerationOptions } from "@/lib/video-model-catalog";

export type { VideoModelInfo, VideoGenerationOptions, VideoGenerationResult } from "@/lib/video-model-catalog";
export { AVAILABLE_VIDEO_MODELS } from "@/lib/video-model-catalog";

export const generateVideo = async (
  prompt: string,
  imageInput?: { imageBytes: string; mimeType: string }[],
  model: string = "veo-3.1-generate-preview",
  options: VideoGenerationOptions = {}
): Promise<VideoGenerationResult> => {
  const { getGoogleApiKey } = await import("@/image-api");
  const apiKey = await getGoogleApiKey();
  if (!apiKey) {
    throw new Error("No Google API key found");
  }

  const ai = new GoogleGenAI({
    apiKey,
    googleAuthOptions: {
      apiKey,
      projectId: "gen-lang-client-0154976832",
    },
  });

  console.log("Using model:", model);
  console.log("With options:", options);
  console.log("With prompt:", prompt);
  console.log("With image input count:", imageInput?.length);
  let operation: any;

  try {
    const generationConfig: any = {
      model: model,
      prompt: prompt,
      config: {},
    };

    if (imageInput && imageInput.length > 0) {
      imageInput.forEach((img, i) => {
        if (!img.imageBytes) console.error(`Image input ${i} missing bytes!`);
      });

      if (model.includes("veo-3.1")) {
        generationConfig.config.referenceImages = imageInput.map((img) => ({
          image: {
            imageBytes: img.imageBytes,
            mimeType: img.mimeType,
          },
          referenceType: "ASSET",
        }));
      } else if (imageInput.length === 1) {
        generationConfig.image = {
          imageBytes: imageInput[0].imageBytes,
          mimeType: imageInput[0].mimeType,
        };
      } else {
        generationConfig.image = imageInput.map((img) => ({
          imageBytes: img.imageBytes,
          mimeType: img.mimeType,
        }));
      }
    }

    if (options.aspectRatio) generationConfig.config.aspectRatio = options.aspectRatio;
    if (options.resolution) generationConfig.config.resolution = options.resolution;
    if (options.durationSeconds) generationConfig.config.durationSeconds = options.durationSeconds;
    if (options.personGeneration) generationConfig.config.personGeneration = options.personGeneration;
    if (options.negativePrompt) generationConfig.config.negativePrompt = options.negativePrompt;

    if (options.firstImage) {
      generationConfig.image = {
        imageBytes: options.firstImage.imageBytes,
        mimeType: options.firstImage.mimeType,
      };
      if (options.lastImage) {
        generationConfig.config.lastFrame = {
          imageBytes: options.lastImage.imageBytes,
          mimeType: options.lastImage.mimeType,
        };
      }
    }

    operation = await ai.models.generateVideos(generationConfig);

    while (!operation.done) {
      console.log("Waiting for video generation to complete...");
      await new Promise((resolve) => setTimeout(resolve, 5000));
      operation = await ai.operations.getVideosOperation({
        operation: operation,
      });
    }

    console.log("Video generation completed", operation);

    if (operation.response?.generatedVideos?.[0]?.video?.uri) {
      const videoFile = operation.response.generatedVideos[0].video;

      const separator = videoFile.uri.includes("?") ? "&" : "?";
      const targetUrl = `${videoFile.uri}${separator}key=${apiKey}`;

      const proxyUrl = `${serverUrl}/api/videos/proxy?url=${encodeURIComponent(targetUrl)}`;

      return { videoUrl: proxyUrl, metadata: operation.response };
    }

    throw new Error("No video generated");
  } catch (error) {
    console.error("Video generation failed", error);
    throw error;
  }
};
