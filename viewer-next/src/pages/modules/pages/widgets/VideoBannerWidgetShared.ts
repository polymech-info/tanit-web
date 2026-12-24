import { useState, useEffect, useCallback } from 'react';
import { fetchPictureById } from '@/modules/posts/client-pictures';
import { serverUrl } from '@/lib/db';
import type { ButtonConfig } from './VideoBannerWidgetTypes';

export interface VideoInfo {
    playbackUrl: string;
    posterUrl: string;
    title: string;
    responsive?: any;
}

export interface PosterInfo {
    url: string;
    title: string;
    responsive?: any;
}

export interface BackgroundImageInfo {
    url: string;
    title: string;
    responsive?: any;
}

/** Records written during local dev may contain localhost — replace path with configured base. */
export function rewriteUrl(url: string): string {
    if (!url) return url;
    const serverBase = serverUrl;
    if (!serverBase) return url;
    const apiIdx = url.indexOf('/api/');
    if (apiIdx !== -1) return `${serverBase}${url.slice(apiIdx)}`;
    if (url.includes('supabase.co/storage/')) {
        return `${serverBase}/api/images/render?url=${encodeURIComponent(url)}`;
    }
    return url;
}

export function ensureButtons(buttons: ButtonConfig[] | any): ButtonConfig[] {
    if (Array.isArray(buttons)) return buttons;
    try {
        return JSON.parse(buttons as any) || [];
    } catch {
        return [];
    }
}

export function useEnsureButtons(buttons: ButtonConfig[] | any) {
    return useCallback((): ButtonConfig[] => ensureButtons(buttons), [buttons]);
}

export function useVideoBannerFetches(
    videoId: string | null | undefined,
    posterImageId: string | null | undefined,
    backgroundImageId: string | null | undefined,
) {
    const [videoInfo, setVideoInfo] = useState<VideoInfo | null>(null);
    const [posterInfo, setPosterInfo] = useState<PosterInfo | null>(null);
    const [bgImageInfo, setBgImageInfo] = useState<BackgroundImageInfo | null>(null);

    useEffect(() => {
        if (!videoId) {
            setVideoInfo(null);
            return;
        }
        let cancelled = false;
        const fetchVideo = async () => {
            try {
                const data = await fetchPictureById(videoId);
                if (cancelled || !data) return;
                setVideoInfo({
                    playbackUrl: data.image_url,
                    posterUrl: data.thumbnail_url || '',
                    title: data.title,
                    responsive: data.responsive,
                });
            } catch (e) {
                console.error('Failed to fetch video:', e);
            }
        };
        fetchVideo();
        return () => {
            cancelled = true;
        };
    }, [videoId]);

    useEffect(() => {
        if (!posterImageId) {
            setPosterInfo(null);
            return;
        }
        let cancelled = false;
        const fetchPoster = async () => {
            try {
                const data = await fetchPictureById(posterImageId);
                if (cancelled || !data) return;
                setPosterInfo({
                    url: data.image_url,
                    title: data.title,
                    responsive: data.responsive,
                });
            } catch (e) {
                console.error('Failed to fetch poster:', e);
            }
        };
        fetchPoster();
        return () => {
            cancelled = true;
        };
    }, [posterImageId]);

    useEffect(() => {
        if (!backgroundImageId) {
            setBgImageInfo(null);
            return;
        }
        let cancelled = false;
        const fetchBg = async () => {
            try {
                const data = await fetchPictureById(backgroundImageId);
                if (cancelled || !data) return;
                setBgImageInfo({
                    url: data.image_url,
                    title: data.title,
                    responsive: data.responsive,
                });
            } catch (e) {
                console.error('Failed to fetch background image:', e);
            }
        };
        fetchBg();
        return () => {
            cancelled = true;
        };
    }, [backgroundImageId]);

    return { videoInfo, posterInfo, bgImageInfo };
}
