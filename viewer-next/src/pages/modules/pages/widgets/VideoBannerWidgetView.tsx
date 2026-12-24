import React, { useState, useCallback } from 'react';
import { T, translate } from '@/i18n';
import { cn } from '@/lib/utils';
import ResponsiveImage from '@/components/ResponsiveImage';
import type { VideoBannerWidgetProps } from './VideoBannerWidgetTypes';
import {
    rewriteUrl,
    useVideoBannerFetches,
    useEnsureButtons,
} from './VideoBannerWidgetShared';

const VideoBannerWidgetView: React.FC<VideoBannerWidgetProps> = ({
    videoId = null,
    posterImageId = null,
    backgroundImageId = null,
    heading = '',
    description = '',
    minHeight = 500,
    overlayOpacity = 'medium',
    objectFit = 'cover',
    buttons = [],
}) => {
    const { videoInfo, posterInfo, bgImageInfo } = useVideoBannerFetches(
        videoId,
        posterImageId,
        backgroundImageId,
    );
    const ensureButtons = useEnsureButtons(buttons);
    const [isPaused, setIsPaused] = useState(false);
    const videoRef = React.useRef<HTMLVideoElement>(null);

    const handleTogglePlay = useCallback(() => {
        const v = videoRef.current;
        if (!v) return;
        if (v.paused) {
            v.play();
            setIsPaused(false);
        } else {
            v.pause();
            setIsPaused(true);
        }
    }, []);

    const effectiveBgImageUrl = rewriteUrl(bgImageInfo?.url || '');
    const effectivePosterUrl = rewriteUrl(posterInfo?.url || videoInfo?.posterUrl || '');
    const effectiveVideoUrl = rewriteUrl(videoInfo?.playbackUrl || '');
    const effectiveBgUrl = effectiveBgImageUrl || effectivePosterUrl;
    const effectiveBgData =
        bgImageInfo?.responsive || posterInfo?.responsive || videoInfo?.responsive;
    const fitClass = objectFit === 'contain' ? 'object-contain' : 'object-cover';

    const opacityMap = {
        light: 'bg-black/10 dark:bg-black/40',
        medium: 'bg-black/20 dark:bg-black/60',
        dark: 'bg-black/40 dark:bg-black/70',
    };

    const btns = ensureButtons();

    return (
        <>
            <div
                className={cn(
                    'pm-video-banner relative flex flex-col justify-end overflow-hidden bg-gray-100 dark:bg-gray-900',
                )}
                style={{
                    minHeight: `${minHeight}px`,
                    maxHeight: '80vh',
                }}
            >
                {effectiveBgUrl && (
                    <div className="pm-video-banner__bg absolute inset-0 w-full h-full">
                        <ResponsiveImage
                            src={effectiveBgUrl}
                            alt={heading || bgImageInfo?.title || posterInfo?.title || 'Banner'}
                            className="w-full h-full"
                            imgClassName={`w-full h-full ${fitClass} object-center`}
                            sizes="100vw"
                            responsiveSizes={[640, 1024, 1280, 1920]}
                            data={effectiveBgData}
                        />
                    </div>
                )}

                {effectiveVideoUrl && (
                    <video
                        ref={videoRef}
                        className="pm-video-banner__video absolute inset-0 w-full h-full object-cover"
                        src={effectiveVideoUrl}
                        poster={effectivePosterUrl || undefined}
                        preload="metadata"
                        autoPlay
                        muted
                        loop
                        playsInline
                        aria-hidden="true"
                    />
                )}

                <div className="pm-video-banner__overlay absolute inset-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent" />

                {effectiveVideoUrl && (
                    <button
                        onClick={handleTogglePlay}
                        className="pm-video-banner__play-toggle absolute top-3 right-3 z-20 bg-black/40 hover:bg-black/60 text-white rounded-full w-9 h-9 flex items-center justify-center text-sm transition-colors"
                        aria-label={translate('Pause or play background video')}
                        title={translate('Pause/Play video')}
                    >
                        {isPaused ? '▶' : '⏸'}
                    </button>
                )}

                <div className="pm-video-banner__content relative z-10 w-full pt-16 sm:pt-20 pb-4 sm:pb-6">
                    <div className={cn(opacityMap[overlayOpacity], 'px-5 sm:px-8 lg:px-10 py-6 sm:py-8')}>
                        {heading ? (
                            <h1 className="pm-video-banner__heading text-2xl sm:text-3xl lg:text-4xl font-bold text-white drop-shadow-lg max-w-4xl">
                                <T>{heading}</T>
                            </h1>
                        ) : null}

                        {description ? (
                            <p className="pm-video-banner__description mt-2 sm:mt-3 text-sm sm:text-base lg:text-lg text-gray-200 drop-shadow max-w-3xl">
                                <T>{description}</T>
                            </p>
                        ) : null}

                        {btns.length > 0 && (
                            <div className="pm-video-banner__actions mt-4 sm:mt-5 flex flex-col sm:flex-row sm:space-x-4 space-y-3 sm:space-y-0 flex-wrap items-start">
                                {btns.map((btn, i) => (
                                    <div key={btn.id} className="flex items-center gap-1">
                                        <a
                                            href={btn.href || '#'}
                                            className={cn(
                                                'pm-video-banner__btn',
                                                'inline-block text-center font-semibold py-2.5 sm:py-2 px-5 rounded-md transition-colors',
                                                i === 0
                                                    ? 'bg-white/20 hover:bg-white/30 backdrop-blur-sm border border-white/30 text-white'
                                                    : 'bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/30 text-white',
                                            )}
                                        >
                                            <T>{btn.label}</T>
                                        </a>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <style>{`
        @media (prefers-reduced-motion: reduce) {
          video { display: none !important; }
        }
      `}</style>
        </>
    );
};

export default VideoBannerWidgetView;
