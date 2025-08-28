import { createClient } from 'npm:@supabase/supabase-js@2.39.0';
import { createCorsResponse, createJsonResponse, createErrorResponse } from '../../../src/lib/corsUtils.ts';

interface Appreciation {
  studentName: string;
  provider: string;
  appreciation: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return createCorsResponse();
  }

  try {
    const { appreciations } = await req.json() as { appreciations: Appreciation[] };

    if (!Array.isArray(appreciations) || appreciations.length === 0) {
      throw new Error('Invalid or empty appreciations array');
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    // Save each appreciation
    const promises = appreciations.map(async (item) => {
      const { data, error } = await supabase
        .from('appreciations')
        .insert([{
          student_name: item.studentName,
          provider: item.provider,
          appreciation: item.appreciation,
          created_at: new Date().toISOString()
        }]);

      if (error) throw error;
      return data;
    });

    await Promise.all(promises);

    return createJsonResponse({ success: true });
  } catch (error) {
    console.error('Error in save-appreciations:', error);
    return createErrorResponse(error.message || 'An error occurred while saving appreciations');
  }
});