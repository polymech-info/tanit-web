import React, { useEffect, useRef, useState } from 'react';
import { VariableBuilder } from './VariableBuilder';
import { useT } from '../../i18n/I18nContext';

const STORAGE_KEY = 'variables-editor-playground';

const defaultOnLoad = async (): Promise<Record<string, any>> => {
    try {
        const stored = localStorage.getItem(STORAGE_KEY);
        return stored ? JSON.parse(stored) : {};
    } catch { return {}; }
};

const defaultOnSave = async (data: Record<string, any>): Promise<void> => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
};

export interface VariablesEditorProps {
    onLoad?: () => Promise<Record<string, any>>;
    onSave?: (data: Record<string, any>) => Promise<void>;
    inheritedData?: Record<string, any>;
    variableSchema?: Record<string, { label: string, description?: string }>;
}

export const VariablesEditor: React.FC<VariablesEditorProps> = ({
    onLoad = defaultOnLoad,
    onSave = defaultOnSave,
    inheritedData = {},
    variableSchema
}) => {
    const tr = useT();
    const [variables, setVariables] = useState<Record<string, any>>({});
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [status, setStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
    const onLoadRef = useRef(onLoad);
    const onSaveRef = useRef(onSave);

    useEffect(() => {
        onLoadRef.current = onLoad;
    }, [onLoad]);

    useEffect(() => {
        onSaveRef.current = onSave;
    }, [onSave]);

    useEffect(() => {
        let mounted = true;
        const loadVariables = async () => {
            setLoading(true);
            try {
                const data = await onLoadRef.current();
                if (!mounted) return;
                setVariables(data || {});
            } catch (error) {
                if (!mounted) return;
                console.error("Failed to fetch variables", error);
                setStatus({ kind: 'error', text: tr.varFailedLoad });
            } finally {
                if (mounted) setLoading(false);
            }
        };
        void loadVariables();
        return () => {
            mounted = false;
        };
    }, [tr.varFailedLoad]);

    const handleSave = async (builderVariables: Record<string, any>) => {
        setSaving(true);
        try {
            await onSaveRef.current(builderVariables);
            setVariables(builderVariables);
            setStatus({ kind: 'success', text: tr.varSaved });
        } catch (error) {
            console.error("Failed to save variables", error);
            setStatus({ kind: 'error', text: tr.varFailedSave });
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <div className="h-full flex items-center justify-center py-8">
                <span className="text-sm text-muted-foreground">{tr.loading}</span>
            </div>
        );
    }

    return (
        <div className="pm-variables-editor flex-1 min-h-0 flex flex-col gap-4">
            {status ? (
                <div className={`text-sm rounded-md border px-3 py-2 ${status.kind === 'error' ? 'text-destructive border-destructive/30 bg-destructive/10' : 'text-emerald-700 border-emerald-600/30 bg-emerald-500/10'}`}>
                    {status.text}
                </div>
            ) : null}
            <div className="pm-variables-builder-host flex-1 min-h-0">
                <VariableBuilder
                    initialData={variables}
                    inheritedData={inheritedData}
                    onSave={handleSave}
                    isSaving={saving}
                    variableSchema={variableSchema}
                />
            </div>
        </div>
    );
};
