/*
  # Add default AI providers

  1. New Data
    - Add default providers for:
      - Gemini (Google's AI model)
      - Mixtral (Mistral AI's model)
      - Groq (Mixtral hosted on Groq)

  2. Security
    - Providers are protected by RLS policies (already configured)
    - Only admins can manage providers
    - Authenticated users can only read enabled providers
*/

-- Insert default providers if they don't exist
INSERT INTO providers (name, url, method, api_key_name, free, enabled, description)
SELECT 
  'Gemini',
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent',
  'POST',
  'x-goog-api-key',
  true,
  true,
  'Google''s Gemini Flash model for generating student appreciations'
WHERE NOT EXISTS (
  SELECT 1 FROM providers WHERE name = 'Gemini'
);

INSERT INTO providers (name, url, method, api_key_name, free, enabled, description)
SELECT 
  'Mixtral',
  'https://api.mistral.ai/v1/chat/completions',
  'POST',
  'Authorization',
  false,
  true,
  'Mistral AI''s Mixtral-8x7B model for high-quality appreciations'
WHERE NOT EXISTS (
  SELECT 1 FROM providers WHERE name = 'Mixtral'
);

INSERT INTO providers (name, url, method, api_key_name, free, enabled, description)
SELECT 
  'Groq',
  'https://api.groq.com/openai/v1/chat/completions',
  'POST',
  'Authorization',
  false,
  true,
  'Mixtral model hosted on Groq''s fast inference infrastructure'
WHERE NOT EXISTS (
  SELECT 1 FROM providers WHERE name = 'Groq'
);