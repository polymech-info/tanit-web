import React, { useState, useEffect, useRef, useMemo, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Type as TypeIcon, Hash, ToggleLeft, Trash2, Lock, Plus, Import, Download, ChevronRight, Copy, FileJson, Braces, Code, LayoutList } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatT, useT } from '../../i18n/I18nContext';
import type { Translation } from '../../i18n/I18nContext';

export interface VariableElement {
    id: string;
    type: 'string' | 'number' | 'boolean' | 'secret' | 'json';
    key: string;
    value: string;
    description?: string;
    isInherited?: boolean;
    inheritedValue?: string;
}

type VariableText = {
    t: (text: string) => string;
    message: (key: keyof Translation, ...args: Array<string | number>) => string;
};

function useVariableText(): VariableText {
    const tr = useT();
    const map: Record<string, string> = {
        "New Variable": tr.varNewVariable,
        "(empty)": tr.varEmpty,
        "Inherited": tr.varInherited,
        "Delete Variable?": tr.varDeleteTitle,
        "Cancel": tr.cancel,
        "Delete": tr.varDelete,
        "Invalid JSON format": tr.varInvalidJsonFormat,
        "Copied to clipboard": tr.varCopiedToClipboard,
        "Invalid JSON file": tr.varInvalidJsonFile,
        "Download started": tr.varDownloadStarted,
        "Variables": tr.tabVariables,
        "Import Variables (JSON)": tr.varImportTitle,
        "Paste a JSON object to import variables.": tr.varImportDesc,
        "Import Variables": tr.varImport,
        "Import from File": tr.varImportFromFile,
        "Copy to Clipboard": tr.varCopyToClipboard,
        "Download JSON": tr.varDownloadJson,
        "Clear All": tr.varClearAll,
        "Clear All Variables?": tr.varClearAllTitle,
        "All variables cleared": tr.varAllCleared,
        "Visual": tr.varVisual,
        "Plain": tr.varPlain,
        "Saving...": tr.varSaving,
        "Save Changes": tr.varSaveChanges,
        "Add:": tr.varAdd,
        "String": tr.varTypeString,
        "Number": tr.varTypeNumber,
        "Boolean": tr.varTypeBoolean,
        "Secret": tr.varTypeSecret,
        "JSON": tr.varTypeJson,
        "Click types in the top bar to add variables": tr.varEmptyCanvas,
        "Duplicate keys detected": tr.varDuplicateKeys,
        "Properties": tr.varProperties,
        "Key Name": tr.varKeyName,
        "Value": tr.varValue,
        "Type": tr.varType,
        "Browse JSON": tr.varBrowseJson,
        "Select a variable to configure": tr.varSelectVariable,
        "Back": tr.varBack,
    };
    return {
        t: (text: string) => map[text] || text,
        message: (key, ...args) => formatT(String(tr[key]), ...args),
    };
}

function T({ children }: { children: ReactNode }) {
    const { t } = useVariableText();
    return <>{typeof children === 'string' ? t(children) : children}</>;
}

const PaletteItem = ({ type, label, onClick }: { type: string; label: string; onClick: () => void }) => {
    const Icon = getIconForType(type);

    return (
        <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClick}
            className="h-8"
        >
            <Icon className="h-4 w-4" />
            <span className="text-sm font-medium">{label}</span>
            <Plus className="h-3 w-3 text-muted-foreground ml-1" />
        </Button>
    );
};

const CanvasElement = ({
    element,
    isSelected,
    onSelect,
    onDelete,
    onChange,
    variableSchema
}: {
    element: VariableElement,
    isSelected: boolean,
    onSelect: () => void,
    onDelete: () => void,
    onChange: (updates: Partial<VariableElement>) => void,
    variableSchema?: Record<string, { label: string, description?: string }>
}) => {
    const Icon = getIconForType(element.type);
    const [showDeleteDialog, setShowDeleteDialog] = useState(false);
    const schema = variableSchema?.[element.key];
    const { t } = useVariableText();

    return (
        <div
            data-var-id={element.id}
            onClick={(e) => { e.stopPropagation(); onSelect(); }}
            className={cn(
                "group flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 transition-colors hover:bg-accent hover:text-accent-foreground",
                isSelected ? "bg-primary/10 text-primary" : ""
            )}
        >
            <div className="flex items-center gap-3 flex-1 min-w-0">
                <Icon className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                <div className="flex flex-col flex-1 min-w-0">
                    <span className="text-sm font-medium truncate" title={schema?.description || element.key}>
                        {schema?.label || element.key || t('New Variable')}
                    </span>
                    <div className="flex items-center gap-2">
                        <span className="rounded bg-muted px-1.5 text-[12px] text-muted-foreground">{element.type}</span>
                        <span className="truncate text-[13px] text-muted-foreground">
                            {element.type === 'secret' ? '••••••••' : (element.value || t('(empty)'))}
                        </span>
                        {element.isInherited && (
                            <span className="ml-1 text-[12px] text-sky-700 dark:text-sky-300">
                                <T>Inherited</T>
                            </span>
                        )}
                    </div>
                </div>
            </div>

            <div className="flex items-center">
                <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
                    <AlertDialogTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity hover:text-destructive"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <Trash2 className="h-4 w-4" />
                        </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent className="pm-variables-subdialog pm-variables-alert-dialog" onClick={(e) => e.stopPropagation()}>
                        <AlertDialogHeader>
                            <AlertDialogTitle><T>Delete Variable?</T></AlertDialogTitle>
                            <AlertDialogDescription>
                                Are you sure you want to delete variable "{element.key}"? This action cannot be undone.
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel><T>Cancel</T></AlertDialogCancel>
                            <AlertDialogAction
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onDelete();
                                    setShowDeleteDialog(false);
                                }}
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            >
                                <T>Delete</T>
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            </div>
        </div>
    );
};

function getIconForType(type: string) {
    switch (type) {
        case 'string': return TypeIcon;
        case 'number': return Hash;
        case 'boolean': return ToggleLeft;
        case 'secret': return Lock;
        case 'json': return Braces;
        default: return TypeIcon;
    }
}


export const VariableBuilder = ({
    initialData,
    inheritedData = {},
    onSave,
    isSaving,
    variableSchema
}: {
    initialData: Record<string, any>,
    inheritedData?: Record<string, any>,
    onSave: (data: Record<string, any>) => void,
    isSaving?: boolean,
    variableSchema?: Record<string, { label: string, description?: string }>
}) => {
    const [elements, setElements] = useState<VariableElement[]>([]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [searchTerm, setSearchTerm] = useState('');

    // Load initial data
    useEffect(() => {
        const initialElements: VariableElement[] = [];

        // 1. Local Variables
        Object.entries(initialData || {}).forEach(([key, rawValue]) => {
            let type: VariableElement['type'] = 'string';
            let value: string;

            if (rawValue !== null && typeof rawValue === 'object') {
                type = 'json';
                value = JSON.stringify(rawValue, null, 2);
            } else if (typeof rawValue === 'boolean') {
                type = 'boolean';
                value = String(rawValue);
            } else if (typeof rawValue === 'number') {
                type = 'number';
                value = String(rawValue);
            } else {
                value = String(rawValue ?? '');
                if (value === 'true' || value === 'false') type = 'boolean';
                else if (!isNaN(Number(value)) && value.trim() !== '') type = 'number';
            }

            if (/SECRET|KEY|TOKEN|PASSWORD|PASS/i.test(key)) type = 'secret';

            initialElements.push({ id: `var-${key}`, key, value, type, isInherited: false });
        });

        // 2. Inherited Variables
        Object.entries(inheritedData || {}).forEach(([key, rawValue]) => {
            if (!(key in (initialData || {}))) {
                let type: VariableElement['type'] = 'string';
                let value: string;

                if (rawValue !== null && typeof rawValue === 'object') {
                    type = 'json';
                    value = JSON.stringify(rawValue, null, 2);
                } else if (typeof rawValue === 'boolean') {
                    type = 'boolean';
                    value = String(rawValue);
                } else if (typeof rawValue === 'number') {
                    type = 'number';
                    value = String(rawValue);
                } else {
                    value = String(rawValue ?? '');
                    if (value === 'true' || value === 'false') type = 'boolean';
                    else if (!isNaN(Number(value)) && value.trim() !== '') type = 'number';
                }

                if (/SECRET|KEY|TOKEN|PASSWORD|PASS/i.test(key)) type = 'secret';

                initialElements.push({ 
                    id: `inherited-${key}`, 
                    key, 
                    value, 
                    type, 
                    isInherited: true,
                    inheritedValue: value
                });
            }
        });

        setElements(initialElements);
    }, [initialData, inheritedData]);

    const handleAddVariable = (type: VariableElement['type']) => {
        const id = `new-${Date.now()}`;
        const newElement: VariableElement = {
            id,
            type,
            key: `NEW_VARIABLE_${elements.length + 1}`,
            value: type === 'boolean' ? 'false' : type === 'json' ? '{}' : '',
        };
        setElements([...elements, newElement]);
        setSelectedId(id);
    };

    const selectedElement = elements.find(e => e.id === selectedId);

    const updateSelectedElement = (updates: Partial<VariableElement>) => {
        if (!selectedId) return;
        setElements(prev => prev.map(e => e.id === selectedId ? { ...e, ...updates } : e));
    };

    const handleSave = () => {
        const result: Record<string, any> = {};
        elements.forEach(el => {
            if (el.key) {
                // If the element is inherited and unchanged, skip saving it to local
                if (el.isInherited && String(el.value) === String(el.inheritedValue)) {
                    return;
                }

                let val: any = el.value;
                if (el.type === 'boolean') {
                    val = el.value === 'true';
                } else if (el.type === 'number') {
                    const num = Number(el.value);
                    if (!isNaN(num) && String(el.value).trim() !== '') {
                        val = num;
                    }
                } else if (el.type === 'json') {
                    try {
                        val = JSON.parse(el.value);
                    } catch {
                        // Keep as string if invalid JSON
                    }
                }
                result[el.key] = val;
            }
        });
        onSave(result);
    };

    // Check for duplicate keys
    const duplicateKeys = new Set<string>();
    const keyCounts = new Map<string, number>();
    elements.forEach(e => {
        const k = e.key.trim();
        keyCounts.set(k, (keyCounts.get(k) || 0) + 1);
    });
    keyCounts.forEach((count, key) => {
        if (count > 1) duplicateKeys.add(key);
    });

    return (
        <VariableBuilderContent
            elements={elements}
            setElements={setElements}
            selectedId={selectedId}
            setSelectedId={setSelectedId}
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            isSaving={isSaving}
            handleSave={handleSave}
            duplicateKeys={duplicateKeys}
            selectedElement={selectedElement}
            updateSelectedElement={updateSelectedElement}
            onAddVariable={handleAddVariable}
            variableSchema={variableSchema}
        />
    );
};

// Inner component
const VariableBuilderContent = ({
    elements,
    setElements,
    selectedId,
    setSelectedId,
    searchTerm,
    setSearchTerm,
    isSaving,
    handleSave,
    duplicateKeys,
    selectedElement,
    updateSelectedElement,
    onAddVariable,
    variableSchema
}: {
    elements: VariableElement[],
    setElements: React.Dispatch<React.SetStateAction<VariableElement[]>>,
    selectedId: string | null,
    setSelectedId: (id: string | null) => void,
    searchTerm: string,
    setSearchTerm: (s: string) => void,
    isSaving?: boolean,
    handleSave: () => void,
    duplicateKeys: Set<string>,
    selectedElement?: VariableElement,
    updateSelectedElement: (u: Partial<VariableElement>) => void,
    onAddVariable: (type: VariableElement['type']) => void,
    variableSchema?: Record<string, { label: string, description?: string }>
}) => {
    const [importJson, setImportJson] = useState('');
    const [isImportOpen, setIsImportOpen] = useState(false);
    const [showClearDialog, setShowClearDialog] = useState(false);
    const [viewMode, setViewMode] = useState<'visual' | 'plain'>('visual');
    const [plainJson, setPlainJson] = useState('');
    const [status, setStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
    const { t, message } = useVariableText();

    // --- Finder-style navigation state ---
    const [navRootId, setNavRootId] = useState<string | null>(null);
    const canvasRef = useRef<HTMLDivElement>(null);
    const keyNameRef = useRef<HTMLInputElement>(null);

    const filteredElements = elements.filter(e =>
        e.key.toLowerCase().includes(searchTerm.toLowerCase()) ||
        e.value.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const navRootElement = navRootId ? elements.find(e => e.id === navRootId) : null;

    // Keyboard handler for root variable list
    useEffect(() => {
        const el = canvasRef.current;
        if (!el || navRootId) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
            const items = filteredElements;
            const currentIdx = items.findIndex(i => i.id === selectedId);
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (items.length === 0) return;
                const next = currentIdx < 0 ? 0 : Math.min(currentIdx + 1, items.length - 1);
                setSelectedId(items[next].id);
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (items.length === 0) return;
                const prev = currentIdx <= 0 ? 0 : currentIdx - 1;
                setSelectedId(items[prev].id);
            } else if (e.key === 'ArrowRight') {
                e.preventDefault();
                const sel = items.find(i => i.id === selectedId);
                if (sel?.type === 'json') {
                    setNavRootId(sel.id);
                }
            } else if (e.key === 'Home') {
                e.preventDefault();
                if (items.length > 0) setSelectedId(items[0].id);
            } else if (e.key === 'End') {
                e.preventDefault();
                if (items.length > 0) setSelectedId(items[items.length - 1].id);
            } else if (e.key === 'F2') {
                e.preventDefault();
                requestAnimationFrame(() => {
                    keyNameRef.current?.focus();
                    keyNameRef.current?.select();
                });
            }
        };
        el.addEventListener('keydown', handleKeyDown);
        return () => el.removeEventListener('keydown', handleKeyDown);
    }, [navRootId, filteredElements, selectedId, setSelectedId]);

    // Keep scroll in sync with selection
    useEffect(() => {
        const container = canvasRef.current;
        if (!container || navRootId) return;
        if (selectedId) {
            const el = container.querySelector(`[data-var-id="${selectedId}"]`);
            el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
    }, [selectedId, navRootId]);

    const handleImport = () => {
        try {
            const parsed = JSON.parse(importJson);
            if (typeof parsed !== 'object' || parsed === null) {
                throw new Error("Invalid JSON: must be an object");
            }

            const newElements: VariableElement[] = [];
            // Keep existing elements that are not overwritten
            const existingKeys = new Set(Object.keys(parsed));

            // Create new elements from JSON
            Object.entries(parsed).forEach(([key, value]) => {
                let type: VariableElement['type'] = 'string';
                let strValue: string;

                if (value !== null && typeof value === 'object') {
                    type = 'json';
                    strValue = JSON.stringify(value, null, 2);
                } else if (typeof value === 'boolean') {
                    type = 'boolean';
                    strValue = String(value);
                } else if (typeof value === 'number') {
                    type = 'number';
                    strValue = String(value);
                } else {
                    strValue = String(value ?? '');
                    if (strValue === 'true' || strValue === 'false') type = 'boolean';
                    else if (!isNaN(Number(strValue)) && strValue.trim() !== '') type = 'number';
                }

                if (/SECRET|KEY|TOKEN|PASSWORD|PASS/i.test(key)) type = 'secret';

                newElements.push({
                    id: `var-${key}-${Date.now()}`,
                    key,
                    value: strValue,
                    type
                });
            });

            // Merge: append new elements to existing ones, or replace if we want to be stricter?
            // The prompt says "import", usually implies adding/merging.
            // Let's append, but maybe warn about duplicates?
            // Actually, let's just add them. The duplicate checker will handle conflicts visually.

            setElements(prev => [...prev, ...newElements]);
            setImportJson('');
            setIsImportOpen(false);
            setStatus({ kind: 'success', text: message('varImportedCount', newElements.length) });
        } catch (error) {
            console.error("Import failed", error);
            setStatus({ kind: 'error', text: t("Invalid JSON format") });
        }
    };

    const buildExportData = () => {
        const data: Record<string, any> = {};
        elements.forEach(el => {
            if (el.key) {
                let val: any = el.value;
                if (el.type === 'boolean') val = el.value === 'true';
                else if (el.type === 'number') {
                    const num = Number(el.value);
                    if (!isNaN(num) && el.value.trim() !== '') val = num;
                } else if (el.type === 'json') {
                    try { val = JSON.parse(el.value); } catch { /* keep as string */ }
                }
                data[el.key] = val;
            }
        });
        return data;
    };

    const handleExportCopy = () => {
        const data = buildExportData();
        navigator.clipboard.writeText(JSON.stringify(data, null, 2));
        setStatus({ kind: 'success', text: t("Copied to clipboard") });
    };

    const handleImportFile = () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.onchange = (e) => {
            const file = (e.target as HTMLInputElement).files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (ev) => {
                try {
                    const text = ev.target?.result as string;
                    const parsed = JSON.parse(text);
                    if (typeof parsed !== 'object' || parsed === null) {
                        throw new Error('Invalid JSON: must be an object');
                    }
                    const newElements: VariableElement[] = [];
                    Object.entries(parsed).forEach(([key, value]) => {
                        let type: VariableElement['type'] = 'string';
                        let strValue: string;
                        if (value !== null && typeof value === 'object') {
                            type = 'json';
                            strValue = JSON.stringify(value, null, 2);
                        } else if (typeof value === 'boolean') {
                            type = 'boolean';
                            strValue = String(value);
                        } else if (typeof value === 'number') {
                            type = 'number';
                            strValue = String(value);
                        } else {
                            strValue = String(value ?? '');
                            if (strValue === 'true' || strValue === 'false') type = 'boolean';
                            else if (!isNaN(Number(strValue)) && strValue.trim() !== '') type = 'number';
                        }
                        if (/SECRET|KEY|TOKEN|PASSWORD|PASS/i.test(key)) type = 'secret';
                        newElements.push({ id: `var-${key}-${Date.now()}`, key, value: strValue, type });
                    });
                    setElements(prev => [...prev, ...newElements]);
                    setStatus({ kind: 'success', text: message('varImportedFromFileCount', newElements.length) });
                } catch (error) {
                    console.error('Import file failed', error);
                    setStatus({ kind: 'error', text: t('Invalid JSON file') });
                }
            };
            reader.readAsText(file);
        };
        input.click();
    };

    const handleExportFile = () => {
        const data = buildExportData();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'variables.json';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setStatus({ kind: 'success', text: t("Download started") });
    };

    return (
        <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-border">
            {/* Top Toolbar: Palette & Search & Actions */}
            <div className="flex flex-col">
                {status ? (
                    <div className={`px-3 py-2 text-sm ${status.kind === 'error' ? 'text-destructive' : 'text-emerald-700 dark:text-emerald-300'}`}>
                        {status.text}
                    </div>
                ) : null}
                <div className="flex items-center justify-between gap-4 border-b border-border p-2.5">
                    <strong className="text-sm font-semibold text-foreground"><T>Variables</T></strong>

                    <div className="flex items-center gap-2 shrink-0">
                        <Input
                            placeholder="Filter..."
                            className="h-9 w-48 bg-background text-sm"
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                        />

                        <div className="ml-1 flex items-center gap-1 border-l border-border pl-2">
                            <Dialog open={isImportOpen} onOpenChange={setIsImportOpen}>
                                <DialogTrigger asChild>
                                    <Button variant="ghost" size="sm" className="h-8 w-8 p-0" title="Import JSON">
                                        <Import className="h-4 w-4 text-muted-foreground" />
                                    </Button>
                                </DialogTrigger>
                                <DialogContent className="pm-variables-subdialog pm-variables-import-dialog">
                                    <DialogHeader>
                                        <DialogTitle><T>Import Variables (JSON)</T></DialogTitle>
                                        <DialogDescription>
                                            <T>Paste a JSON object to import variables.</T>
                                        </DialogDescription>
                                    </DialogHeader>
                                    <Textarea
                                        value={importJson}
                                        onChange={e => setImportJson(e.target.value)}
                                        className="min-h-[300px] font-mono text-sm"
                                        placeholder={`{\n  "API_KEY": "12345",\n  "ENABLE_FEATURE": "true"\n}`}
                                    />
                                    <DialogFooter>
                                        <Button variant="outline" onClick={() => setIsImportOpen(false)}><T>Cancel</T></Button>
                                        <Button onClick={handleImport}><T>Import Variables</T></Button>
                                    </DialogFooter>
                                </DialogContent>
                            </Dialog>

                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="ghost" size="sm" className="h-8 w-8 p-0" title="Export JSON">
                                        <Download className="h-4 w-4 text-muted-foreground" />
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent className="pm-variables-menu" align="end">
                                    <DropdownMenuItem onClick={handleImportFile}>
                                        <FileJson className="mr-2 h-4 w-4" /> <T>Import from File</T>
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={handleExportCopy}>
                                        <Copy className="mr-2 h-4 w-4" /> <T>Copy to Clipboard</T>
                                    </DropdownMenuItem>
                                    <DropdownMenuItem onClick={handleExportFile}>
                                        <FileJson className="mr-2 h-4 w-4" /> <T>Download JSON</T>
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>

                            <AlertDialog open={showClearDialog} onOpenChange={setShowClearDialog}>
                                <AlertDialogTrigger asChild>
                                    <Button variant="ghost" size="sm" className="h-8 w-8 p-0" title={t('Clear All')} disabled={elements.length === 0}>
                                        <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive transition-colors" />
                                    </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent className="pm-variables-subdialog pm-variables-alert-dialog">
                                    <AlertDialogHeader>
                                        <AlertDialogTitle><T>Clear All Variables?</T></AlertDialogTitle>
                                        <AlertDialogDescription>
                                            {message('varClearAllDesc', elements.length)}
                                        </AlertDialogDescription>
                                    </AlertDialogHeader>
                                    <AlertDialogFooter>
                                        <AlertDialogCancel><T>Cancel</T></AlertDialogCancel>
                                        <AlertDialogAction
                                            onClick={() => {
                                                setElements([]);
                                                setSelectedId(null);
                                                setNavRootId(null);
                                                setShowClearDialog(false);
                                                setStatus({ kind: 'success', text: t('All variables cleared') });
                                            }}
                                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                        >
                                            <T>Clear All</T>
                                        </AlertDialogAction>
                                    </AlertDialogFooter>
                                </AlertDialogContent>
                            </AlertDialog>
                        </div>

                        <div className="mx-1 h-4 w-px bg-border" />

                        <div className="flex items-center gap-0 rounded-md border border-input p-0.5">
                            <button
                                onClick={() => {
                                    if (viewMode === 'plain') {
                                        // Sync plain JSON back to elements
                                        try {
                                            const parsed = JSON.parse(plainJson);
                                            if (typeof parsed === 'object' && parsed !== null) {
                                                const newElements: VariableElement[] = Object.entries(parsed).map(([key, rawValue]) => {
                                                    let type: VariableElement['type'] = 'string';
                                                    let value: string;
                                                    if (rawValue !== null && typeof rawValue === 'object') { type = 'json'; value = JSON.stringify(rawValue, null, 2); }
                                                    else if (typeof rawValue === 'boolean') { type = 'boolean'; value = String(rawValue); }
                                                    else if (typeof rawValue === 'number') { type = 'number'; value = String(rawValue); }
                                                    else { value = String(rawValue ?? ''); }
                                                    if (/SECRET|KEY|TOKEN|PASSWORD|PASS/i.test(key)) type = 'secret';
                                                    return { id: `var-${key}`, key, value, type };
                                                });
                                                setElements(newElements);
                                            }
                                        } catch { /* leave elements as-is if JSON is invalid */ }
                                    }
                                    setViewMode('visual');
                                }}
                                className={cn(
                                    "flex cursor-pointer items-center gap-1.5 rounded-sm px-2.5 py-1 text-sm font-medium",
                                    viewMode === 'visual' ? "bg-accent text-accent-foreground" : "text-muted-foreground"
                                )}
                            >
                                <LayoutList className="h-3.5 w-3.5" />
                                <T>Visual</T>
                            </button>
                            <button
                                onClick={() => {
                                    const data = buildExportData();
                                    setPlainJson(JSON.stringify(data, null, 2));
                                    setViewMode('plain');
                                }}
                                className={cn(
                                    "flex cursor-pointer items-center gap-1.5 rounded-sm px-2.5 py-1 text-sm font-medium",
                                    viewMode === 'plain' ? "bg-accent text-accent-foreground" : "text-muted-foreground"
                                )}
                            >
                                <Code className="h-3.5 w-3.5" />
                                <T>Plain</T>
                            </button>
                        </div>

                        <div className="mx-1 h-4 w-px bg-border" />

                        <Button size="sm" onClick={handleSave} disabled={isSaving || duplicateKeys.size > 0} className="h-8 px-3 text-sm">
                            {isSaving ? t('Saving...') : t('Save Changes')}
                        </Button>
                    </div>
                </div>

                <div className="flex items-center gap-2 overflow-x-auto border-b border-border p-2 px-3">
                    <span className="mr-1 text-sm font-semibold text-muted-foreground"><T>Add:</T></span>
                    <PaletteItem type="string" label={t("String")} onClick={() => onAddVariable('string')} />
                    <PaletteItem type="number" label={t("Number")} onClick={() => onAddVariable('number')} />
                    <PaletteItem type="boolean" label={t("Boolean")} onClick={() => onAddVariable('boolean')} />
                    <PaletteItem type="secret" label={t("Secret")} onClick={() => onAddVariable('secret')} />
                    <PaletteItem type="json" label={t("JSON")} onClick={() => onAddVariable('json')} />
                </div>
            </div>

            {viewMode === 'plain' ? (
                <div className="flex-1 min-h-0 p-4 flex">
                    <Textarea
                        value={plainJson}
                        onChange={e => setPlainJson(e.target.value)}
                        className="flex-1 resize-none font-mono text-sm"
                        placeholder="{}"
                        spellCheck={false}
                    />
                </div>
            ) : (
                <div className="flex flex-1 min-h-0">
                    {/* Canvas */}
                    <div className="flex-1 flex flex-col transition-colors min-w-0">
                        {navRootId && navRootElement ? (
                            <div className="flex-1 min-h-0 flex flex-col p-4 gap-3">
                                <div className="flex items-center justify-between">
                                    <div>
                                        <div className="text-sm font-medium">{navRootElement.key}</div>
                                        <div className="text-[13px] text-muted-foreground">{t("Browse JSON")}</div>
                                    </div>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => {
                                            const rootId = navRootId;
                                            setSelectedId(rootId);
                                            setNavRootId(null);
                                            requestAnimationFrame(() => {
                                                canvasRef.current?.focus();
                                                canvasRef.current?.querySelector(`[data-var-id="${rootId}"]`)?.scrollIntoView({ block: 'nearest' });
                                            });
                                        }}
                                    >
                                        {t("Back")}
                                    </Button>
                                </div>
                                <Textarea
                                    value={navRootElement.value}
                                    onChange={(e) => {
                                        const value = e.target.value;
                                        setElements(prev => prev.map(el => el.id === navRootElement.id ? { ...el, value } : el));
                                    }}
                                    className="min-h-0 flex-1 resize-none font-mono text-sm"
                                    spellCheck={false}
                                />
                            </div>
                        ) : (
                            <div
                                ref={canvasRef}
                                tabIndex={0}
                                    className="relative flex-1 overflow-y-auto p-2.5 outline-none"
                                onClick={() => setSelectedId(null)}
                            >
                                {elements.length === 0 ? (
                                    <div className="m-4 flex h-full min-h-[200px] flex-col items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground opacity-70">
                                        <p className="text-sm"><T>Click types in the top bar to add variables</T></p>
                                    </div>
                                ) : (
                                    <div className="space-y-0.5">
                                        {duplicateKeys.size > 0 && (
                                            <div className="bg-destructive/10 text-destructive text-sm p-3 rounded mb-4 border border-destructive/20">
                                                <T>Duplicate keys detected</T>: {Array.from(duplicateKeys).join(', ')}
                                            </div>
                                        )}
                                        {filteredElements.map(el => (
                                            <CanvasElement
                                                key={el.id}
                                                element={el}
                                                isSelected={selectedId === el.id}
                                                onSelect={() => setSelectedId(el.id)}
                                                onDelete={() => {
                                                    setElements(prev => prev.filter(e => e.id !== el.id));
                                                    if (selectedId === el.id) setSelectedId(null);
                                                }}
                                                onChange={(updates) => {
                                                    setElements(prev => prev.map(e => e.id === el.id ? { ...e, ...updates } : e));
                                                }}
                                                variableSchema={variableSchema}
                                            />
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Configuration Sidebar - Right Side */}
                    {!navRootId && (
                        <div className="flex w-[280px] shrink-0 flex-col border-l border-border">
                            <div className="border-b border-border p-2.5">
                                <strong className="text-sm font-semibold text-foreground"><T>Properties</T></strong>
                            </div>
                            <div className="flex-1 overflow-y-auto p-3.5">
                                {selectedElement ? (
                                    <div className="space-y-5">
                                        <div className="space-y-2">
                                            <Label className="text-sm">
                                                <T>Key Name</T>
                                                {variableSchema?.[selectedElement.key]?.label && (
                                                    <span className="ml-2 font-normal text-muted-foreground">({variableSchema[selectedElement.key].label})</span>
                                                )}
                                            </Label>
                                            <Input
                                                ref={keyNameRef}
                                                value={selectedElement.key}
                                                onChange={e => updateSelectedElement({ key: e.target.value })}
                                                className={`h-9 font-mono text-sm ${duplicateKeys.has(selectedElement.key.trim()) ? "border-destructive" : ""}`}
                                                placeholder="API_KEY"
                                            />
                                            {variableSchema?.[selectedElement.key]?.description && (
                                                <p className="text-[13px] text-muted-foreground">{variableSchema[selectedElement.key].description}</p>
                                            )}
                                        </div>

                                        <div className="space-y-2">
                                            <Label className="text-sm"><T>Value</T></Label>
                                            {selectedElement.type === 'boolean' ? (
                                                <label
                                                    className="pm-check-row cursor-pointer p-1"
                                                    htmlFor={`variable-boolean-${selectedElement.id}`}
                                                >
                                                    <Checkbox
                                                        id={`variable-boolean-${selectedElement.id}`}
                                                        checked={selectedElement.value === 'true'}
                                                        onCheckedChange={value => updateSelectedElement({ value: String(value === true) })}
                                                    />
                                                    <span className="font-mono text-sm">{selectedElement.value === 'true' ? 'true' : 'false'}</span>
                                                </label>
                                            ) : selectedElement.type === 'number' ? (
                                                <Input
                                                    type="number"
                                                    value={selectedElement.value}
                                                    onChange={e => updateSelectedElement({ value: e.target.value })}
                                                    className="h-9 font-mono text-sm"
                                                />
                                            ) : (
                                                <Textarea
                                                    value={selectedElement.value}
                                                    onChange={e => updateSelectedElement({ value: e.target.value })}
                                                    className="min-h-[120px] resize-y font-mono text-sm"
                                                    placeholder="Value..."
                                                />
                                            )}
                                        </div>

                                        <div className="space-y-2 pt-2">
                                            <Label className="text-sm"><T>Type</T></Label>
                                            <div className="grid grid-cols-2 gap-2">
                                                {['string', 'number', 'boolean', 'secret', 'json'].map(t => {
                                                    const TIcon = getIconForType(t);
                                                    return (
                                                        <Button
                                                            key={t}
                                                            variant={selectedElement.type === t ? 'secondary' : 'outline'}
                                                            size="sm"
                                                            onClick={() => updateSelectedElement({ type: t as any })}
                                                            className="h-8 justify-start px-2 text-sm"
                                                        >
                                                            <TIcon className="mr-2 h-3.5 w-3.5" />
                                                            <span className="capitalize">{t}</span>
                                                        </Button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        {selectedElement.type === 'json' && (
                                            <div className="pt-2">
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    className="w-full text-sm"
                                                    onClick={() => {
                                                        setNavRootId(selectedElement.id);
                                                    }}
                                                >
                                                    <ChevronRight className="mr-1 h-3.5 w-3.5" />
                                                    <T>Browse JSON</T>
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    <div className="h-full flex flex-col items-center justify-center text-muted-foreground p-4 text-center opacity-60">
                                        <TypeIcon className="h-8 w-8 mb-2 stroke-1" />
                                        <p className="text-sm"><T>Select a variable to configure</T></p>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};
