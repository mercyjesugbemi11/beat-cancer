import { databaseService } from './database';

export interface AIAnalysis {
  diagnosis: string;
  confidence: number;
  biomarkers: string[];
  treatmentRecommendations: TreatmentRecommendation[];
  riskAssessment: RiskAssessment;
  nccnGuidelineMatches: string[];
}

export interface TreatmentRecommendation {
  type: 'chemotherapy' | 'radiation' | 'surgery' | 'immunotherapy' | 'targeted_therapy';
  name: string;
  rationale: string;
  evidenceLevel: 'high' | 'medium' | 'low';
  priority: 'high' | 'medium' | 'low';
}

export interface RiskAssessment {
  recurrenceRisk: number;
  sideEffectRisk: number;
  overallPrognosis: 'excellent' | 'good' | 'fair' | 'poor';
}

class AIAnalysisService {
  async analyzeMedicalRecord(medicalRecordId: string, userId: string): Promise<AIAnalysis> {
    // Get medical record data
    const record = await databaseService.getMedicalRecord(medicalRecordId);

    // Simulate AI analysis - in production, integrate with real AI services
    // like Google Healthcare AI, AWS Comprehend Medical, or custom ML models
    const analysis = await this.simulateAIAnalysis(record, userId);

    // Store analysis in database
    await databaseService.storeAIAnalysis({
      medical_record_id: medicalRecordId,
      user_id: userId,
      analysis_type: 'diagnosis',
      findings: analysis as unknown as Record<string, unknown>,
      confidence_score: analysis.confidence,
      recommendations: analysis.treatmentRecommendations as unknown as Record<string, unknown>[],
    });

    // Generate care plan tasks from analysis
    await this.generateCarePlanFromAnalysis(analysis, userId);

    return analysis;
  }

  private async simulateAIAnalysis(record: any, userId: string): Promise<AIAnalysis> {
    // Get user profile for context
    const userProfile: any = await databaseService.getUserProfile(userId);

    // This is a simulation - replace with actual AI integration
    return {
      diagnosis: `Stage ${userProfile?.cancer_stage ?? 'N/A'} ${userProfile?.cancer_type ?? 'unspecified'}`,
      confidence: 0.87,
      biomarkers: ['ER+', 'PR+', 'HER2-'], // Example for breast cancer
      treatmentRecommendations: [
        {
          type: 'chemotherapy',
          name: 'AC-T Protocol',
          rationale: 'Standard of care for your cancer stage and type based on NCCN guidelines',
          evidenceLevel: 'high',
          priority: 'high',
        },
        {
          type: 'targeted_therapy',
          name: 'Hormone Therapy',
          rationale: 'Recommended for hormone receptor-positive breast cancer',
          evidenceLevel: 'high',
          priority: 'medium',
        },
      ],
      riskAssessment: {
        recurrenceRisk: 0.15,
        sideEffectRisk: 0.3,
        overallPrognosis: 'good',
      },
      nccnGuidelineMatches: [
        'NCCN Breast Cancer v4.2024',
        'NCCN Survivorship Guidelines',
        'NCCN Supportive Care Guidelines',
      ],
    };
  }

  private async generateCarePlanFromAnalysis(analysis: AIAnalysis, userId: string) {
    const tasks: Array<any> = [];

    // Generate tasks from treatment recommendations
    for (const treatment of analysis.treatmentRecommendations) {
      tasks.push({
        title: `${treatment.type}: ${treatment.name}`,
        description: `Recommended treatment: ${treatment.rationale}`,
        category: 'treatment',
        status: 'upcoming',
        priority: treatment.priority,
      });
    }

    // Generate monitoring tasks
    tasks.push({
      title: 'Follow-up Imaging',
      description: 'CT scan to monitor treatment response',
      category: 'test',
      status: 'upcoming',
      priority: 'medium',
    });

    // Generate lifestyle tasks
    tasks.push({
      title: 'Nutrition Consultation',
      description: 'Meet with oncology nutritionist to optimize diet during treatment',
      category: 'lifestyle',
      status: 'upcoming',
      priority: 'medium',
    });

    // Save all tasks
    for (const task of tasks) {
      // databaseService.createCarePlanTask accepts (userId, task)
      await databaseService.createCarePlanTask(userId, task as any);
    }
  }
}

export const aiAnalysisService = new AIAnalysisService();
