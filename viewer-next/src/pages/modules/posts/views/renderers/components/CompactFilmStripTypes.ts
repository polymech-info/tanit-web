import { PostMediaItem } from "../../types";

export interface CompactFilmStripProps {
    mediaItems: PostMediaItem[];
    localMediaItems?: PostMediaItem[];
    setLocalMediaItems?: (items: PostMediaItem[]) => void;
    isEditMode: boolean;
    mediaItem: PostMediaItem; // Current selected item
    onMediaSelect: (item: PostMediaItem) => void;
    isOwner: boolean;
    onDeletePicture: () => void;
    onGalleryPickerOpen: (index: number) => void;
    onEditPicture?: (item: PostMediaItem) => void;
    cacheBustKeys: Record<string, number>;
    thumbnailLayout?: 'strip' | 'grid';
    orientation?: 'horizontal' | 'vertical'; // New prop
    className?: string;
}
