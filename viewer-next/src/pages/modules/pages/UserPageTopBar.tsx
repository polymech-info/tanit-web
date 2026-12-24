import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from "@/components/ui/button";
import { ArrowLeft, Pencil } from "lucide-react";
import { T } from "@/i18n";

const IS_LOCAL_ENV = import.meta.env.VITE_PAGE_EDITOR_ENV === 'local';

interface UserPageTopBarProps {
    embedded?: boolean;
    orgSlug?: string;
    userId: string;
    isOwner?: boolean;
    onEnterEditMode?: () => void;
}

export const UserPageTopBar: React.FC<UserPageTopBarProps> = ({
    embedded = false,
    orgSlug,
    userId,
    isOwner,
    onEnterEditMode,
}) => {
    if (embedded) return null;
    return (
        <div className="flex items-center justify-end px-3 py-1.5 border-b bg-background/80 topbar">
            {IS_LOCAL_ENV && onEnterEditMode && (
                <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                    onClick={onEnterEditMode}
                >
                    <Pencil className="h-3.5 w-3.5" />
                    <T>Edit</T>
                </Button>
            )}
        </div>
    );
};
