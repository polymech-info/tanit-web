import React from "react";
import MarkdownRenderer from "@/modules/pages/markdown/MarkdownRenderer";
import { CompactMediaDetailsBody } from "./CompactMediaDetailsBody";
import type { CompactMediaDetailsProps } from "./CompactMediaDetailsTypes";

const CompactMediaDetailsView: React.FC<CompactMediaDetailsProps> = ({
    mediaItem,
    versionImages,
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
            {(mediaItem.title || versionImages.find((v) => v.path === mediaItem.id)?.title) && (
                <div className="px-3 pb-2">
                    <h1 className="text-base font-semibold">{mediaItem.title}</h1>
                </div>
            )}
            <div className="p-3">
                {mediaItem.description && (
                    <MarkdownRenderer
                        content={mediaItem.description}
                        className="prose-sm text-sm"
                    />
                )}
            </div>

            <CompactMediaDetailsBody
                mediaItem={mediaItem}
                isLiked={isLiked}
                likesCount={likesCount}
                onLike={onLike}
                onExpand={onExpand}
                isOwner={isOwner}
                setShowImageEditor={setShowImageEditor}
                onDeletePicture={onDeletePicture}
                onAddAfter={onAddAfter}
                onEditPicture={onEditPicture}
                onDownload={onDownload}
                isVideo={isVideo}
                post={post}
                orgSlug={orgSlug}
                embedded={embedded}
            />
        </>
    );
};

export default CompactMediaDetailsView;
