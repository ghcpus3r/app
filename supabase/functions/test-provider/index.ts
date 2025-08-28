
import { createClient } from 'npm:@supabase/supabase-js@2.39.0';

// CORS utilities
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS'
};

function createCorsResponse(): Response {
  return new Response(null, { headers: corsHeaders });
}

function createJsonResponse(data: any, status: number = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

function createErrorResponse(error: string | Error, status: number = 500): Response {
  const message = error instanceof Error ? error.message : error;
  return createJsonResponse({ error: message }, status);
}

interface TestProviderRequest {
  providerId: string;
  apiKey: string;
}

interface TestProviderResponse {
  success: boolean;
  response?: string;
  error?: string;
  latency?: number;
  provider_name?: string;
}

function interpolateTemplate(template: any, variables: Record<string, any>): any {
  if (!template) {
    throw new Error('Request template is required');
  }

  let result = JSON.parse(JSON.stringify(template));

  function replacePlaceholders(obj: any, vars: Record<string, any>): any {
    if (typeof obj === 'string') {
      let str = obj;
      for (const [key, value] of Object.entries(vars)) {
        const placeholder = `{${key}}`;
        const replacement = typeof value === 'object' ? JSON.stringify(value) : String(value);
        str = str.replace(new RegExp(placeholder.replace(/[{}]/g, '\\$&'), 'g'), replacement);
      }
      return str;
    } else if (Array.isArray(obj)) {
      return obj.map(item => replacePlaceholders(item, vars));
    } else if (typeof obj === 'object' && obj !== null) {
      const newObj: Record<string, any> = {};
      for (const [key, value] of Object.entries(obj)) {
        newObj[key] = replacePlaceholders(value, vars);
      }
      return newObj;
    }
    return obj;
  }

  result = replacePlaceholders(result, variables);
  try {
    JSON.stringify(result);
    return result;
  } catch (error) {
    console.error('Failed to validate interpolated template:', result, error);
    throw new Error('Invalid request template after interpolation');
  }
}

function extractResponseText(responseData: any, responsePath: string): string {
  if (!responsePath) {
    throw new Error('Response path is required');
  }

  try {
    const pathParts = responsePath.split(/[\.\[\]]+/).filter(Boolean);
    let current = responseData;

    for (const part of pathParts) {
      if (current === null || current === undefined) {
        throw new Error(`Path not found: ${responsePath}`);
      }
      if (/^\d+$/.test(part)) {
        const index = parseInt(part, 10);
        if (!Array.isArray(current) || current.length <= index) {
          throw new Error(`Array index ${index} not found in path: ${responsePath}`);
        }
        current = current[index];
      } else {
        if (typeof current !== 'object' || !(part in current)) {
          throw new Error(`Property '${part}' not found in path: ${responsePath}`);
        }
        current = current[part];
      }
    }

    if (typeof current !== 'string') {
      throw new Error(`Expected string at path ${responsePath}, got ${typeof current}`);
    }

    return current;
  } catch (error) {
    console.error('Error extracting response text:', responseData, error);
    throw error;
  }
}

function mapErrorMessage(error: any, errorMessages: Record<string, string>): string {
  const errorString = error.toString().toLowerCase();
  for (const [pattern, message] of Object.entries(errorMessages)) {
    if (errorString.includes(pattern.toLowerCase())) {
      return message;
    }
  }
  return error instanceof Error ? error.message : 'Erreur lors du test du provider';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return createCorsResponse();
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    
    if (!supabaseUrl || !supabaseKey) {
      throw new Error('Configuration Supabase manquante');
    }

    const supabase = createClient(supabaseUrl, supabaseKey);
    const { providerId, apiKey }: TestProviderRequest = await req.json();

    if (!providerId || !apiKey) {
      throw new Error('Provider ID et clé API requis');
    }

    // Fetch provider configuration
    const { data: provider, error: providerError } = await supabase
      .from('providers')
      .select('*')
      .eq('id', providerId)
      .single();

    if (providerError || !provider) {
      throw new Error(`Provider non trouvé: ${providerId}`);
    }

    if (!provider.request_template || !provider.response_path) {
      throw new Error('Request template ou response path manquant');
    }

    const startTime = Date.now();
    let testResult: TestProviderResponse;

    try {
      // Build test request
      const testPrompt = 'Test';
      const testStudentData = { name: 'Test', averageComment: 'Test' };
      
      const variables = {
        prompt: testPrompt,
        student_data: testStudentData,
        model_name: provider.model_name || 'default'
      };

      // Interpolate template
      const requestBody = interpolateTemplate(provider.request_template, variables);
      
      // Build headers
      const headers: Record<string, string> = {
        'Content-Type': 'application/json'
      };

      switch (provider.auth_type) {
        case 'bearer':
          headers['Authorization'] = `Bearer ${apiKey}`;
          break;
        case 'x-key':
          headers[provider.api_key_header || 'x-api-key'] = apiKey;
          break;
        case 'google':
          headers['x-goog-api-key'] = apiKey;
          break;
        case 'none':
          break;
        default:
          throw new Error(`Type d'authentification non supporté: ${provider.auth_type}`);
      }

      // Make API call
      const response = await fetch(provider.url, {
        method: provider.method,
        headers,
        body: JSON.stringify(requestBody)
      });

      const latency = Date.now() - startTime;

      if (!response.ok) {
        const errorText = await response.text();
        console.error('API request failed:', {
          url: provider.url,
          status: response.status,
          errorText,
          headers: { ...headers, Authorization: headers.Authorization ? '[REDACTED]' : undefined },
          requestBody
        });
        const mappedError = mapErrorMessage(errorText, provider.error_messages || {});
        testResult = {
          success: false,
          error: mappedError,
          latency,
          provider_name: provider.name
        };
      } else {
        const responseData = await response.json();
        console.log('API response:', responseData);
        const extractedText = extractResponseText(responseData, provider.response_path);
        
        testResult = {
          success: true,
          response: extractedText,
          latency,
          provider_name: provider.name
        };
      }

      // Log test in provider_usage_logs
      await supabase
        .from('provider_usage_logs')
        .insert({
          provider_id: providerId,
          success: testResult.success,
          response_time: latency,
          created_at: new Date().toISOString()
        });

      // Update provider stats
      await supabase.rpc('update_provider_stats', {
        provider_id: providerId,
        response_time: latency,
        success: testResult.success
      });

    } catch (error) {
      console.error('Test provider error:', error, {
        providerId,
        providerName: provider.name,
        requestTemplate: provider.request_template,
        responsePath: provider.response_path
      });
      testResult = {
        success: false,
        error: error instanceof Error ? error.message : 'Erreur inconnue',
        latency: Date.now() - startTime,
        provider_name: provider.name
      };
    }

    // Update test status in database (single update)
    await supabase
      .from('providers')
      .update({
        test_status: testResult.success ? 'success' : 'failed',
        test_last_run: new Date().toISOString(),
        test_error_message: testResult.error || null
      })
      .eq('id', providerId);

    return createJsonResponse(testResult);

  } catch (error) {
    console.error('Error in test-provider:', error);
    return createErrorResponse(
      error instanceof Error ? error.message : 'Une erreur inattendue est survenue'
    );
  }
});