import { createClient } from 'npm:@supabase/supabase-js@2.39.0';
import { providerRegistry, getCachedResponse, cacheResponse } from './providerRegistry.ts';
import { enhancePromptWithRAG } from './ragEnhancer.ts';
import { createCorsResponse, createJsonResponse, createErrorResponse } from '../../../src/lib/corsUtils.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return createCorsResponse();
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !supabaseKey) {
      throw new Error('Configuration Supabase manquante');
    }

    const supabase = createClient(supabaseUrl, supabaseKey);
    const { provider: providerId, data } = await req.json();

    if (!providerId || !Array.isArray(data) || data.length === 0) {
      throw new Error('Données invalides');
    }

    // Fetch provider details from the database
    const { data: providerData, error: providerError } = await supabase.from('providers').select('*').eq('id', providerId).single();
    if (providerError || !providerData) {
      throw new Error(`Fournisseur non trouvé: ${providerId}`);
    }

    // Map provider names to registry keys
    const providerMap = {
      'Gemini': 'gemini',
      'Cohere': 'cohere',
      'Groq': 'groq',
      'OpenAI': 'openai'
    };

    const providerKey = providerMap[providerData.name];
    if (!providerKey) {
      throw new Error(`Provider ${providerData.name} non supporté`);
    }

    // Check cache first
    const cachedResponse = getCachedResponse(providerKey, data);
    if (cachedResponse) {
      return createJsonResponse({
        appreciations: cachedResponse
      });
    }

    const { data: promptTemplate, error: promptError } = await supabase.from('prompt_templates').select('content').eq('active', true).single();
    if (promptError || !promptTemplate?.content) {
      throw new Error('Impossible de récupérer le modèle de prompt');
    }

    // FIXED: Move studentData declaration before using it
    const studentData = data[0];

    // Enhance prompt with RAG - retrieve similar appreciations
    const enhancedPrompt = await enhancePromptWithRAG(supabase, promptTemplate.content, studentData);

    const providerConfig = providerRegistry[providerKey];
    if (!providerConfig) {
      throw new Error(`Provider ${providerKey} non supporté`);
    }

    const apiKey = Deno.env.get(`${providerKey.toUpperCase()}_API_KEY`);
    if (!apiKey) {
      throw new Error(`Clé API manquante pour ${providerKey}`);
    }

    const headers = {
      'Content-Type': 'application/json'
    };

    switch(providerKey){
      case 'gemini':
        headers['x-goog-api-key'] = apiKey;
        break;
      case 'cohere':
        headers['Authorization'] = `Bearer ${apiKey}`;
        break;
      case 'huggingface':
        headers['Authorization'] = `Bearer ${apiKey}`;
        break;
      case 'groq':
        headers['Authorization'] = `Bearer ${apiKey}`;
        break;
      case 'openai':
        headers['Authorization'] = `Bearer ${apiKey}`;
        break;
    }

    let appreciations = [];

    try {
      const response = await fetch(providerConfig.url, {
        method: providerConfig.method,
        headers,
        body: JSON.stringify(providerConfig.body(enhancedPrompt, studentData))
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(providerConfig.errorHandler(errorText));
      }

      const result = await response.json();
      appreciations = providerConfig.parse(result);
    } catch (error) {
      console.error('Error generating appreciation:', error);
      appreciations = [
        "Erreur lors de la génération de l'appréciation."
      ];
    }

    // Cache the response
    cacheResponse(providerKey, data, appreciations);

    return createJsonResponse({
      appreciations
    });
  } catch (error) {
    console.error('Error in generate-appreciation:', error);
    return createErrorResponse(
      error instanceof Error ? error.message : 'Une erreur inattendue est survenue'
    );
  }
});