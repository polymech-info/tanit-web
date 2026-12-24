import { PostMediaItem } from "../../types";

export interface CompactMediaDetailsProps {
    isEditMode: boolean;
    localMediaItems?: PostMediaItem[];
    setLocalMediaItems?: (items: PostMediaItem[]) => void;
    mediaItem: PostMediaItem;
    versionImages: any[];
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
