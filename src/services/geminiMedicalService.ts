import { GoogleGenerativeAI, HarmCategory, HarmBlockThreshold } from '@google/generative-ai';

export interface MedicalAnalysis {
  diagnosis?: {
    primary?: string;
    differentials?: string[];
    confidence?: number;
    notes?: string;
  };
  treatmentSuggestions?: Array<{
    name: string;
    urgency?: 'low' | 'medium' | 'high';
    rationale?: string;
    confidence?: number;
    evidence?: string[];
  }>;
  monitoring?: string[];
  patientFriendlySummary?: string; // short plain-language summary for patients
  suggestedNextSteps?: string[]; // concrete next actions (appointments, tests)
  riskAssessment?: Record<string, any>;
  overallConfidence?: number;
  [k: string]: any;
}

export class GeminiMedicalService {
  private genAI?: GoogleGenerativeAI;
  private model: any;
  private apiKey?: string;

  constructor() {
    // Use Vite-provided env directly
    this.apiKey = (import.meta as any).env?.VITE_GEMINI_API_KEY;

    console.log('🔍 Gemini API Key check:', {
      keyExists: !!this.apiKey,
      keyLength: this.apiKey?.length,
      keyPreview: this.apiKey ? `${this.apiKey.substring(0, 10)}...` : 'MISSING'
    });

    if (!this.apiKey) {
      console.warn('⚠️ Gemini API Key not found. Using mock mode.');
    } else {
      console.log('✅ Gemini API Key loaded successfully');
      // Initialize Google AI with the key, but don't crash on failure
      try {
        // @ts-ignore runtime types may vary
        this.genAI = new GoogleGenerativeAI(this.apiKey);
        this.model = this.genAI.getGenerativeModel({
          model: 'gemini-2.5-flash',
          generationConfig: { temperature: 0.1, maxOutputTokens: 2048 },
          safetySettings: [
            { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
            { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
            { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE },
            { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE }
          ]
        });
        console.log('✅ Gemini AI service initialized');
      } catch (error) {
        console.error('❌ Failed to initialize Gemini AI:', error);
      }
    }
  }

  private getMockAnalysis(): MedicalAnalysis {
    return {
      diagnosis: {
        primary: 'Simulated Analysis - Data Review Required',
        differentials: ['Rule out metastatic disease', 'Consider benign etiologies'],
        confidence: 0.7,
        notes: 'This is a fallback analysis generated because the real AI service was not available.'
      },
      treatmentSuggestions: [
        {
          name: 'Specialist consultation (Oncology)',
          urgency: 'high',
          rationale: 'Needed to interpret imaging and pathology and to establish a multidisciplinary plan',
          confidence: 0.75,
          evidence: ['Imaging findings', 'Elevated tumor markers']
        },
        {
          name: 'Start baseline labs and oncology panel',
          urgency: 'medium',
          rationale: 'Helps risk-stratify and guide treatment choices',
          confidence: 0.6,
          evidence: ['Standard of care recommendations']
        }
      ],
      monitoring: ['CBC every 2 weeks', 'CMP monthly', 'Imaging in 4-6 weeks'],
      patientFriendlySummary: 'The automated review suggests a likely concerning finding that needs specialist review. Please schedule a specialist appointment and bring your imaging and reports.',
      suggestedNextSteps: ['Schedule oncology consult within 1 week', 'Obtain pathology report and recent imaging', 'Start baseline blood tests'],
      riskAssessment: {
        recurrenceRisk: 'medium',
        toxicityRisk: 'medium'
      },
      overallConfidence: 0.7
    } as MedicalAnalysis;
  }

  async analyzeMedicalDocument(medicalText: string, userContext: any): Promise<MedicalAnalysis | { rawResponse: string; error?: string }> {
    console.log('🔄 Starting Gemini analysis...');

    if (!this.apiKey) {
      console.log('🔧 Using mock analysis (no API key)');
      return this.getMockAnalysis();
    }

    const startMarker = '<<JSON_START>>';
    const endMarker = '<<JSON_END>>';

    const prompt = `You are a specialist medical reviewer. Analyze the clinical document below for the patient described and produce a DETAILED JSON object between the markers ${startMarker} and ${endMarker}. The JSON should include at minimum: diagnosis (primary, differentials, confidence, notes), treatmentSuggestions (array with name, urgency, rationale, confidence, evidence[]), monitoring (array), patientFriendlySummary (short plain-language summary for the patient), suggestedNextSteps (concrete next actions), riskAssessment, and overallConfidence.

  Patient context: ${userContext ? JSON.stringify(userContext) : 'None provided'}

  DOCUMENT:
  ${medicalText}

  Respond ONLY with the JSON between the markers. After the markers, you may include a brief plain-language note for clinicians (optional). Example:
  ${startMarker}
  { "diagnosis": { "primary": "Stage II ER+ Breast Cancer", "differentials": [], "confidence": 0.9, "notes": "" }, "treatmentSuggestions": [{ "name": "Surgery", "urgency": "high", "rationale": "...", "confidence": 0.85, "evidence": [] }], "monitoring": ["Regular follow-ups"], "patientFriendlySummary": "...", "suggestedNextSteps": ["Refer to surgery"], "riskAssessment": {}, "overallConfidence": 0.85 }
  ${endMarker}`;

    try {
      console.log('🚀 Making real Gemini API call');
      const result = await this.model.generateContent(prompt);
      const response = await result.response;
      const text = typeof response?.text === 'function' ? await response.text() : String(response ?? '');

      console.log('📥 Raw Gemini response:', text);

      try {
        // Prefer explicit marker extraction
        let jsonString: string | null = null;
        if (text.includes(startMarker) && text.includes(endMarker)) {
          const start = text.indexOf(startMarker) + startMarker.length;
          const end = text.indexOf(endMarker, start);
          if (end > start) {
            jsonString = text.substring(start, end).trim();
          }
        }

        // Fallback to finding the first {...} block
        if (!jsonString) {
          const jsonMatch = text.match(/\{[\s\S]*\}/);
          if (jsonMatch) jsonString = jsonMatch[0];
        }

        if (!jsonString) {
          return { rawResponse: text, error: 'No JSON found in AI response' };
        }

        const parsed = JSON.parse(jsonString);
        // Normalize some keys for backwards compatibility
        if ((parsed as any).treatmentRecommendations && !(parsed as any).treatmentSuggestions) {
          (parsed as any).treatmentSuggestions = (parsed as any).treatmentRecommendations;
        }

        return parsed as MedicalAnalysis;
      } catch (parseError: any) {
        console.error('JSON parse error:', parseError);
        return { rawResponse: text, error: String(parseError?.message || parseError) };
      }

    } catch (error: any) {
      console.error('Gemini API call failed:', error);
      return this.getMockAnalysis();
    }
  }
}

export const geminiMedicalService = new GeminiMedicalService();

