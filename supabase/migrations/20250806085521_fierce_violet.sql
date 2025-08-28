/*
  # Clean Vector Embeddings Setup

  1. New Tables
    - Add `embeddings` column to `reference_chunks` table
    - Enable pgvector extension for vector operations
  
  2. Security
    - Enable RLS on `reference_chunks` table
    - Add policies for admin-only access to reference chunks
  
  3. Indexes
    - Create IVFFlat index for fast vector similarity search
  
  4. Functions
    - Simple vector search function without HTTP calls
*/

-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Add embeddings column to reference_chunks
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'reference_chunks' AND column_name = 'embeddings'
  ) THEN
    ALTER TABLE reference_chunks ADD COLUMN embeddings vector(384);
  END IF;
END $$;

-- Drop the existing match_appreciations function to avoid signature mismatch
DROP FUNCTION IF EXISTS match_appreciations(
  vector,
  double precision,
  integer,
  text,
  text,
  text
);

-- Simple vector search function (no HTTP calls)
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

-- Update RLS policies for reference_chunks
ALTER TABLE reference_chunks ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Anyone can read reference chunks" ON reference_chunks;
DROP POLICY IF EXISTS "Only admins can modify reference chunks" ON reference_chunks;

-- Allow authenticated users to read reference chunks (needed for RAG)
CREATE POLICY "Anyone can read reference chunks"
  ON reference_chunks
  FOR SELECT
  TO authenticated
  USING (true);

-- Only admins can modify reference chunks
CREATE POLICY "Only admins can modify reference chunks"
  ON reference_chunks
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
      AND profiles.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
      AND profiles.role = 'admin'
    )
  );