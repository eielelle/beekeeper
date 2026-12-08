"use server"

import { revalidatePath } from "next/cache"

import { requireOrganization } from "@/lib/auth"

type Coordinates = { latitude: number; longitude: number }

function validCoordinates(position: Coordinates) {
  return (
    Number.isFinite(position.latitude) &&
    Number.isFinite(position.longitude) &&
    Math.abs(position.latitude) <= 90 &&
    Math.abs(position.longitude) <= 180
  )
}

export async function recordVisitCheckIn(
  visitId: string,
  position: Coordinates,
  clientUuid?: string,
) {
  const session = await requireOrganization()
  if (!session.can("visits", "update")) {
    return { ok: false, error: "You can't check in to visits." }
  }
  if (!validCoordinates(position)) {
    return { ok: false, error: "A valid location is required." }
  }

  const { data: visit } = await session.supabase
    .from("visits")
    .select("id, outlet_id, status")
    .eq("id", visitId)
    .eq("org_id", session.profile.org_id ?? "")
    .maybeSingle()

  if (!visit) return { ok: false, error: "That visit isn't in your organization." }

  const { data: outlet } = await session.supabase
    .from("outlets")
    .select("geofence_radius_m")
    .eq("id", visit.outlet_id)
    .maybeSingle()

  const { data: distance } = await session.supabase.rpc("distance_to_outlet", {
    p_outlet: visit.outlet_id,
    p_lat: position.latitude,
    p_lng: position.longitude,
  })

  const radius = outlet?.geofence_radius_m ?? 100
  if (distance !== null && Number(distance) > radius) {
    return {
      ok: false,
      error: `You are ${Math.round(Number(distance))} m from the outlet. The geofence is ${radius} m.`,
    }
  }

  const { error } = await session.supabase
    .from("visits")
    .update({
      status: "in_progress",
      check_in_at: new Date().toISOString(),
      distance_from_outlet_m: distance ?? null,
      client_uuid: clientUuid ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", visitId)

  if (error) return { ok: false, error: error.message }

  await session.supabase.rpc("log_audit", {
    p_module: "visits",
    p_entity: "visits",
    p_entity_id: visitId,
    p_action: "check_in",
    p_changes: { distance_from_outlet_m: distance ?? null },
  })

  revalidatePath("/visits")
  return { ok: true }
}

export async function recordVisitCheckOut(visitId: string, position: Coordinates) {
  const session = await requireOrganization()
  if (!session.can("visits", "update")) {
    return { ok: false, error: "You can't check out of visits." }
  }
  if (!validCoordinates(position)) {
    return { ok: false, error: "A valid location is required." }
  }

  const { error } = await session.supabase
    .from("visits")
    .update({
      status: "completed",
      check_out_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", visitId)
    .eq("org_id", session.profile.org_id ?? "")

  if (error) return { ok: false, error: error.message }

  await session.supabase.rpc("log_audit", {
    p_module: "visits",
    p_entity: "visits",
    p_entity_id: visitId,
    p_action: "check_out",
    p_changes: {},
  })

  revalidatePath("/visits")
  return { ok: true }
}

