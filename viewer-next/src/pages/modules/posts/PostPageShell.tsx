import React from "react";
import { ThumbsRenderer } from "./views/renderers/ThumbsRenderer";
import { CompactRenderer } from "./views/renderers/CompactRenderer";
import { SEO } from "@/components/SEO";
import { PostItem, PostMediaItem, PostRendererProps } from "./views/types";

interface PostPageShellProps {
  embedded: boolean;
  post: PostItem | null;
  mediaItem: PostMediaItem;
  isVideo: boolean;
  viewMode: "compact" | "thumbs";
  rendererProps: PostRendererProps;
}

/**
 * Shared post layout: SEO + thumbs vs compact renderer (used by both view and inline-edit branches).
 */
const PostPageShell: React.FC<PostPageShellProps> = ({
  embedded,
  post,
  mediaItem,
  isVideo,
  viewMode,
  rendererProps,
}) => {
  return (
    <>
      {post && (
        <SEO
          title={post.title || mediaItem?.title}
          description={post.description || mediaItem?.description || `View ${post.title} on Polymech`}
          image={mediaItem?.image_url}
          type={isVideo ? "video.other" : "article"}
        />
      )}
      <div
        className={
          embedded
            ? `w-full h-full min-h-0 flex-1 flex flex-col ${viewMode === "thumbs" ? "overflow-y-auto scrollbar-custom" : "overflow-hidden"}`
            : "w-full max-w-[1600px] mx-auto h-full"
        }
      >
        {viewMode === "thumbs" ? (
          <ThumbsRenderer {...rendererProps} />
        ) : (
          <CompactRenderer {...rendererProps} mediaItem={mediaItem} />
        )}
      </div>
    </>
  );
};

export default PostPageShell;
