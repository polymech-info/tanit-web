import React, { useMemo } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CompactMediaDetailsBody } from "./CompactMediaDetailsBody";
import type { CompactMediaDetailsProps } from "./CompactMediaDetailsTypes";

const CompactMediaDetailsEdit: React.FC<CompactMediaDetailsProps> = ({
    localMediaItems,
    setLocalMediaItems,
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
    const row = useMemo(
        () => localMediaItems?.find((i) => i.id === mediaItem.id),
        [localMediaItems, mediaItem.id]
    );

    return (
        <>
            <div className="space-y-2 px-3 pb-2">
                <Input
                    value={row?.title || ""}
                    onChange={(e) => {
                        if (!setLocalMediaItems || !localMediaItems) return;
                        const newItems = localMediaItems.map((item) =>
                            item.id === mediaItem.id
                                ? { ...item, title: e.target.value }
                                : item
                        );
                        setLocalMediaItems(newItems);
                    }}
                    className="font-semibold"
                    placeholder="Image Title"
                />
                <Textarea
                    value={row?.description || ""}
                    onChange={(e) => {
                        if (!setLocalMediaItems || !localMediaItems) return;
                        const newItems = localMediaItems.map((item) =>
                            item.id === mediaItem.id
                                ? { ...item, description: e.target.value }
                                : item
                        );
                        setLocalMediaItems(newItems);
                    }}
                    className="text-sm"
                    placeholder="Image Description"
                />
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

export default CompactMediaDetailsEdit;
