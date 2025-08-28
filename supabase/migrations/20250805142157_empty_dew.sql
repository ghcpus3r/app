/*
  # Add vector embeddings support to reference_chunks

  1. Extensions
    - Enable pgvector extension for vector operations
    
  2. Schema Changes
    - Add embeddings column to reference_chunks table
    - Create vector index for fast similarity searches
    
  3. Functions
    - Function to generate embeddings via external API
    - Function to search similar appreciations
    - Function to initialize embeddings for existing records
    
  4. Security
    - Update RLS policies for reference_chunks
    - Admin-only access to embedding management
*/

-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Add embeddings column to reference_chunks
ALTER TABLE reference_chunks 
ADD COLUMN IF NOT EXISTS embeddings vector(384);

-- Create index for fast vector similarity search
CREATE INDEX IF NOT EXISTS reference_chunks_embeddings_idx 
ON reference_chunks 
USING ivfflat (embeddings vector_cosine_ops)
WITH (lists = 100);

-- Function to generate embeddings using external API (Hugging Face)
CREATE OR REPLACE FUNCTION generate_embedding(text_input text)
RETURNS vector(384)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  embedding_result vector(384);
  api_response jsonb;
  http_response record;
BEGIN
  -- Call Hugging Face Inference API for embeddings
  SELECT INTO http_response
    status,
    content::jsonb
  FROM http((
    'POST',
    ''https://router.huggingface.co/hf-inference/models/sentence-transformers/all-MiniLM-L6-v2/pipeline/feature-extraction',
    ARRAY[
      http_header('Authorization', 'Bearer ' || current_setting('app.huggingface_api_key', true)),
      http_header('Content-Type', 'application/json')
    ],
    jsonb_build_object('inputs', text_input)::text
  ));

  -- Check if request was successful
  IF http_response.status != 200 THEN
    RAISE EXCEPTION 'Failed to generate embedding: HTTP %', http_response.status;
  END IF;

  -- Extract embedding from response
  api_response := http_response.content;
  
  -- Convert JSON array to vector
  embedding_result := api_response::vector(384);
  
  RETURN embedding_result;
EXCEPTION
  WHEN OTHERS THEN
    -- Log error and return null
    RAISE WARNING 'Error generating embedding for text: %', SQLERRM;
    RETURN NULL;
END;
$$;

-- Function to search similar appreciations
CREATE OR REPLACE FUNCTION search_similar_appreciations(
  query_text text,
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
DECLARE
  query_embedding vector(384);
BEGIN
  -- Generate embedding for query text
  query_embedding := generate_embedding(query_text);
  
  IF query_embedding IS NULL THEN
    RAISE EXCEPTION 'Failed to generate embedding for query';
  END IF;

  -- Search for similar appreciations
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

-- Function to initialize embeddings for existing records
CREATE OR REPLACE FUNCTION initialize_embeddings()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  total_records int;
  processed_records int := 0;
  failed_records int := 0;
  batch_size int := 10;
  record_batch record;
  embedding_result vector(384);
BEGIN
  -- Count total records without embeddings
  SELECT COUNT(*) INTO total_records
  FROM reference_chunks
  WHERE embeddings IS NULL AND appreciation IS NOT NULL;

  -- Process records in batches
  FOR record_batch IN
    SELECT id, appreciation
    FROM reference_chunks
    WHERE embeddings IS NULL AND appreciation IS NOT NULL
    ORDER BY id
  LOOP
    BEGIN
      -- Generate embedding
      embedding_result := generate_embedding(record_batch.appreciation);
      
      IF embedding_result IS NOT NULL THEN
        -- Update record with embedding
        UPDATE reference_chunks
        SET embeddings = embedding_result
        WHERE id = record_batch.id;
        
        processed_records := processed_records + 1;
      ELSE
        failed_records := failed_records + 1;
      END IF;
      
      -- Add delay every batch_size records to avoid rate limiting
      IF processed_records % batch_size = 0 THEN
        PERFORM pg_sleep(1);
      END IF;
      
    EXCEPTION
      WHEN OTHERS THEN
        failed_records := failed_records + 1;
        RAISE WARNING 'Failed to process record %: %', record_batch.id, SQLERRM;
    END;
  END LOOP;

  RETURN jsonb_build_object(
    'total_records', total_records,
    'processed_records', processed_records,
    'failed_records', failed_records,
    'success_rate', CASE WHEN total_records > 0 THEN processed_records::float / total_records ELSE 0 END
  );
END;
$$;

-- Trigger function to generate embeddings automatically
CREATE OR REPLACE FUNCTION generate_embedding_trigger()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Only generate embedding if appreciation changed and is not null
  IF (TG_OP = 'INSERT' OR OLD.appreciation IS DISTINCT FROM NEW.appreciation) 
     AND NEW.appreciation IS NOT NULL THEN
    
    -- Generate embedding asynchronously to avoid blocking
    BEGIN
      NEW.embeddings := generate_embedding(NEW.appreciation);
    EXCEPTION
      WHEN OTHERS THEN
        -- Log warning but don't fail the insert/update
        RAISE WARNING 'Failed to generate embedding: %', SQLERRM;
        NEW.embeddings := NULL;
    END;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create trigger for automatic embedding generation
DROP TRIGGER IF EXISTS reference_chunks_embedding_trigger ON reference_chunks;
CREATE TRIGGER reference_chunks_embedding_trigger
  BEFORE INSERT OR UPDATE ON reference_chunks
  FOR EACH ROW
  EXECUTE FUNCTION generate_embedding_trigger();

-- Update RLS policies for reference_chunks
ALTER TABLE reference_chunks ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Anyone can read reference chunks" ON reference_chunks;
DROP POLICY IF EXISTS "Only admins can modify reference chunks" ON reference_chunks;

-- Allow authenticated users to read reference chunks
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

-- Grant necessary permissions
GRANT USAGE ON SCHEMA public TO authenticated;
GRANT SELECT ON reference_chunks TO authenticated;
GRANT ALL ON reference_chunks TO service_role;

-- Create configuration table for API keys (admin only)
CREATE TABLE IF NOT EXISTS embedding_config (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key_name text NOT NULL UNIQUE,
  key_value text NOT NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE embedding_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Only admins can manage embedding config"
  ON embedding_config
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = auth.uid()
      AND profiles.role = 'admin'
    )
  );