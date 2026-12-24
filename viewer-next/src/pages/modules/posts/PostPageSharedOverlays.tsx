import React, { Suspense, lazy } from "react";
import { User } from "@polymech/shared";
import { CategoryManager } from "@/components/widgets/CategoryManager";
import { DeleteDialog } from "./views/components/DeleteDialogs";
import { PostItem, PostMediaItem } from "./views/types";
import { usePostActions } from "./views/usePostActions";

const EditImageModal = lazy(() => import("@/components/EditImageModal"));
const EditVideoModal = lazy(() => import("@/components/EditVideoModal"));
const SmartLightbox = lazy(() => import("./views/components/SmartLightbox"));

export interface PostPageSharedOverlaysProps {
  showEditModal: boolean;
  setShowEditModal: (v: boolean) => void;
  isVideo: boolean;
  mediaItem: PostMediaItem;
  showLightbox: boolean;
  setShowLightbox: (v: boolean) => void;
  user: User | null;
  onPublish: (
    option: "overwrite" | "new" | "version",
    imageUrl: string,
    newTitle: string,
    description?: string,
    parentId?: string,
    collectionIds?: string[]
  ) => Promise<void>;
  onNavigate: (direction: "prev" | "next") => void;
  onOpenInWizard: (imageUrl?: string) => void;
  currentImageIndex: number;
  mediaItemsLength: number;
  actions: ReturnType<typeof usePostActions>;
  post: PostItem | null;
  onFetchMedia: () => void | Promise<void>;
}

const PostPageSharedOverlays: React.FC<PostPageSharedOverlaysProps> = ({
  showEditModal,
  setShowEditModal,
  isVideo,
  mediaItem,
  showLightbox,
  setShowLightbox,
  user,
  onPublish,
  onNavigate,
  onOpenInWizard,
  currentImageIndex,
  mediaItemsLength,
  actions,
  post,
  onFetchMedia,
}) => {
  return (
    <>
      <Suspense fallback={<div className="hidden">Loading editor...</div>}>
        {showEditModal && !isVideo && (
          <EditImageModal
            open={showEditModal}
            onOpenChange={setShowEditModal}
            pictureId={mediaItem.id}
            currentTitle={mediaItem.title}
            currentDescription={mediaItem.description}
            currentVisible={(mediaItem as any).visible ?? true}
            imageUrl={mediaItem.image_url}
            onUpdateSuccess={() => {
              setShowEditModal(false);
              void onFetchMedia();
            }}
          />
        )}

        {showEditModal && isVideo && (
          <EditVideoModal
            open={showEditModal}
            onOpenChange={setShowEditModal}
            videoId={mediaItem.id}
            currentTitle={mediaItem.title}
            currentDescription={mediaItem.description}
            currentVisible={(mediaItem as any).visible ?? true}
            onUpdateSuccess={() => {
              setShowEditModal(false);
              void onFetchMedia();
            }}
          />
        )}
      </Suspense>

      {!isVideo && showLightbox && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-[100] bg-background/50 backdrop-blur-sm flex items-center justify-center">Loading Lightbox...</div>
          }
        >
          <SmartLightbox
            isOpen={showLightbox}
            onClose={() => {
              setShowLightbox(false);
            }}
            mediaItem={mediaItem}
            user={user}
            isVideo={false}
            onPublish={onPublish}
            onNavigate={onNavigate}
            onOpenInWizard={() => onOpenInWizard()}
            currentIndex={currentImageIndex}
            totalCount={mediaItemsLength}
          />
        </Suspense>
      )}

      <DeleteDialog
        open={actions.showDeletePostDialog}
        onOpenChange={actions.setShowDeletePostDialog}
        onConfirm={actions.handleDeletePost}
        title="Delete Post"
        description="Are you sure you want to delete this post? This action cannot be undone."
      />

      <DeleteDialog
        open={actions.showDeletePictureDialog}
        onOpenChange={actions.setShowDeletePictureDialog}
        onConfirm={actions.handleDeletePicture}
        title="Delete Picture"
        description="Are you sure you want to delete this picture? This action cannot be undone."
      />

      <Suspense fallback={null}>
        <CategoryManager
          isOpen={actions.showCategoryManager}
          onClose={() => actions.setShowCategoryManager(false)}
          currentPageId={post?.id}
          currentPageMeta={post?.meta}
          onPageMetaUpdate={actions.handleMetaUpdate}
          filterByType="pages"
          defaultMetaType="pages"
        />
      </Suspense>
    </>
  );
};

export default PostPageSharedOverlays;
