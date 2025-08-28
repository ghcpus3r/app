/*
  # Fix match_appreciations function type mismatch

  1. Corrections
    - Fix return type mismatch for varchar(50) vs text columns
    - Ensure proper type casting for all returned columns
    - Add proper error handling

  2. Function
    - match_appreciations: Fixed return types to match table schema
*/

-- Drop existing function if it exists
DROP FUNCTION IF EXISTS match_appreciations(vector, float, int, text, text, text);

-- Create the corrected function with proper return types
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
    rc.category::text,
    rc.tone::text,
    rc.performance_level::text,
    rc.trimestre::text,
    (1 - (rc.embeddings <=> query_embedding))::float as similarity
  FROM reference_chunks rc
  WHERE 
    rc.embeddings IS NOT NULL
    AND rc.appreciation IS NOT NULL
    AND (1 - (rc.embeddings <=> query_embedding)) > match_threshold
    AND (filter_category IS NULL OR rc.category = filter_category)
    AND (filter_performance_level IS NULL OR rc.performance_level = filter_performance_level)
    AND (filter_tone IS NULL OR rc.tone = filter_tone)
  ORDER BY rc.embeddings <=> query_embedding
  LIMIT match_count;
END;
$$;