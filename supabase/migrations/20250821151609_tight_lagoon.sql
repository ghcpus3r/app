/*
  # Extension de la table providers pour configuration dynamique

  1. Nouveaux champs
    - `request_template` (JSONB) - Template du corps de la requête avec variables
    - `response_path` (TEXT) - Chemin JSON pour extraire la réponse (ex: "choices[0].message.content")
    - `auth_type` (TEXT) - Type d'authentification ('bearer', 'x-key', 'google', 'none')
    - `api_key_header` (TEXT) - Nom exact de l'en-tête d'authentification
    - `model_name` (TEXT) - Nom du modèle à utiliser
    - `supports_batch` (BOOLEAN) - Peut traiter plusieurs élèves en un appel
    - `error_messages` (JSONB) - Mappage des erreurs API vers messages utilisateur
    - `dynamic_config` (BOOLEAN) - Utilise la configuration dynamique ou l'ancien système
    - `test_status` (TEXT) - Statut du dernier test ('success', 'failed', 'pending', 'not_tested')
    - `test_last_run` (TIMESTAMPTZ) - Date du dernier test
    - `test_error_message` (TEXT) - Message d'erreur du dernier test

  2. Sécurité
    - Maintien des politiques RLS existantes
    - Validation des templates JSON
*/

-- Ajouter les nouveaux champs à la table providers
ALTER TABLE providers
ADD COLUMN IF NOT EXISTS request_template JSONB,
ADD COLUMN IF NOT EXISTS response_path TEXT,
ADD COLUMN IF NOT EXISTS auth_type TEXT DEFAULT 'bearer',
ADD COLUMN IF NOT EXISTS api_key_header TEXT,
ADD COLUMN IF NOT EXISTS model_name TEXT,
ADD COLUMN IF NOT EXISTS supports_batch BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS error_messages JSONB DEFAULT '{}',
ADD COLUMN IF NOT EXISTS dynamic_config BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS test_status TEXT DEFAULT 'not_tested',
ADD COLUMN IF NOT EXISTS test_last_run TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS test_error_message TEXT;

-- Ajouter des contraintes pour la validation
ALTER TABLE providers
ADD CONSTRAINT providers_auth_type_check 
CHECK (auth_type IN ('bearer', 'x-key', 'google', 'none'));

ALTER TABLE providers
ADD CONSTRAINT providers_test_status_check 
CHECK (test_status IN ('success', 'failed', 'pending', 'not_tested'));

-- Créer un index pour les providers actifs avec configuration dynamique
CREATE INDEX IF NOT EXISTS providers_dynamic_active_idx 
ON providers (dynamic_config, enabled) 
WHERE dynamic_config = true AND enabled = true;

-- Fonction pour valider le template de requête
CREATE OR REPLACE FUNCTION validate_request_template(template JSONB)
RETURNS BOOLEAN AS $$
DECLARE
  keys_count INTEGER;
BEGIN
  -- Vérifier que le template est un objet JSON valide
  IF template IS NULL OR jsonb_typeof(template) != 'object' THEN
    RETURN false;
  END IF;

  -- Compter le nombre de clés dans l'objet
  SELECT COUNT(*) INTO keys_count FROM jsonb_object_keys(template);

  -- S'il n'y a aucune clé, c'est un objet vide {}, ce qui peut être valide ou non
  -- On considère ici qu'un objet vide n'est pas valide pour un template
  RETURN keys_count > 0;
END;
$$ LANGUAGE plpgsql;

-- Ajouter une contrainte pour valider le template de requête
ALTER TABLE providers
ADD CONSTRAINT providers_request_template_valid
CHECK (request_template IS NULL OR validate_request_template(request_template));

-- Insérer des configurations prêtes à l'emploi pour les providers existants
UPDATE providers 
SET 
  request_template = CASE 
    WHEN name = 'Gemini' THEN '{
      "contents": [{
        "parts": [{
          "text": "{prompt}\\n\\nDonnées de l''élève:\\n{student_data}\\n\\nGénère une appréciation personnalisée pour cet élève."
        }]
      }],
      "generationConfig": {
        "temperature": 0.7,
        "maxOutputTokens": 2000
      }
    }'::jsonb
    WHEN name = 'OpenAI' THEN '{
      "model": "{model_name}",
      "messages": [
        {"role": "system", "content": "{prompt}"},
        {"role": "user", "content": "Voici les données de l''élève:\\n{student_data}"}
      ],
      "max_tokens": 2000,
      "temperature": 0.7
    }'::jsonb
    WHEN name = 'Groq' THEN '{
      "model": "{model_name}",
      "messages": [
        {"role": "system", "content": "{prompt}\\n\\nTu dois générer une appréciation personnalisée pour l''élève dont les données sont fournies."},
        {"role": "user", "content": "Voici les données de l''élève:\\n{student_data}"}
      ],
      "temperature": 0.7,
      "max_tokens": 2000
    }'::jsonb
    WHEN name = 'Cohere' THEN '{
      "model": "{model_name}",
      "messages": [
        {"role": "system", "content": "{prompt}\\n\\nTu dois générer une appréciation personnalisée pour l''élève dont les données sont fournies."},
        {"role": "user", "content": "Voici les données de l''élève:\\n{student_data}"}
      ],
      "temperature": 0.3,
      "max_tokens": 2000
    }'::jsonb
    ELSE NULL
  END,
  response_path = CASE 
    WHEN name = 'Gemini' THEN 'candidates[0].content.parts[0].text'
    WHEN name = 'OpenAI' THEN 'choices[0].message.content'
    WHEN name = 'Groq' THEN 'choices[0].message.content'
    WHEN name = 'Cohere' THEN 'message.content[0].text'
    ELSE NULL
  END,
  auth_type = CASE 
    WHEN name = 'Gemini' THEN 'google'
    WHEN name = 'OpenAI' THEN 'bearer'
    WHEN name = 'Groq' THEN 'bearer'
    WHEN name = 'Cohere' THEN 'bearer'
    ELSE 'bearer'
  END,
  api_key_header = CASE 
    WHEN name = 'Gemini' THEN 'x-goog-api-key'
    ELSE NULL
  END,
  model_name = CASE 
    WHEN name = 'Gemini' THEN 'gemini-2.0-flash'
    WHEN name = 'OpenAI' THEN 'gpt-3.5-turbo'
    WHEN name = 'Groq' THEN 'llama-3.3-70b-versatile'
    WHEN name = 'Cohere' THEN 'command-r-03-2024'
    ELSE NULL
  END,
  supports_batch = false,
  error_messages = CASE 
    WHEN name = 'Gemini' THEN '{
      "quota exceeded": "Quota Google Gemini dépassé. Réessayez plus tard.",
      "invalid_api_key": "Clé API Google invalide."
    }'::jsonb
    WHEN name = 'OpenAI' THEN '{
      "insufficient_quota": "Quota OpenAI dépassé. Réessayez plus tard.",
      "rate_limit": "Limite de requêtes OpenAI atteinte. Réessayez plus tard.",
      "invalid_api_key": "Clé API OpenAI invalide."
    }'::jsonb
    WHEN name = 'Groq' THEN '{
      "insufficient_quota": "Quota Groq insuffisant. Réessayez plus tard.",
      "rate_limit": "Limite de requêtes Groq atteinte. Réessayez plus tard.",
      "invalid_api_key": "Clé API Groq invalide."
    }'::jsonb
    WHEN name = 'Cohere' THEN '{
      "rate_limit": "Limite de requêtes Cohere atteinte. Réessayez plus tard.",
      "insufficient_quota": "Quota Cohere insuffisant. Réessayez plus tard.",
      "invalid_api_key": "Clé API Cohere invalide."
    }'::jsonb
    ELSE '{}'::jsonb
  END,
  dynamic_config = false -- Commencer en mode legacy, migration progressive
WHERE name IN ('Gemini', 'OpenAI', 'Groq', 'Cohere');