export enum MessageType {
    USER = 'user',
    AI = 'ai',
    ASSISTANT_HELP = 'assistant-help',
    FINAL_REPORT = 'final-report',
    SENSITIVITY_REPORT = 'sensitivity-report',
    ANTIBIOTIC_INFO_REPORT = 'antibiotic-info-report',
    ERROR = 'error',
}

export interface ChatMessage {
    content: string;
    type: MessageType;
    data?: any;
    images?: LabImage[];
    timestamp: string;
}

export interface LabImage {
    id: string;
    fileName: string;
    mimeType: string;
    /** Data URL used for previews and to build inline payloads for the vision model. */
    dataUrl: string;
}

export type Role = "user" | "model";

export interface ConversationPart {
    text?: string;
    inlineData?: {
        mimeType: string;
        data: string;
    };
}

export interface UserMessage {
  role: "user";
  parts: ConversationPart[];
}

export interface AIMessage {
  role: "model";
  parts: ConversationPart[];
}

export interface IdentificationPossibility {
    bacteriumName: string;
    possibility: number;
}

export interface FinalReportData {
    identifications: IdentificationPossibility[];
    pathwaySummary: string;
    confirmation: string;
    clinicalInterpretation: string;
}

export interface SensitivityReportData {
    antibioticName: string;
    antibioticFamily: string;
    diameter?: number;
    mic?: string;
    sensitivity: 'Sensitive' | 'Intermediate' | 'Resistant';
    naturalResistance: string;
    correlation: string;
    recommendation: string;
}

export interface AntibioticInfo {
    name: string;
    family: string;
    purpose: string;
    naturalResistance: string;
}

export interface AntibioticInfoReportData {
    bacteriumName: string;
    antibiotics: AntibioticInfo[];
}


export interface AIResponse {
    thought: string;
    responseText: string;
    isFinalReport: boolean;
    finalReport?: FinalReportData;
    isSensitivityReport?: boolean;
    sensitivityReport?: SensitivityReportData;
    isAntibioticInfoReport?: boolean;
    antibioticInfoReport?: AntibioticInfoReportData;
    quickReplies: string[] | null;
}

export interface PrゼlЁvementInfo {
    id: string;
    type: string;
    count?: string;
}

export interface ChatSession {
    info: PrゼlЁvementInfo;
    messages: ChatMessage[];
    conversationHistory: Array<{role: Role, parts: ConversationPart[]}>;
    isFinished: boolean;
    createdAt: string;
}
