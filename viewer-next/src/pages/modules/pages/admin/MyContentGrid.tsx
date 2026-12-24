import React, { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
    DataGrid,
    GridToolbarContainer,
    GridToolbarFilterButton,
    GridToolbarQuickFilter,
    type GridColDef,
    type GridFilterModel,
    type GridRowSelectionModel,
    GridLogicOperator,
} from '@mui/x-data-grid';
import { ThemeProvider as MuiThemeProvider } from '@mui/material/styles';
import Button from '@mui/material/Button';
import Box from '@mui/material/Box';
import FormControl from '@mui/material/FormControl';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { useMuiTheme } from '@/hooks/useMuiTheme';
import { serverUrl } from '@/lib/db';
import { deletePost } from '@/modules/posts/client-posts';
import { deletePage } from '@/modules/pages/client-pages';
import { deletePicture } from '@/modules/posts/client-pictures';
import { toast } from 'sonner';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { T, translate } from '@/i18n';
import type { MyContentKind, MyContentRow } from './myContentFetch';

const TOOLBAR_KIND_FILTER_ID = 'my-content-toolbar-kind';
/** Space out delete API calls so the server is not hammered (bulk delete / delete many). */
const DELETE_BETWEEN_ITEMS_MS = 200;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function thumbSrc(url: string | null): string | undefined {
    if (!url) return undefined;
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    const base = serverUrl || '';
    return `${String(base).replace(/\/$/, '')}/api/v1/image?url=${encodeURIComponent(url)}&w=160&q=75`;
}

type MyContentGridProps = {
    rows: MyContentRow[];
    loading: boolean;
    onMutated: () => void;
};

const CustomToolbar = (props: {
    selectedCount: number;
    totalCount: number;
    deleting: boolean;
    kindQuick: 'all' | MyContentKind;
    onKindQuickChange: (v: 'all' | MyContentKind) => void;
    onRequestDeleteSelected: () => void;
    onRequestDeleteAll: () => void;
}) => {
    const {
        selectedCount,
        totalCount,
        deleting,
        kindQuick,
        onKindQuickChange,
        onRequestDeleteSelected,
        onRequestDeleteAll,
    } = props;
    return (
        <GridToolbarContainer className="flex w-full flex-wrap items-center gap-2 border-b border-gray-200 px-2 py-1.5 dark:border-gray-800">
            <FormControl size="small" variant="outlined" sx={{ minWidth: 132 }}>
                <InputLabel id="my-content-type-quick-label">{translate('Type')}</InputLabel>
                <Select<MyContentKind | 'all'>
                    labelId="my-content-type-quick-label"
                    label={translate('Type')}
                    value={kindQuick}
                    onChange={(e) => onKindQuickChange(e.target.value as 'all' | MyContentKind)}
                >
                    <MenuItem value="all">
                        <T>All</T>
                    </MenuItem>
                    <MenuItem value="post">
                        <T>Posts</T>
                    </MenuItem>
                    <MenuItem value="page">
                        <T>Pages</T>
                    </MenuItem>
                    <MenuItem value="picture">
                        <T>Pictures</T>
                    </MenuItem>
                </Select>
            </FormControl>
            <GridToolbarFilterButton />
            <GridToolbarQuickFilter className="min-w-[200px] max-w-md flex-1" />
            <Box sx={{ flex: 1, minWidth: 8 }} />
            <Button
                size="small"
                color="error"
                variant="outlined"
                disabled={selectedCount === 0 || deleting}
                onClick={onRequestDeleteSelected}
            >
                Delete selected{selectedCount > 0 ? ` (${selectedCount})` : ''}
            </Button>
            <Button size="small" color="error" variant="contained" disabled={totalCount === 0 || deleting} onClick={onRequestDeleteAll}>
                Delete all ({totalCount})
            </Button>
        </GridToolbarContainer>
    );
};

function kindQuickFromModel(model: GridFilterModel): 'all' | MyContentKind {
    const item = model.items.find((i) => i.field === 'kind' && i.operator === 'is');
    const v = item?.value as string | undefined;
    if (v === 'post' || v === 'page' || v === 'picture') return v;
    return 'all';
}

export const MyContentGrid: React.FC<MyContentGridProps> = ({ rows, loading, onMutated }) => {
    const muiTheme = useMuiTheme();
    const navigate = useNavigate();
    const [filterModel, setFilterModel] = useState<GridFilterModel>({
        items: [],
        logicOperator: GridLogicOperator.And,
    });
    const [rowSelectionModel, setRowSelectionModel] = useState<GridRowSelectionModel>({
        type: 'include',
        ids: new Set(),
    });
    const [deleting, setDeleting] = useState(false);
    const [confirmTarget, setConfirmTarget] = useState<'selected' | 'all' | null>(null);

    const kindQuick = useMemo(() => kindQuickFromModel(filterModel), [filterModel]);

    const handleKindQuickChange = useCallback((next: 'all' | MyContentKind) => {
        setFilterModel((prev) => {
            const rest = prev.items.filter((i) => !(i.field === 'kind' && i.operator === 'is'));
            if (next === 'all') {
                return { ...prev, items: rest };
            }
            return {
                ...prev,
                items: [...rest, { id: TOOLBAR_KIND_FILTER_ID, field: 'kind', operator: 'is' as const, value: next }],
            };
        });
    }, []);

    const handleFilterModelChange = useCallback((model: GridFilterModel) => {
        const kindItems = model.items.filter((i) => i.field === 'kind' && i.operator === 'is');
        if (kindItems.length <= 1) {
            setFilterModel(model);
            return;
        }
        const nonKind = model.items.filter((i) => !(i.field === 'kind' && i.operator === 'is'));
        const keep = kindItems.find((i) => i.id === TOOLBAR_KIND_FILTER_ID) ?? kindItems[kindItems.length - 1];
        setFilterModel({ ...model, items: [...nonKind, { ...keep, id: TOOLBAR_KIND_FILTER_ID }] });
    }, []);

    const selectedIds = useMemo(() => {
        if (rowSelectionModel.type === 'exclude') return [];
        return [...rowSelectionModel.ids] as string[];
    }, [rowSelectionModel]);

    const selectedCount = rowSelectionModel.type === 'exclude' ? 0 : selectedIds.length;

    const deleteRows = useCallback(
        async (toDelete: MyContentRow[]) => {
            if (toDelete.length === 0) return;
            setDeleting(true);
            let ok = 0;
            let fail = 0;
            for (let i = 0; i < toDelete.length; i++) {
                const row = toDelete[i];
                if (i > 0) await sleep(DELETE_BETWEEN_ITEMS_MS);
                try {
                    if (row.kind === 'post') await deletePost(row.entityId);
                    else if (row.kind === 'page') await deletePage(row.entityId);
                    else await deletePicture(row.entityId);
                    ok++;
                } catch (e) {
                    console.error(e);
                    fail++;
                }
            }
            setDeleting(false);
            if (ok) toast.success(`Deleted ${ok} item(s).`);
            if (fail) toast.error(`Failed to delete ${fail} item(s).`);
            setRowSelectionModel({ type: 'include', ids: new Set() });
            onMutated();
        },
        [onMutated],
    );

    const handleDeleteOne = useCallback(
        (row: MyContentRow) => {
            if (!window.confirm(translate('Permanently delete this item?'))) return;
            void deleteRows([row]);
        },
        [deleteRows],
    );

    const pendingDeleteRows = useMemo(() => {
        if (confirmTarget === 'all') return [...rows];
        if (confirmTarget === 'selected') {
            const set = new Set(selectedIds);
            return rows.filter((r) => set.has(r.gridId));
        }
        return [];
    }, [confirmTarget, rows, selectedIds]);

    const runConfirmedDelete = useCallback(() => {
        const toDelete = pendingDeleteRows;
        setConfirmTarget(null);
        void deleteRows(toDelete);
    }, [deleteRows, pendingDeleteRows]);

    const columns = useMemo<GridColDef<MyContentRow>[]>(
        () => [
            {
                field: 'thumbnailUrl',
                headerName: '',
                width: 72,
                sortable: false,
                filterable: false,
                renderCell: (params) => {
                    const src = thumbSrc(params.value as string | null);
                    if (!src) {
                        return <div className="h-10 w-14 rounded bg-muted" />;
                    }
                    return (
                        <img src={src} alt="" className="h-10 w-14 rounded object-cover" loading="lazy" />
                    );
                },
            },
            {
                field: 'kind',
                headerName: 'Type',
                width: 88,
                type: 'singleSelect',
                valueOptions: [
                    { value: 'post', label: 'Post' },
                    { value: 'page', label: 'Page' },
                    { value: 'picture', label: 'Picture' },
                ],
            },
            {
                field: 'parentPostTitle',
                headerName: 'Post',
                flex: 0.7,
                minWidth: 140,
                valueGetter: (_v, row) => (row.kind === 'picture' ? row.parentPostTitle || '' : ''),
                renderCell: (p) => {
                    if (p.row.kind !== 'picture') {
                        return <span className="text-sm text-muted-foreground">—</span>;
                    }
                    if (!p.row.parentPostId) {
                        return (
                            <span className="text-xs text-muted-foreground" title={translate('Not attached to a post')}>
                                —
                            </span>
                        );
                    }
                    return (
                        <Link
                            to={`/post/${p.row.parentPostId}`}
                            className="block max-w-full truncate text-sm text-primary hover:underline"
                            title={p.row.parentPostTitle}
                        >
                            {p.row.parentPostTitle}
                        </Link>
                    );
                },
            },
            {
                field: 'title',
                headerName: 'Title',
                flex: 1,
                minWidth: 160,
                renderCell: (p) => (
                    <Link to={p.row.openUrl} className="font-medium text-primary hover:underline">
                        {p.value as string}
                    </Link>
                ),
            },
            {
                field: 'description',
                headerName: 'Description',
                flex: 1.2,
                minWidth: 200,
                renderCell: (p) => (
                    <div className="flex h-full w-full min-w-0 items-start py-1">
                        <span
                            className="line-clamp-3 max-h-[4.5em] min-h-0 w-full overflow-hidden whitespace-normal break-words text-sm leading-snug text-muted-foreground"
                            title={String(p.value || '')}
                        >
                            {p.value as string}
                        </span>
                    </div>
                ),
            },
            {
                field: 'visibleDisplay',
                headerName: 'Visible',
                width: 92,
                type: 'singleSelect',
                valueOptions: ['Yes', 'No'],
            },
            {
                field: 'visibilityDisplay',
                headerName: 'Public / private',
                width: 130,
                type: 'singleSelect',
                valueOptions: ['Public', 'Private', 'Unlisted'],
            },
            {
                field: 'modified_at',
                headerName: 'Modified',
                width: 168,
                valueGetter: (_v, row) => row.modified_at,
                renderCell: (p) => {
                    const d = new Date(p.row.modified_at);
                    const label = Number.isNaN(d.getTime()) ? '—' : d.toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
                    return <span className="text-sm tabular-nums text-foreground/90">{label}</span>;
                },
            },
            {
                field: 'actions',
                headerName: '',
                width: 100,
                sortable: false,
                filterable: false,
                renderCell: (p) => (
                    <div className="flex items-center gap-0.5">
                        <Tooltip title="Open">
                            <IconButton size="small" aria-label="Open" onClick={() => navigate(p.row.openUrl)}>
                                <OpenInNewIcon fontSize="small" />
                            </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete">
                            <IconButton
                                size="small"
                                color="error"
                                aria-label="Delete"
                                disabled={deleting}
                                onClick={() => handleDeleteOne(p.row)}
                            >
                                <DeleteOutlineIcon fontSize="small" />
                            </IconButton>
                        </Tooltip>
                    </div>
                ),
            },
        ],
        [deleting, handleDeleteOne, navigate, translate],
    );

    return (
        <div className="h-[min(720px,calc(100vh-10rem))] w-full min-h-[400px]">
            <AlertDialog open={confirmTarget !== null} onOpenChange={(open) => !open && setConfirmTarget(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            <T>Delete content?</T>
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {confirmTarget === 'all' ? (
                                <T>This will permanently delete every row in the grid for the current filter. This cannot be undone.</T>
                            ) : (
                                <T>This will permanently delete the selected items. This cannot be undone.</T>
                            )}
                            {pendingDeleteRows.length > 0 && (
                                <span className="mt-2 block font-medium text-foreground">
                                    {pendingDeleteRows.length} <T>item(s)</T>
                                </span>
                            )}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>
                            <T>Cancel</T>
                        </AlertDialogCancel>
                        <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={runConfirmedDelete}>
                            <T>Delete</T>
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <MuiThemeProvider theme={muiTheme}>
                <DataGrid<MyContentRow>
                    rows={rows}
                    columns={columns}
                    getRowId={(r) => r.gridId}
                    loading={loading}
                    checkboxSelection
                    disableRowSelectionOnClick
                    rowSelectionModel={rowSelectionModel}
                    onRowSelectionModelChange={setRowSelectionModel}
                    showToolbar
                    filterModel={filterModel}
                    onFilterModelChange={handleFilterModelChange}
                    slots={{
                        toolbar: () => (
                            <CustomToolbar
                                selectedCount={selectedCount}
                                totalCount={rows.length}
                                deleting={deleting}
                                kindQuick={kindQuick}
                                onKindQuickChange={handleKindQuickChange}
                                onRequestDeleteSelected={() => setConfirmTarget('selected')}
                                onRequestDeleteAll={() => setConfirmTarget('all')}
                            />
                        ),
                    }}
                    slotProps={{
                        toolbar: {
                            showQuickFilter: true,
                        } as Record<string, unknown>,
                    }}
                    pageSizeOptions={[25, 50, 100]}
                    initialState={{ pagination: { paginationModel: { pageSize: 50 } } }}
                    className="h-full border-0"
                    sx={{
                        border: 0,
                        bgcolor: 'transparent',
                        color: 'hsl(var(--foreground))',
                        '& .MuiDataGrid-columnHeaders': { borderColor: 'hsl(var(--border))' },
                        '& .MuiDataGrid-cell': {
                            borderColor: 'hsl(var(--border))',
                            '&:focus, &:focus-within': { outline: 'none' },
                        },
                        '& .MuiDataGrid-columnHeader': { '&:focus, &:focus-within': { outline: 'none' } },
                        '& .MuiDataGrid-row.Mui-selected': {
                            backgroundColor: 'hsl(var(--primary) / 0.05)',
                            '&:hover': { backgroundColor: 'hsl(var(--primary) / 0.1)' },
                        },
                        '& .MuiDataGrid-footerContainer': { borderColor: 'hsl(var(--border))' },
                        '& .MuiTablePagination-root': { color: 'hsl(var(--muted-foreground))' },
                        '& .MuiDataGrid-overlay': { bgcolor: 'transparent' },
                        '& .MuiCheckbox-root': {
                            color: 'hsl(var(--muted-foreground))',
                            '&.Mui-checked': { color: 'hsl(var(--primary))' },
                        },
                        '& .MuiDataGrid-toolbarContainer': {
                            color: 'hsl(var(--foreground))',
                            '& .MuiButtonBase-root': { color: 'hsl(var(--muted-foreground))' },
                        },
                    }}
                />
            </MuiThemeProvider>
        </div>
    );
};
