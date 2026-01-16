import React, { useState, useCallback, useEffect } from 'react';
import { Header } from './components/Header';
import { ChatWindow } from './components/ChatWindow';
import { InputArea } from './components/InputArea';
import { startChat, sendMessage, getAiHelp } from './services/geminiService';
import type { ChatSession, Role, PrゼlЁvementInfo, ChatMessage, LabImage, ConversationPart } from './types';
import { MessageType } from './types';
import { NewChatForm } from './components/NewChatForm';
import { HistorySidebar } from './components/HistorySidebar';
import { useLanguage } from './contexts/LanguageContext';

const shouldOpenSidebar = () => {
    if (typeof window === 'undefined') return true;
    return window.innerWidth >= 1024; // keep open on desktop, overlay on mobile/tablet
};

const dataUrlToInlineData = (dataUrl?: string, fallbackMime?: string) => {
    if (!dataUrl) return null;
    const [meta, base64] = dataUrl.split(',');
    const mimeMatch = meta?.match(/data:(.*?);base64/);
    return {
        mimeType: mimeMatch?.[1] || fallbackMime || 'image/png',
        data: base64 || '',
    };
};

const buildUserParts = (textInput: string, images?: LabImage[]): ConversationPart[] => {
    const parts: ConversationPart[] = [];
    if (textInput?.trim()) {
        parts.push({ text: textInput.trim() });
    }
    images?.forEach(img => {
        const inlineData = dataUrlToInlineData(img.dataUrl, img.mimeType);
        if (inlineData) {
            parts.push({ inlineData });
        }
    });
    return parts.length ? parts : [{ text: '' }];
};

const App: React.FC = () => {
    const { language } = useLanguage();
    const [chats, setChats] = useState<Record<string, ChatSession>>(() => {
        try {
            const savedChats = localStorage.getItem('microbeMapChats');
            return savedChats ? JSON.parse(savedChats) : {};
        } catch (error) {
            return {};
        }
    });
    const [activeChatId, setActiveChatId] = useState<string | null>(() => {
         const savedId = localStorage.getItem('microbeMapActiveChatId');
         return savedId || null;
    });
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [quickReplies, setQuickReplies] = useState<string[]>([]);
    const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(shouldOpenSidebar());
    
    const activeChat = activeChatId ? chats[activeChatId] : null;

    useEffect(() => {
        try {
            localStorage.setItem('microbeMapChats', JSON.stringify(chats));
            if(activeChatId) {
                localStorage.setItem('microbeMapActiveChatId', activeChatId);
            } else {
                 localStorage.removeItem('microbeMapActiveChatId');
            }
        } catch (error) {
            console.error("Failed to save chats to localStorage:", error);
        }
    }, [chats, activeChatId]);
    
    const updateActiveChat = (updater: (chat: ChatSession) => ChatSession) => {
        if (!activeChatId) return;
        setChats(prev => ({
            ...prev,
            [activeChatId]: updater(prev[activeChatId])
        }));
    };

    const handleStartChat = useCallback(async (info: PrゼlЁvementInfo) => {
        if (chats[info.id]) {
            alert("A case with this PrゼlЁvement ID already exists.");
            return;
        }
        setIsLoading(true);
        setQuickReplies([]);

        const initialUserMessageContent = `Start identification for PrゼlЁvement ID: ${info.id}, Type: ${info.type}${info.count ? `, Colony Count: ${info.count}` : ''}.`;
        
        const newChat: ChatSession = {
            info,
            messages: [],
            conversationHistory: [{ role: "user", parts: [{ text: initialUserMessageContent }] }],
            isFinished: false,
            createdAt: new Date().toISOString(),
        };
        
        setChats(prev => ({ ...prev, [info.id]: newChat }));
        setActiveChatId(info.id);
        if (!isSidebarOpen && shouldOpenSidebar()) setIsSidebarOpen(true);

        try {
            const response = await startChat(info, language);
            const aiTimestamp = new Date().toISOString();

            const updatedChat: ChatSession = {
                ...newChat,
                messages: [{ content: response.responseText, type: MessageType.AI, timestamp: aiTimestamp }],
                conversationHistory: [
                    ...newChat.conversationHistory,
                    { role: "model", parts: [{ text: JSON.stringify(response) }] }
                ]
            };
            
            setChats(prev => ({ ...prev, [info.id]: updatedChat }));
            setQuickReplies(response.quickReplies || []);

        } catch (error) {
            console.error("Failed to get initial AI response:", error);
            const errorTimestamp = new Date().toISOString();
            const errorChat: ChatSession = {
                ...newChat,
                messages: [{ content: `Error: Could not start the session. ${error.message}`, type: MessageType.ERROR, timestamp: errorTimestamp }]
            };
            setChats(prev => ({ ...prev, [info.id]: errorChat }));
        } finally {
            setIsLoading(false);
        }
    }, [chats, isSidebarOpen, language]);
    
    const handleSendMessage = useCallback(async (textInput: string, images: LabImage[] = []) => {
        if ((!textInput.trim() && images.length === 0) || isLoading || !activeChat || !activeChatId) return;
        
        const newUserMessage: ChatMessage = { content: textInput || '[Image upload]', type: MessageType.USER, images, timestamp: new Date().toISOString() };
        const userParts = buildUserParts(textInput, images);
        const updatedHistory = [...activeChat.conversationHistory, { role: "user" as Role, parts: userParts }];

        updateActiveChat(chat => ({ ...chat, messages: [...chat.messages, newUserMessage], conversationHistory: updatedHistory }));

        if (textInput.toLowerCase().startsWith('/ai ')) {
            const query = textInput.substring(4).trim();
            setIsLoading(true);
            try {
                const helpText = await getAiHelp(updatedHistory, query, language);
                const helpTimestamp = new Date().toISOString();
                updateActiveChat(chat => ({...chat, messages: [...chat.messages, {content: helpText, type: MessageType.ASSISTANT_HELP, timestamp: helpTimestamp}]}));
            } catch (error) {
                console.error("AI Help Error:", error);
                const errorHelpTimestamp = new Date().toISOString();
                 updateActiveChat(chat => ({...chat, messages: [...chat.messages, {content: "Sorry, I couldn't process the help request.", type: MessageType.ERROR, timestamp: errorHelpTimestamp}]}));
            } finally {
                setIsLoading(false);
            }
            return;
        }
        
        setIsLoading(true);
        setQuickReplies([]);
        
        try {
            const response = await sendMessage(activeChatId, textInput, images);
            const aiTimestamp = new Date().toISOString();
            
            updateActiveChat(chat => ({
                ...chat,
                conversationHistory: [...updatedHistory, { role: "model", parts: [{ text: JSON.stringify(response) }] }],
                messages: [
                    ...chat.messages,
                    ...(response.isFinalReport ? [{ content: response.responseText, type: MessageType.AI, timestamp: aiTimestamp }, { content: "Final Report", type: MessageType.FINAL_REPORT, data: response.finalReport, timestamp: aiTimestamp }] : []),
                    ...(response.isSensitivityReport ? [...(response.sensitivityReport ? [{ content: "Sensitivity Report", type: MessageType.SENSITIVITY_REPORT, data: response.sensitivityReport, timestamp: aiTimestamp }] : []), { content: response.responseText, type: MessageType.AI, timestamp: aiTimestamp }] : []),
                    ...(response.isAntibioticInfoReport ? [{ content: response.responseText, type: MessageType.AI, timestamp: aiTimestamp }, { content: "Antibiotic Info", type: MessageType.ANTIBIOTIC_INFO_REPORT, data: response.antibioticInfoReport, timestamp: aiTimestamp }] : []),
                    ...(!response.isFinalReport && !response.isSensitivityReport && !response.isAntibioticInfoReport ? [{ content: response.responseText, type: MessageType.AI, timestamp: aiTimestamp }] : [])
                ]
            }));

            setQuickReplies(response.quickReplies || []);

        } catch (error) {
            console.error("Failed to process user input:", error);
            const errorTimestamp = new Date().toISOString();
            updateActiveChat(chat => ({
                ...chat,
                messages: [...chat.messages, { content: `There was an issue interpreting the AI's response: ${error.message}. Please try again.`, type: MessageType.ERROR, timestamp: errorTimestamp }],
                conversationHistory: activeChat.conversationHistory // Revert history on error
            }));
        } finally {
            setIsLoading(false);
        }

    }, [isLoading, activeChat, activeChatId, language]);

    const handleNewChat = () => setActiveChatId(null);
    const handleSelectChat = (id: string) => setActiveChatId(id);
    const handleDeleteChat = (id: string) => {
        const sortedChatIds = Object.values(chats)
            .sort((a: ChatSession, b: ChatSession) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            .map((c: ChatSession) => c.info.id);
        const deletedIndex = sortedChatIds.indexOf(id);

        setChats(prev => {
            const newChats = { ...prev };
            delete newChats[id];
            return newChats;
        });

        if (activeChatId === id) {
            const remainingIds = sortedChatIds.filter(chatId => chatId !== id);
            if (remainingIds.length > 0) {
                const newIndex = Math.min(deletedIndex, remainingIds.length - 1);
                setActiveChatId(remainingIds[newIndex]);
            } else {
                setActiveChatId(null);
            }
        }
    };

    return (
        <div className="min-h-screen bg-[#0d1117] text-gray-300">
            <div className="mx-auto w-full max-w-7xl px-3 sm:px-4 lg:px-6 py-3 lg:py-4">
                <div className="flex flex-col lg:flex-row gap-3 h-[calc(100vh-1.5rem)] lg:h-[calc(100vh-2rem)]">
                    <HistorySidebar 
                        isSidebarOpen={isSidebarOpen}
                        chats={chats}
                        activeChatId={activeChatId}
                        onNewChat={handleNewChat}
                        onSelectChat={handleSelectChat}
                        onDeleteChat={handleDeleteChat}
                    />
                    <div className="flex-1 flex flex-col min-h-0 bg-[#0f141b] border border-[#30363d] rounded-xl shadow-2xl overflow-hidden">
                        <Header 
                            info={activeChat?.info} 
                            isFinished={activeChat?.isFinished}
                            onToggleSidebar={() => setIsSidebarOpen(prev => !prev)} 
                        />
                        {!activeChat ? (
                            <NewChatForm onStart={handleStartChat} />
                        ) : (
                            <>
                               <ChatWindow messages={activeChat.messages} isLoading={isLoading} />
                               <InputArea
                                    onSendMessage={handleSendMessage}
                                    quickReplies={quickReplies}
                                    isDisabled={isLoading || activeChat.isFinished}
                                />
                            </>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default App;
