/*
  # Create match_appreciations function for RAG

  1. Function
    - `match_appreciations` - Searches for similar appreciations using vector similarity
    - Uses cosine similarity with pgvector
    - Returns top matching appreciations with metadata

  2. Security
    - Function is accessible to authenticated users
    - Uses RLS policies from reference_chunks table
*/

-- Create the match_appreciations function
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
    rc.category,
    rc.tone::text,
    rc.performance_level::text,
    rc.trimestre::text,
    (1 - (rc.embeddings <=> query_embedding)) AS similarity
  FROM reference_chunks rc
  WHERE 
    rc.embeddings IS NOT NULL
    AND rc.appreciation IS NOT NULL
    AND rc.appreciation != ''
    AND (filter_category IS NULL OR rc.category = filter_category)
    AND (filter_performance_level IS NULL OR rc.performance_level::text = filter_performance_level)
    AND (filter_tone IS NULL OR rc.tone::text = filter_tone)
    AND (1 - (rc.embeddings <=> query_embedding)) > match_threshold
  ORDER BY rc.embeddings <=> query_embedding
  LIMIT match_count;
END;
$$;