import { useState, useEffect, useRef, Suspense, lazy } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

import { useWizardContext } from "@/hooks/useWizardContext";
import { T, translate } from "@/i18n";
import { isVideoType } from "@/lib/mediaRegistry";

import { getVideoUrlWithResolution } from "./views/utils";
import { usePostPageInlineEdit, postPageViewEditActionStubs } from "@/modules/posts/hooks/usePostPageInlineEdit";

import UserPage from "@/modules/pages/UserPage";
import { usePostActions } from "./views/usePostActions";
import { exportMarkdown, downloadMediaItem } from "./views/PostActions";
import PostPageView from "./PostPageView";

import '@vidstack/react/player/styles/default/theme.css';
import '@vidstack/react/player/styles/default/layouts/video.css';

// New Modules
import type { User } from "@polymech/shared";
import { PostMediaItem as MediaItem, PostItem, UserProfile } from "./views/types";

import { ImageFile, MediaType } from "@/types";
import { fetchPageById } from "@/modules/pages/client-pages";

import { addCollectionPictures, createPicture, fetchPictureById, fetchVersions, toggleLike, updateStorageFile, uploadFileToStorage } from "@/modules/posts/client-pictures";
import { fetchPostById } from "@/modules/posts/client-posts";

const PostPageEdit = lazy(() => import("./PostPageEdit"));

interface PostProps {
  postId?: string;
  embedded?: boolean;
  className?: string;
}

const Post = ({ postId: propPostId, embedded = false, className }: PostProps) => {
  const { id: paramId } = useParams<{ id: string }>();
  const id = propPostId || paramId;
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const { user } = useAuth();

  const { setWizardImage } = useWizardContext();

  // ... state ...
  const [post, setPost] = useState<PostItem | null>(null);
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const [mediaItem, setMediaItem] = useState<MediaItem | null>(null); // Current displaying item

  // ... other state ...
  const [isLiked, setIsLiked] = useState(false);
  const [likesCount, setLikesCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showEditModal, setShowEditModal] = useState(false);
  const [lastTap, setLastTap] = useState(0);
  const [showLightbox, setShowLightbox] = useState(false);
  const preLightboxFocusRef = useRef<HTMLElement | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [versionImages, setVersionImages] = useState<ImageFile[]>([]);
  // Don't calculate currentImageIndex here yet, wait for render or use memo
  const [authorProfile, setAuthorProfile] = useState<UserProfile | null>(null);

  // NOTE: llm hook removed from here, now inside SmartLightbox

  const isVideo = isVideoType(mediaItem?.type as MediaType);

  // Initialize viewMode from URL parameter
  const [viewMode, setViewMode] = useState<'compact' | 'thumbs'>(() => {
    const viewParam = searchParams.get('view');
    if (viewParam === 'compact' || viewParam === 'thumbs') {
      return viewParam;
    }
    return 'compact';
  });



  // Render Page Content if it's an internal page


  // Calculate index safely
  const currentImageIndex = mediaItems.findIndex(item => item.id === mediaItem?.id);

  // Unified URL sync: write `view`, `pic`, and `fullscreen` params atomically (standalone only)
  const isInitialMount = useRef(true);
  useEffect(() => {
    if (embedded) return;
    // Skip the very first render to avoid overwriting URL before data loads
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }

    const newParams = new URLSearchParams(searchParams);
    newParams.set('view', viewMode);

    if (mediaItem?.id) {
      newParams.set('pic', mediaItem.id);
    } else {
      newParams.delete('pic');
    }

    if (showLightbox) {
      newParams.set('fullscreen', '1');
    } else {
      newParams.delete('fullscreen');
    }

    // Only update if something actually changed
    const currentView = searchParams.get('view');
    const currentPic = searchParams.get('pic');
    const currentFs = searchParams.get('fullscreen');
    const targetFs = showLightbox ? '1' : null;
    if (currentView !== viewMode || currentPic !== (mediaItem?.id || null) || currentFs !== targetFs) {
      setSearchParams(newParams, { replace: true });
    }
  }, [viewMode, mediaItem?.id, showLightbox, embedded]);

  // Sync URL → state (only for external URL changes, e.g. browser back/forward)
  useEffect(() => {
    const viewParam = searchParams.get('view');
    if (viewParam === 'compact' || viewParam === 'thumbs') {
      setViewMode(viewParam as any);
    }

    // Restore pic selection from URL if items are loaded
    const picParam = searchParams.get('pic');
    if (picParam && mediaItems.length > 0) {
      const targetItem = mediaItems.find(item => item.id === picParam);
      if (targetItem && targetItem.id !== mediaItem?.id) {
        setMediaItem(targetItem);
        setLikesCount(targetItem.likes_count || 0);
      }
    }

    // Restore fullscreen/lightbox state
    const fsParam = searchParams.get('fullscreen');
    setShowLightbox(fsParam === '1');
  }, [searchParams]);

  const isOwner = user?.id === mediaItem?.user_id;

  const videoPosterUrl = (isVideo && mediaItem?.thumbnail_url)
    ? (mediaItem.image_url.includes('/api/videos/')
      ? mediaItem.thumbnail_url
      : `${mediaItem.thumbnail_url}?width=1280&height=720&fit_mode=preserve&time=0`)
    : undefined;

  const videoPlaybackUrl = (isVideo && mediaItem?.image_url) ? getVideoUrlWithResolution(mediaItem.image_url) : undefined;

  useEffect(() => {
    const savedMode = localStorage.getItem('postViewMode');
    if (savedMode === 'compact' || savedMode === 'thumbs') {
      setViewMode(savedMode as any);
    } else if (post?.settings?.display && (post.settings.display === 'compact' || post.settings.display === 'thumbs')) {
      setViewMode(post.settings.display);
    }
  }, [post]);

  const handleViewMode = (mode: 'compact' | 'thumbs') => {
    setViewMode(mode);
    // LocalStorage backup removed to favor URL matching
    // localStorage.setItem('postViewMode', mode); 
  };

  const handlePrevImage = () => {
    if (currentImageIndex > 0) {
      const newIndex = currentImageIndex - 1;
      setMediaItem(mediaItems[newIndex]);
      setLikesCount(mediaItems[newIndex].likes_count || 0);
    }
  };

  const handleNextImage = () => {
    if (currentImageIndex < mediaItems.length - 1) {
      const newIndex = currentImageIndex + 1;
      setMediaItem(mediaItems[newIndex]);
      setLikesCount(mediaItems[newIndex].likes_count || 0);
    }
  };



  const loadVersions = async () => {
    if (!mediaItem || isVideo) return;
    try {
      const allImages = await fetchVersions(mediaItem, user?.id) as any[];
      const parentImage = allImages.find(img => !img.parent_id) || mediaItem;
      const imageFiles: ImageFile[] = allImages.map(img => ({
        path: img.id,
        src: img.image_url,
        selected: img.id === mediaItem.id,
        isGenerated: !!img.parent_id,
        title: img.title || parentImage.title,
        description: img.description || parentImage.description
      }));
      setVersionImages(imageFiles);
    } catch (error) {
      console.error('Error loading versions:', error);
    }
  };


  useEffect(() => {
    if (id) {
      fetchMedia();
    }
  }, [id, user?.id]);

  useEffect(() => {
    if (mediaItem) {
      // loadVersions(); // Deprecated: Versions handled by server aggregation
      // fetchAuthorProfile(); // Deprecated: Author returned in post details
      // checkIfLiked(mediaItem.id); // Deprecated: is_liked returned in post details

      // We still update local like state when mediaItem changes
      if (mediaItem.is_liked !== undefined) {
        setIsLiked(mediaItem.is_liked || false);
      }
      if (mediaItem.likes_count !== undefined) {
        setLikesCount(mediaItem.likes_count);
      }
    }
  }, [mediaItem]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      const activeElement = document.activeElement;
      const isInputFocused = activeElement && (
        activeElement.tagName === 'INPUT' ||
        activeElement.tagName === 'TEXTAREA' ||
        activeElement.getAttribute('contenteditable') === 'true' ||
        activeElement.getAttribute('role') === 'textbox'
      );
      if (isInputFocused) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (currentImageIndex > 0) handlePrevImage();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (currentImageIndex < mediaItems.length - 1) handleNextImage();
      } else if ((e.key === ' ' || e.key === 'Enter') && !showLightbox) {
        e.preventDefault();
        preLightboxFocusRef.current = document.activeElement as HTMLElement;
        setShowLightbox(true);
      }
    };
    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [showLightbox, currentImageIndex, mediaItems]);


  const fetchMedia = async () => {
    // Versions and likes are resolved server-side now

    try {
      const postData = await fetchPostById(id!);
      if (postData) {
        let items = (postData.pictures as any[]).map((p: any) => ({
          ...p,
          type: p.type as MediaType,
          renderKey: p.id
        })).sort((a, b) => (a.position || 0) - (b.position || 0));

        items = items.filter((item: any) => item.visible );
        items.sort((a: any, b: any) => (a.position || 0) - (b.position || 0));
        // Server now returns full version set and like status
        // items already contains all versions and is_liked from fetchPostById API response

        setPost({ ...postData, pictures: items });
        if (items.length === 0 && (postData.settings as any)?.link) {
          // Create virtual picture for Link Post
          const settings = (postData.settings as any);
          items.push({
            id: postData.id,
            title: postData.title,
            description: postData.description,
            image_url: settings.image_url || `https://picsum.photos/seed/800/600`, // Fallback
            thumbnail_url: settings.thumbnail_url || null,
            user_id: postData.user_id,
            type: 'page-external',
            created_at: postData.created_at,
            position: 0,
            renderKey: postData.id,
            meta: { url: settings.link },
            likes_count: 0, // Could fetch real likes on post container if supported
            visible: true
          });
        }

        if (items.length > 0) {
          setMediaItems(items);
          // Restore selection from URL ?pic= param, then prefer is_selected, fallback to first
          const picParam = searchParams.get('pic');
          const urlItem = picParam ? items.find((i: any) => i.id === picParam) : null;
          const selectedItems = items.filter((i: any) => i.is_selected);
          const initialItem = urlItem || selectedItems[0] || items[0];
          setMediaItem(initialItem);
          setLikesCount(initialItem.likes_count || 0);
        } else {
          toast.error('This post has no media');
        }
        return;
      }

      const pictureData = await fetchPictureById(id!);
      if (pictureData) {
        if (pictureData.post_id) {
          const fullPostData = await fetchPostById(pictureData.post_id);
          if (fullPostData) {
            let items = (fullPostData.pictures as any[]).map((p: any) => ({
              ...p,
              type: p.type as MediaType,
              renderKey: p.id
            })).sort((a, b) => (a.position || 0) - (b.position || 0));

            // Versions resolved server-side; fallback path might miss them if not updated to use API
            // items = await resolveVersions(items); 
            //items = items.filter((item: any) => item.visible || user?.id === item.user_id);
            items = items.filter((item: any) => item.visible );
            // Re-sort after filtering to ensure position order
            items.sort((a: any, b: any) => (a.position || 0) - (b.position || 0));

            setPost({ ...fullPostData, settings: fullPostData.settings as any, pictures: items });
            
            setMediaItems(items);

            // Check if requested ID is in the resolved list
            const initialIndex = items.findIndex((p: any) => p.id === id);

            if (initialIndex >= 0) {
              setMediaItem(items[initialIndex]);
              setLikesCount(items[initialIndex].likes_count || 0);
            } else {
              // Requested ID might have been swapped out. 
              // Try to find if it was part of a family that is now represented by a selected version
              const rootId = pictureData.parent_id || pictureData.id;
              const swappedIndex = items.findIndex((p: any) => (p.parent_id || p.id) === rootId);

              if (swappedIndex >= 0) {
                setMediaItem(items[swappedIndex]);
                setLikesCount(items[swappedIndex].likes_count || 0);
              } else {
                const fallbackSelected = items.filter((i: any) => i.is_selected);
                const fallbackItem = fallbackSelected[0] || items[0];
                setMediaItem(fallbackItem);
                setLikesCount(fallbackItem.likes_count || 0);
              }
            }
          }
          return;
        }

        const pseudoPost: PostItem = {
          id: pictureData.post_id || pictureData.id,
          title: pictureData.title || 'Untitled',
          description: pictureData.description,
          user_id: pictureData.user_id,
          created_at: pictureData.created_at,
          updated_at: pictureData.created_at,
          pictures: [{ ...pictureData, type: pictureData.type as MediaType, mediaType: pictureData.type }],
          isPseudo: true
        };
        setPost(pseudoPost);
        setMediaItems(pseudoPost.pictures!);
        setMediaItem(pseudoPost.pictures![0]);
        setLikesCount(pictureData.likes_count || 0);
        return;
      }

      // 3. Try fetching as a Page (for page-intern items)
      try {
        const pageData = await fetchPageById(id!);
        if (pageData) {
          const pseudoPost: PostItem = {
            id: pageData.id,
            title: pageData.title,
            description: null,
            user_id: pageData.owner,
            created_at: pageData.created_at,
            updated_at: pageData.created_at,
            pictures: [],
            isPseudo: true,
            type: 'page-intern',
            meta: { slug: pageData.slug }
          };
          setPost(pseudoPost);
          setLoading(false);
          return;
        }
      } catch (e) {
        console.error("Error fetching page:", e);
      }

      toast.error(translate('Content not found'));
      // navigate('/');
    } catch (error) {
      console.error('Error fetching content:', error);
      toast.error(translate('Failed to load content'));
      // navigate('/');
    } finally {
      setLoading(false);
    }
  };

  const actions = usePostActions({
    post,
    mediaItems,
    setMediaItems,
    mediaItem,
    user: user as unknown as User | null,
    fetchMedia
  });

  const {
    isEditMode,
    toggleEditMode,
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
    handleYouTubeAdd,
    handleTikTokAdd,
    openGalleryPicker,
    openAIWizard,
    handleInlineUpload,
    handleRemoveFromPost,
    handleAIWizardPublish,
    handleGallerySelect,
    moveItem,
    handleSaveChanges,
  } = usePostPageInlineEdit(post, mediaItems, setMediaItems, mediaItem, user, setWizardImage, actions);

  const handleLike = async () => {
    if (!user || !mediaItem) {
      toast.error(translate('Please sign in to like this'));
      return;
    }
    try {
      const isNowLiked = await toggleLike(user.id, mediaItem.id, isLiked);
      setIsLiked(isNowLiked);
      setLikesCount(prev => isNowLiked ? prev + 1 : prev - 1);

      setMediaItems(prevItems => prevItems.map(item => {
        if (item.id === mediaItem.id) {
          return {
            ...item,
            is_liked: isNowLiked,
            likes_count: (item.likes_count || 0) + (isNowLiked ? 1 : -1)
          };
        }
        return item;
      }));
    } catch (error) {
      console.error('Error toggling like:', error);
      toast.error(translate('Failed to update like'));
    }
  };

  const handleDownload = async () => {
    await downloadMediaItem(mediaItem, isVideo);
  };

  const handlePublish = async (option: 'overwrite' | 'new' | 'version', imageUrl: string, newTitle: string, description?: string, parentId?: string, collectionIds?: string[]) => {
    if (!mediaItem || isVideo || !user) {
      toast.error(translate('Please sign in to publish images'));
      return;
    }
    setIsPublishing(true);
    try {
      const response = await fetch(imageUrl);
      const blob = await response.blob();

      if (option === 'overwrite') {
        const currentImageUrl = mediaItem.image_url;
        if (currentImageUrl.includes('supabase.co/storage/')) {
          const urlParts = currentImageUrl.split('/');
          const fileName = urlParts[urlParts.length - 1];
          const bucketPath = `${mediaItem.user_id}/${fileName}`;
          await updateStorageFile(bucketPath, blob);
          toast.success(translate('Image updated successfully!'));
          fetchMedia();
        } else {
          toast.error(translate('Cannot overwrite this image'));
          return;
        }
      } else if (option === 'version') {
        const publicUrl = await uploadFileToStorage(user.id, blob, `${user.id}/${Date.now()}-version.png`);
        const pictureData = await createPicture({
          title: newTitle?.trim() || null,
          description: description || `Generated from: ${mediaItem.title}`,
          image_url: publicUrl,
          user_id: user.id,
          parent_id: parentId || mediaItem.id,
          is_selected: false,
          visible: false
        });
        if (collectionIds && collectionIds.length > 0 && pictureData) {
          await addCollectionPictures(
            collectionIds.map((collectionId) => ({
              collection_id: collectionId,
              picture_id: (pictureData as { id: string }).id,
            }))
          );
        }
        toast.success(translate('Version saved successfully!'));
        loadVersions();
      } else {
        const publicUrl = await uploadFileToStorage(user.id, blob, `${user.id}/${Date.now()}-generated.png`);
        const pictureData = await createPicture({
          title: newTitle?.trim() || null,
          description: description || `Generated from: ${mediaItem.title}`,
          image_url: publicUrl,
          user_id: user.id
        });
        if (collectionIds && collectionIds.length > 0 && pictureData) {
          await addCollectionPictures(
            collectionIds.map((collectionId) => ({
              collection_id: collectionId,
              picture_id: (pictureData as { id: string }).id,
            }))
          );
        }
        toast.success(translate('Image published to gallery!'));
      }
      setShowLightbox(false);
      // llm state cleared by component

    } catch (error) {
      console.error('Error publishing image:', error);
      toast.error(translate('Failed to publish image'));
    } finally {
      setIsPublishing(false);
    }
  };

  const handleOpenInWizard = (imageUrl?: string) => {
    if (!mediaItem || isVideo) return;
    const imageToEdit = imageUrl || mediaItem.image_url;
    const imageData = {
      id: mediaItem.id,
      src: imageToEdit,
      title: mediaItem.title,
      realDatabaseId: mediaItem.id,
      selected: true
    };
    setWizardImage(imageData, window.location.pathname);
    setShowLightbox(false);
    navigate('/wizard');
  };

  const handleEditPicture = () => {
    if (!mediaItem) return;
    setShowEditModal(true);
  };

  const handleEditPost = () => {
    if (!post) return;
    navigate(`/post/${post.id}/edit`);
  };

  const postRendererCommon = {
    post,
    authorProfile,
    mediaItems,
    localMediaItems,
    mediaItem: mediaItem!,
    user: user as unknown as User | null,
    isOwner: !!isOwner,
    isLiked,
    likesCount,
    localPost,
    setLocalPost,
    setLocalMediaItems,
    onEditModeToggle: toggleEditMode,
    onEditPost: handleEditPost,
    onViewModeChange: handleViewMode,
    onExportMarkdown: () => exportMarkdown(post, mediaItem!, mediaItems, authorProfile),
    onDeletePost: () => actions.setShowDeletePostDialog(true),
    onDeletePicture: () => actions.setShowDeletePictureDialog(true),
    onLike: handleLike,
    onUnlinkImage: actions.handleUnlinkImage,
    onEditPicture: handleEditPicture,
    onMediaSelect: setMediaItem,
    onExpand: (item: MediaItem) => {
      setMediaItem(item);
      setShowLightbox(true);
    },
    onDownload: handleDownload,
    onCategoryManagerOpen: () => actions.setShowCategoryManager(true),
    currentImageIndex,
    videoPlaybackUrl,
    videoPosterUrl,
    versionImages,
    handlePrevImage,
    handleNavigate: (direction: "prev" | "next") => {
      if (direction === "next") handleNextImage();
      else handlePrevImage();
    },
    embedded,
  };

  const viewRendererProps = {
    ...postRendererCommon,
    ...postPageViewEditActionStubs,
    isEditMode: false,
  };
  const editRendererProps = {
    ...postRendererCommon,
    isEditMode: true,
    onSaveChanges: handleSaveChanges,
    onRemoveFromPost: handleRemoveFromPost,
    onGalleryPickerOpen: openGalleryPicker,
    onYouTubeAdd: () => actions.setShowYouTubeDialog(true),
    onTikTokAdd: () => actions.setShowTikTokDialog(true),
    onAIWizardOpen: openAIWizard,
    onInlineUpload: handleInlineUpload,
    onMoveItem: moveItem,
  };

  // Render Page Content if it's an internal page
  if (post?.type === 'page-intern' && post.meta?.slug) {
    return (
      <UserPage
        userId={post.user_id}
        slug={post.meta.slug}
        embedded
      />
    );
  }

  if (loading) {
    return (
      <div className={embedded ? "flex items-center justify-center p-8" : "min-h-screen bg-background flex items-center justify-center"}>
        <div className="text-muted-foreground"><T>Loading...</T></div>
      </div>
    );
  }

  if (!mediaItem) {
    return (
      <div className={embedded ? "flex items-center justify-center p-8" : "min-h-screen bg-background flex items-center justify-center"}>
        <div className="text-center space-y-4">
          <div className="text-muted-foreground text-lg"><T>Content not found</T></div>
          {!embedded && <Button onClick={() => navigate('/')} variant="outline"><T>Go Home</T></Button>}
        </div>
      </div>
    );
  }

  // Desktop (lg+): fixed height for split gallery/details. Below lg: let content define height so
  // <main> (between nav + global footer) isn't shorter than this box — overflow was painting over the footer.
  const layoutClassName =
    !embedded && !className ? "max-lg:h-auto lg:h-[calc(100vh-4rem)]" : className || "";

  if (isEditMode && isOwner) {
    return (
      <Suspense
        fallback={
          <div
            className={
              embedded
                ? "flex items-center justify-center p-8"
                : "min-h-screen bg-background flex items-center justify-center"
            }
          >
            <div className="text-muted-foreground">
              <T>Loading editor...</T>
            </div>
          </div>
        }
      >
        <PostPageEdit
          embedded={embedded}
          className={layoutClassName}
          post={post}
          mediaItem={mediaItem}
          isVideo={isVideo}
          viewMode={viewMode}
          rendererProps={editRendererProps}
          showEditModal={showEditModal}
          setShowEditModal={setShowEditModal}
          showLightbox={showLightbox}
          setShowLightbox={setShowLightbox}
          user={user as unknown as User | null}
          onPublish={handlePublish}
          handleNextImage={handleNextImage}
          handlePrevImage={handlePrevImage}
          onOpenInWizard={handleOpenInWizard}
          currentImageIndex={currentImageIndex}
          mediaItems={mediaItems}
          actions={actions}
          fetchMedia={fetchMedia}
          youTubeUrl={youTubeUrl}
          setYouTubeUrl={setYouTubeUrl}
          tikTokUrl={tikTokUrl}
          setTikTokUrl={setTikTokUrl}
          onYouTubeConfirm={handleYouTubeAdd}
          onTikTokConfirm={handleTikTokAdd}
          showGalleryPicker={showGalleryPicker}
          setShowGalleryPicker={setShowGalleryPicker}
          onGallerySelect={handleGallerySelect}
          showAIWizard={showAIWizard}
          setShowAIWizard={setShowAIWizard}
          onAIWizardPublish={handleAIWizardPublish}
          wizardPostTitle={post?.title || ""}
          wizardPostDescription={post?.description || ""}
        />
      </Suspense>
    );
  }

  return (
    <PostPageView
      embedded={embedded}
      className={layoutClassName}
      post={post}
      mediaItem={mediaItem}
      isVideo={isVideo}
      viewMode={viewMode}
      rendererProps={viewRendererProps}
      showEditModal={showEditModal}
      setShowEditModal={setShowEditModal}
      showLightbox={showLightbox}
      setShowLightbox={setShowLightbox}
      user={user as unknown as User | null}
      onPublish={handlePublish}
      handleNextImage={handleNextImage}
      handlePrevImage={handlePrevImage}
      onOpenInWizard={handleOpenInWizard}
      currentImageIndex={currentImageIndex}
      mediaItems={mediaItems}
      actions={actions}
      fetchMedia={fetchMedia}
    />
  );
};

export default Post;
