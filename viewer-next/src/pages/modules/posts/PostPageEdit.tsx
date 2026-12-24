import React, { Suspense, lazy } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ImageFile } from "@/types";
import { YouTubeDialog } from "./views/components/YouTubeDialog";
import { TikTokDialog } from "./views/components/TikTokDialog";
import PostPageShell from "./PostPageShell";
import PostPageSharedOverlays from "./PostPageSharedOverlays";
import type { PostPageViewProps } from "./PostPageView";

const ImagePickerDialog = lazy(() =>
  import("@/components/widgets/ImagePickerDialog").then((module) => ({ default: module.ImagePickerDialog }))
);
const ImageWizard = lazy(() => import("@/components/ImageWizard"));

export interface PostPageEditProps extends PostPageViewProps {
  youTubeUrl: string;
  setYouTubeUrl: (v: string) => void;
  tikTokUrl: string;
  setTikTokUrl: (v: string) => void;
  onYouTubeConfirm: () => void;
  onTikTokConfirm: () => void;
  showGalleryPicker: boolean;
  setShowGalleryPicker: (v: boolean) => void;
  onGallerySelect: (pictureId: string) => Promise<void>;
  showAIWizard: boolean;
  setShowAIWizard: (v: boolean) => void;
  onAIWizardPublish: (newImages: ImageFile[]) => void | Promise<void>;
  /** Optional title for Key on wizard */
  wizardPostTitle: string;
  wizardPostDescription: string;
}

const PostPageEdit: React.FC<PostPageEditProps> = ({
  embedded,
  className,
  post,
  mediaItem,
  isVideo,
  viewMode,
  rendererProps,
  showEditModal,
  setShowEditModal,
  showLightbox,
  setShowLightbox,
  user,
  onPublish,
  handleNextImage,
  handlePrevImage,
  onOpenInWizard,
  currentImageIndex,
  mediaItems,
  actions,
  fetchMedia,
  youTubeUrl,
  setYouTubeUrl,
  tikTokUrl,
  setTikTokUrl,
  onYouTubeConfirm,
  onTikTokConfirm,
  showGalleryPicker,
  setShowGalleryPicker,
  onGallerySelect,
  showAIWizard,
  setShowAIWizard,
  onAIWizardPublish,
  wizardPostTitle,
  wizardPostDescription,
}) => {
  return (
    <div className={embedded ? `bg-background ${className} min-h-0` : `bg-background ${className}`}>
      <PostPageShell
        embedded={embedded}
        post={post}
        mediaItem={mediaItem}
        isVideo={isVideo}
        viewMode={viewMode}
        rendererProps={rendererProps}
      />
      <PostPageSharedOverlays
        showEditModal={showEditModal}
        setShowEditModal={setShowEditModal}
        isVideo={isVideo}
        mediaItem={mediaItem}
        showLightbox={showLightbox}
        setShowLightbox={setShowLightbox}
        user={user}
        onPublish={onPublish}
        onNavigate={(direction) => {
          if (direction === "next") handleNextImage();
          else handlePrevImage();
        }}
        onOpenInWizard={onOpenInWizard}
        currentImageIndex={currentImageIndex}
        mediaItemsLength={mediaItems.length}
        actions={actions}
        post={post}
        onFetchMedia={fetchMedia}
      />

      <YouTubeDialog
        open={actions.showYouTubeDialog}
        onOpenChange={actions.setShowYouTubeDialog}
        url={youTubeUrl}
        onUrlChange={setYouTubeUrl}
        onConfirm={onYouTubeConfirm}
      />

      <TikTokDialog
        open={actions.showTikTokDialog}
        onOpenChange={actions.setShowTikTokDialog}
        url={tikTokUrl}
        onUrlChange={setTikTokUrl}
        onConfirm={onTikTokConfirm}
      />

      <Suspense fallback={null}>
        <ImagePickerDialog
          isOpen={showGalleryPicker}
          onClose={() => setShowGalleryPicker(false)}
          onSelect={onGallerySelect}
        />

        {showAIWizard && (
          <div className="fixed inset-0 z-[9999] bg-background/95 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full h-full max-w-[1600px] bg-background border rounded-xl overflow-hidden shadow-2xl relative">
              <Button variant="ghost" size="icon" className="absolute top-4 right-4 z-50" onClick={() => setShowAIWizard(false)}>
                <X className="h-6 w-6" />
              </Button>
              <ImageWizard
                key="inline-wizard"
                isOpen={true}
                onClose={() => setShowAIWizard(false)}
                mode="default"
                initialPostTitle={wizardPostTitle}
                initialPostDescription={wizardPostDescription}
                onPublish={onAIWizardPublish as any}
              />
            </div>
          </div>
        )}
      </Suspense>
    </div>
  );
};

export default PostPageEdit;
