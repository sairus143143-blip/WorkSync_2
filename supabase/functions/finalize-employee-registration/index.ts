/* global Deno */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, requiredEnv } from '../_shared/cors.ts';

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return jsonResponse({ error: 'Authentication required' }, 401);

  const supabaseUrl = requiredEnv('SUPABASE_URL');
  const anonKey = requiredEnv('SUPABASE_ANON_KEY');
  const serviceRoleKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
  const authClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
  });
  const { data: { user }, error: userError } = await authClient.auth.getUser();
  if (userError || !user) return jsonResponse({ error: 'Unable to verify the authenticated account.' }, 401);
  if (!user.email || !user.email_confirmed_at) {
    return jsonResponse({ error: 'The account email must be confirmed before registration can be finalized.' }, 403);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey);
  const { data: finalized, error: finalizeError } = await admin.rpc('finalize_employee_registration', {
    p_user_id: user.id,
    p_email: user.email,
  });
  if (finalizeError) {
    console.error('Failed to finalize employee registration', finalizeError.message);
    return jsonResponse({ error: 'Unable to finalize this employee registration.' }, 409);
  }

  return jsonResponse({ finalized: finalized === true });
});
