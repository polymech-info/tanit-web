import React, { Suspense, lazy } from "react";
import { ExternalLink } from "lucide-react";
import { CompactActionToolbar } from "./CompactActionToolbar";
import type { PostMediaItem } from "../../types";

const Comments = lazy(() => import("@/components/Comments"));

export interface CompactMediaDetailsBodyProps {
    mediaItem: PostMediaItem;
    isLiked: boolean;
    likesCount: number;
    onLike: () => void;
    onExpand: (item: PostMediaItem) => void;
    isOwner: boolean;
    setShowImageEditor: (show: boolean) => void;
    onDeletePicture: () => void;
    onAddAfter: () => void;
    onEditPicture: () => void;
    onDownload: () => void;
    isVideo: boolean;
    post?: any;
    orgSlug?: string;
    embedded?: boolean;
}

export const CompactMediaDetailsBody: React.FC<CompactMediaDetailsBodyProps> = ({
    mediaItem,
    isLiked,
    likesCount,
    onLike,
    onExpand,
    isOwner,
    setShowImageEditor,
    onDeletePicture,
    onAddAfter,
    onEditPicture,
    onDownload,
    isVideo,
    post,
    orgSlug,
    embedded,
}) => {
    return (
        <>
            {(mediaItem.type === "page-external" || (mediaItem.meta as any)?.url) && (
                <div className="px-3 pb-2">
                    <a
                        href={(mediaItem.meta as any)?.url || "#"}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex max-w-full items-center gap-2 rounded-md border border-blue-100 bg-blue-50/50 p-2 text-sm text-blue-500 transition-transform hover:scale-[1.01] active:scale-[0.99] dark:border-blue-800 dark:bg-blue-900/20 dark:text-blue-400"
                        onClick={(e) => e.stopPropagation()}
                        title={(mediaItem.meta as any)?.url}
                    >
                        <ExternalLink className="h-4 w-4 flex-shrink-0" />
                        <span className="truncate hover:underline">{(mediaItem.meta as any)?.url}</span>
                    </a>
                </div>
            )}

            <div className="border-t p-3">
                <CompactActionToolbar
                    item={mediaItem}
                    isLiked={isLiked}
                    onLike={onLike}
                    isCommentsOpen={false}
                    onToggleComments={() => {}}
                    isVideo={isVideo}
                    onExpand={onExpand}
                    isOwner={isOwner}
                    setShowImageEditor={setShowImageEditor}
                    onDeletePicture={onDeletePicture}
                    onAddAfter={onAddAfter}
                    onEditPicture={onEditPicture}
                    onDownload={onDownload}
                    post={post}
                    orgSlug={orgSlug}
                    className="mb-2"
                    embedded={embedded}
                />

                {likesCount > 0 && (
                    <div className="px-2 text-sm font-semibold">{likesCount} likes</div>
                )}
            </div>

            <div className="border-t px-3 pb-3 pt-3">
                <Suspense
                    fallback={
                        <div className="px-1 py-4 text-sm text-muted-foreground">Loading comments…</div>
                    }
                >
                    <Comments pictureId={mediaItem.id} initialComments={mediaItem.comments} />
                </Suspense>
            </div>
        </>
    );
};
