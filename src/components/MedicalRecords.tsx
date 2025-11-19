import React, { useState, useEffect } from 'react';
import { Upload, FileText, AlertCircle, CheckCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { databaseService } from '../services/database';
import { aiAnalysisService } from '../services/aiAnalysisService';

const MedicalRecords: React.FC = () => {
  const { user } = useApp();
  const [medicalRecords, setMedicalRecords] = useState<any[]>([]);
  const [uploading, setUploading] = useState(false);
  const [analyzing, setAnalyzing] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<any | null>(null);
  const [showAnalysisModal, setShowAnalysisModal] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);

  useEffect(() => {
    if (user?.id) {
      loadMedicalRecords(user.id);
    }
  }, [user]);

  const loadMedicalRecords = async (userId: string) => {
    try {
      const records = await databaseService.getMedicalRecords(userId);
      setMedicalRecords(records);
    } catch (error) {
      console.error('Error loading medical records:', error);
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !user?.id) return;

    setUploading(true);
    try {
      const fileUrl = await databaseService.uploadMedicalRecord(file as File, user.id);
      
      const record = await databaseService.createMedicalRecord(user.id, {
        name: file.name,
        file_type: file.type,
        category: 'Other',
        file_url: fileUrl,
        analyzed: false,
      } as any);

      setAnalyzing(record.id);
      await aiAnalysisService.analyzeMedicalRecord(record.id, user.id);
      await loadMedicalRecords(user.id);
    } catch (error) {
      console.error('Error uploading medical record:', error);
    } finally {
      setUploading(false);
      setAnalyzing(null);
    }
  };

  const getCategoryColor = (category: string) => {
    switch (category) {
      case 'Pathology': return 'bg-red-100 text-red-700 border-red-300';
      case 'Radiology': return 'bg-blue-100 text-blue-700 border-blue-300';
      case 'Clinical Notes': return 'bg-green-100 text-green-700 border-green-300';
      case 'Lab Results': return 'bg-purple-100 text-purple-700 border-purple-300';
      default: return 'bg-gray-100 text-gray-700 border-gray-300';
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-800">Medical Records Vault</h1>
        <p className="text-gray-600 mt-1">
          Securely store and analyze your medical documents with AI-powered insights
        </p>
      </div>

      {/* Upload Section */}
      <div className="bg-white dark:bg-gray-800 rounded-xl p-6 shadow-sm border border-gray-200 dark:border-gray-700">
        <div className="text-center">
          <Upload className="w-12 h-12 text-gray-400 dark:text-gray-300 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-gray-800 dark:text-gray-100 mb-2">Upload Medical Records</h3>
          <p className="text-gray-600 dark:text-gray-300 mb-4">
            Drag and drop your files, or click to browse. AI analysis will begin automatically.
          </p>
          <label className="btn-primary cursor-pointer">
            <input
              type="file"
              className="hidden"
              onChange={handleFileUpload}
              accept=".pdf,.jpg,.jpeg,.png,.dicom"
              disabled={uploading}
            />
            {uploading ? 'Uploading...' : 'Choose Files'}
          </label>
        </div>
      </div>

      {/* Documents Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {medicalRecords.map((record) => (
          <div key={record.id} className="bg-white dark:bg-gray-800 rounded-xl p-4 shadow-sm border border-gray-200 dark:border-gray-700 hover:shadow-md transition-all text-gray-800 dark:text-gray-100">
            <div className="flex items-start justify-between mb-3">
              <FileText className="w-8 h-8 text-blue-500" />
              <span className={`text-xs px-2 py-1 rounded-full border ${getCategoryColor(record.category)}`}>
                {record.category}
              </span>
            </div>
            
            <h3 className="font-semibold text-gray-800 dark:text-gray-100 mb-2 truncate">{record.name}</h3>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">
              Uploaded: {new Date(record.upload_date).toLocaleDateString()}
            </p>
            
            <div className="flex items-center justify-between">
              {analyzing === record.id ? (
                <div className="flex items-center text-blue-600 text-sm">
                  <AlertCircle className="w-4 h-4 mr-1" />
                  Analyzing...
                </div>
              ) : record.analyzed ? (
                <div className="flex items-center text-green-600 text-sm">
                  <CheckCircle className="w-4 h-4 mr-1" />
                  Analyzed
                </div>
              ) : (
                <div className="text-gray-500 text-sm">Pending analysis</div>
              )}
              
              <button
                onClick={async () => {
                  if (!record.analyzed) return;
                  try {
                    let analysis: any = null;

                    if (user?.id) {
                      const aiAnalyses = await databaseService.getAIAnalyses(user.id);

                      // Prefer Gemini / comprehensive oncology analyses when available
                      const preferred = (aiAnalyses || []).find((a: any) => a.medical_record_id === record.id && (a.analysis_type === 'comprehensive_oncology' || String(a.analysis_type).toLowerCase().includes('gemini')));
                      const fallbackMatch = (aiAnalyses || []).find((a: any) => a.medical_record_id === record.id);
                      const match = preferred || fallbackMatch;

                      if (match) {
                        let findingsField: any = match.findings ?? match.findings;
                        if (typeof findingsField === 'string') {
                          try {
                            findingsField = JSON.parse(findingsField);
                          } catch (e) {
                            // leave as string if it isn't valid JSON
                          }
                        }

                        // If the stored "findings" is itself an object with keys like
                        // { findings: [...], recommendations: [...] } (as in your example),
                        // prioritize those arrays directly.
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
                    }

                    if (!analysis) {
                      const fresh = await databaseService.getMedicalRecord(record.id);
                      analysis = (fresh as any)?.analysis_data || (fresh as any)?.analysis || (record as any)?.analysis;
                    }

                    setSelectedRecord({ ...record, analysis });
                  } catch (err) {
                    setSelectedRecord(record);
                  }

                  setShowAnalysisModal(true);
                }}
                className="text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-300 rounded"
                disabled={!record.analyzed}
              >
                View Analysis
              </button>
            </div>
          </div>
        ))}
      </div>

      {medicalRecords.length === 0 && !uploading && (
          <div className="text-center py-12">
          <FileText className="w-16 h-16 text-gray-300 dark:text-gray-500 mx-auto mb-4" />
          <h3 className="text-lg font-semibold text-gray-600 dark:text-gray-200 mb-2">No medical records yet</h3>
          <p className="text-gray-500 dark:text-gray-300">Upload your first medical document to get AI-powered insights</p>
        </div>
      )}

      {/* Analysis Modal */}
      {showAnalysisModal && selectedRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div
            className="absolute inset-0 bg-black/40 dark:bg-black/50 backdrop-blur-sm"
            onClick={() => setShowAnalysisModal(false)}
          />
          <div className="relative bg-white dark:bg-gray-800 rounded-lg shadow-xl ring-1 ring-black/5 dark:ring-white/5 max-w-3xl w-full mx-4 p-6 z-10 overflow-auto max-h-[80vh] text-gray-700 dark:text-gray-200">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-xl font-semibold text-gray-900 dark:text-gray-100">Analysis for {selectedRecord.name}</h3>
                <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Source: {selectedRecord.analysis?._raw?.analysis_type ? <span className="font-medium">{String(selectedRecord.analysis._raw.analysis_type)}</span> : <span className="font-medium">medical_records</span>}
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
                  onClick={() => { setShowAnalysisModal(false); setShowRawJson(false); }}
                >
                  Close
                </button>
              </div>
            </div>

            {selectedRecord.analysis ? (
              <div className="space-y-3 text-sm text-gray-700">
                {selectedRecord.analysis.diagnosis && (
                  <div>
                    <strong>Diagnosis:</strong>
                    <div>
                      {typeof selectedRecord.analysis.diagnosis === 'string' 
                        ? selectedRecord.analysis.diagnosis 
                        : JSON.stringify(selectedRecord.analysis.diagnosis)
                      }
                    </div>
                  </div>
                )}

                {typeof selectedRecord.analysis.confidence === 'number' && (
                  <div>
                    <strong>Confidence:</strong> {selectedRecord.analysis.confidence.toFixed ? selectedRecord.analysis.confidence.toFixed(2) : String(selectedRecord.analysis.confidence)}
                  </div>
                )}

                {Array.isArray(selectedRecord.analysis.findings) && selectedRecord.analysis.findings.length > 0 && (
                  <div>
                    <strong>Findings:</strong>
                    <ul className="list-disc list-inside mt-1">
                      {selectedRecord.analysis.findings.map((f: any, i: number) => <li key={i}>{String(f)}</li>)}
                    </ul>
                  </div>
                )}

                {Array.isArray(selectedRecord.analysis.treatmentRecommendations) && selectedRecord.analysis.treatmentRecommendations.length > 0 && (
                  <div>
                    <strong>Treatment Recommendations:</strong>
                    <div className="mt-2 space-y-2">
                      {selectedRecord.analysis.treatmentRecommendations.map((t: any, idx: number) => (
                        typeof t === 'string' ? (
                          <div key={idx} className="p-2 border rounded bg-gray-50 dark:bg-gray-800">
                            <div className="text-sm text-gray-800 dark:text-gray-100">{t}</div>
                          </div>
                        ) : (
                          <div key={idx} className="p-2 border rounded bg-gray-50 dark:bg-gray-800">
                            <div className="flex items-center justify-between">
                              <strong className="text-gray-900 dark:text-gray-100">{t.name || t.type || 'Recommendation'}</strong>
                              {t.priority && <span className="text-xs px-2 py-1 bg-gray-100 dark:bg-gray-700 rounded text-gray-700 dark:text-gray-200">{t.priority}</span>}
                            </div>
                            {t.rationale && <p className="text-xs text-gray-600 dark:text-gray-300 mt-1">{t.rationale}</p>}
                          </div>
                        )
                      ))}
                    </div>
                  </div>
                )}

                {!selectedRecord.analysis.diagnosis && !selectedRecord.analysis.findings && !selectedRecord.analysis.treatmentRecommendations && (
                  <div className="mt-2">
                    <strong className="block mb-1 text-xs text-gray-700 dark:text-gray-200">Analysis JSON</strong>
                    <div className="max-w-full max-h-60 overflow-auto bg-gray-50 dark:bg-gray-800 p-2 rounded">
                      <pre className="text-xs whitespace-pre-wrap text-gray-900 dark:text-gray-100 font-mono">{JSON.stringify(selectedRecord.analysis, null, 2)}</pre>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-center text-gray-600">No analysis details available.</div>
            )}
            {showRawJson && selectedRecord.analysis && (
              <div className="mt-4">
                <strong className="block mb-2 text-xs text-gray-700 dark:text-gray-200">Raw AI JSON</strong>
                <div className="max-w-full max-h-72 overflow-auto bg-gray-50 dark:bg-gray-800 p-3 rounded">
                  <pre className="whitespace-pre-wrap text-xs font-mono">{JSON.stringify(selectedRecord.analysis._raw || selectedRecord.analysis, null, 2)}</pre>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default MedicalRecords;