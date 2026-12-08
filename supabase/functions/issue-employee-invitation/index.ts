/* global Deno */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, requiredEnv } from '../_shared/cors.ts';

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return jsonResponse({ error: 'Administrator access required' }, 401);

  const supabaseUrl = requiredEnv('SUPABASE_URL');
  const serviceRoleKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = requiredEnv('SUPABASE_ANON_KEY');
  const authClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
  });
  const { data: { user }, error: userError } = await authClient.auth.getUser();
  if (userError || user?.app_metadata.role !== 'admin') {
    return jsonResponse({ error: 'Administrator access required' }, 403);
  }

  let body: { employeeId?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body' }, 400);
  }
  if (typeof body.employeeId !== 'string' || !body.employeeId.trim()) {
    return jsonResponse({ error: 'Employee ID is required' }, 400);
  }

  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const invitationCode = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  const admin = createClient(supabaseUrl, serviceRoleKey);
  const { error } = await admin.rpc('issue_employee_invitation', {
    p_employee_id: body.employeeId.trim(),
    p_invitation_code: invitationCode,
    p_expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  });

  if (error) return jsonResponse({ error: 'Unable to issue an invitation for this employee.' }, 400);
  return jsonResponse({ invitationCode });
});
