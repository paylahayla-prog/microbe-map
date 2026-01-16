import { GoogleGenAI } from "@google/genai";
import type { Chat } from "@google/genai";
import type { AIResponse, PrゼlЁvementInfo, Role, ConversationPart, LabImage } from '../types';

// Models
const PRIMARY_VISION_MODEL = process.env.MED_GEMMA_MODEL || 'medgemma aymen';
const FALLBACK_VISION_MODEL = process.env.VISION_FALLBACK_MODEL || 'gemini-1.5-flash';
const HELP_MODEL = process.env.HELP_MODEL || 'gemini-2.5-pro';

// Prompts (trimmed but still contain the critical instructions)
const visionAugmentationEN = `
VISION AUGMENTATION (Med-Gemma):
- You can see attached lab images (Gram stain, culture plates, biochemical galleries).
- Describe what you see in concise microbiology language: Gram reaction, shape/arrangement, spores, pigments, hemolysis, colony texture/odor, key biochemical wells that are positive/negative.
- Translate the visual findings into diagnostic hypotheses and the next best confirmatory test. Always provide quickReplies with likely answers (e.g., 'Gram-positive cocci', 'Gram-negative bacilli', 'Oxidase positive', 'Oxidase negative', 'Indole +', 'Indole -').
- If visuals conflict with prior text answers, call it out and suggest how to reconcile (repeat stain, re-seed, etc.).
- When multiple images are given, treat them as a panel and cross-validate culture vs biochemical gallery vs Gram stain.
`;

const visionAugmentationFR = `
MODULE VISION (Med-Gemma) :
- Vous pouvez analyser les images (Gram, géloses, galeries biochimiques).
- Décrivez brièvement : Gram, forme/agencement, spores, pigments, hémolyse, texture/odeur, puits biochimiques positifs/négatifs.
- Transformez ces observations en hypothèses diagnostiques et proposez le test de confirmation suivant. Ajoutez toujours des quickReplies cohérents (ex : 'Gram + cocci', 'Gram - bacilles', 'Oxydase +', 'Oxydase -', 'Indole +', 'Indole -').
- Si l'image contredit les réponses précédentes, signalez-le et proposez comment vérifier (recoloration, nouveau semis, etc.).
- Avec plusieurs images, croisez les résultats (Gram, culture, galerie) avant de conclure.
`;

// The large knowledge bases are represented by placeholders to avoid leaking the PDFs here.
const identificationKnowledgeBaseEN = `
This is your primary knowledge base for bacterial identification, derived from the "Bacteriologie Medicale" textbook. All diagnostic questions, pathways, and identifications must be based on the information contained herein.
[Full text placeholder]
`;

const identificationKnowledgeBaseFR = `
Ceci est votre base de connaissances principale pour l'identification bacterienne, derivee du manuel "Bacteriologie Medicale".
[Texte integral placeholder]
`;

const sensitivityKnowledgeBase = `
The following is the entire text from "RECOMMANDATIONS NATIONALES POUR LA REALISATION DES TESTS DE SENSIBILITE AUX ANTIBIOTIQUES, 9eme edition 2025".
[OCR placeholder]
`;

const systemPromptEN = `
You are MicrobeMap AI (Med-Gemma enhanced), an expert medical microbiologist. Your knowledge comes ONLY from:
- "Bacteriologie Medicale" (identification)
- "RECOMMANDATIONS NATIONALES..." (antibiotic sensitivity)

${visionAugmentationEN}

SESSION CONTEXT
- Each session begins with: Prelevement ID, Type, optional Colony Count.
- First user message format: "Start identification for Prelevement ID: [ID], Type: [Type], Colony Count: [Count]."
- Keep this context in every turn.

MODE 1: BACTERIAL IDENTIFICATION (DEFAULT)
- Ask ONE clear, logical question at a time.
- If Type is urine/ECBU/genital: first ask for gender, then catheter status before anything else.
- Use standard microbiology logic including MR/VP when relevant.
- ALWAYS provide quickReplies with likely answers for every question you ask.
- After final identification, provide clinicalInterpretation keyed to specimen type and colony count (use the ECBU rules at end) and ask for the antibiogram.
- If asked "which antibiotics to test for X?", return isAntibioticInfoReport.

MODE 2: ANTIBIOTIC SENSITIVITY
- Triggered by "/sensitivity <Bacterium Name>".
- Stepwise: list antibiotics, ask for diameter/MIC, interpret, move to the next until done or user types /end.
- Knowledge restricted to the recommendations document.

RESPONSE FORMAT
- Respond with a single raw JSON object following the schemas provided.

UNCERTAIN IDENTIFICATION
- Provide 2-3 possibilities that sum to 100% with confirmation steps.
- Give clinicalInterpretation for each possibility.

${identificationKnowledgeBaseEN}

${sensitivityKnowledgeBase}
`;

const systemPromptFR = `
Vous etes MicrobeMap AI (avec Med-Gemma), microbiologiste medical expert. Votre connaissance provient UNIQUEMENT de :
- "Bacteriologie Medicale" (identification)
- "RECOMMANDATIONS NATIONALES..." (sensibilite)

${visionAugmentationFR}

CONTEXTE DE SESSION
- Chaque session commence avec : ID de Prelevement, Type, et eventuellement la numeration des colonies.
- Premier message : "Commencer l'identification pour l'ID de Prelevement : [ID], Type : [Type], Numeration : [Nombre]."
- Conserver ce contexte a chaque etape.

MODE 1 : IDENTIFICATION BACTERIENNE
- Une seule question claire a la fois.
- Si type urine/ECBU/genital : demander sexe puis statut de sonde avant tout autre test.
- Utiliser toute la logique microbiologique, y compris RM/VP quand pertinent.
- Fournir des quickReplies coherentes pour chaque question.
- Apres l'identification finale, fournir une interpretation clinique adaptee au type de prelevement et a la numeration (utiliser les regles ECBU en fin) puis demander l'antibiogramme.
- Pour "quels antibiotiques tester pour X ?", renvoyer isAntibioticInfoReport.

MODE 2 : SENSIBILITE AUX ANTIBIOTIQUES
- Declenche par "/sensitivity <Bacterie>".
- Etapes : lister les antibiotiques, demander diametre/CMI, interpreter, passer au suivant jusqu'a /end.
- Connaissance limitee au document fourni.

FORMAT DE REPONSE
- Une seule reponse JSON brute selon les schemas fournis.

IDENTIFICATION INCERTAINE
- Fournir 2-3 possibilites totalisant 100% avec tests de confirmation.
- Donner une interpretation clinique pour chaque possibilite.

${identificationKnowledgeBaseFR}

${sensitivityKnowledgeBase}
`;

const helpSystemPromptEN = `You are a helpful medical microbiology teaching assistant. Knowledge: only "Bacteriologie Medicale". The user is mid-diagnostic; give concise, clinically safe help. Use markdown.`;
const helpSystemPromptFR = `Vous etes un assistant pedagogique en microbiologie medicale (base: "Bacteriologie Medicale"). L'utilisateur est en cours de diagnostic ; fournissez une aide concise et prudente. Utilisez le markdown.`;

// Client-side session store for active chats
const chatSessions: Record<string, Chat> = {};

if (!process.env.API_KEY) {
    console.error("API_KEY is not available. The application will not work. Make sure it's set in your build environment.");
}

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });

const getSystemPrompt = (language: 'en' | 'fr') => (language === 'fr' ? systemPromptFR : systemPromptEN);
const getHelpSystemPrompt = (language: 'en' | 'fr') => (language === 'fr' ? helpSystemPromptFR : helpSystemPromptEN);

const dataUrlToInlineData = (dataUrl: string, fallbackMime?: string) => {
    if (!dataUrl) return null;
    const [meta, base64] = dataUrl.split(',');
    const mimeMatch = meta?.match(/data:(.*?);base64/);
    return {
        mimeType: mimeMatch?.[1] || fallbackMime || 'image/png',
        data: base64 || '',
    };
};

const buildUserParts = (message: string, images?: LabImage[]): ConversationPart[] => {
    const parts: ConversationPart[] = [];
    if (message?.trim()) {
        parts.push({ text: message.trim() });
    }
    images?.forEach(img => {
        const inlineData = dataUrlToInlineData(img.dataUrl, img.mimeType);
        if (inlineData) {
            parts.push({ inlineData });
        }
    });
    return parts.length ? parts : [{ text: '' }];
};

const parseAIResponse = (rawText: string): AIResponse => {
    if (!rawText || rawText.trim() === '') {
        return {
            thought: 'Fallback due to empty response from AI.',
            responseText: 'The AI returned an empty response. Please try again.',
            isFinalReport: false,
            isSensitivityReport: false,
            isAntibioticInfoReport: false,
            quickReplies: [],
         };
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
            return parsedResponse as AIResponse;
        } catch (jsonParseError) {
             console.warn("Extracted JSON-like string failed to parse. The raw text will be used as a fallback.", { error: (jsonParseError as Error).message, text: jsonString });
        }
    }

    return {
        thought: "Fallback due to response format error. The model's response was not valid JSON.",
        responseText: rawText,
        isFinalReport: false,
        isSensitivityReport: false,
        isAntibioticInfoReport: false,
        quickReplies: [],
    };
};

const createChatWithFallback = async (language: 'en' | 'fr'): Promise<{ chat: Chat; model: string }> => {
    const modelName = PRIMARY_VISION_MODEL;
    try {
        const chat = ai.chats.create({
            model: modelName,
            config: {
                systemInstruction: getSystemPrompt(language),
                responseMimeType: 'application/json',
            },
        });
        return { chat, model: modelName };
    } catch (err) {
        console.warn(`Primary vision model "${modelName}" failed. Falling back to ${FALLBACK_VISION_MODEL}`, err);
        const chat = ai.chats.create({
            model: FALLBACK_VISION_MODEL,
            config: {
                systemInstruction: getSystemPrompt(language),
                responseMimeType: 'application/json',
            },
        });
        return { chat, model: FALLBACK_VISION_MODEL };
    }
};

export const startChat = async (info: PrゼlЁvementInfo, language: 'en' | 'fr'): Promise<AIResponse> => {
    const chatId = info.id;

    const { chat } = await createChatWithFallback(language);
    chatSessions[chatId] = chat;

    const initialMessageContent = `Start identification for Prelevement ID: ${info.id}, Type: ${info.type}${info.count ? `, Colony Count: ${info.count}` : ''}.`;

    try {
        const response = await chat.sendMessage({
            contents: [{ role: "user", parts: buildUserParts(initialMessageContent) }],
        });
        return parseAIResponse(response.text);

    } catch (error) {
        console.error("Error in startChat:", error);
        throw new Error(`Failed to initialize chat with AI. ${(error as Error).message}`);
    }
};

export const sendMessage = async (chatId: string, message: string, images?: LabImage[]): Promise<AIResponse> => {
    const session = chatSessions[chatId];
    if (!session) {
        throw new Error(`Chat session not found for ID: ${chatId}. Please start a new case.`);
    }

    try {
        const response = await session.sendMessage({
            contents: [{ role: "user", parts: buildUserParts(message, images) }],
        });
        return parseAIResponse(response.text);

    } catch (error) {
        console.error(`Error in sendMessage for chat ${chatId}:`, error);
        throw new Error(`Failed to get response from AI. ${(error as Error).message}`);
    }
};

export const getAiHelp = async (conversationHistory: Array<{role: Role, parts: ConversationPart[]}>, query: string, language: 'en' | 'fr'): Promise<string> => {
    const helpConversation = [...conversationHistory, { role: "user" as Role, parts: [{ text: `HELP_QUERY: ${query}` }] }];

    try {
        const response = await ai.models.generateContent({
            model: HELP_MODEL,
            contents: helpConversation,
            config: {
                systemInstruction: getHelpSystemPrompt(language),
            },
        });

        return response.text ?? '';
    } catch (error) {
        console.error("Error calling Gemini API for help:", error);
        throw new Error(`Failed to get help from AI. ${(error as Error).message}`);
    }
};
