import React, { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Camera, FileText, Image as ImageIcon, Layers } from 'lucide-react';
import { T, translate } from '@/i18n';
import { loadMyContentRows, type MyContentTypeFilter } from './myContentFetch';
import { MyContentGrid } from './MyContentGrid';

const MyContentPage: React.FC = () => {
    const { user } = useAuth();
    const [typeFilter, setTypeFilter] = useState<MyContentTypeFilter>('all');

    const userId = user?.id;

    const { data: rows = [], isLoading, refetch } = useQuery({
        queryKey: ['my-content', userId, typeFilter],
        queryFn: () => loadMyContentRows(userId!, typeFilter),
        enabled: !!userId,
    });

    if (!user) {
        return <Navigate to="/auth" replace />;
    }

    return (
        <div className="flex flex-col gap-4 p-4 md:p-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <h1 className="text-2xl font-semibold tracking-tight">
                    <T>My Content</T>
                </h1>
                <ToggleGroup
                    type="single"
                    value={typeFilter}
                    onValueChange={(v) => {
                        if (v === 'posts' || v === 'pages' || v === 'pictures' || v === 'all') setTypeFilter(v);
                    }}
                    className="justify-start"
                >
                    <ToggleGroupItem value="all" aria-label="All" className="gap-1.5">
                        <Layers className="h-4 w-4" />
                        <T>All</T>
                    </ToggleGroupItem>
                    <ToggleGroupItem value="posts" aria-label="Posts" className="gap-1.5">
                        <ImageIcon className="h-4 w-4" />
                        <T>Posts</T>
                    </ToggleGroupItem>
                    <ToggleGroupItem value="pages" aria-label="Pages" className="gap-1.5">
                        <FileText className="h-4 w-4" />
                        <T>Pages</T>
                    </ToggleGroupItem>
                    <ToggleGroupItem value="pictures" aria-label="Pictures" className="gap-1.5">
                        <Camera className="h-4 w-4" />
                        <T>Pictures</T>
                    </ToggleGroupItem>
                </ToggleGroup>
            </div>
            <p className="text-sm text-muted-foreground max-w-3xl">
                {translate(
                    'Manage your posts, pages, and pictures in one place. Use the toolbar to delete selected items or remove everything in the current filter. Deletions cannot be undone.',
                )}
            </p>

            <MyContentGrid rows={rows} loading={isLoading} onMutated={() => void refetch()} />
        </div>
    );
};

export default MyContentPage;
