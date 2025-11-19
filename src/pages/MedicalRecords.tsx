import React, { useState, useEffect, useRef } from 'react';
import { Upload, FileText, Image as ImageIcon, CheckCircle, Loader, Sparkles, Calendar, FolderOpen, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { databaseService } from '../services/database';
import { geminiService, MedicalAnalysis, TreatmentPlan } from '../services/geminiService';

interface MedicalRecord {
  id: string;
  name: string;
  file_type: string;
  category: string;
  upload_date: string;
  analyzed: boolean;
  file_url?: string;
  analysis?: MedicalAnalysis;
  treatment_plans?: TreatmentPlan[];
  kanban?: any;
}

const MedicalRecords: React.FC = () => {
  const { user } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const [announce, setAnnounce] = useState('');
  const [records, setRecords] = useState<MedicalRecord[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedAnalysisId, setSelectedAnalysisId] = useState<string | null>(null);
  const [selectedAnalysisRecord, setSelectedAnalysisRecord] = useState<any | null>(null);
  const [showAnalysisModal, setShowAnalysisModal] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);

  useEffect(() => {
    if (user?.id) {
      loadRecords(user.id);
    }
  }, [user]);

  const loadRecords = async (userId: string) => {
    try {
      const data = await databaseService.getMedicalRecords(userId);
      // If DB did not include persisted analysis, fall back to any locally cached analysis
      const hydrated = data.map((r: MedicalRecord) => {
        // If the DB stored the analysis under analysis_data, normalize it to `analysis` for UI
        const asAny = r as any;
        if (!r.analysis && asAny.analysis_data) {
          return { ...r, analysis: asAny.analysis_data, analyzed: true };
        }

        if (!r.analysis) {
          try {
            const cached = window.localStorage.getItem(`medical_record_analysis_${r.id}`);
            if (cached) {
              const parsed = JSON.parse(cached);
              return { ...r, analysis: parsed.analysis, analyzed: true };
            }
          } catch (err) {
            // ignore localStorage parse errors
          }
        }

        return r;
      });

      setRecords(hydrated);
    } catch (error) {
      console.error('Error loading records:', error);
    }
  };

  const categories = ['All', 'Pathology', 'Radiology', 'Clinical Notes', 'Lab Results', 'Other'];

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFiles(e.dataTransfer.files);
    }
  };

  const handleFiles = async (files: FileList) => {
    try {
      for (const file of Array.from(files)) {
        if (!user?.id) continue;
        const userId = user.id as string;

        // Create DB record first
        const record = await databaseService.createMedicalRecord(userId, {
          name: file.name,
          file_type: file.type.includes('pdf') ? 'pdf' : 'image',
          category: 'Other',
        });

        // Optimistically add record to UI
        setRecords((prev) => [record, ...prev]);

        // Extract text (best-effort). For PDFs/images, recommend server-side OCR.
        const extractTextFromFile = async (f: File) => {
          return new Promise<string>((resolve) => {
            if (f.type === 'text/plain') {
              const reader = new FileReader();
              reader.onload = (e) => resolve(e.target?.result as string);
              reader.readAsText(f);
            } else {
              // Fallback: include filename and a brief placeholder
              resolve(`File ${f.name} uploaded. Text extraction not available in-browser.`);
            }
          });
        };

        // Run AI analysis and create treatment plan
        (async () => {
          try {
            const textContent = await extractTextFromFile(file);

            // Call Gemini AI to analyze the document (pass file and extracted text)
            const analysis = await geminiService.analyzeMedicalRecord(file, textContent);

            // Create treatment plan from analysis
            const plan = await geminiService.generateTreatmentPlan(analysis);

            // Generate Kanban-style tasks from analysis/plan and persist as care plan tasks
            try {
              const kanban = await geminiService.generateKanbanFromAnalysis(plan || analysis);
              if (kanban && Array.isArray(kanban.tasks)) {
                for (const t of kanban.tasks) {
                  try {
                    // createCarePlanTask expects (userId, task)
                    await (databaseService as any).createCarePlanTask(userId, {
                      title: t.content || t.description || 'Task',
                      description: t.content || '',
                      category: record.category || 'General',
                      status: t.columnId || 'todo',
                      priority: 'medium',
                    });
                  } catch (err) {
                    console.error('Failed to create care plan task from AI:', err);
                  }
                }
              }

              // Persist kanban JSON into the medical record's analysis_data for quick retrieval
              try {
                await databaseService.updateMedicalRecord(record.id, { analysis_data: { analysis, plan, kanban } });
              } catch (err) {
                console.error('Failed to save kanban into record analysis_data:', err);
              }
            } catch (err) {
              console.warn('Kanban generation failed or returned no tasks:', err);
            }

            // Persist analysis and plan if DB methods exist
            let savedAnalysis: any = null;
            let savedPlan: any = null;

            if (typeof (databaseService as any).createMedicalAnalysis === 'function') {
              try {
                savedAnalysis = await (databaseService as any).createMedicalAnalysis({
                  record_id: record.id,
                  diagnosis: analysis.diagnosis,
                  condition: analysis.condition,
                  findings: analysis.findings,
                  recommendations: analysis.recommendations,
                  biomarkers: (analysis as any).biomarkers || [],
                  confidence: analysis.confidence,
                });
              } catch (err) {
                console.error('Failed to save analysis:', err);
              }
            } else if (typeof (databaseService as any).storeAIAnalysis === 'function') {
              try {
                await (databaseService as any).storeAIAnalysis({
                  medical_record_id: record.id,
                  user_id: userId,
                  analysis_type: 'gemini_medical_analysis',
                  findings: { findings: analysis.findings, recommendations: analysis.recommendations },
                  confidence_score: analysis.confidence,
                });
              } catch (err) {
                console.error('Failed to store AI analysis fallback:', err);
              }
            }

            if (typeof (databaseService as any).createTreatmentPlan === 'function') {
              try {
                savedPlan = await (databaseService as any).createTreatmentPlan({
                  record_id: record.id,
                  title: plan.title,
                  description: plan.description,
                  steps: plan.steps.map((s: any) => ({
                    treatment_plan_id: '',
                    title: s.title,
                    description: s.description,
                    due_date: (s as any).dueDate || undefined,
                    completed: s.completed,
                    priority: s.priority,
                  })),
                  timeline: plan.timeline,
                });

                // Persist individual steps if supported
                if (Array.isArray(plan.steps) && typeof (databaseService as any).createTreatmentStep === 'function') {
                  for (const step of (plan.steps || [])) {
                    try {
                      await (databaseService as any).createTreatmentStep({
                        treatment_plan_id: savedPlan.id,
                        title: step.title,
                        description: step.description,
                        due_date: (step as any).dueDate || undefined,
                        completed: step.completed,
                        priority: step.priority,
                      });
                    } catch (err) {
                      console.error('Failed to save treatment step:', err);
                    }
                  }
                }
              } catch (err) {
                console.error('Failed to save treatment plan:', err);
              }
            }

            // Mark record analyzed
            try {
              await databaseService.updateMedicalRecord(record.id, { analyzed: true });
            } catch (err) {
              console.error('Failed to update record analyzed flag:', err);
            }

            // Update UI record with analysis/plan
            setRecords((prev) => prev.map((r) => r.id === record.id ? {
              ...r,
              analyzed: true,
              analysis: savedAnalysis || analysis,
              treatment_plans: savedPlan ? [savedPlan] : (plan ? [plan] : []),
            } : r));
          } catch (err) {
            console.error('AI analysis error for file', file.name, err);
          }
        })();
      }
    } catch (error) {
      console.error('Error uploading files:', error);
    }
  };

  const handleAnalyze = async (recordId: string) => {
    setIsAnalyzing(true);
    try {
      const record = records.find((r) => r.id === recordId);
      if (!record) throw new Error('Record not found');

      // Optimistically set analyzing state on the specific record so UI shows immediate feedback
      setRecords((prev) => prev.map((r) => r.id === recordId ? { ...r, _isAnalyzing: true } : r));

      // Attempt to fetch file text if there's a URL available
      let textContent = `Record ${record.name} uploaded on ${record.upload_date}. No extracted text available.`;
      try {
        if (record.file_url) {
          const resp = await fetch(record.file_url);
          if (resp.ok) {
            const contentType = resp.headers.get('content-type') || '';
            if (contentType.startsWith('text/') || contentType.includes('json')) {
              textContent = await resp.text();
            } else {
              // For binary files, just include filename — OCR should be done server-side for better results
              textContent = `File ${record.name} (binary content).`; 
            }
          }
        }
      } catch (err) {
        console.warn('Could not fetch file contents for analysis, proceeding with placeholder text', err);
      }

      // Call Gemini AI to analyze the document. The geminiService accepts (file, textContent) during upload,
      // but here we don't have a File object; pass undefined for file and just the extracted text.
      let analysis: any = null;
      try {
        // @ts-ignore allow passing undefined for file when only text is available
        analysis = await geminiService.analyzeMedicalRecord(undefined as any, textContent);
      } catch (aiErr) {
        console.error('AI analysis failed:', aiErr);
        analysis = (geminiService as any).getMockAnalysis ? (geminiService as any).getMockAnalysis() : { error: 'AI failure' };
      }

      // Helper: determine whether an analysis looks "final" (has findings or recommendations or a plan)
      const hasMeaningfulAnalysis = (a: any) => {
        if (!a) return false;
        if (Array.isArray(a.findings) && a.findings.length > 0) return true;
        if (Array.isArray(a.treatmentSuggestions) && a.treatmentSuggestions.length > 0) return true;
        if (Array.isArray(a.treatmentRecommendations) && a.treatmentRecommendations.length > 0) return true;
        if (a.plan && (a.plan.title || Array.isArray(a.plan.steps) && a.plan.steps.length > 0)) return true;
        if (Array.isArray(a.treatment_plans) && a.treatment_plans.length > 0) return true;
        return false;
      };

      // Persist initial analysis if possible, but keep the per-record _isAnalyzing flag until a final result appears
      try {
        await databaseService.updateMedicalRecord(recordId, { analyzed: true, analysis_data: analysis });
      } catch (dbErr) {
        console.warn('Failed to persist analysis to DB, falling back to localStorage', dbErr);
        try {
          const fallback = { id: recordId, analysis, updatedAt: new Date().toISOString() };
          window.localStorage.setItem(`medical_record_analysis_${recordId}`, JSON.stringify(fallback));
        } catch (lsErr) {
          console.error('Failed to persist analysis to localStorage', lsErr);
        }
      }

      // Update UI record with the analysis but keep _isAnalyzing true if the analysis is not yet meaningful
      const initialIsFinal = hasMeaningfulAnalysis(analysis);
      setRecords((prev) => prev.map((r) => r.id === recordId ? ({
        ...r,
        analyzed: true,
        analysis: analysis,
        _isAnalyzing: !initialIsFinal,
        _analysisIncomplete: false,
      }) : r));

      if (!initialIsFinal) {
        console.warn('Initial AI analysis incomplete for record', recordId, analysis);
      }

      // If analysis already looks final, clear per-record analyzing state immediately
      if (!initialIsFinal) {
        // Poll for a final analysis (first try medical_records, then ai_analyses)
        const waitForFinalAnalysis = async (timeoutMs = 60000, intervalMs = 800) => {
          const start = Date.now();

          const tryFetch = async () => {
            if (!user?.id) return null;
            // 1) check medical_records.analysis_data first
            try {
              const fresh = await databaseService.getMedicalRecord(recordId);
              const cand = (fresh as any)?.analysis_data || (fresh as any)?.analysis || null;
              if (cand) return { source: 'medical_record', match: cand };
            } catch (e) {
              // ignore
            }

            // 2) check ai_analyses table
            try {
              const aiAnalyses = await databaseService.getAIAnalyses(user.id);
              const preferred = (aiAnalyses || []).find((a: any) => a.medical_record_id === recordId && (a.analysis_type === 'comprehensive_oncology' || String(a.analysis_type).toLowerCase().includes('gemini')));
              const fallbackMatch = (aiAnalyses || []).find((a: any) => a.medical_record_id === recordId);
              const match = preferred || fallbackMatch;
              if (match) return { source: 'ai_analyses', match };
            } catch (e) {
              // ignore
            }

            return null;
          };

          while (Date.now() - start < timeoutMs) {
            try {
              const res = await tryFetch();
              if (res) {
                const match = res.match;
                // Normalize depending on source
                let findingsField: any = null;
                let mappedFindings: any[] = [];
                let mappedRecommendations: any[] = [];
                let finalAnalysis: any = null;

                if (res.source === 'medical_record') {
                  finalAnalysis = match;
                } else {
                  // ai_analyses row
                  findingsField = match.findings ?? match.findings;
                  if (typeof findingsField === 'string') {
                    try { findingsField = JSON.parse(findingsField); } catch (e) { }
                  }

                  if (findingsField && typeof findingsField === 'object' && !Array.isArray(findingsField) && (Array.isArray(findingsField.findings) || Array.isArray(findingsField.recommendations))) {
                    mappedFindings = findingsField.findings ?? [];
                    mappedRecommendations = findingsField.recommendations ?? [];
                  } else {
                    mappedFindings = Array.isArray(findingsField) ? findingsField : (findingsField ? [findingsField] : []);
                    let recField: any = match.recommendations ?? match.recommendations;
                    if (typeof recField === 'string') {
                      try { recField = JSON.parse(recField); } catch (e) { }
                    }
                    mappedRecommendations = Array.isArray(recField) ? recField : (recField ? [recField] : []);
                  }

                  finalAnalysis = {
                    diagnosis: (typeof findingsField === 'object' && findingsField?.diagnosis) ? findingsField.diagnosis : match.diagnosis ?? null,
                    confidence: match.confidence_score ?? match.confidence ?? (findingsField && findingsField.confidence) ?? null,
                    findings: mappedFindings,
                    treatmentRecommendations: mappedRecommendations,
                    _raw: match,
                  };
                }

                if (hasMeaningfulAnalysis(finalAnalysis)) {
                  // Update UI and persist
                    setRecords((prev) => prev.map((r) => r.id === recordId ? ({ ...r, analyzed: true, analysis: finalAnalysis, _isAnalyzing: false, _analysisIncomplete: false }) : r));
                  try { await databaseService.updateMedicalRecord(recordId, { analyzed: true, analysis_data: finalAnalysis }); } catch (e) { }
                  return;
                }
              }
            } catch (err) {
              // ignore transient poll errors
            }

            await new Promise((res) => setTimeout(res, intervalMs));
          }

          // Timeout reached — stop indicating analyzing and mark as incomplete so UI can offer retry
          setRecords((prev) => prev.map((r) => r.id === recordId ? ({ ...r, _isAnalyzing: false, _analysisIncomplete: true }) : r));
        };

        // kick off background poll (don't await)
        waitForFinalAnalysis();
      }

      // Also update any 'Recent Analysis Results' that rely on records state
    } catch (error) {
      console.error('Error analyzing record:', error);
    } finally {
      setIsAnalyzing(false);
    }
  };

    const handleDeleteRecord = async (recordId: string) => {
      const ok = window.confirm('Delete this medical record? This cannot be undone.');
      if (!ok) return;

      try {
        setDeletingId(recordId);
        // optimistic UI remove
        setRecords((prev) => prev.filter((r) => r.id !== recordId));
        await databaseService.deleteMedicalRecord(recordId);
      } catch (err) {
        console.error('Failed to delete medical record:', err);
        // restore list from server on failure
        if (user?.id) {
          await loadRecords(user.id);
        }
      } finally {
        setDeletingId(null);
      }
    };

  const filteredRecords = selectedCategory === 'All'
    ? records
    : records.filter((record) => record.category === selectedCategory);

  // Helper to open the analysis modal for a record (used by keyboard activation)
  const openFullAnalysis = async (record: MedicalRecord) => {
    try {
      previouslyFocusedRef.current = document.activeElement as HTMLElement | null;

      let analysis: any = null;
      if (user?.id) {
        try {
          const aiAnalyses = await databaseService.getAIAnalyses(user.id);
          const preferred = (aiAnalyses || []).find((a: any) => a.medical_record_id === record.id && (a.analysis_type === 'comprehensive_oncology' || String(a.analysis_type).toLowerCase().includes('gemini')));
          const fallbackMatch = (aiAnalyses || []).find((a: any) => a.medical_record_id === record.id);
          const match = preferred || fallbackMatch;
          if (match) {
            let findingsField: any = match.findings ?? match.findings;
            if (typeof findingsField === 'string') {
              try { findingsField = JSON.parse(findingsField); } catch (e) { }
            }

            let mappedFindings: any[] = [];
            let mappedRecommendations: any[] = [];

            if (findingsField && typeof findingsField === 'object' && !Array.isArray(findingsField) && (Array.isArray(findingsField.findings) || Array.isArray(findingsField.recommendations))) {
              mappedFindings = findingsField.findings ?? [];
              mappedRecommendations = findingsField.recommendations ?? [];
            } else {
              mappedFindings = Array.isArray(findingsField) ? findingsField : (findingsField ? [findingsField] : []);
              let recField: any = match.recommendations ?? match.recommendations;
              if (typeof recField === 'string') {
                try { recField = JSON.parse(recField); } catch (e) {}
              }
              mappedRecommendations = Array.isArray(recField) ? recField : (recField ? [recField] : []);
            }

            const sourceDiagnosis = (typeof findingsField === 'object' && findingsField?.diagnosis) ? findingsField.diagnosis : null;

            analysis = {
              diagnosis: sourceDiagnosis ?? match.diagnosis ?? null,
              confidence: match.confidence_score ?? match.confidence ?? (findingsField && findingsField.confidence) ?? null,
              findings: mappedFindings,
              treatmentRecommendations: mappedRecommendations,
              _raw: match,
            };
          }
        } catch (err) {
          // ignore ai_analyses lookup errors
        }
      }

      if (!analysis) {
        try {
          const fresh = await databaseService.getMedicalRecord(record.id);
          analysis = (fresh as any)?.analysis_data || (fresh as any)?.analysis || record.analysis;
        } catch (err) {
          analysis = record.analysis;
        }
      }

      setSelectedAnalysisRecord({ ...record, analysis });
      setShowAnalysisModal(true);
      setAnnounce('Opened analysis modal');
    } catch (err) {
      console.error('Error opening analysis modal', err);
      setSelectedAnalysisRecord(record);
      setShowAnalysisModal(true);
    }
  };

  const closeAnalysisModal = () => {
    setShowAnalysisModal(false);
    setShowRawJson(false);
    setAnnounce('Closed analysis modal');
    try {
      previouslyFocusedRef.current?.focus();
    } catch (e) {}
    previouslyFocusedRef.current = null;
  };

  // Focus trap + Escape handling for modal
  useEffect(() => {
    if (!showAnalysisModal) return;
    const node = modalRef.current;
    if (!node) return;

    const focusable = Array.from(node.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'))
      .filter((el) => !el.hasAttribute('disabled'));
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (first) first.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAnalysisModal();
      } else if (e.key === 'Tab') {
        if (focusable.length === 0) {
          e.preventDefault();
          return;
        }
        if (e.shiftKey) {
          if (document.activeElement === first) {
            e.preventDefault();
            (last || first).focus();
          }
        } else {
          if (document.activeElement === last) {
            e.preventDefault();
            (first || last).focus();
          }
        }
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [showAnalysisModal]);

  return (
    <>
      <div className="container py-6 space-y-6">
        <div className="sr-only" aria-live="polite">{announce}</div>
        <div
          tabIndex={0}
          role="button"
          aria-label="Upload medical records - open file picker or drop files"
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`border-2 border-dashed rounded-xl p-6 transition-all ${
            dragActive
              ? 'border-blue-500 bg-blue-50'
              : 'border-gray-300 bg-white hover:border-gray-400'
          }`}
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
        >
        <div className="text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-gradient-to-br from-blue-500 to-green-400 rounded-full mb-4">
            <Upload className="w-8 h-8 text-white" />
          </div>
          <h3 className="text-xl font-semibold text-gray-800 mb-2">Upload Medical Records</h3>
          <p className="text-gray-600 mb-4">
            Drag and drop your files here, or click to browse
          </p>
          <label className="inline-flex items-center px-6 py-3 btn-primary cursor-pointer shadow-md hover:shadow-lg">
            <Upload className="w-5 h-5 mr-2" />
            Choose Files
            <input
              type="file"
              multiple
              accept=".pdf,.jpg,.jpeg,.png"
              ref={fileInputRef}
              onChange={(e) => e.target.files && handleFiles(e.target.files)}
              className="hidden"
            />
          </label>
          <p className="text-sm text-gray-500 mt-4">
            Supported formats: PDF, JPG, PNG (Max 10MB per file)
          </p>
        </div>
      </div>

      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
        <div className="flex items-start">
          <Sparkles className="w-5 h-5 text-blue-600 mr-3 mt-0.5" />
          <div>
            <h3 className="font-semibold text-blue-900 mb-1">AI-Powered Analysis</h3>
            <p className="text-sm text-blue-800">
              Our AI can extract structured data from your medical records, including diagnosis details,
              treatment plans, biomarkers, and more. Click "Analyze with AI" on any document to begin.
            </p>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-bold text-gray-800">Your Documents</h2>
          <div className="flex items-center space-x-2">
            <FolderOpen className="w-5 h-5 text-gray-600" />
            <span className="text-gray-600">{records.length} files</span>
          </div>
        </div>

        <div className="flex space-x-2 mb-6 overflow-x-auto pb-2">
          {categories.map((category) => (
            <button
              key={category}
              onClick={() => setSelectedCategory(category)}
              className={`px-4 py-2 rounded-lg font-medium whitespace-nowrap transition-all ${
                selectedCategory === category
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              {category}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          {filteredRecords.length === 0 ? (
            <div className="text-center py-12">
              <FileText className="w-16 h-16 text-gray-300 mx-auto mb-4" />
              <p className="text-gray-500">No records found in this category</p>
            </div>
          ) : (
            filteredRecords.map((record) => (
              <article
                key={record.id}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
                    e.preventDefault();
                    openFullAnalysis(record);
                  }
                }}
                className="flex flex-col sm:flex-row sm:items-center justify-between p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors"
              >
                <div className="flex items-center flex-1">
                  <div className={`w-12 h-12 rounded-lg flex items-center justify-center mr-4 ${record.file_type === 'pdf' ? 'bg-red-100 text-red-600' : 'bg-purple-100 text-purple-600'}`}>
                    {record.file_type === 'pdf' ? <FileText className="w-6 h-6" /> : <ImageIcon className="w-6 h-6" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-gray-800 truncate">{record.name}</h3>
                    <div className="flex items-center text-sm text-gray-600 mt-1">
                      <span className="px-2 py-1 bg-white rounded text-xs mr-2">{record.category}</span>
                      <Calendar className="w-4 h-4 mr-1" />
                      {new Date(record.upload_date).toLocaleDateString()}
                    </div>
                  </div>
                </div>

                <div className="flex items-center space-x-3 ml-4">
                  {record.analyzed ? (
                    <div className="flex items-center text-green-600">
                      <CheckCircle className="w-5 h-5 mr-2" />
                      <span className="text-sm font-medium">Analyzed</span>
                    </div>
                  ) : (
                    <button
                      onClick={() => handleAnalyze(record.id)}
                      disabled={isAnalyzing || (record as any)._isAnalyzing}
                      className="flex items-center px-4 py-2 btn-primary rounded-lg font-medium transition-all shadow-md hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {(isAnalyzing || (record as any)._isAnalyzing) ? (
                        <>
                          <Loader className="w-4 h-4 mr-2 animate-spin" />
                          Analyzing...
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4 mr-2" />
                          Analyze with AI
                        </>
                      )}
                    </button>
                  )}

                  <button
                    onClick={() => handleDeleteRecord(record.id)}
                    disabled={!!deletingId}
                    className="ml-2 inline-flex items-center px-3 py-2 bg-red-50 text-red-700 rounded-md hover:bg-red-100 transition disabled:opacity-50"
                    title="Delete record"
                  >
                    {deletingId === record.id ? <Loader className="w-4 h-4 mr-2 animate-spin text-red-600" /> : <Trash2 className="w-4 h-4 mr-2" />}
                    Delete
                  </button>
                </div>

                {record.analysis && (
                  <div className="w-full mt-3 ml-0 sm:ml-16 bg-white dark:bg-gray-800 dark:border-gray-700 border border-gray-100 rounded-lg p-3 text-gray-700 dark:text-gray-200">
                    <h4 className="font-semibold text-gray-800">Analysis Summary</h4>

                    {((record.analysis as any)?.patientFriendlySummary) && (
                      <div className="mt-2 text-sm text-gray-700 dark:text-gray-200">
                        <strong>Summary:</strong>
                        <div className="text-sm mt-1 truncate">{(record.analysis as any).patientFriendlySummary}</div>
                      </div>
                    )}

                    <div className="mt-2 text-sm text-gray-700 dark:text-gray-200">
                      <strong>Diagnosis:</strong>{' '}
                      <span className="ml-1">{typeof record.analysis?.diagnosis === 'string' ? record.analysis.diagnosis : ((record.analysis?.diagnosis as any)?.primary ?? 'N/A')}</span>
                    </div>

                    <div className="mt-1 text-sm text-gray-700 dark:text-gray-200">
                      <strong>Confidence:</strong>{' '}
                      <span className="ml-1">{(() => {
                        try {
                          const a = (record.analysis as any) || {};
                          const v = (a.overallConfidence ?? (a.diagnosis && a.diagnosis.confidence) ?? a.confidence) ?? 0;
                          const num = typeof v === 'number' ? v : Number(v || 0);
                          return num.toFixed(2);
                        } catch (e) {
                          return '0.00';
                        }
                      })()}</span>
                    </div>

                    {Array.isArray((record.analysis as any)?.findings) && (record.analysis as any).findings.length > 0 && (
                      <div className="mt-2 text-sm text-gray-700 dark:text-gray-200">
                        <strong>Findings:</strong>
                        <ul className="list-disc list-inside mt-1 text-xs text-gray-700 dark:text-gray-300">
                          {(record.analysis as any).findings.slice(0, 3).map((f: any, i: number) => (
                            <li key={i}>{String(f)}</li>
                          ))}
                          {(record.analysis as any).findings.length > 3 && <li key="more">and {(record.analysis as any).findings.length - 3} more</li>}
                        </ul>
                      </div>
                    )}

                    {(() => {
                      const recs = (record.analysis as any).treatmentRecommendations || (record.analysis as any).treatmentSuggestions || [];
                      if (Array.isArray(recs) && recs.length > 0) {
                        return (
                          <div className="mt-3 text-sm text-gray-700 dark:text-gray-200">
                            <strong>Recommendations:</strong>
                            <div className="mt-1 space-y-1 text-xs">
                              {recs.slice(0, 2).map((t: any, idx: number) => (
                                <div key={idx} className="p-2 rounded bg-gray-50 dark:bg-gray-800 text-gray-800 dark:text-gray-200">
                                  {typeof t === 'string' ? <div>{t}</div> : <div className="flex justify-between items-center"><div>{t.name || t.type || t.title || 'Recommendation'}</div>{(t.priority || t.urgency) && <span className="text-xs px-2 py-0.5 bg-gray-100 dark:bg-gray-700 rounded ml-2">{t.priority ?? t.urgency}</span>}</div>}
                                </div>
                              ))}
                              {recs.length > 2 && <div className="text-xs text-gray-600">and {recs.length - 2} more</div>}
                            </div>
                          </div>
                        );
                      }
                      return null;
                    })()}

                    {Array.isArray((record.analysis as any)?.monitoring) && (record.analysis as any).monitoring.length > 0 && (
                      <div className="mt-3 text-sm text-gray-700 dark:text-gray-200">
                        <strong>Monitoring:</strong>
                        <ul className="list-disc list-inside mt-1 text-xs text-gray-700 dark:text-gray-300">
                          {(record.analysis as any).monitoring.slice(0, 3).map((m: any, i: number) => (
                            <li key={i}>{String(m)}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {record.treatment_plans && Array.isArray(record.treatment_plans) && record.treatment_plans.length > 0 && (
                      <div className="mt-3 text-sm text-gray-700 dark:text-gray-200">
                        <strong>Treatment Plan:</strong>
                        <div className="mt-1 text-xs">
                          <div className="font-medium">{record.treatment_plans[0].title}</div>
                          {record.treatment_plans[0].description && <div className="text-xs text-gray-600">{record.treatment_plans[0].description}</div>}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      </div>

  <div className="card">
        <h2 className="text-xl font-bold text-gray-800 mb-4">Recent Analysis Results</h2>
        <div className="space-y-4">
          {records.filter(r => r.analyzed).slice(0, 5).map((r) => (
            <div key={r.id} className={`p-4 border rounded-lg ${r.analysis ? 'bg-green-50 dark:bg-green-900 border-green-200 dark:border-green-800' : 'bg-blue-50 dark:bg-blue-900 border-blue-200 dark:border-blue-800'}`}>
                  <div className="flex items-start">
                <CheckCircle className={`w-5 h-5 mr-3 mt-1 ${r.analysis ? 'text-green-600' : 'text-blue-600'}`} />
                <div>
                  <h3 className="font-semibold text-gray-800 mb-2">{r.name}</h3>
                  <div className="text-sm text-gray-700 space-y-1">
                    {/* Prefer patient-friendly summary if available */}
                    {((r.analysis as any)?.patientFriendlySummary) ? (
                      <p className="text-sm text-gray-700"><strong>Summary:</strong> {(r.analysis as any).patientFriendlySummary}</p>
                    ) : (
                      // Otherwise show first structured treatment suggestion or fallback to diagnosis/first finding
                      ((r.analysis as any)?.treatmentSuggestions && (r.analysis as any).treatmentSuggestions.length > 0) ? (
                        <div>
                          <p className="text-sm text-gray-700"><strong>Recommendation:</strong> {(r.analysis as any).treatmentSuggestions[0].name}</p>
                          {(r.analysis as any).treatmentSuggestions[0].rationale && (
                            <p className="text-xs text-gray-600">{(r.analysis as any).treatmentSuggestions[0].rationale}</p>
                          )}
                        </div>
                      ) : (
                        <div>
                          <p><strong>Diagnosis:</strong> {typeof r.analysis?.diagnosis === 'string' ? r.analysis?.diagnosis : ((r.analysis?.diagnosis as any)?.primary ?? 'N/A')}</p>
                          {(r.analysis as any)?.findings && (r.analysis as any).findings.length > 0 && (
                            <p className="text-xs text-gray-600"><strong>Key finding:</strong> {(r.analysis as any).findings[0]}</p>
                          )}
                        </div>
                      )
                    )}

                    <p><strong>Confidence:</strong> {(() => {
                      try {
                        const a = (r.analysis as any) || {};
                        const v = (a.overallConfidence ?? (a.diagnosis && a.diagnosis.confidence) ?? a.confidence) ?? 0;
                        const num = typeof v === 'number' ? v : Number(v || 0);
                        return num.toFixed(2);
                      } catch (e) {
                        return '0.00';
                      }
                    })()}</p>
                  </div>
                  <p className="text-xs text-gray-600 mt-3">Analyzed on {new Date(r.upload_date).toLocaleDateString()}</p>
                </div>
              </div>
              <div className="mt-3 flex items-center space-x-2">
                <button
                  onClick={() => openFullAnalysis(r)}
                  className="px-3 py-1 text-sm bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-100 rounded hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-300"
                >
                  View full analysis
                </button>
                {(r as any)._analysisIncomplete && (
                  <div className="ml-3 flex items-center space-x-2">
                    <span className="text-xs text-yellow-700 bg-yellow-100 px-2 py-1 rounded">Analysis incomplete</span>
                    <button
                      onClick={() => handleAnalyze(r.id)}
                      className="text-xs px-2 py-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none"
                    >
                      Retry
                    </button>
                  </div>
                )}
                <a href={r.file_url} target="_blank" rel="noreferrer" className="text-sm text-blue-600">Open file</a>
              </div>
            </div>
          ))}
          {records.filter(r => r.analyzed).length === 0 && (
            <div className="text-center py-6 text-gray-500">No recent analyses yet. Upload a record to get started.</div>
          )}
        </div>

        <div className="mt-4 p-3 bg-gray-50 rounded-lg">
          <p className="text-xs text-gray-600">
            <strong>Important:</strong> AI-generated analysis is for informational purposes only and not a
            substitute for professional medical interpretation. Always discuss results with your healthcare
            provider.
          </p>
        </div>
      </div>
    </div>
    {/* Analysis Modal */}
    {showAnalysisModal && selectedAnalysisRecord && (
      <div className="fixed inset-0 z-50 flex items-center justify-center">
        <div
          className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          onClick={() => closeAnalysisModal()}
        />
        <div ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="analysis-title" tabIndex={-1} className="relative bg-white dark:bg-gray-800/95 border border-transparent dark:border-gray-700 rounded-lg shadow-lg dark:shadow-xl max-w-3xl w-full mx-4 p-6 z-10 overflow-auto max-h-[80vh] text-gray-700 dark:text-gray-200">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h3 id="analysis-title" className="text-xl font-semibold text-gray-900 dark:text-gray-100">Analysis for {selectedAnalysisRecord.name}</h3>
              <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                Source: {selectedAnalysisRecord.analysis?._raw?.analysis_type ? <span className="font-medium">{String(selectedAnalysisRecord.analysis._raw.analysis_type)}</span> : <span className="font-medium">medical_records</span>}
              </div>
            </div>
            <div className="flex items-center space-x-3">
              <button
                className="text-xs text-gray-500 dark:text-gray-300 hover:text-gray-700 dark:hover:text-gray-200 focus:outline-none"
                onClick={() => setShowRawJson((s) => !s)}
              >
                {showRawJson ? 'Hide raw' : 'Show raw'}
              </button>
              <button
                className="text-sm text-gray-600 dark:text-gray-300 hover:text-gray-800 dark:hover:text-gray-100 focus:outline-none"
                onClick={() => { closeAnalysisModal(); }}
              >
                Close
              </button>
            </div>
          </div>

              {selectedAnalysisRecord._isAnalyzing ? (
                <div className="space-y-3 text-sm text-gray-700 dark:text-gray-200">
                  <div className="flex items-center">
                    <Loader className="w-5 h-5 mr-3 animate-spin" />
                    <div>
                      <div className="text-sm font-medium text-gray-900 dark:text-gray-100">Analyzing with AI…</div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">Results will appear here when ready.</div>
                    </div>
                  </div>
                </div>
              ) : selectedAnalysisRecord.analysis ? (
                <div className="space-y-3 text-sm text-gray-700 dark:text-gray-200">
              {/* Diagnosis */}
              {selectedAnalysisRecord.analysis.diagnosis && (
                <div>
                  <strong>Diagnosis:</strong>
                  <div>
                    {typeof selectedAnalysisRecord.analysis.diagnosis === 'string'
                      ? selectedAnalysisRecord.analysis.diagnosis
                      : JSON.stringify(selectedAnalysisRecord.analysis.diagnosis)}
                  </div>
                </div>
              )}

              {/* Confidence */}
              {typeof selectedAnalysisRecord.analysis.confidence === 'number' && (
                <div>
                  <strong>Confidence:</strong>{' '}
                  {selectedAnalysisRecord.analysis.confidence.toFixed
                    ? selectedAnalysisRecord.analysis.confidence.toFixed(2)
                    : String(selectedAnalysisRecord.analysis.confidence)}
                </div>
              )}

              {/* Findings */}
              {Array.isArray(selectedAnalysisRecord.analysis.findings) && selectedAnalysisRecord.analysis.findings.length > 0 && (
                <div>
                  <strong>Findings:</strong>
                  <ul className="list-disc list-inside mt-1">
                    {selectedAnalysisRecord.analysis.findings.map((f: any, i: number) => (
                      <li key={i}>{String(f)}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Treatment Recommendations (support either `treatmentRecommendations` or `treatmentSuggestions`) */}
              {(() => {
                const recs = selectedAnalysisRecord.analysis.treatmentRecommendations || selectedAnalysisRecord.analysis.treatmentSuggestions || [];
                if (Array.isArray(recs) && recs.length > 0) {
                  return (
                    <div>
                      <strong>Treatment Recommendations:</strong>
                      <div className="mt-2 space-y-2">
                        {recs.map((t: any, idx: number) => (
                          typeof t === 'string' ? (
                            <div key={idx} className="p-2 border rounded bg-gray-50 dark:bg-gray-800 dark:border-gray-700 text-gray-800 dark:text-gray-200">
                              <div className="text-sm text-gray-800 dark:text-gray-200">{t}</div>
                            </div>
                          ) : (
                            <div key={idx} className="p-2 border rounded bg-gray-50 dark:bg-gray-800 dark:border-gray-700 text-gray-800 dark:text-gray-200">
                              <div className="flex items-center justify-between">
                                <strong>{t.name || t.type || 'Recommendation'}</strong>
                                {(t.priority || t.urgency) && <span className="text-xs px-2 py-1 bg-gray-100 dark:bg-gray-700 rounded text-gray-700 dark:text-gray-200">{t.priority ?? t.urgency}</span>}
                              </div>
                              {t.rationale && <p className="text-xs text-gray-600 dark:text-gray-300 mt-1">{t.rationale}</p>}
                            </div>
                          )
                        ))}
                      </div>
                    </div>
                  );
                }

                return null;
              })()}

              {/* Treatment Plan (from record or analysis) */}
              {(() => {
                const plans = selectedAnalysisRecord.treatment_plans || selectedAnalysisRecord.analysis?.treatment_plans || selectedAnalysisRecord.analysis?.plan || selectedAnalysisRecord.analysis?.treatmentPlans || [];
                if (Array.isArray(plans) && plans.length > 0) {
                  const p = plans[0];
                  return (
                    <div className="mt-3">
                      <h5 className="text-sm font-medium text-gray-800 dark:text-gray-200">Treatment Plan</h5>
                      <div className="text-sm text-gray-700 dark:text-gray-200 mt-1">
                        {p.title && <p><strong>{p.title}</strong></p>}
                        {p.description && <p className="text-sm text-gray-600 dark:text-gray-300">{p.description}</p>}
                        {Array.isArray(p.steps) && p.steps.length > 0 && (
                          <ul className="list-disc list-inside mt-2 text-sm text-gray-700 dark:text-gray-200">
                            {p.steps.map((s: any, i: number) => (
                              <li key={i}>{s.title || s.name}{s.dueDate ? ` — due ${s.dueDate}` : ''}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  );
                }

                // also support an analysis.plan object
                const planObj = selectedAnalysisRecord.analysis?.plan;
                if (planObj && (planObj.title || Array.isArray(planObj.steps))) {
                  return (
                    <div className="mt-3">
                      <h5 className="text-sm font-medium text-gray-800 dark:text-gray-200">Treatment Plan</h5>
                      <div className="text-sm text-gray-700 dark:text-gray-200 mt-1">
                        {planObj.title && <p><strong>{planObj.title}</strong></p>}
                        {planObj.description && <p className="text-sm text-gray-600 dark:text-gray-300">{planObj.description}</p>}
                        {Array.isArray(planObj.steps) && planObj.steps.length > 0 && (
                          <ul className="list-disc list-inside mt-2 text-sm text-gray-700 dark:text-gray-200">
                            {planObj.steps.map((s: any, i: number) => (
                              <li key={i}>{s.title || s.name}{s.dueDate ? ` — due ${s.dueDate}` : ''}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  );
                }

                return null;
              })()}

              {/* Fallback: raw JSON */}
              {!selectedAnalysisRecord.analysis.diagnosis && !selectedAnalysisRecord.analysis.findings && !(selectedAnalysisRecord.analysis.treatmentRecommendations || selectedAnalysisRecord.analysis.treatmentSuggestions) && (
                <div className="mt-2">
                  <strong className="block mb-1 text-xs text-gray-700 dark:text-gray-200">Analysis JSON</strong>
                  <div className="max-w-full max-h-72 overflow-auto bg-gray-50 dark:bg-gray-800 p-3 rounded">
                    <pre className="text-xs whitespace-pre-wrap text-gray-800 dark:text-gray-200 font-mono">{JSON.stringify(selectedAnalysisRecord.analysis, null, 2)}</pre>
                  </div>
                </div>
              )}

              {showRawJson && selectedAnalysisRecord?.analysis && (
                <div className="mt-4">
                  <strong className="block mb-2 text-xs text-gray-700 dark:text-gray-200">Raw AI JSON</strong>
                  <div className="max-w-full max-h-80 overflow-auto bg-gray-50 dark:bg-gray-800 p-3 rounded">
                    <pre className="whitespace-pre-wrap text-xs font-mono">{JSON.stringify(selectedAnalysisRecord.analysis._raw || selectedAnalysisRecord.analysis, null, 2)}</pre>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="text-center text-gray-600">No analysis details available.</div>
          )}
        </div>
      </div>
    )}
    </>
  );
};

export default MedicalRecords;
