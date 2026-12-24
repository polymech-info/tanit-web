/**
 * Chat messages + sidebar props — no useChatEngine import so consumers (e.g. page editor)
 * can import this module without pulling the full chat engine / OpenAI / image-router graph.
 */
import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Bot } from 'lucide-react';
import type { ChatEngineAPI } from './useChatEngine';
import ChatComposer from '@/modules/ai/components/ChatComposer';
import MessageBubble from '@/modules/ai/components/MessageBubble';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';

export const ChatMessages: React.FC<{
    engine: ChatEngineAPI;
    composerPortal?: React.RefObject<HTMLElement | null>;
    layoutId: string;
}> = ({ engine, composerPortal, layoutId }) => {
    const composer = (
        <ChatComposer
            input={engine.input}
            onInputChange={engine.setInput}
            attachments={engine.attachments}
            isGenerating={engine.isGenerating}
            isDragging={engine.isDragging}
            canSend={engine.canSend}
            showImagePicker={engine.showImagePicker}
            isRecording={engine.isRecording}
            isTranscribing={engine.isTranscribing}
            composerRef={engine.composerRef}
            inputRef={engine.inputRef}
            fileInputRef={engine.fileInputRef}
            promptHistory={engine.promptHistory}
            historyIndex={engine.historyIndex}
            navigateHistory={engine.navigateHistory}
            onSend={engine.sendMessage}
            onCancel={engine.handleCancel}
            onKeyDown={engine.handleKeyDown}
            onPaste={engine.handlePaste}
            onRemoveAttachment={engine.removeAttachment}
            onToggleRecording={engine.handleMicrophoneToggle}
            onFileInputChange={engine.handleFileInputChange}
            onDragEnter={engine.handleDragEnter}
            onDragLeave={engine.handleDragLeave}
            onDragOver={engine.handleDragOver}
            onDrop={engine.handleDrop}
            onOpenFilePicker={() => engine.fileInputRef.current?.click()}
            onOpenGallery={() => engine.setShowImagePicker(true)}
            onCloseGallery={() => engine.setShowImagePicker(false)}
            onPickerSelect={engine.handlePickerSelect}
            onPickerSelectSingle={(pic: any) => {
                engine.handlePickerSelect([pic]);
            }}
            fileContexts={engine.fileContexts}
            onRemoveFileContext={engine.removeFileContext}
        />
    );

    const bottomRef = useRef<HTMLDivElement | null>(null);
    const scrollContainerRef = engine.scrollRef;

    useEffect(() => {
        const el = scrollContainerRef.current;
        if (!el) return;

        const handleScroll = () => {
            const isAtBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 50;
            engine.isUserScrolledUpRef.current = !isAtBottom;
        };
        el.addEventListener('scroll', handleScroll, { passive: true });
        return () => el.removeEventListener('scroll', handleScroll);
    }, [scrollContainerRef, engine.isUserScrolledUpRef]);

    useEffect(() => {
        if (!engine.isUserScrolledUpRef.current) {
            bottomRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
        }
    }, [engine.messages, engine.isUserScrolledUpRef]);

    return (
        <div className="h-full w-full overflow-hidden flex flex-col min-h-0 min-w-0 border rounded-lg bg-background">
            <ResizablePanelGroup direction="vertical" autoSaveId={`${layoutId}-prompt-splitter`}>
                <ResizablePanel defaultSize={85} className="flex flex-col min-h-0">
                    <div
                        ref={scrollContainerRef}
                        className="flex-1 min-h-0 overflow-y-auto p-2 sm:p-4 space-y-3 sm:space-y-4"
                        data-testid="chat-messages"
                    >
                        {engine.messages.length === 0 ? (
                            <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-3">
                                <Bot className="h-10 w-10 sm:h-12 sm:w-12 opacity-30" />
                                <p className="text-sm text-center px-4">Send a message to start chatting</p>
                                <p className="text-xs opacity-60 text-center px-4">
                                    Using {engine.provider}/{engine.model} • Enter to send
                                </p>
                                <p className="text-xs opacity-40 text-center">
                                    Drop images or use 📎 to attach
                                </p>
                            </div>
                        ) : (
                            engine.messages
                                .filter(msg => msg.role !== 'tool')
                                .map(msg => (
                                    <MessageBubble
                                        key={msg.id}
                                        message={msg}
                                        onCancel={msg.isStreaming ? engine.handleCancel : undefined}
                                    />
                                ))
                        )}
                        <div ref={bottomRef} className="h-2 flex-shrink-0" />
                    </div>

                    {(() => {
                        const recent = engine.chatLogs
                            .filter(l => l.level === 'info')
                            .slice(-2);
                        if (!recent.length) return null;
                        return (
                            <div className="flex-shrink-0 border-t px-3 py-1 space-y-0.5 bg-muted/30 mt-auto">
                                {recent.map(l => (
                                    <p key={l.id} className="text-[11px] text-muted-foreground truncate leading-tight" title={l.message}>
                                        {l.message}
                                    </p>
                                ))}
                            </div>
                        );
                    })()}
                </ResizablePanel>

                {composerPortal?.current ? (
                    createPortal(composer, composerPortal.current)
                ) : (
                    <>
                        <ResizableHandle withHandle />
                        <ResizablePanel defaultSize={15} minSize={10} className="flex flex-col min-h-0">
                            {composer}
                        </ResizablePanel>
                    </>
                )}
            </ResizablePanelGroup>
        </div>
    );
};

export const sidebarProps = (engine: ChatEngineAPI) => ({
    provider: engine.provider,
    model: engine.model,
    onProviderChange: engine.setProvider,
    onModelChange: engine.setModel,
    systemPrompt: engine.systemPrompt,
    onSystemPromptChange: engine.setSystemPrompt,
    toolsEnabled: engine.toolsEnabled,
    onToolsEnabledChange: engine.setToolsEnabled,
    pageToolsEnabled: engine.pageToolsEnabled,
    onPageToolsEnabledChange: engine.setPageToolsEnabled,
    imageToolsEnabled: engine.imageToolsEnabled,
    onImageToolsEnabledChange: engine.setImageToolsEnabled,
    imageModel: engine.imageModel,
    onImageModelChange: engine.setImageModel,
    vfsToolsEnabled: engine.vfsToolsEnabled,
    onVfsToolsEnabledChange: engine.setVfsToolsEnabled,
    webSearchEnabled: engine.webSearchEnabled,
    onWebSearchEnabledChange: engine.setWebSearchEnabled,
    isGenerating: engine.isGenerating,
    messages: engine.messages,
    user: engine.user,
    chatLogs: engine.chatLogs,
    onClearLogs: () => engine.setChatLogs([]),
    lastApiMessages: engine.lastApiMessages,
    sessionId: engine.sessionId,
    sessions: engine.sessions,
    onNewSession: engine.handleNewSession,
    onLoadSession: engine.handleLoadSession,
    onDeleteSession: engine.handleDeleteSession,
    fileContexts: engine.fileContexts,
    addFileContext: engine.addFileContext,
    removeFileContext: engine.removeFileContext,
});
