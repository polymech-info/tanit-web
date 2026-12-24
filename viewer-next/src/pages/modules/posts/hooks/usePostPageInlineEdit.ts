import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { ImageFile } from "@/types";
import { translate } from "@/i18n";
import type { WizardInitialImage } from "@/hooks/useWizardContext";
import { uploadInternalVideo } from "@/utils/uploadUtils";
import { fetchPictureById, unlinkPictures, updatePicture, upsertPictures, uploadFileToStorage } from "@/modules/posts/client-pictures";
import { updatePostDetails } from "@/modules/posts/client-posts";
import { getYouTubeId, getTikTokId, updateMediaPositions } from "@/modules/posts/views/utils";
import { PostItem } from "@/modules/posts/views/types";
import { PostMediaItem as MediaItem } from "@/modules/posts/views/types";

interface PostActionDialogs {
  setShowYouTubeDialog: (v: boolean) => void;
  setShowTikTokDialog: (v: boolean) => void;
}

export function usePostPageInlineEdit(
  post: PostItem | null,
  mediaItems: MediaItem[],
  setMediaItems: React.Dispatch<React.SetStateAction<MediaItem[]>>,
  mediaItem: MediaItem | null,
  user: { id: string } | null | undefined,
  setWizardImage: (image: WizardInitialImage | null, returnPath?: string) => void,
  actions: PostActionDialogs
) {
  const [removedItemIds, setRemovedItemIds] = useState<Set<string>>(new Set());
  const [isEditMode, setIsEditMode] = useState(false);
  const [localPost, setLocalPost] = useState<{ title: string; description: string; settings?: any } | null>(null);
  const [localMediaItems, setLocalMediaItems] = useState<any[]>([]);
  const [showGalleryPicker, setShowGalleryPicker] = useState(false);
  const [showAIWizard, setShowAIWizard] = useState(false);
  const [youTubeUrl, setYouTubeUrl] = useState("");
  const [tikTokUrl, setTikTokUrl] = useState("");
  const insertIndexRef = useRef<number>(0);

  const handleRemoveFromPost = useCallback(
    (index: number) => {
      const itemToRemove = localMediaItems[index];
      if (!itemToRemove) return;
      setRemovedItemIds((prev) => new Set(prev).add(itemToRemove.id));
      const newItems = [...localMediaItems];
      newItems.splice(index, 1);
      updateMediaPositions(newItems, setLocalMediaItems, setMediaItems);
      toast.success(translate("Removed from post"));
    },
    [localMediaItems, setMediaItems]
  );

  const handleInlineUpload = useCallback(
    async (files: File[], insertIndex: number) => {
      if (!files.length || !user?.id) return;
      toast.info(`Uploading ${files.length} images...`);

      const newItems = [...localMediaItems];
      const newUploads: any[] = [];

      for (const file of files) {
        try {
          if (file.type.startsWith("video")) {
            const uploadData = await uploadInternalVideo(file, user.id);
            const picture = await fetchPictureById(uploadData.dbId);
            if (!picture) throw new Error("Failed to retrieve uploaded video details");
            newUploads.push({
              id: picture.id,
              title: picture.title,
              description: picture.description || "",
              image_url: picture.image_url,
              thumbnail_url: picture.thumbnail_url,
              user_id: user.id,
              post_id: post?.id,
              type: picture.type || "video",
              created_at: picture.created_at,
              position: 0,
              meta: picture.meta,
            });
          } else {
            const publicUrl = await uploadFileToStorage(user.id, file);
            newUploads.push({
              id: crypto.randomUUID(),
              title: file.name.split(".")[0],
              description: "",
              image_url: publicUrl,
              user_id: user.id,
              post_id: post?.id,
              type: "image",
              created_at: new Date().toISOString(),
              position: 0,
            });
          }
        } catch (error) {
          console.error("Error uploading file:", error);
          toast.error(`Failed to upload ${file.name}`);
        }
      }

      if (newUploads.length > 0) {
        newItems.splice(insertIndex, 0, ...newUploads);
        const reordered = newItems.map((item, idx) => ({ ...item, position: idx }));
        setLocalMediaItems(reordered);
        toast.success(`Added ${newUploads.length} images`);
      }
    },
    [user?.id, post?.id, localMediaItems]
  );

  const openGalleryPicker = useCallback((index: number) => {
    insertIndexRef.current = index;
    setShowGalleryPicker(true);
  }, []);

  const openAIWizard = useCallback(
    (index: number) => {
      insertIndexRef.current = index;
      setWizardImage(null);
      setShowAIWizard(true);
    },
    [setWizardImage]
  );

  const handleAIWizardPublish = useCallback(
    async (newImages: ImageFile[]) => {
      if (!newImages?.length) return;
      const newItems = newImages.map((img) => ({
        id: crypto.randomUUID(),
        title: img.title || "AI Generated",
        description: (img as any).aiText || "",
        image_url: img.src,
        thumbnail_url: img.src,
        user_id: user?.id,
        post_id: post?.id,
        type: "image",
        created_at: new Date().toISOString(),
        position: 0,
      }));
      const currentItems = [...localMediaItems];
      currentItems.splice(insertIndexRef.current, 0, ...newItems);
      const reordered = currentItems.map((item, idx) => ({ ...item, position: idx }));
      setLocalMediaItems(reordered);
      setShowAIWizard(false);
      toast.success(`Added ${newItems.length} AI generated image(s)`);
    },
    [user?.id, post?.id, localMediaItems]
  );

  const handleGallerySelect = useCallback(
    async (pictureId: string) => {
      setShowGalleryPicker(false);
      toast.info("Adding image from gallery...");
      try {
        const picture = await fetchPictureById(pictureId);
        if (!picture) return;
        const newItem = {
          id: crypto.randomUUID(),
          title: picture.title,
          description: picture.description || "",
          image_url: picture.image_url,
          thumbnail_url: picture.thumbnail_url,
          user_id: user?.id,
          post_id: post?.id,
          type: picture.type || "image",
          created_at: new Date().toISOString(),
          position: 0,
          meta: picture.meta,
        };
        const newItems = [...localMediaItems];
        newItems.splice(insertIndexRef.current, 0, newItem);
        const reordered = newItems.map((item, idx) => ({ ...item, position: idx }));
        setLocalMediaItems(reordered);
        toast.success("Image added from gallery");
      } catch (error) {
        console.error("Error adding from gallery:", error);
        toast.error("Failed to add image");
      }
    },
    [user?.id, post?.id, localMediaItems]
  );

  const toggleEditMode = useCallback(() => {
    if (!isEditMode) {
      setLocalPost({
        title: post?.title || mediaItem?.title || "",
        description: post?.description || mediaItem?.description || "",
        settings: post?.settings || {},
      });
      const itemsWithPos = mediaItems
        .map((item, idx) => ({
          ...item,
          position: item.position ?? idx,
        }))
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      setLocalMediaItems(itemsWithPos);
    }
    setIsEditMode((e) => !e);
  }, [isEditMode, post, mediaItem, mediaItems]);

  const handleSaveChanges = useCallback(async () => {
    if (!localPost || !post) return;
    toast.promise(
      async () => {
        if (!post.isPseudo) {
          await updatePostDetails(post.id, {
            title: localPost.title,
            description: localPost.description,
            settings: localPost.settings,
          });
        }
        if (removedItemIds.size > 0) {
          await unlinkPictures(Array.from(removedItemIds));
        }
        if (post.isPseudo && localMediaItems.length > 0) {
          const item = localMediaItems[0];
          await updatePicture(item.id, {
            title: localPost.title || item.title,
            description: localPost.description || item.description,
            updated_at: new Date().toISOString(),
          });
        } else {
          const updates = localMediaItems.map((item, index) => ({
            id: item.id,
            title: item.title,
            description: item.description,
            position: index,
            updated_at: new Date().toISOString(),
            user_id: user?.id || item.user_id,
            post_id: post.id,
            image_url: item.image_url,
            type: item.type || "image",
            thumbnail_url: item.thumbnail_url,
          }));
          await upsertPictures(updates);
        }
        setRemovedItemIds(new Set());
        setTimeout(() => window.location.reload(), 500);
      },
      {
        loading: "Saving changes...",
        success: "Changes saved successfully!",
        error: "Failed to save changes",
      }
    );
  }, [localPost, post, removedItemIds, localMediaItems, user?.id]);

  const moveItem = useCallback(
    (index: number, direction: "up" | "down") => {
      const newItems = [...localMediaItems];
      if (direction === "up" && index > 0) {
        [newItems[index], newItems[index - 1]] = [newItems[index - 1], newItems[index]];
      } else if (direction === "down" && index < newItems.length - 1) {
        [newItems[index], newItems[index + 1]] = [newItems[index + 1], newItems[index]];
      }
      const reordered = newItems.map((item, idx) => ({ ...item, position: idx }));
      setLocalMediaItems(reordered);
    },
    [localMediaItems]
  );

  const handleYouTubeAdd = useCallback(async () => {
    const videoId = getYouTubeId(youTubeUrl);
    if (!videoId) {
      toast.error(translate("Invalid YouTube URL"));
      return;
    }
    const embedUrl = `https://www.youtube.com/embed/${videoId}`;
    const thumbnailUrl = `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`;
    const newVideoItem: any = {
      id: crypto.randomUUID(),
      type: "youtube",
      image_url: embedUrl,
      thumbnail_url: thumbnailUrl,
      title: "YouTube Video",
      description: "",
      user_id: user?.id || "",
      created_at: new Date().toISOString(),
      likes_count: 0,
    };
    if (insertIndexRef.current !== -1) {
      const newItems = [...localMediaItems];
      newItems.splice(insertIndexRef.current, 0, newVideoItem);
      updateMediaPositions(newItems, setLocalMediaItems, setMediaItems);
    } else {
      updateMediaPositions([...localMediaItems, newVideoItem], setLocalMediaItems, setMediaItems);
    }
    setYouTubeUrl("");
    actions.setShowYouTubeDialog(false);
    toast.success(translate("YouTube video added"));
  }, [youTubeUrl, user?.id, localMediaItems, setMediaItems, actions]);

  const handleTikTokAdd = useCallback(async () => {
    const videoId = getTikTokId(tikTokUrl);
    if (!videoId) {
      toast.error(translate("Invalid TikTok URL"));
      return;
    }
    const embedUrl = `https://www.tiktok.com/embed/v2/${videoId}`;
    const thumbnailUrl = `https://sf16-scmcdn-sg.ibytedtos.com/goofy/tiktok/web/node/_next/static/images/logo-dark-e95da587b6efa1520dcd11f4b45c0cf6.svg`;
    const newVideoItem: any = {
      id: crypto.randomUUID(),
      type: "tiktok",
      image_url: embedUrl,
      thumbnail_url: thumbnailUrl,
      title: "TikTok Video",
      description: "",
      user_id: user?.id || "",
      created_at: new Date().toISOString(),
      likes_count: 0,
    };
    if (insertIndexRef.current !== -1) {
      const newItems = [...localMediaItems];
      newItems.splice(insertIndexRef.current, 0, newVideoItem);
      updateMediaPositions(newItems, setLocalMediaItems, setMediaItems);
    } else {
      updateMediaPositions([...localMediaItems, newVideoItem], setLocalMediaItems, setMediaItems);
    }
    setTikTokUrl("");
    actions.setShowTikTokDialog(false);
    toast.success(translate("TikTok video added"));
  }, [tikTokUrl, user?.id, localMediaItems, setMediaItems, actions]);

  return {
    isEditMode,
    localPost,
    setLocalPost,
    localMediaItems,
    setLocalMediaItems,
    youTubeUrl,
    setYouTubeUrl,
    tikTokUrl,
    setTikTokUrl,
    showGalleryPicker,
    setShowGalleryPicker,
    showAIWizard,
    setShowAIWizard,
    handleRemoveFromPost,
    handleInlineUpload,
    openGalleryPicker,
    openAIWizard,
    handleAIWizardPublish,
    handleGallerySelect,
    toggleEditMode,
    handleSaveChanges,
    moveItem,
    handleYouTubeAdd,
    handleTikTokAdd,
  };
}

/** Shown in PostRendererProps when isEditMode is false — these UI paths are disabled in view. */
export const postPageViewEditActionStubs: Pick<
  import("@/modules/posts/views/types").PostRendererProps,
  | "onRemoveFromPost"
  | "onGalleryPickerOpen"
  | "onYouTubeAdd"
  | "onTikTokAdd"
  | "onAIWizardOpen"
  | "onInlineUpload"
  | "onMoveItem"
  | "onSaveChanges"
> = {
  onRemoveFromPost: (_index: number) => {},
  onGalleryPickerOpen: (_index: number) => {},
  onYouTubeAdd: () => {},
  onTikTokAdd: () => {},
  onAIWizardOpen: (_index: number) => {},
  onInlineUpload: async (_files: File[], _insertIndex: number) => {},
  onMoveItem: (_index: number, _direction: "up" | "down") => {},
  onSaveChanges: () => {},
};
