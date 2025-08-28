/*
  # Add vector search function for RAG

  1. Functions
    - Function to match appreciations using vector similarity
    - Optimized for performance with proper indexing
*/

-- Function to match appreciations using vector similarity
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
  tone character varying,
  performance_level character varying,
  trimestre character varying,
  similarity float
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    rc.id,
    rc.appreciation,
    rc.category,
    rc.tone,
    rc.performance_level,
    rc.trimestre,
    (1 - (rc.embeddings <=> query_embedding)) as similarity
  FROM reference_chunks rc
  WHERE 
    rc.embeddings IS NOT NULL
    AND (1 - (rc.embeddings <=> query_embedding)) > match_threshold
    AND (filter_category IS NULL OR rc.category = filter_category)
    AND (filter_performance_level IS NULL OR rc.performance_level = filter_performance_level)
    AND (filter_tone IS NULL OR rc.tone = filter_tone)
  ORDER BY rc.embeddings <=> query_embedding
  LIMIT match_count;
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION match_appreciations TO authenticated;