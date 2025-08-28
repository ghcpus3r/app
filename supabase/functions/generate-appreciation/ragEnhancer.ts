import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2.39.0';

interface StudentData {
  name: string;
  averageComment: string;
  evolution: string;
  regularity: string;
  participation: string;
  comment: string;
}

interface SimilarAppreciation {
  id: string;
  appreciation: string;
  category: string;
  tone: string;
  performance_level: string;
  trimestre: string;
  similarity: number;
}

/**
 * Enhances the base prompt with relevant examples from the reference_chunks table
 * using RAG (Retrieval-Augmented Generation)
 */
export async function enhancePromptWithRAG(
  supabase: SupabaseClient,
  basePrompt: string,
  studentData: StudentData
): Promise<string> {
  try {
    console.log('=== RAG Enhancement Started ===');
    console.log('Student data:', JSON.stringify(studentData, null, 2));
    
    // First, check what values exist in the database
    const { data: dbValues, error: dbError } = await supabase
      .from('reference_chunks')
      .select('performance_level, tone, category')
      .not('embeddings', 'is', null)
      .limit(10);
    
    if (!dbError && dbValues) {
      console.log('Sample DB values:', dbValues.slice(0, 3));
    }
    
    // Generate embedding for student data
    const searchQuery = createSearchQuery(studentData);
    console.log('Search query:', searchQuery);
    
    const embeddingResponse = await fetch( 
      `${Deno.env.get('SUPABASE_URL')}/functions/v1/generate-embeddings`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ text: searchQuery })
      }
    );

    if (!embeddingResponse.ok) {
      const errorText = await embeddingResponse.text();
      console.error('Failed to generate query embedding:', embeddingResponse.status, errorText);
      return basePrompt;
    }

    const { embedding } = await embeddingResponse.json();
    console.log('Generated embedding dimensions:', embedding?.length);
    
    // Determine filters based on student performance
    const filters = determineFilters(studentData);
    console.log('Applied filters:', filters);
    
    // First, check if we have any embeddings in the database
    const { error: countError, count } = await supabase
      .from('reference_chunks')
      .select('id', { count: 'exact', head: true }) // ✅ head: true → no data, just count
      .not('embeddings', 'is', null);
    
    if (countError) {
      console.error('Error checking embeddings count:', countError);
      return basePrompt;
    }
    
    console.log('Total embeddings in database:', count); // ✅ Le vrai nombre total
    
    if (count === 0) {
      console.log('No embeddings found in database. Please initialize embeddings first.');
      return basePrompt;
    }
    
    // Try multiple search strategies
    let similarAppreciations: SimilarAppreciation[] = [];
    
    // Strategy 1: Search with filters but lower threshold
    console.log('Trying search with filters (threshold 0.5)...');
    const { data: filteredResults, error: filteredError } = await supabase.rpc('match_appreciations', {
      query_embedding: `[${embedding.join(',')}]`,
      match_threshold: 0.5, // Lower threshold
      match_count: 5,
      filter_category: filters.category,
      filter_performance_level: filters.performance_level,
      filter_tone: filters.tone
    });

    if (filteredError) {
      console.error('Error with filtered search:', filteredError);
    } else if (filteredResults && filteredResults.length > 0) {
      similarAppreciations = filteredResults as SimilarAppreciation[];
      console.log('Found', similarAppreciations.length, 'appreciations with filters');
    }
    
    // Strategy 2: Search with only performance_level filter
    if ((!similarAppreciations || similarAppreciations.length === 0) && filters.performance_level) {
      console.log('Trying search with performance_level only...');
      const { data: perfResults, error: perfError } = await supabase.rpc('match_appreciations', {
        query_embedding: `[${embedding.join(',')}]`,
        match_threshold: 0.4,
        match_count: 5,
        filter_category: null,
        filter_performance_level: filters.performance_level,
        filter_tone: null
      });
      
      if (!perfError && perfResults && perfResults.length > 0) {
        similarAppreciations = perfResults as SimilarAppreciation[];
        console.log('Found', similarAppreciations.length, 'appreciations with performance_level only');
      }
    }
    
    // Strategy 3: Search without filters but with very low threshold
    if (!similarAppreciations || similarAppreciations.length === 0) {
      console.log('Trying search without filters (threshold 0.3)...');
      const { data: unfiltered, error: unfilteredError } = await supabase.rpc('match_appreciations', {
        query_embedding: `[${embedding.join(',')}]`,
        match_threshold: 0.3, // Very low threshold
        match_count: 5,
        filter_category: null,
        filter_performance_level: null,
        filter_tone: null
      });
      
      if (unfilteredError) {
        console.error('Unfiltered search failed:', unfilteredError);
      } else if (unfiltered && unfiltered.length > 0) {
        similarAppreciations = unfiltered as SimilarAppreciation[];
        console.log('Found', similarAppreciations.length, 'appreciations without filters');
      }
    }
    
    // Strategy 4: Fallback to simple query
    if (!similarAppreciations || similarAppreciations.length === 0) {
      console.log('Trying fallback query...');
      const { data: fallbackData, error: fallbackError } = await supabase
        .from('reference_chunks')
        .select('id, appreciation, category, tone, performance_level, trimestre')
        .not('embeddings', 'is', null)
        .not('appreciation', 'is', null)
        .neq('appreciation', '')
        .limit(5);
      
      if (fallbackError) {
        console.error('Fallback query failed:', fallbackError);
        return basePrompt;
      }
      
      console.log('Fallback query returned:', fallbackData?.length || 0, 'results');
      if (fallbackData && fallbackData.length > 0) {
        similarAppreciations = fallbackData.map(item => ({
          ...item,
          similarity: 0.5 // Default similarity
        })) as SimilarAppreciation[];
      }
    }
    
    if (!similarAppreciations || similarAppreciations.length === 0) {
      console.log('No similar appreciations found with any strategy, using base prompt');
      return basePrompt;
    }
    
    console.log('Final result: Found', similarAppreciations.length, 'similar appreciations');
    similarAppreciations.forEach((app, index) => {
      console.log(`Appreciation ${index + 1}: similarity=${(app.similarity * 100).toFixed(1)}%, performance_level=${app.performance_level}, tone=${app.tone}`);
    });
    
    // Enhance the prompt with retrieved examples
    const enhancedPrompt = buildEnhancedPrompt(
      basePrompt,
      similarAppreciations,
      studentData
    );
    
    console.log('=== RAG Enhancement Completed ===');
    return enhancedPrompt;
  } catch (error) {
    console.error('Error in RAG enhancement:', error);
    return basePrompt; // Fallback to base prompt
  }
}

/**
 * Creates a semantically enriched search query to maximize retrieval relevance
 * Prioritizes key academic signals and adds contextual structure for better embeddings
 */
function createSearchQuery(studentData: StudentData): string {
  const queryParts = []; // ✅ Variable claire et explicite

  // 1. Priorité absolue : commentaire de moyenne
  if (studentData.averageComment) {
    queryParts.push(`[NIVEAU] ${studentData.averageComment}`);
    queryParts.push(`[NIVEAU] ${studentData.averageComment}`); // renforce l'importance
  }

  // 2. Évolution
  if (studentData.evolution) {
    queryParts.push(`[ÉVOLUTION] ${studentData.evolution}`);
  }

  // 3. Participation
  if (studentData.participation) {
    queryParts.push(`[PARTICIPATION] ${studentData.participation}`);
  }

  // 4. Régularité
  if (studentData.regularity) {
    queryParts.push(`[RÉGULARITÉ] ${studentData.regularity}`);
  }

  // 5. Commentaire libre
  if (studentData.comment) {
    queryParts.push(`[COMMENTAIRE] ${studentData.comment}`);
  }

  // Retourne une chaîne bien structurée
  return queryParts.join(' . ');
}

/**
 * Determines appropriate filters based on student performance
 */
function determineFilters(studentData: StudentData): {
  category: string | null;
  performance_level: string | null;
  tone: string | null;
} {
  // Normalize function to handle case and accents
  const normalize = (str: string): string => {
    return str.toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // Remove accents
      .trim();
  };

  let performance_level = null;
  let tone = null;
  
  // Map average comments to performance levels (using actual DB values)
  const averageComment = normalize(studentData.averageComment || '');
  
  if (averageComment.includes('excellent')) {
    performance_level = 'excellent';
    tone = 'encourageant';
  } else if (averageComment.includes('tres bien') || averageComment.includes('très bien')) {
    performance_level = 'bien'; // Map to existing 'bien' since 'très bien' doesn't exist in DB
    tone = 'positif';
  } else if (averageComment.includes('bien')) {
    performance_level = 'bien';
    tone = 'positif';
  } else if (averageComment.includes('assez bien')) {
    performance_level = 'moyen'; // Map to existing 'moyen' 
    tone = 'positif';
  } else if (averageComment.includes('passable')) {
    performance_level = 'moyen';
    tone = 'mitige';
  } else if (averageComment.includes('insuffisant')) {
    performance_level = 'insuffisant';
    tone = 'encourageant'; // Use existing 'encourageant' instead of 'bienveillant'
  }
  
  // Adjust tone based on participation and evolution
  const participation = normalize(studentData.participation || '');
  const evolution = normalize(studentData.evolution || '');
  
  if (participation.includes('excellente') || participation.includes('tres bonne') || 
      evolution.includes('en hausse') || evolution.includes('progres')) {
    tone = 'encourageant';
  } else if (participation.includes('inexistante') || participation.includes('insuffisante')) {
    tone = 'critique';
  }
  
  return {
    category: null, // Let the system find the best category
    performance_level,
    tone
  };
}

/**
 * Builds the enhanced prompt with retrieved examples
 */
function buildEnhancedPrompt(
  basePrompt: string,
  similarAppreciations: SimilarAppreciation[],
  studentData: StudentData
): string {
  const examples = similarAppreciations
    .map((app, index) => {
      return `
Exemple ${index + 1} (Similarité: ${(app.similarity * 100).toFixed(1)}%):
- Catégorie: ${app.category || 'Non spécifiée'}
- Niveau: ${app.performance_level || 'Non spécifié'}
- Ton: ${app.tone || 'Non spécifié'}
- Trimestre: ${app.trimestre || 'Non spécifié'}
- Appréciation: "${app.appreciation}"
`;
    })
    .join('\n');

  const enhancedPrompt = `${basePrompt}

EXEMPLES DE RÉFÉRENCE POUR INSPIRATION:
Ces exemples proviennent de notre base de données d'appréciations réelles et doivent servir d'inspiration pour le style, le ton et la structure. NE PAS COPIER TEXTUELLEMENT.

${examples}

RÈGLES D'ÉCRITURE SPÉCIFIQUES:
1. Longueur: 200-250 caractères maximum
2. Ton: Professionnel, encourageant et bienveillant
3. Structure: Commencer par les points positifs, puis les axes d'amélioration, finir par des encouragements
4. Style: Phrases courtes et claires, vocabulaire adapté au contexte scolaire français
5. Personnalisation: Intégrer les données spécifiques de l'élève (moyenne, évolution, participation)
6. Cohérence: Maintenir un ton cohérent tout au long de l'appréciation
7. Éviter: Les répétitions, les formules trop génériques, les jugements négatifs

CONSIGNES IMPORTANTES:
- Utilise les exemples comme inspiration stylistique UNIQUEMENT
- Adapte le ton selon le niveau de performance de l'élève
- Personnalise chaque appréciation selon les données fournies
- Reste constructif même pour les élèves en difficulté
- Termine toujours par une note d'encouragement ou des conseils pour progresser

Données de l'élève à traiter:
- Nom: ${studentData.name}
- Commentaire moyenne: ${studentData.averageComment}
- Évolution: ${studentData.evolution}
- Régularité: ${studentData.regularity}
- Participation: ${studentData.participation}
- Commentaire additionnel: ${studentData.comment}`;

  return enhancedPrompt;
}