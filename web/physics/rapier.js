// Loads Rapier (vendored, WASM inlined) once and shares it.
import RAPIER from 'rapier';

let ready = null;
export function initRapier() {
  if (!ready) ready = RAPIER.init().then(() => RAPIER);
  return ready;
}
export { RAPIER };

// Collision groups: membership in the high 16 bits, filter in the low 16 bits.
export const GROUP = { STATIC: 0x1, BODY: 0x2, PLAYER: 0x4 };
export const groups = (member, filter) => ((member & 0xffff) << 16) | (filter & 0xffff);
export const STATIC_GROUPS = groups(GROUP.STATIC, 0xffff);
export const BODY_GROUPS = groups(GROUP.BODY, GROUP.STATIC | GROUP.BODY);
export const PLAYER_GROUPS = groups(GROUP.PLAYER, GROUP.STATIC);

/** Fixed (static) cuboid helper. center/half are {x,y,z}. */
export function addStaticBox(world, center, half, rot = null) {
  const desc = RAPIER.RigidBodyDesc.fixed().setTranslation(center.x, center.y, center.z);
  if (rot) desc.setRotation(rot);
  const rb = world.createRigidBody(desc);
  const col = world.createCollider(
    RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z).setFriction(0.8).setCollisionGroups(STATIC_GROUPS),
    rb,
  );
  return { rb, col, center, half };
}
