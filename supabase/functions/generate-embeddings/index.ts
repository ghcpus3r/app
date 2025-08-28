import { createClient } from 'npm:@supabase/supabase-js@2.39.0';
import { createCorsResponse, createJsonResponse, createErrorResponse } from '../../../src/lib/corsUtils.ts';

interface EmbeddingRequest {
  text: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return createCorsResponse();
  }

  try {
    const { text }: EmbeddingRequest = await req.json();
    
    if (!text || typeof text !== 'string') {
      throw new Error('Texte invalide');
    }

    const huggingFaceKey = Deno.env.get('HUGGINGFACE_API_KEY');
    if (!huggingFaceKey) {
      throw new Error('Clé API Hugging Face manquante');
    }

    console.log('Generating embedding for text:', text.substring(0, 100) + '...');

    // Generate embedding using Hugging Face API
    const embeddingResponse = await fetch(
      'https://router.huggingface.co/hf-inference/models/sentence-transformers/all-MiniLM-L6-v2/pipeline/feature-extraction',
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${huggingFaceKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          inputs: [text]
        })
      }
    )

    if (!embeddingResponse.ok) {
      const errorText = await embeddingResponse.text();
      console.error('Hugging Face API error:', embeddingResponse.status, errorText);
      throw new Error(`Erreur Hugging Face: ${embeddingResponse.status} - ${errorText}`);
    }

    const embeddingData = await embeddingResponse.json();
    console.log('Embedding response type:', typeof embeddingData, 'Array:', Array.isArray(embeddingData));
    
    // Handle different response formats
    let embedding: number[];
    if (Array.isArray(embeddingData) && Array.isArray(embeddingData[0])) {
      embedding = embeddingData[0];
    } else if (Array.isArray(embeddingData)) {
      embedding = embeddingData;
    } else {
      console.error('Invalid embedding format:', embeddingData);
      throw new Error('Format de réponse embedding invalide');
    }

    // Validate embedding dimensions (should be 384 for all-MiniLM-L6-v2)
    if (embedding.length !== 384) {
      console.error('Invalid embedding dimensions:', embedding.length);
      throw new Error(`Dimension embedding invalide: ${embedding.length}, attendu: 384`);
    }

    console.log('Successfully generated embedding with', embedding.length, 'dimensions');

    return createJsonResponse({ 
      embedding,
      dimensions: embedding.length 
    });

  } catch (error) {
    console.error('Error in generate-embeddings:', error);
    
    return createErrorResponse(
      error instanceof Error ? error.message : 'Une erreur inattendue est survenue'
    );
  }
});