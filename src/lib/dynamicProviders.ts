/**
 * Dynamic provider configuration system
 * Replaces the static providerRegistry with database-driven configuration
 */

import { supabase } from './supabaseClient';
import { cleanAppreciationText } from './textUtils';

export interface DynamicProviderConfig {
  id: string;
  name: string;
  url: string;
  method: string;
  request_template: any;
  response_path: string;
  auth_type: 'bearer' | 'x-key' | 'google' | 'none';
  api_key_header?: string;
  model_name?: string;
  supports_batch: boolean;
  error_messages: Record<string, string>;
  dynamic_config: boolean;
  test_status: 'success' | 'failed' | 'pending' | 'not_tested';
}

/**
 * Fetches provider configuration from database
 */
export async function fetchProviderConfig(providerId: string): Promise<DynamicProviderConfig | null> {
  try {
    const { data, error } = await supabase
      .from('providers')
      .select('*')
      .eq('id', providerId)
      .eq('enabled', true)
      .single();

    if (error || !data) {
      console.error('Provider not found:', providerId, error);
      return null;
    }

    return data as DynamicProviderConfig;
  } catch (error) {
    console.error('Error fetching provider config:', error);
    return null;
  }
}

/**
 * Interpolates variables in a template string
 */
export function interpolateTemplate(template: string, variables: Record<string, any>): string {
  let result = template;
  
  for (const [key, value] of Object.entries(variables)) {
    const placeholder = `{${key}}`;
    const stringValue = typeof value === 'object' ? JSON.stringify(value, null, 2) : JSON.stringify(value);
    result = result.replace(new RegExp(placeholder.replace(/[{}]/g, '\\$&'), 'g'), stringValue);
  }
  
  return result;
}

/**
 * Builds request body from template and variables
 */
export function buildRequestBody(
  template: any,
  variables: Record<string, any>
): any {
  if (!template) {
    throw new Error('Request template is required');
  }

  // Convert template to string, interpolate, then parse back
  const templateString = JSON.stringify(template);
  const interpolatedString = interpolateTemplate(templateString, variables);
  
  try {
    return JSON.parse(interpolatedString);
  } catch (error) {
    console.error('Failed to parse interpolated template:', interpolatedString);
    throw new Error('Invalid request template after interpolation');
  }
}

/**
 * Extracts response text using JSONPath-like syntax
 */
export function extractResponseText(responseData: any, responsePath: string): string {
  if (!responsePath) {
    throw new Error('Response path is required');
  }

  try {
    // Simple JSONPath implementation for common patterns
    const pathParts = responsePath.split(/[\.\[\]]+/).filter(Boolean);
    let current = responseData;

    for (const part of pathParts) {
      if (current === null || current === undefined) {
        throw new Error(`Path not found: ${responsePath}`);
      }

      // Handle array indices
      if (/^\d+$/.test(part)) {
        const index = parseInt(part, 10);
        if (!Array.isArray(current) || current.length <= index) {
          throw new Error(`Array index ${index} not found in path: ${responsePath}`);
        }
        current = current[index];
      } else {
        // Handle object properties
        if (typeof current !== 'object' || !(part in current)) {
          throw new Error(`Property '${part}' not found in path: ${responsePath}`);
        }
        current = current[part];
      }
    }

    if (typeof current !== 'string') {
      throw new Error(`Expected string at path ${responsePath}, got ${typeof current}`);
    }

    return cleanAppreciationText(current);
  } catch (error) {
    console.error('Error extracting response text:', error);
    throw new Error(`Failed to extract response from path: ${responsePath}`);
  }
}

/**
 * Builds authentication headers based on provider configuration
 */
export function buildAuthHeaders(
  config: DynamicProviderConfig,
  apiKey: string
): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };

  switch (config.auth_type) {
    case 'bearer':
      headers['Authorization'] = `Bearer ${apiKey}`;
      break;
    case 'x-key':
      const headerName = config.api_key_header || 'x-api-key';
      headers[headerName] = apiKey;
      break;
    case 'google':
      headers['x-goog-api-key'] = apiKey;
      break;
    case 'none':
      // No authentication header needed
      break;
    default:
      throw new Error(`Unsupported auth type: ${config.auth_type}`);
  }

  return headers;
}

/**
 * Maps API errors to user-friendly messages
 */
export function mapErrorMessage(
  error: any,
  errorMessages: Record<string, string>
): string {
  const errorString = error.toString().toLowerCase();
  
  for (const [pattern, message] of Object.entries(errorMessages)) {
    if (errorString.includes(pattern.toLowerCase())) {
      return message;
    }
  }
  
  // Default error message
  return 'Erreur lors de la génération de l\'appréciation';
}

/**
 * Tests a provider configuration with a simple prompt
 */
export async function testProviderConfig(
  config: DynamicProviderConfig,
  apiKey: string
): Promise<{ success: boolean; response?: string; error?: string; latency?: number }> {
  const startTime = Date.now();
  
  try {
    const testPrompt = "Tu es un assistant IA pour générer des appréciations scolaires. Réponds simplement 'Test de connexion réussi' pour valider la configuration.";
    const testStudentData = { name: "Test", averageComment: "Test" };
    
    const variables = {
      prompt: testPrompt,
      student_data: JSON.stringify(testStudentData),
      model_name: config.model_name || 'default'
    };
    
    const requestBody = buildRequestBody(config.request_template, variables);
    const headers = buildAuthHeaders(config, apiKey);
    
    const response = await fetch(config.url, {
      method: config.method,
      headers,
      body: JSON.stringify(requestBody)
    });
    
    if (!response.ok) {
      const errorText = await response.text();
      const mappedError = mapErrorMessage(errorText, config.error_messages);
      return {
        success: false,
        error: mappedError,
        latency: Date.now() - startTime
      };
    }
    
    const responseData = await response.json();
    const extractedText = extractResponseText(responseData, config.response_path);
    
    return {
      success: true,
      response: extractedText,
      latency: Date.now() - startTime
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Erreur inconnue',
      latency: Date.now() - startTime
    };
  }
}

/**
 * Updates provider test status in database
 */
export async function updateProviderTestStatus(
  providerId: string,
  status: 'success' | 'failed' | 'pending',
  errorMessage?: string
): Promise<void> {
  try {
    const { error } = await supabase
      .from('providers')
      .update({
        test_status: status,
        test_last_run: new Date().toISOString(),
        test_error_message: errorMessage || null
      })
      .eq('id', providerId);

    if (error) {
      console.error('Failed to update provider test status:', error);
    }
  } catch (error) {
    console.error('Error updating provider test status:', error);
  }
}