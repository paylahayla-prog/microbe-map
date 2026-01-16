import React, { useRef, useState } from 'react';
import { useLanguage } from '../contexts/LanguageContext';
import type { LabImage } from '../types';

interface InputAreaProps {
    onSendMessage: (text: string, images?: LabImage[]) => void;
    quickReplies: string[];
    isDisabled: boolean;
}

const UploadIcon: React.FC = () => (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-1M16 12l-4-4m0 0-4 4m4-4v12" />
    </svg>
);

const SendIcon: React.FC = () => (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" transform="rotate(90)">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
    </svg>
);

export const InputArea: React.FC<InputAreaProps> = ({ onSendMessage, quickReplies, isDisabled }) => {
    const [inputValue, setInputValue] = useState('');
    const [selectedImages, setSelectedImages] = useState<LabImage[]>([]);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const { t } = useLanguage();

    const toDataUrl = (file: File): Promise<string> => {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
    };

    const handleFiles = async (files: FileList | null) => {
        if (!files || files.length === 0) return;
        const newImages: LabImage[] = [];

        for (const file of Array.from(files)) {
            const dataUrl = await toDataUrl(file);
            newImages.push({
                id: `${Date.now()}-${file.name}`,
                fileName: file.name,
                mimeType: file.type || 'image/jpeg',
                dataUrl,
            });
        }
        setSelectedImages(prev => [...prev, ...newImages]);
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const handleRemoveImage = (id: string) => {
        setSelectedImages(prev => prev.filter(img => img.id !== id));
    };

    const handleSend = () => {
        if (!inputValue.trim() && selectedImages.length === 0) return;
        onSendMessage(inputValue, selectedImages);
        setInputValue('');
        setSelectedImages([]);
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const handleQuickReply = (reply: string) => {
        onSendMessage(reply, selectedImages);
        setSelectedImages([]);
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            handleSend();
        }
    };

    return (
        <div className="p-4 border-t border-[#30363d] bg-[#0d1117]/95 backdrop-blur">
            <div className="flex flex-wrap gap-2 mb-3 overflow-x-auto">
                {quickReplies.map((reply, index) => (
                    <button
                        key={index}
                        onClick={() => handleQuickReply(reply)}
                        className="transition-all duration-200 ease-in-out bg-[#21262d] border border-[#30363d] text-sm text-gray-300 py-1 px-3 rounded-full hover:bg-[#30363d] hover:border-[#8b949e] disabled:opacity-50"
                        disabled={isDisabled}
                    >
                        {reply}
                    </button>
                ))}
            </div>
            {selectedImages.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-3">
                    {selectedImages.map(image => (
                        <div key={image.id} className="relative w-20 h-20 rounded-lg overflow-hidden border border-[#30363d] bg-[#161b22]">
                            <img src={image.dataUrl} alt={image.fileName} className="object-cover w-full h-full" />
                            <button
                                type="button"
                                onClick={() => handleRemoveImage(image.id)}
                                className="absolute top-1 right-1 bg-black/60 text-white rounded-full w-6 h-6 flex items-center justify-center text-xs hover:bg-black/80"
                                aria-label={`Remove ${image.fileName}`}
                            >
                                ×
                            </button>
                        </div>
                    ))}
                </div>
            )}
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex-1 flex gap-2">
                    <input
                        type="text"
                        value={inputValue}
                        onChange={(e) => setInputValue(e.target.value)}
                        onKeyDown={handleKeyDown}
                        className="w-full p-3 bg-[#0d1117] border border-[#30363d] rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500 text-white disabled:opacity-50 disabled:cursor-not-allowed"
                        placeholder={isDisabled ? t('input.placeholderDisabled') : t('input.placeholder')}
                        disabled={isDisabled}
                    />
                    <button
                        type="button"
                        onClick={handleSend}
                        className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold p-3 rounded-lg flex-shrink-0 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        disabled={isDisabled || (!inputValue.trim() && selectedImages.length === 0)}
                        aria-label="Send message"
                    >
                        <SendIcon />
                    </button>
                </div>
                <div className="flex items-center gap-2">
                    <input
                        ref={fileInputRef}
                        id="lab-image-upload"
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => handleFiles(e.target.files)}
                        disabled={isDisabled}
                    />
                    <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex items-center gap-2 px-3 py-2 rounded-lg border border-[#30363d] bg-[#161b22] text-sm text-gray-300 hover:bg-[#1f2530] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        disabled={isDisabled}
                    >
                        <UploadIcon />
                        {t('input.addImage')}
                    </button>
                    <span className="text-xs text-gray-500 hidden md:inline">
                        {t('input.imageHint')}
                    </span>
                </div>
            </div>
        </div>
    );
};
