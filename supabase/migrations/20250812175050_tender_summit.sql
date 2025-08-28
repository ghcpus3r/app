/*
  # Fix match_appreciations function with proper similarity search

  1. Drop and recreate the function with correct logic
  2. Use proper vector similarity search
  3. Handle filters correctly
  4. Return proper similarity scores
*/

-- Drop existing function if it exists
DROP FUNCTION IF EXISTS match_appreciations(vector, float, int, text, text, text);

-- Create the corrected function
CREATE OR REPLACE FUNCTION match_appreciations(
  query_embedding vector(384),
  match_threshold float DEFAULT 0.6,
  match_count int DEFAULT 5,
  filter_category text DEFAULT NULL,
  filter_performance_level text DEFAULT NULL,
  filter_tone text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  appreciation text,
  category text,
  tone text,
  performance_level text,
  trimestre text,
  similarity float
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    rc.id,
    rc.appreciation,
    COALESCE(rc.category, '') as category,
    COALESCE(rc.tone::text, '') as tone,
    COALESCE(rc.performance_level::text, '') as performance_level,
    COALESCE(rc.trimestre::text, '') as trimestre,
    (1 - (rc.embeddings <=> query_embedding)) as similarity
  FROM reference_chunks rc
  WHERE 
    rc.embeddings IS NOT NULL
    AND rc.appreciation IS NOT NULL
    AND rc.appreciation != ''
    AND (filter_category IS NULL OR rc.category = filter_category)
    AND (filter_performance_level IS NULL OR rc.performance_level::text = filter_performance_level)
    AND (filter_tone IS NULL OR rc.tone::text = filter_tone)
    AND (1 - (rc.embeddings <=> query_embedding)) >= match_threshold
  ORDER BY rc.embeddings <=> query_embedding
  LIMIT match_count;
END;
$$;

-- Test the function with a simple query
DO $$
DECLARE
  test_embedding vector(384);
  result_count int;
BEGIN
  -- Create a test embedding (all zeros for testing)
  SELECT array_fill(0.0, ARRAY[384])::vector(384) INTO test_embedding;
  
  -- Test the function
  SELECT COUNT(*) INTO result_count
  FROM match_appreciations(test_embedding, 0.1, 5, NULL, NULL, NULL);
  
  RAISE NOTICE 'Test function returned % results', result_count;
END;
$$;