/* global Deno */
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, jsonResponse, requiredEnv } from '../_shared/cors.ts';

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  let body: { employeeId?: unknown; invitationCode?: unknown; email?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid request body' }, 400);
  }

  if (
    typeof body.employeeId !== 'string' ||
    typeof body.invitationCode !== 'string' ||
    typeof body.email !== 'string' ||
    typeof body.password !== 'string' ||
    body.password.length < 8 ||
    body.employeeId.length > 128 ||
    body.invitationCode.length > 256 ||
    body.email.length > 320
  ) {
    return jsonResponse({ error: 'A valid employee invitation, email, and password are required.' }, 400);
  }

  const supabaseUrl = requiredEnv('SUPABASE_URL');
  const serviceRoleKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
  const admin = createClient(supabaseUrl, serviceRoleKey);
  const employeeId = body.employeeId.trim();
  const invitationCode = body.invitationCode.trim();
  const email = body.email.trim().toLowerCase();

  const { error: verifyError } = await admin.rpc('verify_employee_invitation', {
    p_employee_id: employeeId,
    p_invitation_code: invitationCode,
  });
  if (verifyError) return jsonResponse({ error: 'Employee ID or invitation code is invalid or expired.' }, 400);

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password: body.password,
    email_confirm: false,
  });
  if (createError || !created.user) return jsonResponse({ error: 'Unable to create an account with that email and password.' }, 400);

  const { error: pendingError } = await admin.rpc('begin_employee_registration', {
    p_employee_id: employeeId,
    p_user_id: created.user.id,
    p_email: created.user.email ?? email,
    p_invitation_code: invitationCode,
  });

  if (pendingError) {
    const { error: rollbackError } = await admin.auth.admin.deleteUser(created.user.id);
    if (rollbackError) {
      console.error('Failed to remove auth user after pending registration failed', rollbackError.message);
    }
    return jsonResponse({ error: 'Employee invitation is invalid, expired, or has already been claimed.' }, 409);
  }

  return jsonResponse({ email, status: 'pending_email_confirmation' });
});
