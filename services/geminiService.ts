import type { AIResponse, PrélèvementInfo, Role } from '../types';

/**
 * A generic fetch handler to communicate with the backend API.
 * @param endpoint The API endpoint to call (e.g., '/api/start-chat').
 * @param body The JSON body to send with the request.
 * @returns The JSON response from the server.
 * @throws An error if the network response is not OK.
 */
const fetchFromAPI = async <T>(endpoint: string, body: object): Promise<T> => {
    try {
        const response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });

        const data = await response.json();

        if (!response.ok) {
            // Use the error message from the server if available, otherwise a generic one.
            throw new Error(data.error || `Request to ${endpoint} failed with status ${response.status}`);
        }
        
        return data as T;

    } catch (error) {
        console.error(`Error fetching from ${endpoint}:`, error);
        // Re-throw the error so the UI layer can handle it.
        throw error;
    }
};


export const startChat = async (info: PrélèvementInfo, language: 'en' | 'fr'): Promise<AIResponse> => {
    return fetchFromAPI<AIResponse>('/api/start-chat', { info, language });
};

export const sendMessage = async (chatId: string, message: string): Promise<AIResponse> => {
    return fetchFromAPI<AIResponse>('/api/send-message', { chatId, message });
};

export const getAiHelp = async (conversationHistory: Array<{role: Role, parts: {text: string}[]}>, query: string, language: 'en' | 'fr'): Promise<string> => {
    const response = await fetchFromAPI<{ helpText: string }>('/api/help', { conversationHistory, query, language });
    return response.helpText || '';
};
