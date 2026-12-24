import React, { lazy, Suspense } from "react";
import CompactFilmStripView from "./CompactFilmStripView";
import type { CompactFilmStripProps } from "./CompactFilmStripTypes";
export type { CompactFilmStripProps } from "./CompactFilmStripTypes";

const CompactFilmStripEdit = lazy(() => import("./CompactFilmStripEdit"));

const CompactFilmStrip: React.FC<CompactFilmStripProps> = (props) => {
    if (!props.isEditMode) {
        return <CompactFilmStripView {...props} />;
    }

    return (
        <Suspense fallback={<CompactFilmStripView {...props} />}>
            <CompactFilmStripEdit {...props} />
        </Suspense>
    );
};

export { CompactFilmStrip };
