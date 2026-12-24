import { fetchFeed } from '@/modules/feed/client-feed';
import { augmentFeedPosts, type FeedPost } from '@/modules/posts/client-posts';
import { fetchUserPages } from '@/modules/pages/client-pages';
import { fetchPictures } from '@/modules/posts/client-pictures';

export type MyContentKind = 'post' | 'page' | 'picture';

export type MyContentRow = {
    gridId: string;
    kind: MyContentKind;
    entityId: string;
    title: string;
    description: string;
    thumbnailUrl: string | null;
    created_at: string;
    /** Best-effort last modified (updated_at if present, else created_at). ISO string. */
    modified_at: string;
    /** Shown in grid: Yes / No (maps visible / page.visible / picture.visible). */
    visibleDisplay: string;
    /** Shown in grid: Public / Private / Unlisted from settings.visibility or page is_public. */
    visibilityDisplay: string;
    /** Picture rows: owning post when `post_id` is set; otherwise null. */
    parentPostId: string | null;
    /** Picture rows: title of owning post (empty when not in a post). */
    parentPostTitle: string;
    slug?: string;
    openUrl: string;
};

const FEED_CHUNK = 100;
const PICTURES_CHUNK = 200;

function visibilityFromSettings(settings: any): string {
    const v = settings?.visibility;
    if (v === 'private') return 'Private';
    if (v === 'unlisted') return 'Unlisted';
    return 'Public';
}

function ts(iso: string | undefined | null, fallback: string): string {
    const t = iso && String(iso).trim() ? String(iso) : fallback;
    return t;
}

async function fetchAllUserPictures(userId: string): Promise<any[]> {
    const merged: any[] = [];
    for (let page = 0; page < 500; page++) {
        const { data } = await fetchPictures({ userId, limit: PICTURES_CHUNK, page });
        merged.push(...data);
        if (data.length < PICTURES_CHUNK) break;
    }
    return merged;
}

async function fetchAllUserPostsFeed(userId: string): Promise<FeedPost[]> {
    const merged: FeedPost[] = [];
    for (let page = 0; page < 500; page++) {
        const chunk = (await fetchFeed({
            source: 'user',
            sourceId: userId,
            page,
            limit: FEED_CHUNK,
            sortBy: 'latest',
            contentType: 'posts',
        })) as FeedPost[];
        merged.push(...chunk);
        if (chunk.length < FEED_CHUNK) break;
    }
    return augmentFeedPosts(merged as any[]);
}

function postToRow(p: FeedPost): MyContentRow {
    const cover = p.cover as { thumbnail_url?: string; image_url?: string } | undefined;
    const thumb = cover?.thumbnail_url || cover?.image_url || null;
    const desc = typeof p.description === 'string' ? p.description : '';
    const anyP = p as any;
    const created = ts(p.created_at, new Date(0).toISOString());
    const updated = ts(anyP.updated_at, created);
    const visibleOk = anyP.visible !== false;
    return {
        gridId: `post:${p.id}`,
        kind: 'post',
        entityId: p.id,
        title: p.title?.trim() || '—',
        description: desc,
        thumbnailUrl: thumb,
        created_at: created,
        modified_at: updated,
        visibleDisplay: visibleOk ? 'Yes' : 'No',
        visibilityDisplay: visibilityFromSettings(p.settings),
        parentPostId: null,
        parentPostTitle: '',
        openUrl: `/post/${p.id}`,
    };
}

function pageToRow(p: { id: string; title?: string; slug: string; meta?: any; created_at?: string; updated_at?: string; visible?: boolean; is_public?: boolean }, ownerId: string): MyContentRow {
    const thumb = p.meta?.thumbnail ?? null;
    const desc =
        (typeof p.meta?.description === 'string' && p.meta.description) ||
        (typeof p.meta?.summary === 'string' && p.meta.summary) ||
        '';
    const created = ts(p.created_at, new Date(0).toISOString());
    const updated = ts(p.updated_at, created);
    return {
        gridId: `page:${p.id}`,
        kind: 'page',
        entityId: p.id,
        title: (p.title || '').trim() || '—',
        description: desc,
        thumbnailUrl: typeof thumb === 'string' ? thumb : null,
        created_at: created,
        modified_at: updated,
        visibleDisplay: p.visible !== false ? 'Yes' : 'No',
        visibilityDisplay: p.is_public ? 'Public' : 'Private',
        parentPostId: null,
        parentPostTitle: '',
        slug: p.slug,
        openUrl: `/user/${ownerId}/pages/${encodeURIComponent(p.slug)}`,
    };
}

function pictureToRow(pic: any, postTitleById: Map<string, string>): MyContentRow {
    const desc = typeof pic.description === 'string' ? pic.description : '';
    const thumb = pic.thumbnail_url || pic.image_url || null;
    const created = ts(pic.created_at, new Date(0).toISOString());
    const updated = ts(pic.updated_at, created);
    const rawPid = pic.post_id;
    const parentPostId =
        rawPid !== undefined && rawPid !== null && String(rawPid).trim() !== '' ? String(rawPid) : null;
    const parentPostTitle = parentPostId
        ? (postTitleById.get(parentPostId)?.trim() || `Post ${parentPostId.slice(0, 8)}…`)
        : '';
    return {
        gridId: `picture:${pic.id}`,
        kind: 'picture',
        entityId: pic.id,
        title: (pic.title || '').trim() || '—',
        description: desc,
        thumbnailUrl: typeof thumb === 'string' ? thumb : null,
        created_at: created,
        modified_at: updated,
        visibleDisplay: pic.visible !== false ? 'Yes' : 'No',
        visibilityDisplay: visibilityFromSettings(pic.settings),
        parentPostId,
        parentPostTitle,
        openUrl: `/post/${pic.id}`,
    };
}

export type MyContentTypeFilter = 'all' | 'posts' | 'pages' | 'pictures';

export async function loadMyContentRows(userId: string, filter: MyContentTypeFilter): Promise<MyContentRow[]> {
    const wantPosts = filter === 'all' || filter === 'posts';
    const wantPages = filter === 'all' || filter === 'pages';
    const wantPictures = filter === 'all' || filter === 'pictures';

    const postsP = wantPosts ? fetchAllUserPostsFeed(userId) : Promise.resolve([]);
    const pagesP = wantPages ? fetchUserPages(userId) : Promise.resolve([]);
    const picturesP = wantPictures ? fetchAllUserPictures(userId) : Promise.resolve([]);
    const [posts, pages, pictures] = await Promise.all([postsP, pagesP, picturesP]);

    const postTitleById = new Map<string, string>();
    if (wantPosts) {
        for (const p of posts) {
            postTitleById.set(p.id, (p.title || '').trim() || '—');
        }
    }
    if (wantPictures && !wantPosts) {
        const postsForTitles = await fetchAllUserPostsFeed(userId);
        for (const p of postsForTitles) {
            if (!postTitleById.has(p.id)) postTitleById.set(p.id, (p.title || '').trim() || '—');
        }
    }

    const rows: MyContentRow[] = [];
    if (wantPosts) {
        for (const p of posts) rows.push(postToRow(p));
    }
    if (wantPages) {
        for (const p of pages as any[]) rows.push(pageToRow(p, userId));
    }
    if (wantPictures) {
        for (const p of pictures) rows.push(pictureToRow(p, postTitleById));
    }

    rows.sort((a, b) => new Date(b.modified_at).getTime() - new Date(a.modified_at).getTime());
    return rows;
}
