import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from './ui/dialog';
import { Copy, Check, Pencil, Save, X, AlertCircle, RotateCcw, ChevronLeft, ChevronRight, User, Download } from 'lucide-react';
import { calculateAverage, evaluateAverageComment, evaluateRegularity, getEvolution } from '../lib/calculations';
import { getActiveProviders, loadProviderPreferences, saveProviderPreferences, type AIProvider } from '../lib/aiProviders';
import { supabase } from '../lib/supabaseClient';

interface Student {
  name: string;
  grades: (number | 'ABS')[];
  participation: string;
  additionalComment: string;
  previousAverages: number[];
}

interface AppreciationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  studentData: Student[];
  preparedData?: {
    name: string;
    averageComment: string;
    evolution: string;
    regularity: string;
    participation: string;
    comment: string;
  }[];
  autoGenerate?: boolean;
  scales?: number[];
  coefficients?: number[];
  regularityThreshold?: number;
}

interface StudentAppreciationState {
  [providerId: string]: {
    status: 'idle' | 'loading' | 'success' | 'error';
    appreciation: string;
    error?: string;
  };
}

interface GenerationState {
  [studentIndex: number]: StudentAppreciationState;
}

interface EditableAppreciation {
  studentIndex: number;
  providerId: string;
  value: string;
}

// Cache pour éviter les régénérations inutiles
interface CacheEntry {
  timestamp: number;
  appreciation: string;
}

const appreciationCache = new Map<string, CacheEntry>();
const CACHE_DURATION = 60 * 60 * 1000; // 1 heure - suffisant pour une session de travail complète

const getCacheKey = (studentData: any, providerId: string): string => {
  return `${providerId}:${JSON.stringify(studentData)}`;
};

const getCachedAppreciation = (studentData: any, providerId: string): string | null => {
  const key = getCacheKey(studentData, providerId);
  const entry = appreciationCache.get(key);
  
  if (entry && Date.now() - entry.timestamp < CACHE_DURATION) {
    return entry.appreciation;
  }
  
  return null;
};

const setCachedAppreciation = (studentData: any, providerId: string, appreciation: string): void => {
  const key = getCacheKey(studentData, providerId);
  appreciationCache.set(key, {
    timestamp: Date.now(),
    appreciation
  });
};

export function AppreciationDialog({
  open,
  onOpenChange,
  studentData = [], // Default to empty array to avoid undefined
  preparedData,
  autoGenerate = false,
  scales = [],
  coefficients = [],
  regularityThreshold = 3,
}: AppreciationDialogProps) {
  const [generationState, setGenerationState] = useState<GenerationState>({});
  const [selectedAppreciations, setSelectedAppreciations] = useState<{
    [key: number]: { providerId: string; text: string };
  }>({});
  const [copiedIndexes, setCopiedIndexes] = useState<Set<string>>(new Set());
  const [editingAppreciation, setEditingAppreciation] = useState<EditableAppreciation | null>(null);
  const [saving, setSaving] = useState(false);
  // Initialize currentStudentIndex to -1 if studentData is empty
  const [currentStudentIndex, setCurrentStudentIndex] = useState(
    studentData.length > 0 ? 0 : -1
  );
  const [saveError, setSaveError] = useState<string | null>(null);
  const [enabledProviders, setEnabledProviders] = useState<string[]>([]);
  const [activeProviders, setActiveProviders] = useState<AIProvider[]>([]);
  const [isLoadingProviders, setIsLoadingProviders] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    const loadProviders = async () => {
      try {
        const providers = await getActiveProviders();
        setActiveProviders(providers);
        setIsLoadingProviders(false);
      } catch (error) {
        console.error('Failed to load providers:', error);
        setIsLoadingProviders(false);
      }
    };
    loadProviders();
  }, []);

  useEffect(() => {
    if (!isLoadingProviders && activeProviders.length > 0) {
      const savedProviders = loadProviderPreferences();
      const validProviders = savedProviders.filter(id =>
        activeProviders.some(p => p.id === id)
      );
      setEnabledProviders(validProviders.length > 0 ? validProviders : activeProviders.map(p => p.id));
    }
  }, [activeProviders, isLoadingProviders]);

  // Reset currentStudentIndex when studentData changes
  useEffect(() => {
    if (studentData.length === 0) {
      setCurrentStudentIndex(-1);
    } else if (currentStudentIndex >= studentData.length || currentStudentIndex < 0) {
      setCurrentStudentIndex(0);
    }
  }, [studentData, currentStudentIndex]);

  const dataToSend = useMemo(() => {
    if (preparedData) return preparedData;
    return studentData.map(student => {
      const average = calculateAverage(student.grades, scales, coefficients);
      return {
        name: student.name,
        averageComment: evaluateAverageComment(average),
        evolution: getEvolution(parseFloat(average) || 0, student.previousAverages),
        regularity: evaluateRegularity(student.grades, scales, coefficients, regularityThreshold),
        participation: student.participation || '',
        comment: student.additionalComment || ''
      };
    });
  }, [preparedData, studentData, scales, coefficients, regularityThreshold]);

  // Initialize generation state when dialog opens
  useEffect(() => {
    if (open && Object.keys(generationState).length === 0) {
      const initialState: GenerationState = {};
      studentData.forEach((_, studentIndex) => {
        initialState[studentIndex] = {};
        activeProviders.forEach(provider => {
          if (enabledProviders.includes(provider.id)) {
            // Check cache first
            const cachedAppreciation = getCachedAppreciation(dataToSend[studentIndex], provider.id);
            if (cachedAppreciation) {
              initialState[studentIndex][provider.id] = {
                status: 'success',
                appreciation: cachedAppreciation
              };
            } else {
              initialState[studentIndex][provider.id] = {
                status: 'idle',
                appreciation: ''
              };
            }
          }
        });
      });
      setGenerationState(initialState);
    }
  }, [open, studentData, activeProviders, enabledProviders, dataToSend]);

  useEffect(() => {
    if (open && autoGenerate && Object.keys(generationState).length > 0 && !isGenerating) {
      handleGenerateCurrentStudent();
    }
  }, [open, autoGenerate, generationState, currentStudentIndex]);

  const handleKeyPress = useCallback(
    (e: KeyboardEvent) => {
      if (!open) return;

      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentStudentIndex(prev => Math.max(0, prev - 1));
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        setCurrentStudentIndex(prev => Math.min(studentData.length - 1, prev + 1));
      }
    },
    [open, currentStudentIndex, studentData.length]
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyPress);
    return () => window.removeEventListener('keydown', handleKeyPress);
  }, [handleKeyPress]);

  const handleProviderToggle = (providerId: string) => {
    setEnabledProviders(prev => {
      const newProviders = prev.includes(providerId)
        ? prev.filter(id => id !== providerId)
        : [...prev, providerId];
      saveProviderPreferences(newProviders);
      return newProviders;
    });
  };

  const generateAppreciationForStudent = async (
    studentIndex: number,
    providerId: string,
    provider: AIProvider
  ): Promise<void> => {
    // Check cache first
    const cachedAppreciation = getCachedAppreciation(dataToSend[studentIndex], providerId);
    if (cachedAppreciation) {
      setGenerationState(prev => ({
        ...prev,
        [studentIndex]: {
          ...prev[studentIndex],
          [providerId]: {
            status: 'success',
            appreciation: cachedAppreciation
          }
        }
      }));
      return;
    }

    setGenerationState(prev => ({
      ...prev,
      [studentIndex]: {
        ...prev[studentIndex],
        [providerId]: {
          status: 'loading',
          appreciation: ''
        }
      }
    }));

    try {
      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-appreciation`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            provider: providerId,
            data: [dataToSend[studentIndex]]
          })
        }
      );

      if (!response.ok) throw new Error('Erreur API');

      const data = await response.json();
      const appreciation = data.appreciations?.[0] || 'Appréciation non générée';

      // Cache the result
      setCachedAppreciation(dataToSend[studentIndex], providerId, appreciation);

      setGenerationState(prev => ({
        ...prev,
        [studentIndex]: {
          ...prev[studentIndex],
          [providerId]: {
            status: 'success',
            appreciation: appreciation
          }
        }
      }));
    } catch (error) {
      console.error(`Error generating appreciation for student ${studentIndex} with provider ${providerId}:`, error);
      setGenerationState(prev => ({
        ...prev,
        [studentIndex]: {
          ...prev[studentIndex],
          [providerId]: {
            status: 'error',
            appreciation: '',
            error: 'Erreur lors de la génération'
          }
        }
      }));
    }
  };

  const handleGenerateCurrentStudent = async () => {
    if (isGenerating) return;

    setIsGenerating(true);
    const selectedProviders = activeProviders.filter(p => enabledProviders.includes(p.id));

    const promises = selectedProviders.map(async (provider) => {
      await generateAppreciationForStudent(currentStudentIndex, provider.id, provider);
      await new Promise(resolve => setTimeout(resolve, 200));
    });

    await Promise.all(promises);
    setIsGenerating(false);
  };

  const handleRegenerateProvider = async (studentIndex: number, providerId: string) => {
    const provider = activeProviders.find(p => p.id === providerId);
    if (!provider) return;

    // Clear cache for this specific student and provider
    const cacheKey = getCacheKey(dataToSend[studentIndex], providerId);
    appreciationCache.delete(cacheKey);

    // Regenerate only this specific provider for this specific student
    await generateAppreciationForStudent(studentIndex, providerId, provider);
  };

  const handleCopy = async (text: string, studentIndex: number, providerId: string) => {
    try {
      await navigator.clipboard.writeText(text);
      const key = `${studentIndex}-${providerId}`;
      setCopiedIndexes(new Set([...copiedIndexes, key]));
      setTimeout(() => {
        setCopiedIndexes(prev => {
          const newSet = new Set(prev);
          newSet.delete(key);
          return newSet;
        });
      }, 2000);
    } catch (err) {
      console.error('Failed to copy text: ', err);
    }
  };

  const handleSelect = (studentIndex: number, providerId: string, text: string) => {
    setSelectedAppreciations(prev => ({
      ...prev,
      [studentIndex]: { providerId, text }
    }));
  };

  const handleEdit = (studentIndex: number, providerId: string, currentValue: string) => {
    setEditingAppreciation({
      studentIndex,
      providerId,
      value: currentValue
    });
  };

  const handleSaveEdit = () => {
    if (!editingAppreciation) return;

    // Update the generation state with the edited value
    setGenerationState(prev => ({
      ...prev,
      [editingAppreciation.studentIndex]: {
        ...prev[editingAppreciation.studentIndex],
        [editingAppreciation.providerId]: {
          ...prev[editingAppreciation.studentIndex][editingAppreciation.providerId],
          appreciation: editingAppreciation.value
        }
      }
    }));

    // Update selected appreciation if it's the one being edited
    const selected = selectedAppreciations[editingAppreciation.studentIndex];
    if (selected && selected.providerId === editingAppreciation.providerId) {
      setSelectedAppreciations(prev => ({
        ...prev,
        [editingAppreciation.studentIndex]: {
          ...selected,
          text: editingAppreciation.value
        }
      }));
    }

    // Update cache with edited value
    setCachedAppreciation(dataToSend[editingAppreciation.studentIndex], editingAppreciation.providerId, editingAppreciation.value);

    setEditingAppreciation(null);
  };

  const handleSave = async () => {
    // Pour les utilisateurs non-admins, la sauvegarde Supabase n'a pas d'intérêt
    // car ils ne peuvent pas récupérer les données. On se contente de l'export local.
    const shouldSaveToSupabase = false; // Désactivé temporairement
    
    if (!shouldSaveToSupabase) {
      // Déclencher directement l'export TXT au lieu de sauvegarder en base
      handleExportTxt();
      return;
    }
    
    setSaving(true);
    setSaveError(null);
    try {
      const selectedData = Object.entries(selectedAppreciations).map(([studentIndex, data]) => ({
        studentName: studentData[parseInt(studentIndex)].name,
        provider: data.providerId,
        appreciation: data.text,
        timestamp: new Date().toISOString()
      }));

      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/save-appreciations`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            appreciations: selectedData,
            metadata: {
              totalStudents: studentData.length,
              savedAppreciations: selectedData.length,
              timestamp: new Date().toISOString()
            }
          })
        }
      );

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Erreur lors de la sauvegarde');
      }

      const result = await response.json();
      if (result.success) {
        onOpenChange(false);
      } else {
        throw new Error('Échec de la sauvegarde');
      }
    } catch (error) {
      console.error('Erreur lors de la sauvegarde:', error);
      setSaveError(error.message || 'Une erreur est survenue lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };

  const handleExportTxt = () => {
    // Collect all appreciations that have been generated (not just selected ones)
    const allAppreciations: { studentName: string; appreciation: string }[] = [];
    
    studentData.forEach((student, studentIndex) => {
      const studentState = generationState[studentIndex] || {};
      
      // Check if there's a selected appreciation for this student
      const selectedAppreciation = selectedAppreciations[studentIndex];
      if (selectedAppreciation && selectedAppreciation.text) {
        allAppreciations.push({
          studentName: student.name,
          appreciation: selectedAppreciation.text
        });
      } else {
        // If no selection, try to find any successful generation
        const successfulProviders = Object.entries(studentState)
          .filter(([_, state]) => state.status === 'success' && state.appreciation)
          .sort(([a], [b]) => a.localeCompare(b)); // Sort alphabetically for consistency
        
        if (successfulProviders.length > 0) {
          allAppreciations.push({
            studentName: student.name,
            appreciation: successfulProviders[0][1].appreciation
          });
        }
      }
    });

    if (allAppreciations.length === 0) {
      alert('Aucune appréciation à exporter. Veuillez d\'abord générer des appréciations.');
      return;
    }

    // Format the content
    const txtContent = allAppreciations
      .map(({ studentName, appreciation }) => 
        `Élève : ${studentName}\nAppréciation : ${appreciation}`
      )
      .join('\n\n---\n\n');

    // Add header with metadata
    const header = `APPRÉCIATIONS SCOLAIRES
Date d'export : ${new Date().toLocaleDateString('fr-FR')}
Nombre d'élèves : ${allAppreciations.length}

=====================================

`;

    const finalContent = header + txtContent;

    // Create and download the file
    const blob = new Blob([finalContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    
    // Generate filename with current date
    const dateStr = new Date().toISOString().split('T')[0]; // YYYY-MM-DD format
    link.download = `appreciations_${dateStr}.txt`;
    
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const navigateToStudent = (index: number) => {
    if (studentData.length === 0) {
      setCurrentStudentIndex(-1);
      return;
    }
    setCurrentStudentIndex(Math.max(0, Math.min(studentData.length - 1, index)));
  };

  const getStudentProgress = (studentIndex: number) => {
    const studentState = generationState[studentIndex] || {};
    const enabledProviderStates = enabledProviders.map(id => studentState[id]).filter(Boolean);
    const completed = enabledProviderStates.filter(state => state.status === 'success' || state.status === 'error').length;
    const total = enabledProviders.length;
    return { completed, total };
  };

  const getOverallProgress = () => {
    let totalCompleted = 0;
    let totalOperations = 0;

    studentData.forEach((_, index) => {
      const progress = getStudentProgress(index);
      totalCompleted += progress.completed;
      totalOperations += progress.total;
    });

    return { completed: totalCompleted, total: totalOperations };
  };

  if (isLoadingProviders) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
          <div className="flex items-center justify-center p-8">
            <div className="animate-spin h-8 w-8 border-4 border-blue-500 border-t-transparent rounded-full"></div>
            <span className="ml-3 text-gray-600">Chargement des modèles...</span>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  if (studentData.length === 0) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
          <DialogHeader className="flex flex-row items-center justify-between sticky top-0 bg-white z-10 pb-4 border-b">
            <DialogTitle className="text-2xl font-bold">Appréciations générées</DialogTitle>
            <button
              onClick={() => onOpenChange(false)}
              className="p-2 rounded-full hover:bg-gray-100"
            >
              <X className="h-5 w-5 text-gray-500" />
            </button>
          </DialogHeader>
          <div className="flex items-center justify-center p-8">
            <span className="text-gray-600">Aucun élève disponible</span>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  const currentStudent = studentData[currentStudentIndex];
  const currentStudentState = generationState[currentStudentIndex] || {};
  const currentStudentProgress = getStudentProgress(currentStudentIndex);
  const overallProgress = getOverallProgress();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader className="flex flex-row items-center justify-between sticky top-0 bg-white z-10 pb-4 border-b">
          <div className="flex items-center gap-4">
            <DialogTitle className="text-2xl font-bold">Appréciations générées</DialogTitle>
            <div className="text-sm text-gray-500">
              ← → pour naviguer
            </div>
          </div>
          <button
            onClick={() => onOpenChange(false)}
            className="p-2 rounded-full hover:bg-gray-100"
          >
            <X className="h-5 w-5 text-gray-500" />
          </button>
        </DialogHeader>

        <div className="border-b border-gray-200 py-4">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-medium text-gray-700">Modèles d'IA disponibles</h3>
            {isGenerating && (
              <div className="flex items-center gap-2 text-sm text-blue-600">
                <div className="animate-spin h-4 w-4 border-2 border-blue-600 border-t-transparent rounded-full"></div>
                Génération en cours...
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-3">
            {activeProviders.map((provider) => {
              const Icon = provider.icon;
              return (
                <label
                  key={provider.id}
                  className={`
                    flex items-center gap-2 px-3 py-2 rounded-lg border transition-colors cursor-pointer
                    ${enabledProviders.includes(provider.id)
                      ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                      : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
                    }
                  `}
                >
                  <input
                    type="checkbox"
                    checked={enabledProviders.includes(provider.id)}
                    onChange={() => handleProviderToggle(provider.id)}
                    className="sr-only"
                  />
                  <Icon className="h-4 w-4" />
                  <span className="text-sm font-medium">{provider.name}</span>
                  {provider.free && (
                    <span className="text-xs bg-green-100 text-green-800 px-1.5 py-0.5 rounded">
                      Gratuit
                    </span>
                  )}
                </label>
              );
            })}
          </div>
        </div>

        <div className="border-b border-gray-200 py-4">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-4">
              <h3 className="text-sm font-medium text-gray-700">Navigation élèves</h3>
              <div className="text-sm text-gray-500">
                {currentStudentIndex + 1} / {studentData.length}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => navigateToStudent(currentStudentIndex - 1)}
                disabled={currentStudentIndex <= 0}
                className="p-2 rounded-lg border border-gray-300 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <select
                value={currentStudentIndex}
                onChange={(e) => navigateToStudent(parseInt(e.target.value))}
                className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              >
                {studentData.map((student, index) => (
                  <option key={index} value={index}>
                    {student.name}
                  </option>
                ))}
              </select>
              <button
                onClick={() => navigateToStudent(currentStudentIndex + 1)}
                disabled={currentStudentIndex >= studentData.length - 1}
                className="p-2 rounded-lg border border-gray-300 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="py-6">
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-6">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-blue-100 rounded-full">
                  <User className="h-6 w-6 text-blue-600" />
                </div>
                <div>
                  <h2 className="text-2xl font-bold text-gray-900">
                    {currentStudent?.name || 'Nom inconnu'}
                  </h2>
                  {currentStudent?.participation && (
                    <p className="text-sm text-gray-600 mt-1">
                      Participation : {currentStudent.participation}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-4">
                {currentStudentProgress.total > 0 && (
                  <div className="flex items-center gap-2">
                    <div className="w-32 bg-gray-200 rounded-full h-3">
                      <div
                        className="bg-blue-600 h-3 rounded-full transition-all duration-300"
                        style={{ width: `${(currentStudentProgress.completed / currentStudentProgress.total) * 100}%` }}
                      ></div>
                    </div>
                    <span className="text-sm text-gray-600">
                      {currentStudentProgress.completed}/{currentStudentProgress.total}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-4">
              {activeProviders
                .filter(p => enabledProviders.includes(p.id))
                .map((provider) => {
                  const providerState = currentStudentState[provider.id];
                  const isEditing =
                    editingAppreciation?.studentIndex === currentStudentIndex &&
                    editingAppreciation?.providerId === provider.id;
                  const copyKey = `${currentStudentIndex}-${provider.id}`;
                  const isSelected = selectedAppreciations[currentStudentIndex]?.providerId === provider.id;

                  return (
                    <div
                      key={provider.id}
                      className={`flex items-start gap-4 p-4 rounded-lg border transition-colors ${
                        isSelected ? 'bg-white border-blue-300 shadow-sm' : 'bg-white/70 border-gray-200 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-[140px]">
                        <div className="flex items-center gap-2">
                          <provider.icon className="h-5 w-5" />
                          <span className="font-medium">{provider.name}</span>
                        </div>
                      </div>

                      <div className="flex-1 min-w-0">
                        {providerState?.status === 'loading' && (
                          <div className="flex items-center gap-2 text-gray-500 italic">
                            <div className="animate-spin h-4 w-4 border-2 border-gray-500 border-t-transparent rounded-full"></div>
                            Génération en cours...
                          </div>
                        )}
                        {providerState?.status === 'error' && (
                          <div className="flex items-center gap-2 text-red-500">
                            <AlertCircle className="h-4 w-4" />
                            <span>{providerState.error || 'Erreur de génération'}</span>
                          </div>
                        )}
                        {providerState?.status === 'success' && providerState.appreciation && !isEditing && (
                          <div className="text-gray-700 whitespace-pre-wrap leading-relaxed">
                            {providerState.appreciation}
                          </div>
                        )}
                        {providerState?.status === 'success' && providerState.appreciation && isEditing && (
                          <div className="space-y-3">
                            <textarea
                              className="w-full min-h-[120px] p-3 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-none"
                              value={editingAppreciation.value}
                              onChange={(e) =>
                                setEditingAppreciation({
                                  ...editingAppreciation,
                                  value: e.target.value
                                })
                              }
                              autoFocus
                            />
                            <div className="flex gap-2">
                              <button
                                onClick={handleSaveEdit}
                                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 flex items-center gap-2"
                              >
                                <Save className="h-4 w-4" />
                                Sauvegarder
                              </button>
                              <button
                                onClick={() => setEditingAppreciation(null)}
                                className="px-4 py-2 bg-gray-300 text-gray-700 rounded-lg text-sm hover:bg-gray-400"
                              >
                                Annuler
                              </button>
                            </div>
                          </div>
                        )}
                        {providerState?.status === 'idle' && (
                          <div className="text-gray-400 italic">
                            En attente de génération...
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 ml-4">
                        {providerState?.status === 'success' && (
                          <>
                            <input
                              type="radio"
                              name={`appreciation-${currentStudentIndex}`}
                              checked={isSelected}
                              onChange={() => handleSelect(currentStudentIndex, provider.id, providerState.appreciation)}
                              className="h-5 w-5 text-blue-600 border-gray-300 focus:ring-blue-500"
                            />
                            <button
                              onClick={() => handleCopy(providerState.appreciation, currentStudentIndex, provider.id)}
                              className="p-2 text-gray-500 hover:text-gray-700 rounded-full hover:bg-gray-100"
                              title="Copier"
                            >
                              {copiedIndexes.has(copyKey) ? (
                                <Check className="h-5 w-5 text-green-500" />
                              ) : (
                                <Copy className="h-5 w-5" />
                              )}
                            </button>
                            <button
                              onClick={() => handleEdit(currentStudentIndex, provider.id, providerState.appreciation)}
                              className="p-2 text-gray-500 hover:text-gray-700 rounded-full hover:bg-gray-100"
                              title="Modifier"
                            >
                              <Pencil className="h-5 w-5" />
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => handleRegenerateProvider(currentStudentIndex, provider.id)}
                          className="p-2 text-gray-500 hover:text-gray-700 rounded-full hover:bg-gray-100"
                          title="Regénérer cette appréciation"
                        >
                          <RotateCcw className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>

        <DialogFooter className="sticky bottom-0 bg-white border-t py-4">
          <div className="flex items-center justify-between w-full">
            <div className="flex items-center gap-4">
              <div className="text-sm text-gray-500">
                {Object.keys(selectedAppreciations).length} appréciation(s) sélectionnée(s)
              </div>
              <div className="text-sm text-gray-500">
                Progrès global : {overallProgress.completed}/{overallProgress.total}
              </div>
            </div>
            {saveError && (
              <div className="text-sm text-red-600 mr-4">
                {saveError}
              </div>
            )}
            <div className="flex items-center gap-4">
              <button
                onClick={handleExportTxt}
                className="inline-flex items-center px-4 py-2 border border-gray-300 text-sm font-medium rounded-lg shadow-sm text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
              >
                <Download className="h-4 w-4 mr-2" />
                Exporter en .txt
              </button>
              <button
                onClick={handleSave}
                disabled={saving || Object.keys(selectedAppreciations).length === 0}
                className={`
                  inline-flex items-center px-6 py-3 border border-transparent text-base font-medium rounded-lg shadow-sm text-white
                  ${Object.keys(selectedAppreciations).length === 0
                    ? 'bg-gray-400 cursor-not-allowed'
                    : saving
                      ? 'bg-blue-400 cursor-wait'
                      : 'bg-green-600 hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-green-500'
                  }
                `}
              >
                <Download className="h-5 w-5 mr-2" />
                {saving ? 'Export en cours...' : 'Exporter et fermer'}
              </button>
            </div>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}