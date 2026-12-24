import React, { lazy, Suspense } from "react";
import CompactMediaDetailsView from "./CompactMediaDetailsView";
import type { CompactMediaDetailsProps } from "./CompactMediaDetailsTypes";
export type { CompactMediaDetailsProps } from "./CompactMediaDetailsTypes";

const CompactMediaDetailsEdit = lazy(() => import("./CompactMediaDetailsEdit"));

export const CompactMediaDetails: React.FC<CompactMediaDetailsProps> = (props) => {
    if (!props.isEditMode) {
        return <CompactMediaDetailsView {...props} />;
    }

    return (
        <Suspense fallback={<CompactMediaDetailsView {...props} />}>
            <CompactMediaDetailsEdit {...props} />
        </Suspense>
    );
};
