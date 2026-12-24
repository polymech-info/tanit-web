export interface ButtonConfig {
    id: string;
    label: string;
    targetPageId?: string;
    targetPageSlug?: string;
    targetPageOwner?: string;
    href?: string;
}

export interface VideoBannerWidgetProps {
    videoId?: string | null;
    posterImageId?: string | null;
    backgroundImageId?: string | null;
    heading?: string;
    description?: string;
    minHeight?: number;
    overlayOpacity?: 'light' | 'medium' | 'dark';
    objectFit?: 'contain' | 'cover';
    buttons?: ButtonConfig[];
    isEditMode?: boolean;
    onPropsChange?: (props: Record<string, any>) => void;
    [key: string]: any;
}
