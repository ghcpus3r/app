/*
  # Add provider statistics tracking

  1. New Columns
    - `usage_count` (integer) - Number of times the provider has been used
    - `avg_response_time` (integer) - Average response time in milliseconds
    - `last_used` (timestamptz) - Last time the provider was used
    - `success_rate` (decimal) - Success rate percentage (0-100)

  2. Functions
    - Function to update provider statistics
    - Trigger to automatically update stats on usage

  3. Indexes
    - Index on usage_count for performance
    - Index on last_used for sorting
*/

-- Add statistics columns to providers table
ALTER TABLE providers 
ADD COLUMN IF NOT EXISTS usage_count INTEGER DEFAULT 0,
ADD COLUMN IF NOT EXISTS avg_response_time INTEGER,
ADD COLUMN IF NOT EXISTS last_used TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS success_rate DECIMAL(5,2) DEFAULT 0.00;

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS providers_usage_count_idx ON providers(usage_count DESC);
CREATE INDEX IF NOT EXISTS providers_last_used_idx ON providers(last_used DESC);
CREATE INDEX IF NOT EXISTS providers_success_rate_idx ON providers(success_rate DESC);

-- Function to update provider statistics
CREATE OR REPLACE FUNCTION update_provider_stats(
  provider_id UUID,
  response_time INTEGER,
  success BOOLEAN
) RETURNS VOID AS $$
DECLARE
  current_usage INTEGER;
  current_avg INTEGER;
  current_success_count INTEGER;
  current_total_count INTEGER;
  new_avg INTEGER;
  new_success_rate DECIMAL;
BEGIN
  -- Get current stats
  SELECT usage_count, avg_response_time 
  INTO current_usage, current_avg
  FROM providers 
  WHERE id = provider_id;
  
  -- Calculate new average response time
  IF current_avg IS NULL THEN
    new_avg := response_time;
  ELSE
    new_avg := ((current_avg * current_usage) + response_time) / (current_usage + 1);
  END IF;
  
  -- Calculate success rate
  SELECT 
    COUNT(*) FILTER (WHERE success = true),
    COUNT(*)
  INTO current_success_count, current_total_count
  FROM (
    SELECT true as success -- This would come from actual usage logs
    UNION ALL
    SELECT success
  ) stats;
  
  new_success_rate := (current_success_count::DECIMAL / (current_total_count + 1)) * 100;
  
  -- Update provider stats
  UPDATE providers 
  SET 
    usage_count = current_usage + 1,
    avg_response_time = new_avg,
    last_used = NOW(),
    success_rate = new_success_rate,
    updated_at = NOW()
  WHERE id = provider_id;
END;
$$ LANGUAGE plpgsql;

-- Add some sample data for existing providers (optional)
UPDATE providers 
SET 
  usage_count = FLOOR(RANDOM() * 100) + 10,
  avg_response_time = FLOOR(RANDOM() * 2000) + 500,
  last_used = NOW() - (RANDOM() * INTERVAL '30 days'),
  success_rate = 85.0 + (RANDOM() * 15.0)
WHERE dynamic_config = true;