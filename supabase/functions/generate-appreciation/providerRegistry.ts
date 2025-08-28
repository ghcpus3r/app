interface ProviderConfig {
  /** Base URL for the API endpoint */
  url: string;
  
  /** HTTP method to use for the request (GET, POST, etc.) */
  method: string;
  
  /** 
   * Whether to process students individually or in batch
   * - true: One API call per student (better quality, higher cost)
   * - false: One API call for all students (lower cost, requires parsing)
   */
  individualProcessing: boolean;
  
  /** 
   * Constructs the request body for the API call
   * @param prompt - The prompt template to use
   * @param studentData - Individual student data or array of students
   * @returns The formatted request body
   */
  body: (prompt: string, studentData: any) => any;
  
  /** 
   * Parses the API response into an array of appreciations
   * @param response - The raw API response
   * @returns Array of appreciation strings
   */
  parse: (response: any) => string[];
  
  /** 
   * Handles provider-specific errors and returns user-friendly messages
   * @param error - The error from the API
   * @returns A user-friendly error message
   */
  errorHandler: (error: any) => string;
  
  /** 
   * Cache duration in milliseconds
   * @default 5 minutes
   */
  cacheDuration?: number;
}

interface ProviderRegistry {
  [key: string]: ProviderConfig;
}

interface CacheEntry {
  timestamp: number;
  data: string[];
}

const cache = new Map<string, CacheEntry>();

/**
 * Generates a cache key for a specific request
 * @param provider - The provider ID
 * @param data - The request data
 * @returns A unique cache key
 */
const generateCacheKey = (provider: string, data: any): string => {
  return `${provider}:${JSON.stringify(data)}`;
};

/**
 * Checks if a cached response is still valid
 * @param entry - The cache entry to check
 * @param duration - The cache duration in milliseconds
 * @returns Whether the cache entry is still valid
 */
const isCacheValid = (entry: CacheEntry, duration: number): boolean => {
  return Date.now() - entry.timestamp < duration;
};

/**
 * Registry of AI providers with their configurations
 * Note: All providers now use individual processing since the frontend handles student-by-student generation
 */
export const providerRegistry: ProviderRegistry = {
  gemini: {
    url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent',
    method: 'POST',
    individualProcessing: true, // Individual processing for better quality
    cacheDuration: 5 * 60 * 1000, // 5 minutes
    body: (prompt: string, studentData: any) => {
      // Since we're processing individually, studentData should be an array with one student
      const student = Array.isArray(studentData) ? studentData[0] : studentData;
      
      return {
        contents: [{
          parts: [{
            text: `${prompt}\n\nDonnées de l'élève:\n${JSON.stringify(student, null, 2)}\n\nGénère une appréciation personnalisée pour cet élève.`
          }]
        }],
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 2000
        }
      };
    },
    parse: (response: any) => {
      if (!response.candidates?.[0]?.content?.parts?.[0]?.text) {
        throw new Error('Format de réponse invalide');
      }
      
      const rawText = response.candidates[0].content.parts[0].text;
      return [cleanAppreciationText(rawText)];
    },
    errorHandler: (error: any) => {
      if (error.toString().includes('quota exceeded')) {
        return 'Quota Google Gemini dépassé. Réessayez plus tard.';
      }
      return 'Erreur lors de la génération avec Gemini';
    }
  },
  cohere: {
    url: 'https://api.cohere.com/v2/chat',
    method: 'POST',
    individualProcessing: true, // Individual processing for better quality
    cacheDuration: 5 * 60 * 1000, // 5 minutes
    body: (prompt: string, studentData: any) => {
      const student = Array.isArray(studentData) ? studentData[0] : studentData;
      
      return {
        model: 'command-r-03-2024',
        messages: [
          {
            role: 'system',
            content: `${prompt}\n\nTu dois générer une appréciation personnalisée pour l'élève dont les données sont fournies.`
          },
          {
            role: 'user',
            content: `Voici les données de l'élève:\n${JSON.stringify(student, null, 2)}`
          }
        ],
        temperature: 0.3,
        max_tokens: 2000
      };
    },
    parse: (response: any) => {
      if (!response.message?.content?.[0]?.text) {
        throw new Error('Format de réponse Cohere invalide');
      }
      
      const rawText = response.message.content[0].text;
      return [cleanAppreciationText(rawText)];
    },
    errorHandler: (error: any) => {
      if (error.toString().includes('rate_limit')) {
        return 'Limite de requêtes Cohere atteinte. Réessayez plus tard.';
      }
      if (error.toString().includes('insufficient_quota')) {
        return 'Quota Cohere insuffisant. Réessayez plus tard.';
      }
      return 'Erreur lors de la génération avec Cohere';
    }
  },
  huggingface: {
    url: 'https://api-inference.huggingface.co/models/CohereLabs/aya-expanse-8b',
    method: 'POST',
    individualProcessing: true, // Individual processing for better quality
    cacheDuration: 5 * 60 * 1000, // 5 minutes
    body: (prompt: string, studentData: any) => {
      const student = Array.isArray(studentData) ? studentData[0] : studentData;
      
      return {
        inputs: `${prompt}\n\nVoici les données de l'élève:\n${JSON.stringify(student, null, 2)}\n\nGénère une appréciation personnalisée pour cet élève.`,
        parameters: {
          temperature: 0.7,
          max_new_tokens: 2000,
          return_full_text: false,
          do_sample: true
        }
      };
    },
    parse: (response: any) => {
      if (!response?.[0]?.generated_text) {
        throw new Error('Format de réponse invalide');
      }
      
      const rawText = response[0].generated_text;
      return [cleanAppreciationText(rawText)];
    },
    errorHandler: (error: any) => {
      if (error.toString().includes('rate limit')) {
        return 'Limite de requêtes Hugging Face atteinte. Réessayez plus tard.';
      }
      return 'Erreur lors de la génération avec Hugging Face';
    }
  },
  groq: {
    url: 'https://api.groq.com/openai/v1/chat/completions',
    method: 'POST',
    individualProcessing: true, // Individual processing for better quality
    cacheDuration: 5 * 60 * 1000, // 5 minutes
    body: (prompt: string, studentData: any) => {
      const student = Array.isArray(studentData) ? studentData[0] : studentData;
      
      return {
        model: 'llama-3.3-70b-versatile',
        messages: [
          { 
            role: 'system', 
            content: `${prompt}\n\nTu dois générer une appréciation personnalisée pour l'élève dont les données sont fournies.` 
          },
          { 
            role: 'user', 
            content: `Voici les données de l'élève:\n${JSON.stringify(student, null, 2)}`
          }
        ],
        temperature: 0.7,
        max_tokens: 2000
      };
    },
    parse: (response: any) => {
      if (!response.choices?.[0]?.message?.content) {
        throw new Error('Format de réponse invalide');
      }
      
      const rawText = response.choices[0].message.content;
      return [cleanAppreciationText(rawText)];
    },
    errorHandler: (error: any) => {
      if (error.toString().includes('insufficient_quota')) {
        return 'Quota Groq insuffisant. Réessayez plus tard.';
      }
      if (error.toString().includes('rate_limit')) {
        return 'Limite de requêtes Groq atteinte. Réessayez plus tard.';
      }
      return 'Erreur lors de la génération avec Groq';
    }
  },
  openai: {
    url: 'https://api.openai.com/v1/chat/completions', 
    method: 'POST',
    individualProcessing: true, // Individual processing for better quality (paid service)
    cacheDuration: 10 * 60 * 1000, // 10 minutes
    body: (prompt: string, studentData: any) => {
      const student = Array.isArray(studentData) ? studentData[0] : studentData;
      
      return {
        model: "gpt-3.5-turbo",
        messages: [
          { 
            role: "system", 
            content: prompt
          },
          { 
            role: "user", 
            content: `Voici les données de l'élève:\n${JSON.stringify(student, null, 2)}`
          }
        ],
        max_tokens: 2000,
        temperature: 0.7
      };
    },
    parse: (response: any) => {
      if (!response.choices?.[0]?.message?.content) {
        throw new Error('Format de réponse OpenAI invalide');
      }
      
      const rawText = response.choices[0].message.content;
      return [cleanAppreciationText(rawText)];
    },
    errorHandler: (error: any) => {
      if (error.toString().includes('insufficient_quota')) {
        return 'Quota OpenAI dépassé. Réessayez plus tard.';
      }
      if (error.toString().includes('rate limit')) {
        return 'Limite de requêtes OpenAI atteinte. Réessayez plus tard.';
      }
      return 'Erreur lors de la génération avec OpenAI';
    }
  }
};

/**
 * Gets cached response for a provider and data if available
 * @param provider - The provider ID
 * @param data - The request data
 * @returns The cached response or null if not found
 */
export const getCachedResponse = (provider: string, data: any): string[] | null => {
  const key = generateCacheKey(provider, data);
  const entry = cache.get(key);
  
  if (entry && isCacheValid(entry, providerRegistry[provider].cacheDuration || 5 * 60 * 1000)) {
    return entry.data;
  }
  
  return null;
};

/**
 * Caches a response for a provider and data
 * @param provider - The provider ID
 * @param data - The request data
 * @param response - The response to cache
 */
export const cacheResponse = (provider: string, data: any, response: string[]): void => {
  const key = generateCacheKey(provider, data);
  cache.set(key, {
    timestamp: Date.now(),
    data: response
  });
import { cleanAppreciationText } from '../../../src/lib/textUtils.ts';
};