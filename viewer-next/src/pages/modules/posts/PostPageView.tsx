import React from "react";
import { PostItem, PostMediaItem, PostRendererProps } from "./views/types";
import { usePostActions } from "./views/usePostActions";
import { User } from "@polymech/shared";
import PostPageShell from "./PostPageShell";
import PostPageSharedOverlays from "./PostPageSharedOverlays";

export type PostPagePublishHandler = (
  option: "overwrite" | "new" | "version",
  imageUrl: string,
  newTitle: string,
  description?: string,
  parentId?: string,
  collectionIds?: string[]
) => Promise<void>;

export interface PostPageViewProps {
  embedded: boolean;
  className: string;
  post: PostItem | null;
  mediaItem: PostMediaItem;
  isVideo: boolean;
  viewMode: "compact" | "thumbs";
  /** View branch: isEditMode should be false */
  rendererProps: PostRendererProps;
  showEditModal: boolean;
  setShowEditModal: (v: boolean) => void;
  showLightbox: boolean;
  setShowLightbox: (v: boolean) => void;
  user: User | null;
  onPublish: PostPagePublishHandler;
  handleNextImage: () => void;
  handlePrevImage: () => void;
  onOpenInWizard: (imageUrl?: string) => void;
  currentImageIndex: number;
  mediaItems: PostMediaItem[];
  actions: ReturnType<typeof usePostActions>;
  fetchMedia: () => void | Promise<void>;
}

const PostPageView: React.FC<PostPageViewProps> = ({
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
    </div>
  );
};

export default PostPageView;
