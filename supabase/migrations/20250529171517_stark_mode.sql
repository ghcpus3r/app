-- Insert default providers
INSERT INTO public.providers (name, url, method, api_key_name, free, enabled, description)
VALUES
  (
    'Gemini',
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent',
    'POST',
    'x-goog-api-key',
    false,
    true,
    'Google Gemini Flash - Modèle de langage de Google'
  ),
  (
    'Cohere',
    'https://api-inference.huggingface.co/models/CohereLabs/aya-expanse-8b',
    'POST',
    'Authorization',
    false,
    true,
    'Cohere'
  ),
  (
    'Groq',
    'https://api.groq.com/openai/v1/chat/completions',
    'POST',
    'Authorization',
    false,
    true,
    'Groq - API rapide pour Mixtral'
  )
ON CONFLICT (id) DO NOTHING;