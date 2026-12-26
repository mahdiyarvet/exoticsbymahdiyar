import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const ALLOWED_FIELDS = [
  "name",
  "species_breed",
  "sex",
  "birth_date",
  "color_markings",
  "microchip_band",
  "allergies",
  "next_visit_date",
  // full pet profile (supabase/pet-profile.sql)
  "neutered",
  "diet",
  "housing",
  "chronic_conditions",
  "current_medications",
];

function pickFields(fields) {
  const out = {};
  if (!fields || typeof fields !== "object") return out;
  for (const key of ALLOWED_FIELDS) {
    if (key in fields) out[key] = fields[key] === "" ? null : fields[key];
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader) return json({ error: "no auth" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userError } = await callerClient.auth.getUser();
    if (userError || !userData.user) return json({ error: "invalid session" }, 401);

    const adminClient = createClient(supabaseUrl, serviceKey);
    const { data: adminRow } = await adminClient
      .from("admins")
      .select("auth_user_id")
      .eq("auth_user_id", userData.user.id)
      .maybeSingle();
    if (!adminRow) return json({ error: "not admin" }, 403);

    const body = await req.json();
    const action = body.action;

    if (action === "create") {
      const clientId = body.client_id;
      if (!clientId) return json({ error: "client_id required" }, 400);
      const fields = pickFields(body.fields);
      const { data, error } = await adminClient
        .from("pets")
        .insert({ client_id: clientId, ...fields })
        .select()
        .single();
      if (error) return json({ error: error.message }, 500);
      return json({ success: true, pet: data });
    }

    if (action === "update") {
      const petId = body.pet_id;
      if (!petId) return json({ error: "pet_id required" }, 400);
      const fields = pickFields(body.fields);
      fields.updated_at = new Date().toISOString();
      const { data, error } = await adminClient
        .from("pets")
        .update(fields)
        .eq("id", petId)
        .select()
        .single();
      if (error) return json({ error: error.message }, 500);
      return json({ success: true, pet: data });
    }

    if (action === "delete") {
      const petId = body.pet_id;
      if (!petId) return json({ error: "pet_id required" }, 400);
      const { error } = await adminClient.from("pets").delete().eq("id", petId);
      if (error) return json({ error: error.message }, 500);
      return json({ success: true });
    }

    return json({ error: "unknown action" }, 400);
  } catch (err) {
    return json({ error: String(err) }, 500);
  }
});
