import { createClient } from 'npm:@supabase/supabase-js@2.39.0';
import { createCorsResponse, createJsonResponse, createErrorResponse } from '../../../src/lib/corsUtils.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return createCorsResponse();
  }

  console.log('=== INITIALIZE EMBEDDINGS STARTED ===');
  
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const huggingFaceKey = Deno.env.get('HUGGINGFACE_API_KEY');

    console.log('=== Environment check ===', {
      supabaseUrl: !!supabaseUrl,
      supabaseKey: !!supabaseKey,
      huggingFaceKey: !!huggingFaceKey
    });

    if (!supabaseUrl || !supabaseKey) {
      console.error('Missing Supabase configuration');
      throw new Error('Configuration Supabase manquante');
    }

    if (!huggingFaceKey) {
      console.error('Missing Hugging Face API key');
      throw new Error('Clé API Hugging Face manquante');
    }

    const supabase = createClient(supabaseUrl, supabaseKey);
    let totalProcessed = 0;
    let totalFailed = 0;
    let batchCount = 0;
    const batchSize = 50;
    const batchDelayMs = 2000; // Délai de 2 secondes entre les lots
    const maxRetries = 3; // Nombre maximum de tentatives pour les erreurs 429

    console.log('=== Starting batch processing ===');
    
    while (true) {
      console.log(`Fetching batch ${batchCount + 1} of up to ${batchSize} records...`);
      const { data: records, error: fetchError } = await supabase
        .from('reference_chunks')
        .select('id, appreciation')
        .is('embeddings', null)
        .not('appreciation', 'is', null)
        .neq('appreciation', '')
        .limit(batchSize);

      if (fetchError) {
        console.error('Fetch error:', fetchError);
        throw new Error(`Erreur lors de la récupération: ${fetchError.message}`);
      }

      if (!records || records.length === 0) {
        console.log('No more records to process.');
        break;
      }

      console.log(`Found ${records.length} records in batch ${batchCount + 1}`);
      batchCount++;

      let processed = 0;
      let failed = 0;

      for (const record of records) {
        let retries = 0;
        let success = false;

        while (retries < maxRetries && !success) {
          try {
            if (!record.appreciation || typeof record.appreciation !== 'string' || record.appreciation.trim() === '') {
              console.warn(`Skipping record ${record.id}: Invalid or empty appreciation`);
              failed++;
              break;
            }

            console.log(`Processing record ${record.id}...`);

            const embeddingResponse = await fetch(
              'https://router.huggingface.co/hf-inference/models/sentence-transformers/all-MiniLM-L6-v2/pipeline/feature-extraction',
              {
                method: 'POST',
                headers: {
                  'Authorization': `Bearer ${huggingFaceKey}`,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                  inputs: [record.appreciation]
                })
              }
            );

            if (!embeddingResponse.ok) {
              const errorText = await embeddingResponse.text();
              console.error(`Embedding API error for record ${record.id}:`, embeddingResponse.status, errorText);

              if (embeddingResponse.status === 429) {
                retries++;
                const retryDelayMs = 1000 * Math.pow(2, retries); // Backoff exponentiel
                console.log(`Rate limit exceeded for record ${record.id}. Retrying in ${retryDelayMs}ms...`);
                await new Promise(resolve => setTimeout(resolve, retryDelayMs));
                continue;
              }

              throw new Error(`Erreur génération embedding: ${errorText}`);
            }

            const embeddingData = await embeddingResponse.json();
            console.log(`Embedding response for ${record.id}:`, typeof embeddingData, Array.isArray(embeddingData));
            
            let embedding: number[];
            if (Array.isArray(embeddingData) && Array.isArray(embeddingData[0])) {
              embedding = embeddingData[0];
            } else if (Array.isArray(embeddingData)) {
              embedding = embeddingData;
            } else {
              console.error('Invalid embedding format for record', record.id, ':', embeddingData);
              throw new Error('Format de réponse embedding invalide');
            }

            if (embedding.length !== 384) {
              console.error(`Invalid embedding dimensions for record ${record.id}:`, embedding.length);
              throw new Error(`Dimension embedding invalide: ${embedding.length}, attendu: 384`);
            }

            console.log(`Updating record ${record.id} with embedding...`);
            const { error: updateError } = await supabase
              .from('reference_chunks')
              .update({ embeddings: `[${embedding.join(',')}]` })
              .eq('id', record.id);

            if (updateError) {
              console.error(`Update error for record ${record.id}:`, updateError);
              throw new Error(`Erreur mise à jour: ${updateError.message}`);
            }

            processed++;
            totalProcessed++;
            success = true;
            console.log(`Successfully processed record ${record.id} (${processed}/${records.length} in batch ${batchCount})`);

            // Délai entre les requêtes individuelles
            await new Promise(resolve => setTimeout(resolve, 1000));

          } catch (error) {
            console.error(`Erreur pour l'enregistrement ${record.id}:`, error);
            retries++;
            if (retries < maxRetries && error.message.includes('429')) {
              const retryDelayMs = 1000 * Math.pow(2, retries);
              console.log(`Retrying record ${record.id} in ${retryDelayMs}ms...`);
              await new Promise(resolve => setTimeout(resolve, retryDelayMs));
            } else {
              failed++;
              totalFailed++;
              break;
            }
          }
        }
      }

      console.log(`Batch ${batchCount} completed: ${processed} processed, ${failed} failed`);

      // Délai entre les lots pour éviter les limites de taux
      if (records.length === batchSize) {
        console.log(`Waiting ${batchDelayMs}ms before next batch...`);
        await new Promise(resolve => setTimeout(resolve, batchDelayMs));
      }
    }

    console.log('=== Processing completed, creating index ===');
    if (totalProcessed > 0) {
      try {
        console.log('Creating vector index...');
        const { error: indexError } = await supabase.rpc('sql', {
          query: `CREATE INDEX IF NOT EXISTS reference_chunks_embeddings_idx ON reference_chunks USING ivfflat (embeddings vector_cosine_ops) WITH (lists = 100);`
        });
        
        if (indexError) {
          console.log('Index creation error (may already exist):', indexError);
        } else {
          console.log('Vector index created successfully');
        }
      } catch (indexError) {
        console.log('Index creation skipped (may already exist):', indexError);
      }
    }

    const result = {
      message: 'Traitement terminé',
      total_batches: batchCount,
      processed: totalProcessed,
      failed: totalFailed,
      total: totalProcessed + totalFailed,
      success_rate: totalProcessed + totalFailed > 0 ? totalProcessed / (totalProcessed + totalFailed) : 0
    };

    console.log('=== FINAL RESULT ===', result);

    return createJsonResponse(result);

  } catch (error) {
    console.error('=== FATAL ERROR in initialize-embeddings ===', error);
    
    return createErrorResponse(
      error instanceof Error ? error.message : 'Une erreur inattendue est survenue'
    );
  }
});