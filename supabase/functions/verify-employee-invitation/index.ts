/* global Deno */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, requiredEnv } from '../_shared/cors.ts';

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  let body: { employeeId?: unknown; invitationCode?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body' }, 400);
  }

  if (typeof body.employeeId !== 'string' || typeof body.invitationCode !== 'string') {
    return jsonResponse({ error: 'Employee ID and invitation code are required' }, 400);
  }

  const admin = createClient(requiredEnv('SUPABASE_URL'), requiredEnv('SUPABASE_SERVICE_ROLE_KEY'));
  const { data, error } = await admin.rpc('verify_employee_invitation', {
    p_employee_id: body.employeeId.trim(),
    p_invitation_code: body.invitationCode.trim(),
  });

  if (error || !data) return jsonResponse({ error: 'Employee ID or invitation code is invalid or expired.' }, 400);
  return jsonResponse({ employee: data });
});
