/**
 * CORS utilities for Supabase Edge Functions
 */

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS'
};

/**
 * Creates a CORS preflight response
 */
export function createCorsResponse(): Response {
  return new Response(null, {
    headers: corsHeaders
  });
}

/**
 * Creates a JSON response with CORS headers
 */
export function createJsonResponse(data: any, status: number = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json'
    }
  });
}

/**
 * Creates an error response with CORS headers
 */
export function createErrorResponse(error: string | Error, status: number = 500): Response {
  const message = error instanceof Error ? error.message : error;
  return createJsonResponse({ error: message }, status);
}