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

  const employeeId = body.employeeId.trim();
  const admin = createClient(supabaseUrl, serviceRoleKey);
  const { data: pendingRows, error: prepareError } = await admin.rpc('begin_employee_registration_recovery', {
    p_employee_id: employeeId,
  });
  const pending = Array.isArray(pendingRows) ? pendingRows[0] : null;
  if (prepareError || !pending?.auth_user_id) {
    return jsonResponse({ error: 'No unverified pending registration is available for recovery.' }, 409);
  }

  const abortRecovery = async () => {
    const { error } = await admin.rpc('abort_employee_registration_recovery', {
      p_employee_id: employeeId,
      p_user_id: pending.auth_user_id,
    });
    if (error) console.error('Failed to release employee registration recovery lock', error.message);
  };

  const { data: userResult, error: lookupError } = await admin.auth.admin.getUserById(pending.auth_user_id);
  if (lookupError || !userResult.user) {
    await abortRecovery();
    return jsonResponse({ error: 'Unable to verify the pending account for recovery.' }, 409);
  }
  if (userResult.user.email_confirmed_at || userResult.user.email?.toLowerCase() !== String(pending.email).toLowerCase()) {
    await abortRecovery();
    return jsonResponse({ error: 'The pending account is confirmed or does not match the registration. It was not deleted.' }, 409);
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(pending.auth_user_id);
  if (deleteError) {
    await abortRecovery();
    console.error('Failed to delete unverified employee registration account', deleteError.message);
    return jsonResponse({ error: 'Unable to remove the unverified pending account.' }, 500);
  }

  const { error: completeError } = await admin.rpc('complete_employee_registration_recovery', {
    p_employee_id: employeeId,
    p_user_id: pending.auth_user_id,
  });
  if (completeError) {
    console.error('Failed to complete employee registration recovery', completeError.message);
    return jsonResponse({ error: 'The pending account was removed, but the invitation could not be reset. Contact support.' }, 500);
  }

  return jsonResponse({ recovered: true });
});
