import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from './ui/dialog';
import { Brain, Plus, Edit2, Trash2, Save, X, AlertCircle, Database, TestTube, CheckCircle, XCircle, Clock, BarChart3, Activity, Sparkles } from 'lucide-react';
import { isAdmin } from '../lib/auth';
import { supabase } from '../lib/supabaseClient';

interface Provider {
  id: string;
  name: string;
  url: string;
  method: string;
  free: boolean;
  enabled: boolean;
  api_key_name: string;
  description: string;
  request_template: any;
  response_path: string;
  auth_type: 'bearer' | 'x-key' | 'google' | 'none';
  api_key_header: string;
  model_name: string;
  supports_batch: boolean;
  error_messages: Record<string, string>;
  dynamic_config: boolean;
  test_status: 'success' | 'failed' | 'pending' | 'not_tested';
  test_last_run: string;
  test_error_message: string;
  usage_count?: number;
  avg_response_time?: number;
  last_used?: string;
  success_rate?: number;
}

interface ProviderManagementProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ProviderManagement({ open, onOpenChange }: ProviderManagementProps) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editingProvider, setEditingProvider] = useState<Provider | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isInitializingEmbeddings, setIsInitializingEmbeddings] = useState(false);
  const [testingProvider, setTestingProvider] = useState<string | null>(null);
  const [testApiKey, setTestApiKey] = useState('');
  const [showTestDialog, setShowTestDialog] = useState(false);
  const [testingProviderId, setTestingProviderId] = useState<string | null>(null);
  const [showPresetDialog, setShowPresetDialog] = useState(false);
  const [stats, setStats] = useState<{
    totalProviders: number;
    activeProviders: number;
    totalUsage: number;
    avgResponseTime: number;
  } | null>(null);

  useEffect(() => {
    const checkAdmin = async () => {
      try {
        const adminStatus = await isAdmin();
        setIsAuthenticated(adminStatus);
        if (!adminStatus) {
          setError('Accès réservé aux administrateurs');
        } else {
          loadProviders();
          loadStats();
        }
      } catch (err) {
        setError('Erreur lors de la vérification des autorisations');
        console.error('Error checking admin:', err);
      }
    };
    if (open) {
      checkAdmin();
    }
  }, [open]);

  const loadProviders = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('providers')
        .select('*')
        .order('name');
      if (error) throw error;
      setProviders(data || []);
      setError(null);
    } catch (err) {
      setError('Erreur lors du chargement des providers');
      console.error('Error loading providers:', err);
    } finally {
      setLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      const { data: providers } = await supabase
        .from('providers')
        .select('*');
      if (providers) {
        const totalProviders = providers.length;
        const activeProviders = providers.filter(p => p.enabled).length;
        const totalUsage = providers.reduce((sum, p) => sum + (p.usage_count || 0), 0);
        const avgResponseTime = providers
          .filter(p => p.avg_response_time)
          .reduce((sum, p, _, arr) => sum + (p.avg_response_time || 0) / arr.length, 0);
        setStats({
          totalProviders,
          activeProviders,
          totalUsage,
          avgResponseTime: Math.round(avgResponseTime)
        });
      }
    } catch (err) {
      console.error('Error loading stats:', err);
    }
  };

  const handleInitializeEmbeddings = async () => {
    const userConfirmed = confirm('Voulez-vous initialiser les embeddings pour les appréciations de référence ? Cette opération traite 50 enregistrements par batch et peut prendre plusieurs minutes.');
    if (!userConfirmed) {
      return;
    }
    try {
      setIsInitializingEmbeddings(true);
      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/initialize-embeddings`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json'
          }
        }
      );
      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Erreur lors de l\'initialisation');
      }
      const result = await response.json();
      console.log('Initialization result:', result);
      setError(null);
      const message = `Initialisation terminée !\n\nTraités: ${result.processed || 0}\nÉchecs: ${result.failed || 0}\nTotal: ${result.total || 0}`;
      alert(message);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Erreur lors de l\'initialisation des embeddings';
      setError(errorMessage);
      console.error('Error initializing embeddings:', err);
      alert(`Erreur: ${errorMessage}`);
    } finally {
      setIsInitializingEmbeddings(false);
    }
  };

  const handleTestProvider = async (providerId: string) => {
    if (!testApiKey.trim()) {
      setError('Veuillez saisir une clé API pour le test');
      return;
    }
    try {
      setTestingProvider(providerId);
      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/test-provider`,
        {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            providerId,
            apiKey: testApiKey
          })
        }
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || 'Erreur lors du test');
      }
      const testStatus = result.success ? 'success' : 'failed';
      const { error: updateError } = await supabase
        .from('providers')
        .update({
          test_status: testStatus,
          test_last_run: new Date().toISOString(),
          test_error_message: result.success ? null : result.error
        })
        .eq('id', providerId);
      if (updateError) {
        console.error('Error updating test status:', updateError);
        throw new Error('Échec de la mise à jour du statut de test');
      }
      if (result.success) {
        setError(null);
        alert(`✅ Test réussi !\n\nRéponse: ${result.response}\nLatence: ${result.latency}ms`);
      } else {
        setError(`❌ Test échoué: ${result.error}`);
      }
      await loadProviders();
      setShowTestDialog(false);
      setTestApiKey('');
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Erreur lors du test du provider';
      setError(errorMessage);
      console.error('Error testing provider:', err);
      await supabase
        .from('providers')
        .update({
          test_status: 'failed',
          test_last_run: new Date().toISOString(),
          test_error_message: errorMessage
        })
        .eq('id', providerId);
    } finally {
      setTestingProvider(null);
    }
  };

  const getTestStatusIcon = (status: string) => {
    switch (status) {
      case 'success':
        return <CheckCircle className="h-4 w-4 text-green-500" />;
      case 'failed':
        return <XCircle className="h-4 w-4 text-red-500" />;
      case 'pending':
        return <Clock className="h-4 w-4 text-yellow-500" />;
      default:
        return <TestTube className="h-4 w-4 text-gray-400" />;
    }
  };

  const getTestStatusText = (status: string) => {
    switch (status) {
      case 'success':
        return 'Test réussi';
      case 'failed':
        return 'Test échoué';
      case 'pending':
        return 'Test en cours';
      default:
        return 'Non testé';
    }
  };

  const handleCreateFromPreset = async (presetName: string) => {
    const presets = getProviderPresets();
    const preset = presets.find(p => p.name === presetName);
    if (!preset) return;
    try {
      setLoading(true);
      setEditingProvider(preset.config);
      setIsEditDialogOpen(true);
      setShowPresetDialog(false);
      setError(null);
    } catch (err) {
      setError('Erreur lors du chargement du preset');
      console.error('Error loading preset:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveProvider = async (provider: Partial<Provider>) => {
    try {
      setLoading(true);
      const { data: existing } = await supabase
        .from('providers')
        .select('id')
        .eq('name', provider.name)
        .eq('model_name', provider.model_name)
        .neq('id', provider.id || '')
        .maybeSingle();
      if (existing) {
        setError(`Un provider avec le nom "${provider.name}" et le modèle "${provider.model_name}" existe déjà`);
        return;
      }
      const { data, error } = await supabase
        .from('providers')
        .upsert([{
          ...provider,
          updated_at: new Date().toISOString(),
        }])
        .select();
      if (error) {
        if (error.code === '23505') {
          setError(`Un provider avec le nom "${provider.name}" et le modèle "${provider.model_name}" existe déjà`);
        } else {
          throw error;
        }
      }
      await loadProviders();
      setIsEditDialogOpen(false);
      setEditingProvider(null);
      setError(null);
    } catch (err) {
      setError('Erreur lors de la sauvegarde du provider');
      console.error('Error saving provider:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteProvider = async (id: string) => {
    if (!confirm('Êtes-vous sûr de vouloir supprimer ce provider ?')) return;
    try {
      setLoading(true);
      const { error } = await supabase
        .from('providers')
        .delete()
        .eq('id', id);
      if (error) throw error;
      await loadProviders();
      setError(null);
    } catch (err) {
      setError('Erreur lors de la suppression du provider');
      console.error('Error deleting provider:', err);
    } finally {
      setLoading(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Brain className="h-6 w-6 text-indigo-600" />
              Gestion des Providers IA
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="text-sm text-gray-500">
              Accès réservé aux administrateurs.
            </div>
            {error && (
              <div className="text-sm text-red-600 flex items-center gap-1">
                <AlertCircle className="h-4 w-4" />
                {error}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Brain className="h-6 w-6 text-indigo-600" />
            Gestion des Providers IA
          </DialogTitle>
        </DialogHeader>
        
        {/* Dashboard Stats */}
        {stats && (
          <div className="grid grid-cols-4 gap-4 mb-6">
            <div className="bg-blue-50 p-4 rounded-lg">
              <div className="flex items-center gap-2">
                <Database className="h-5 w-5 text-blue-600" />
                <span className="text-sm font-medium text-blue-900">Total Providers</span>
              </div>
              <p className="text-2xl font-bold text-blue-900 mt-1">{stats.totalProviders}</p>
            </div>
            <div className="bg-green-50 p-4 rounded-lg">
              <div className="flex items-center gap-2">
                <CheckCircle className="h-5 w-5 text-green-600" />
                <span className="text-sm font-medium text-green-900">Actifs</span>
              </div>
              <p className="text-2xl font-bold text-green-900 mt-1">{stats.activeProviders}</p>
            </div>
            <div className="bg-purple-50 p-4 rounded-lg">
              <div className="flex items-center gap-2">
                <BarChart3 className="h-5 w-5 text-purple-600" />
                <span className="text-sm font-medium text-purple-900">Utilisations</span>
              </div>
              <p className="text-2xl font-bold text-purple-900 mt-1">{stats.totalUsage}</p>
            </div>
            <div className="bg-orange-50 p-4 rounded-lg">
              <div className="flex items-center gap-2">
                <Activity className="h-5 w-5 text-orange-600" />
                <span className="text-sm font-medium text-orange-900">Temps moyen</span>
              </div>
              <p className="text-2xl font-bold text-orange-900 mt-1">{stats.avgResponseTime}ms</p>
            </div>
          </div>
        )}

        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <div className="flex gap-4">
              <button
                onClick={() => {
                  setEditingProvider(null);
                  setIsEditDialogOpen(true);
                }}
                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 transition-colors"
              >
                <Plus className="h-4 w-4" />
                Ajouter un provider
              </button>
              <button
                onClick={() => setShowPresetDialog(true)}
                className="flex items-center gap-2 px-4 py-2 bg-purple-600 text-white rounded-md hover:bg-purple-700 transition-colors"
              >
                <Sparkles className="h-4 w-4" />
                Presets
              </button>
              <button
                onClick={handleInitializeEmbeddings}
                disabled={isInitializingEmbeddings}
                className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Sparkles className="h-4 w-4" />
                {isInitializingEmbeddings ? 'Initialisation...' : 'Initialiser les embeddings'}
              </button>
            </div>
          </div>

          {error && (
            <div className="text-sm text-red-600 flex items-center gap-1 p-3 bg-red-50 rounded-md">
              <AlertCircle className="h-4 w-4" />
              {error}
            </div>
          )}

          <div className="grid gap-4">
            {providers.map((provider) => (
              <div
                key={provider.id}
                className="p-6 border rounded-lg bg-white shadow-sm hover:shadow-md transition-shadow"
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-2">
                      <h3 className="text-lg font-semibold">{provider.name}</h3>
                      <div className="flex items-center gap-2">
                        {provider.free && (
                          <span className="px-2 py-1 text-xs bg-green-100 text-green-800 rounded-full">
                            Gratuit
                          </span>
                        )}
                        {provider.dynamic_config && (
                          <span className="px-2 py-1 text-xs bg-blue-100 text-blue-800 rounded-full">
                            Config dynamique
                          </span>
                        )}
                        <span className={`px-2 py-1 text-xs rounded-full ${
                          provider.enabled 
                            ? 'bg-green-100 text-green-800' 
                            : 'bg-gray-100 text-gray-800'
                        }`}>
                          {provider.enabled ? 'Actif' : 'Inactif'}
                        </span>
                      </div>
                    </div>
                    
                    <p className="text-sm text-gray-600 mb-3">{provider.description}</p>
                    
                    <div className="grid grid-cols-2 gap-4 text-sm text-gray-500">
                      <div>
                        <p><strong>URL:</strong> {provider.url}</p>
                        <p><strong>Méthode:</strong> {provider.method}</p>
                        <p><strong>Modèle:</strong> {provider.model_name || 'Non spécifié'}</p>
                        <p><strong>Utilisations:</strong> {provider.usage_count || 0}</p>
                      </div>
                      <div>
                        <p><strong>Auth:</strong> {provider.auth_type || 'bearer'}</p>
                        <p><strong>Batch:</strong> {provider.supports_batch ? 'Oui' : 'Non'}</p>
                        <p><strong>Temps moyen:</strong> {provider.avg_response_time ? `${provider.avg_response_time}ms` : 'N/A'}</p>
                        <div className="flex items-center gap-2">
                          <strong>Test:</strong>
                          {getTestStatusIcon(provider.test_status)}
                          <span>{getTestStatusText(provider.test_status)}</span>
                        </div>
                      </div>
                    </div>
                    
                    {provider.test_status === 'failed' && provider.test_error_message && (
                      <div className="mt-2 p-2 bg-red-50 border border-red-200 rounded text-sm text-red-700">
                        <strong>Erreur de test:</strong> {provider.test_error_message}
                      </div>
                    )}
                  </div>
                  
                  <div className="flex flex-col gap-2 ml-4">
                    <button
                      onClick={() => {
                        setTestingProviderId(provider.id);
                        setShowTestDialog(true);
                        setTestApiKey('');
                      }}
                      disabled={testingProvider === provider.id}
                      className="flex items-center gap-2 px-3 py-2 text-sm bg-blue-50 text-blue-700 rounded-md hover:bg-blue-100 disabled:opacity-50"
                    >
                      {testingProvider === provider.id ? (
                        <Clock className="h-4 w-4 animate-spin" />
                      ) : (
                        <TestTube className="h-4 w-4" />
                      )}
                      Tester
                    </button>
                    <button
                      onClick={() => {
                        setEditingProvider(provider);
                        setIsEditDialogOpen(true);
                      }}
                      className="flex items-center gap-2 px-3 py-2 text-sm text-gray-600 hover:text-gray-800 rounded-md hover:bg-gray-100"
                    >
                      <Edit2 className="h-4 w-4" />
                      Modifier
                    </button>
                    <button
                      onClick={() => handleDeleteProvider(provider.id)}
                      className="flex items-center gap-2 px-3 py-2 text-sm text-gray-600 hover:text-red-600 rounded-md hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                      Supprimer
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {isEditDialogOpen && (
          <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  {editingProvider ? 'Modifier le Provider' : 'Ajouter un Provider'}
                </DialogTitle>
              </DialogHeader>
              <ProviderEditForm
                provider={editingProvider}
                onSave={handleSaveProvider}
                onCancel={() => {
                  setIsEditDialogOpen(false);
                  setEditingProvider(null);
                }}
              />
            </DialogContent>
          </Dialog>
        )}

        {showTestDialog && (
          <Dialog open={showTestDialog} onOpenChange={setShowTestDialog}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Tester le Provider</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Clé API (temporaire, non sauvegardée)
                  </label>
                  <input
                    type="password"
                    value={testApiKey}
                    onChange={(e) => setTestApiKey(e.target.value)}
                    className="w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500"
                    placeholder="Saisissez votre clé API..."
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Cette clé ne sera pas sauvegardée et sera utilisée uniquement pour le test.
                  </p>
                </div>
                {error && (
                  <div className="text-sm text-red-600 flex items-center gap-1 p-3 bg-red-50 rounded-md">
                    <AlertCircle className="h-4 w-4" />
                    {error}
                  </div>
                )}
              </div>
              <DialogFooter>
                <button
                  onClick={() => {
                    setShowTestDialog(false);
                    setTestApiKey('');
                    setError(null);
                  }}
                  className="px-4 py-2 text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200"
                >
                  Annuler
                </button>
                <button
                  onClick={() => testingProviderId && handleTestProvider(testingProviderId)}
                  disabled={!testApiKey.trim() || testingProvider !== null}
                  className="px-4 py-2 text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {testingProvider ? 'Test en cours...' : 'Lancer le test'}
                </button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}

        {showPresetDialog && (
          <Dialog open={showPresetDialog} onOpenChange={setShowPresetDialog}>
            <DialogContent className="max-w-4xl max-h-[70vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Sparkles className="h-6 w-6 text-purple-600" />
                  Presets de Providers
                </DialogTitle>
              </DialogHeader>
              <PresetSelector onSelect={handleCreateFromPreset} onCancel={() => setShowPresetDialog(false)} />
            </DialogContent>
          </Dialog>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface ProviderEditFormProps {
  provider: Provider | null;
  onSave: (provider: Partial<Provider>) => void;
  onCancel: () => void;
}

function ProviderEditForm({ provider, onSave, onCancel }: ProviderEditFormProps) {
  const [formData, setFormData] = useState<Partial<Provider>>(
    provider || {
      name: '',
      url: '',
      method: 'POST',
      free: false,
      enabled: true,
      api_key_name: '',
      description: '',
      request_template: null,
      response_path: '',
      auth_type: 'bearer',
      api_key_header: '',
      model_name: '',
      supports_batch: false,
      error_messages: {},
      dynamic_config: true,
    }
  );
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'basic' | 'advanced' | 'template'>('basic');

  const checkProviderExists = async (name: string, model_name: string, id?: string) => {
    try {
      const { data: existing } = await supabase
        .from('providers')
        .select('id')
        .eq('name', name)
        .eq('model_name', model_name)
        .neq('id', id || '')
        .maybeSingle();
      if (existing) {
        setNameError(`Un provider avec le nom "${name}" et le modèle "${model_name}" existe déjà`);
        return true;
      }
      setNameError(null);
      return false;
    } catch (err) {
      console.error('Error checking provider existence:', err);
      return false;
    }
  };

  const validateJsonTemplate = (jsonString: string): boolean => {
    try {
      if (jsonString.trim()) {
        JSON.parse(jsonString);
      }
      setTemplateError(null);
      return true;
    } catch (error) {
      setTemplateError('JSON invalide: ' + error.message);
      return false;
    }
  };

  const handleTemplateChange = (value: string) => {
    setFormData({ 
      ...formData, 
      request_template: value.trim() ? value : null 
    });
    if (value.trim()) {
      validateJsonTemplate(value);
    } else {
      setTemplateError(null);
    }
  };

  const handleSubmit = async () => {
    if (templateError || nameError) return;
    const exists = await checkProviderExists(formData.name!, formData.model_name!, formData.id);
    if (exists) return;
    if (formData.request_template && typeof formData.request_template === 'string') {
      if (!validateJsonTemplate(formData.request_template)) {
        return;
      }
      try {
        formData.request_template = JSON.parse(formData.request_template);
      } catch (error) {
        setTemplateError('Erreur lors de la conversion du template');
        return;
      }
    }
    onSave(formData);
  };

  return (
    <div className="space-y-6 max-h-[70vh] overflow-y-auto">
      {/* Tabs */}
      <div className="border-b">
        <nav className="flex space-x-8">
          {[
            { id: 'basic', label: 'Configuration de base' },
            { id: 'advanced', label: 'Configuration avancée' },
            { id: 'template', label: 'Template de requête' }
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`py-2 px-1 border-b-2 font-medium text-sm ${
                activeTab === tab.id
                  ? 'border-indigo-500 text-indigo-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      {activeTab === 'basic' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700">Nom *</label>
              <input
                type="text"
                value={formData.name || ''}
                onChange={async (e) => {
                  const newName = e.target.value;
                  setFormData({ ...formData, name: newName });
                  if (newName && formData.model_name) {
                    await checkProviderExists(newName, formData.model_name, formData.id);
                  }
                }}
                className="mt-1 w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-indigo-500"
                placeholder="ex: OpenAI GPT"
              />
              {nameError && (
                <p className="text-sm text-red-600 mt-1">{nameError}</p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700">Modèle</label>
              <input
                type="text"
                value={formData.model_name || ''}
                onChange={async (e) => {
                  const newModelName = e.target.value;
                  setFormData({ ...formData, model_name: newModelName });
                  if (formData.name && newModelName) {
                    await checkProviderExists(formData.name, newModelName, formData.id);
                  }
                }}
                className="mt-1 w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-indigo-500"
                placeholder="ex: gpt-3.5-turbo"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">URL de l'API *</label>
            <input
              type="url"
              value={formData.url || ''}
              onChange={(e) => setFormData({ ...formData, url: e.target.value })}
              className="mt-1 w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-indigo-500"
              placeholder="https://api.openai.com/v1/chat/completions"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">Description</label>
            <textarea
              value={formData.description || ''}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="mt-1 w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-indigo-500"
              rows={2}
              placeholder="Description du provider..."
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700">Méthode HTTP</label>
              <select
                value={formData.method || 'POST'}
                onChange={(e) => setFormData({ ...formData, method: e.target.value })}
                className="mt-1 w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-indigo-500"
              >
                <option value="POST">POST</option>
                <option value="GET">GET</option>
                <option value="PUT">PUT</option>
                <option value="PATCH">PATCH</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700">Type d'authentification</label>
              <select
                value={formData.auth_type || 'bearer'}
                onChange={(e) => setFormData({ ...formData, auth_type: e.target.value as any })}
                className="mt-1 w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-indigo-500"
              >
                <option value="bearer">Bearer Token</option>
                <option value="x-key">X-API-Key</option>
                <option value="google">Google API Key</option>
                <option value="none">Aucune</option>
              </select>
            </div>
          </div>

          {(formData.auth_type === 'x-key' || formData.auth_type === 'google') && (
            <div>
              <label className="block text-sm font-medium text-gray-700">Nom de l'en-tête</label>
              <input
                type="text"
                value={formData.api_key_header || ''}
                onChange={(e) => setFormData({ ...formData, api_key_header: e.target.value })}
                className="mt-1 w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-indigo-500"
                placeholder={formData.auth_type === 'google' ? 'x-goog-api-key' : 'x-api-key'}
              />
            </div>
          )}

          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={formData.free || false}
                onChange={(e) => setFormData({ ...formData, free: e.target.checked })}
                className="h-4 w-4 text-indigo-600 focus:ring-indigo-500"
              />
              <label className="text-sm font-medium text-gray-700">Gratuit</label>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={formData.enabled || false}
                onChange={(e) => setFormData({ ...formData, enabled: e.target.checked })}
                className="h-4 w-4 text-indigo-600 focus:ring-indigo-500"
              />
              <label className="text-sm font-medium text-gray-700">Activé</label>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={formData.supports_batch || false}
                onChange={(e) => setFormData({ ...formData, supports_batch: e.target.checked })}
                className="h-4 w-4 text-indigo-600 focus:ring-indigo-500"
              />
              <label className="text-sm font-medium text-gray-700">Support batch</label>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'advanced' && (
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700">Chemin de réponse *</label>
            <input
              type="text"
              value={formData.response_path || ''}
              onChange={(e) => setFormData({ ...formData, response_path: e.target.value })}
              className="mt-1 w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-indigo-500"
              placeholder="choices[0].message.content"
            />
            <p className="text-xs text-gray-500 mt-1">
              Chemin JSONPath pour extraire le texte de la réponse
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">Messages d'erreur (JSON)</label>
            <textarea
              value={typeof formData.error_messages === 'object' 
                ? JSON.stringify(formData.error_messages, null, 2) 
                : formData.error_messages || '{}'}
              onChange={(e) => {
                try {
                  const parsed = JSON.parse(e.target.value || '{}');
                  setFormData({ ...formData, error_messages: parsed });
                } catch {
                  setFormData({ ...formData, error_messages: e.target.value });
                }
              }}
              className="mt-1 w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-indigo-500 font-mono text-sm"
              rows={4}
              placeholder={`{
  "rate_limit": "Limite de requêtes atteinte",
  "invalid_api_key": "Clé API invalide"
}`}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">Nom de la variable d'environnement</label>
            <input
              type="text"
              value={formData.api_key_name || ''}
              onChange={(e) => setFormData({ ...formData, api_key_name: e.target.value })}
              className="mt-1 w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-indigo-500"
              placeholder="OPENAI_API_KEY"
            />
            <p className="text-xs text-gray-500 mt-1">
              Nom de la variable d'environnement contenant la clé API
            </p>
          </div>
        </div>
      )}

      {activeTab === 'template' && (
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700">Template de requête (JSON) *</label>
            <textarea
              value={typeof formData.request_template === 'object' 
                ? JSON.stringify(formData.request_template, null, 2) 
                : formData.request_template || ''}
              onChange={(e) => handleTemplateChange(e.target.value)}
              className="mt-1 w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-indigo-500 font-mono text-sm"
              rows={12}
              placeholder={`{
  "model": "{model_name}",
  "messages": [
    {
      "role": "system",
      "content": "{prompt}"
    },
    {
      "role": "user", 
      "content": "Données de l'élève: {student_data}"
    }
  ],
  "max_tokens": 2000,
  "temperature": 0.7
}`}
            />
            {templateError && (
              <p className="text-sm text-red-600 mt-1">{templateError}</p>
            )}
            <div className="text-xs text-gray-500 mt-2 space-y-1">
              <p><strong>Variables disponibles:</strong></p>
              <ul className="list-disc list-inside ml-2 space-y-1">
                <li><code>{'{prompt}'}</code> - Le prompt système complet</li>
                <li><code>{'{student_data}'}</code> - Les données de l'élève (JSON)</li>
                <li><code>{'{model_name}'}</code> - Le nom du modèle</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      <DialogFooter>
        <button
          onClick={onCancel}
          className="px-4 py-2 text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200"
        >
          Annuler
        </button>
        <button
          onClick={handleSubmit}
          disabled={templateError !== null || nameError !== null}
          className="px-4 py-2 text-white bg-indigo-600 rounded-md hover:bg-indigo-700"
        >
          <Save className="h-4 w-4 inline mr-2" />
          Sauvegarder
        </button>
      </DialogFooter>
    </div>
  );
}

interface PresetSelectorProps {
  onSelect: (presetName: string) => void;
  onCancel: () => void;
}

function PresetSelector({ onSelect, onCancel }: PresetSelectorProps) {
  const presets = getProviderPresets();

  return (
    <div className="flex flex-col space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 min-h-0">
        {presets.map((preset) => (
          <div
            key={preset.name}
            className="border rounded-lg p-6 hover:shadow-md transition-shadow cursor-pointer"
            onClick={() => onSelect(preset.name)}
          >
            <div className="flex items-center gap-3 mb-3">
              <preset.icon className="h-8 w-8 text-indigo-600" />
              <div>
                <h3 className="text-lg font-semibold">{preset.name}</h3>
                <p className="text-sm text-gray-600">{preset.description}</p>
              </div>
            </div>
            
            <div className="space-y-2 text-sm text-gray-500">
              <p><strong>URL:</strong> {preset.config.url}</p>
              <p><strong>Modèle:</strong> {preset.config.model_name}</p>
              <p><strong>Auth:</strong> {preset.config.auth_type}</p>
              <div className="flex gap-2 mt-3">
                {preset.config.free && (
                  <span className="px-2 py-1 text-xs bg-green-100 text-green-800 rounded-full">
                    Gratuit
                  </span>
                )}
                <span className="px-2 py-1 text-xs bg-blue-100 text-blue-800 rounded-full">
                  Prêt à l'emploi
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
      
      <DialogFooter>
        <button
          onClick={onCancel}
          className="px-4 py-2 text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200"
        >
          Annuler
        </button>
      </DialogFooter>
    </div>
  );
}

function getProviderPresets() {
  return [
    {
      name: 'OpenAI GPT-3.5',
      description: 'Le modèle GPT-3.5 Turbo d\'OpenAI, rapide et efficace',
      icon: Brain,
      config: {
        name: 'OpenAI GPT-3.5',
        url: 'https://api.openai.com/v1/chat/completions',
        method: 'POST',
        free: false,
        enabled: true,
        api_key_name: 'OPENAI_API_KEY',
        description: 'Modèle GPT-3.5 Turbo d\'OpenAI pour la génération d\'appréciations scolaires',
        request_template: {
          model: '{model_name}',
          messages: [
            { role: 'system', content: '{prompt}' },
            { role: 'user', content: 'Données de l\'élève: {student_data}' }
          ],
          max_tokens: 2000,
          temperature: 0.7
        },
        response_path: 'choices[0].message.content',
        auth_type: 'bearer',
        model_name: 'gpt-3.5-turbo',
        supports_batch: false,
        error_messages: {
          'insufficient_quota': 'Quota OpenAI dépassé. Réessayez plus tard.',
          'rate_limit': 'Limite de requêtes OpenAI atteinte. Réessayez plus tard.',
          'invalid_api_key': 'Clé API OpenAI invalide.'
        },
        dynamic_config: true
      }
    },
    {
      name: 'Google Gemini 2.0 Flash',
      description: 'Le modèle Gemini 2.0 Flash de Google, rapide et gratuit',
      icon: Sparkles,
      config: {
        name: 'Google Gemini 2.0 Flash',
        url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent',
        method: 'POST',
        free: true,
        enabled: true,
        api_key_name: 'GEMINI_API_KEY',
        description: 'Modèle Gemini 2.0 Flash de Google, gratuit et performant',
        request_template: {
          contents: [{
            parts: [{
              text: '{prompt}\n\nDonnées de l\'élève:\n{student_data}'
            }]
          }],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 2000
          }
        },
        response_path: 'candidates[0].content.parts[0].text',
        auth_type: 'google',
        api_key_header: 'x-goog-api-key',
        model_name: 'gemini-2.0-flash',
        supports_batch: false,
        error_messages: {
          'quota exceeded': 'Quota Google Gemini dépassé. Réessayez plus tard.',
          'rate_limit': 'Limite de requêtes Gemini atteinte. Réessayez plus tard.'
        },
        dynamic_config: true
      }
    },
    {
      name: 'Groq Llama 3.3 70B',
      description: 'Modèle Llama 3.3 70B sur Groq, très rapide et gratuit',
      icon: Sparkles,
      config: {
        name: 'Groq Llama 3.3 70B',
        url: 'https://api.groq.com/openai/v1/chat/completions',
        method: 'POST',
        free: true,
        enabled: true,
        api_key_name: 'GROQ_API_KEY',
        description: 'Modèle Llama 3.3 70B sur l\'infrastructure ultra-rapide de Groq',
        request_template: {
          model: '{model_name}',
          messages: [
            { role: 'system', content: '{prompt}' },
            { role: 'user', content: 'Données de l\'élève: {student_data}' }
          ],
          temperature: 0.7,
          max_tokens: 2000
        },
        response_path: 'choices[0].message.content',
        auth_type: 'bearer',
        model_name: 'llama-3.3-70b-versatile',
        supports_batch: false,
        error_messages: {
          'insufficient_quota': 'Quota Groq insuffisant. Réessayez plus tard.',
          'rate_limit': 'Limite de requêtes Groq atteinte. Réessayez plus tard.'
        },
        dynamic_config: true
      }
    },
    {
      name: 'Mistral AI',
      description: 'Modèle Mistral Small, français et performant',
      icon: Brain,
      config: {
        name: 'Mistral AI',
        url: 'https://api.mistral.ai/v1/chat/completions',
        method: 'POST',
        free: false,
        enabled: true,
        api_key_name: 'MISTRAL_API_KEY',
        description: 'Modèle Mistral Small, optimisé pour le français',
        request_template: {
          model: '{model_name}',
          messages: [
            { role: 'system', content: '{prompt}' },
            { role: 'user', content: 'Données de l\'élève: {student_data}' }
          ],
          temperature: 0.7,
          max_tokens: 2000
        },
        response_path: 'choices[0].message.content',
        auth_type: 'bearer',
        model_name: 'mistral-small-latest',
        supports_batch: false,
        error_messages: {
          'insufficient_quota': 'Quota Mistral dépassé. Réessayez plus tard.',
          'rate_limit': 'Limite de requêtes Mistral atteinte. Réessayez plus tard.'
        },
        dynamic_config: true
      }
    },
    {
      name: 'Cohere Command R',
      description: 'Modèle Command R de Cohere, optimisé pour les tâches de génération',
      icon: Activity,
      config: {
        name: 'Cohere Command R',
        url: 'https://api.cohere.com/v2/chat',
        method: 'POST',
        free: false,
        enabled: true,
        api_key_name: 'COHERE_API_KEY',
        description: 'Modèle Command R de Cohere, excellent pour la génération de texte',
        request_template: {
          model: '{model_name}',
          messages: [
            { role: 'system', content: '{prompt}' },
            { role: 'user', content: 'Données de l\'élève: {student_data}' }
          ],
          temperature: 0.3,
          max_tokens: 2000
        },
        response_path: 'message.content[0].text',
        auth_type: 'bearer',
        model_name: 'command-r-03-2024',
        supports_batch: false,
        error_messages: {
          'rate_limit': 'Limite de requêtes Cohere atteinte. Réessayez plus tard.',
          'insufficient_quota': 'Quota Cohere insuffisant. Réessayez plus tard.'
        },
        dynamic_config: true
      }
    },
    {
      name: 'Hugging Face Aya',
      description: 'Modèle Aya Expanse 8B via Hugging Face, gratuit',
      icon: Database,
      config: {
        name: 'Hugging Face Aya',
        url: 'https://api-inference.huggingface.co/models/CohereLabs/aya-expanse-8b',
        method: 'POST',
        free: true,
        enabled: true,
        api_key_name: 'HUGGINGFACE_API_KEY',
        description: 'Modèle Aya Expanse 8B via l\'API Hugging Face Inference',
        request_template: {
          inputs: '{prompt}\n\nVoici les données de l\'élève:\n{student_data}\n\nGénère une appréciation personnalisée pour cet élève.',
          parameters: {
            temperature: 0.7,
            max_new_tokens: 2000,
            return_full_text: false,
            do_sample: true
          }
        },
        response_path: '[0].generated_text',
        auth_type: 'bearer',
        model_name: 'aya-expanse-8b',
        supports_batch: false,
        error_messages: {
          'rate limit': 'Limite de requêtes Hugging Face atteinte. Réessayez plus tard.',
          'loading': 'Modèle en cours de chargement. Réessayez dans quelques secondes.'
        },
        dynamic_config: true
      }
    }
  ];
}