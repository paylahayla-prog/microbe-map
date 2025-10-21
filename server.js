
require('dotenv').config();
const express = require('express');
const path = require('path');
const cors = require('cors');
const { GoogleGenAI } = require('@google/genai');
const { systemPromptEN, systemPromptFR, helpSystemPromptEN, helpSystemPromptFR } = require('./services/prompts.js');

if (!process.env.API_KEY) {
    console.warn("API_KEY environment variable is not set. The application might not work as expected.");
}

const app = express();
const PORT = process.env.PORT || 3001;
const API_TIMEOUT_MS = 30000; // 30 seconds
const CHAT_SESSION_TTL = 3600 * 1000; // 1 hour in milliseconds

const chatSessions = {}; // In-memory store for active chat sessions

// Middleware
app.use(cors());
app.use(express.json());

// Serve static assets securely
app.use('/dist', express.static(path.join(__dirname, 'dist')));
app.use('/i18n', express.static(path.join(__dirname, 'i18n')));


const getAi = () => {
    if (!process.env.API_KEY) {
        throw new Error("API_KEY is not configured on the server.");
    }
    return new GoogleGenAI({ apiKey: process.env.API_KEY });
}

const getSystemPrompt = (language) => (language === 'fr' ? systemPromptFR : systemPromptEN);
const getHelpSystemPrompt = (language) => (language === 'fr' ? helpSystemPromptFR : helpSystemPromptEN);

const handleAIResponse = async (apiCallPromise, res) => {
    const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('AI request timed out')), API_TIMEOUT_MS)
    );

    const response = await Promise.race([apiCallPromise, timeoutPromise]);
    
    const rawText = response.text ?? '';

    if (rawText.trim() === '') {
        return res.status(500).json({ error: 'AI returned an empty response.' });
    }
    
    let jsonString = rawText.trim();
    if (jsonString.startsWith('```json')) {
        jsonString = jsonString.substring(7, jsonString.length - 3).trim();
    }
    
    const firstBrace = jsonString.indexOf('{');
    const lastBrace = jsonString.lastIndexOf('}');

    if (firstBrace !== -1 && lastBrace > firstBrace) {
        jsonString = jsonString.substring(firstBrace, lastBrace + 1);
        try {
            const parsedResponse = JSON.parse(jsonString);
            return res.json(parsedResponse);
        } catch (jsonParseError) {
             console.warn("Extracted JSON-like string failed to parse. Will return raw text.", { error: jsonParseError.message, text: jsonString });
        }
    }

    const fallbackResponse = {
        thought: "Fallback due to response format error. The model's response was not valid JSON.",
        responseText: rawText,
        isFinalReport: false,
        isSensitivityReport: false,
        isAntibioticInfoReport: false,
        quickReplies: [],
    };
    res.json(fallbackResponse);
};


app.post('/api/start-chat', async (req, res) => {
    const { info, language } = req.body;
    if (!info || !info.id || !language) {
        return res.status(400).json({ error: 'Missing info or language in request body.' });
    }
    const chatId = info.id;

    try {
        const ai = getAi();
        const chat = ai.chats.create({
            model: 'gemini-2.5-pro',
            config: {
                systemInstruction: getSystemPrompt(language),
                responseMimeType: 'application/json',
            },
        });
        
        chatSessions[chatId] = { chat, lastAccessed: Date.now() };

        const initialMessageContent = `Start identification for Prélèvement ID: ${info.id}, Type: ${info.type}${info.count ? `, Colony Count: ${info.count}` : ''}.`;
        
        await handleAIResponse(chat.sendMessage({ message: initialMessageContent }), res);
    } catch (error) {
        console.error("Error in /api/start-chat:", error.message);
        if (error.message.includes('timed out')) {
            res.status(504).json({ error: "The AI is taking too long to respond. Please try starting a new session." });
        } else {
            res.status(500).json({ error: "Failed to initialize chat with AI." });
        }
    }
});


app.post('/api/send-message', async (req, res) => {
    const { chatId, message } = req.body;
    if (!chatId || !message) {
        return res.status(400).json({ error: 'Missing chatId or message in request body.' });
    }
    
    const session = chatSessions[chatId];
    if (!session) {
        return res.status(404).json({ error: `Chat session not found for ID: ${chatId}. Please start a new case.` });
    }

    session.lastAccessed = Date.now();
    
    try {
        await handleAIResponse(session.chat.sendMessage({ message }), res);
    } catch (error) {
        console.error(`Error in /api/send-message for chat ${chatId}:`, error.message);
        if (error.message.includes('timed out')) {
            res.status(504).json({ error: "The AI is taking too long to respond. This might be due to a very complex request. Please try simplifying your question or starting a new session." });
        } else {
            res.status(500).json({ error: "Failed to get response from AI." });
        }
    }
});


app.post('/api/help', async (req, res) => {
    const { conversationHistory, query, language } = req.body;
    if (!conversationHistory || !query || !language) {
        return res.status(400).json({ error: 'Missing required parameters for help request.' });
    }
    const helpConversation = [...conversationHistory, { role: "user", parts: [{ text: `HELP_QUERY: ${query}` }] }];

    try {
        const ai = getAi();
        const apiCallPromise = ai.models.generateContent({
            model: 'gemini-2.5-pro',
            contents: helpConversation,
            config: {
                systemInstruction: getHelpSystemPrompt(language),
            },
        });

        const timeoutPromise = new Promise((_, reject) =>
            setTimeout(() => reject(new Error('AI help request timed out')), API_TIMEOUT_MS)
        );

        const response = await Promise.race([apiCallPromise, timeoutPromise]);

        res.json({ helpText: response.text ?? '' });
    } catch (error) {
        console.error("Error calling Gemini API for help:", error.message);
        if (error.message.includes('timed out')) {
             res.status(504).json({ error: "The AI help request took too long to respond." });
        } else {
            res.status(500).json({ error: "Failed to get help from AI." });
        }
    }
});

// Fallback to serve index.html for any other request that is not an API call or a static file
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// Cleanup interval for inactive sessions
setInterval(() => {
    const now = Date.now();
    for (const chatId in chatSessions) {
        if (now - chatSessions[chatId].lastAccessed > CHAT_SESSION_TTL) {
            console.log(`Cleaning up inactive chat session: ${chatId}`);
            delete chatSessions[chatId];
        }
    }
}, CHAT_SESSION_TTL / 2); // Check every 30 minutes


app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});