import React, { lazy, Suspense } from 'react';
import VideoBannerWidgetView from './VideoBannerWidgetView';
import type { VideoBannerWidgetProps } from './VideoBannerWidgetTypes';

const VideoBannerWidgetEdit = lazy(() => import('./VideoBannerWidgetEdit'));

export type { VideoBannerWidgetProps, ButtonConfig } from './VideoBannerWidgetTypes';

const VideoBannerWidgetComponent: React.FC<VideoBannerWidgetProps> = (props) => {
    if (!props.isEditMode) {
        return <VideoBannerWidgetView {...props} />;
    }

    return (
        <Suspense fallback={<VideoBannerWidgetView {...props} />}>
            <VideoBannerWidgetEdit {...props} />
        </Suspense>
    );
};

export default VideoBannerWidgetComponent;
