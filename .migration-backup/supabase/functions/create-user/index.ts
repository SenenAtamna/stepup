// @ts-nocheck
import { serve } from "https://deno.land/std@0.190.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) {
    return new Response('Unauthorized', { status: 401, headers: corsHeaders })
  }

  try {
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') || '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
    )

    const supabaseCaller = createClient(
      Deno.env.get('SUPABASE_URL') || '',
      Deno.env.get('SUPABASE_ANON_KEY') || '',
      { global: { headers: { Authorization: authHeader } } }
    )

    const { data: { user: caller } } = await supabaseCaller.auth.getUser()

    let callerIsAdmin = false
    if (caller) {
      const { data: callerProfile } = await supabaseAdmin
        .from('profiles')
        .select('is_admin')
        .eq('id', caller.id)
        .maybeSingle()
      callerIsAdmin = callerProfile?.is_admin === true
    }

    const body = await req.json()
    const { id_number, password, full_name, profession, license_number, institution, organization_id, subscription_status, is_admin, email: userEmail } = body

    if ((!id_number && !userEmail) || !password || !full_name) {
      return new Response(JSON.stringify({ error: 'חסרים שדות חובה' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Only admins may set elevated flags; public signup always gets safe defaults
    const effectiveIsAdmin = callerIsAdmin && is_admin === true
    const effectiveSubscriptionStatus = callerIsAdmin && subscription_status ? subscription_status : 'trial'

    const email = userEmail ? userEmail.trim().toLowerCase() : `${id_number.trim()}@stepupapp.co`

    if (id_number) {
      const { data: existingUsers, error: existingError } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('id_number', id_number.trim())

      if (existingError) {
        console.error('[create-user] error checking existing user', existingError)
        return new Response(JSON.stringify({ error: 'שגיאה בבדיקת משתמש קיים' }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }

      if (existingUsers && existingUsers.length > 0) {
        return new Response(JSON.stringify({ error: 'משתמש עם מספר זהות זה כבר קיים' }), {
          status: 409,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }
    }

    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name,
        id_number: id_number ? id_number.trim() : null,
        is_admin: effectiveIsAdmin,
        subscription_status: effectiveSubscriptionStatus,
      }
    })

    if (authError || !authData.user) {
      console.error('[create-user] auth error', authError)
      return new Response(JSON.stringify({ error: authError?.message || 'שגיאה ביצירת משתמש' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .update({
        full_name,
        id_number: id_number ? id_number.trim() : null,
        profession: profession || null,
        license_number: license_number || null,
        institution: institution || null,
        organization_id: callerIsAdmin ? organization_id : null,
        subscription_status: effectiveSubscriptionStatus,
        is_admin: effectiveIsAdmin,
      })
      .eq('id', authData.user.id)

    if (profileError) {
      console.error('[create-user] profile update error', profileError)
    }

    return new Response(JSON.stringify({ success: true, user_id: authData.user.id }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  } catch (err: any) {
    console.error('[create-user] unexpected error', err)
    return new Response(JSON.stringify({ error: err.message || 'שגיאה בלתי צפויה' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }
})
