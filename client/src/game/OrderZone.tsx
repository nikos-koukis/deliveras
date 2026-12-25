import {
  isCarryingFood,
  OrderStatus,
  ZONE_INTERACT_RADIUS,
  ZONE_VISIBLE_RADIUS,
  type PoiAnchor,
} from '@deliveras/shared';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type JSX } from 'react';
import { BufferAttribute, CylinderGeometry, DoubleSide, type Group } from 'three';
import { useGame } from '../state/game-store.ts';
import { live } from '../state/live.ts';

/** Knee-high: a taller column would tint the whole view, because the camera ends up inside it. */
const COLUMN_HEIGHT = 1.6;

/** Open cylinder that fades out towards the top. */
function createGlow(): CylinderGeometry {
  const geometry = new CylinderGeometry(
    ZONE_INTERACT_RADIUS * 0.62,
    ZONE_INTERACT_RADIUS * 0.62,
    COLUMN_HEIGHT,
    40,
    1,
    true,
  );
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 4);
  for (let index = 0; index < position.count; index += 1) {
    colors.set([1, 1, 1, position.getY(index) > 0 ? 0 : 0.55], index * 4);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 4));
  return geometry;
}

function Zone({ anchor, color }: { anchor: PoiAnchor; color: string }): JSX.Element {
  const group = useRef<Group>(null);
  const ring = useRef<Group>(null);
  const glow = useMemo(() => createGlow(), []);
  const [x, z] = anchor.zone;

  useFrame(({ clock }) => {
    if (!group.current) return;
    const distance = Math.hypot(live.me.x - x, live.me.z - z);
    // Not a beacon: until you are practically there, only signs can help you.
    group.current.visible = distance <= ZONE_VISIBLE_RADIUS;
    ring.current?.scale.setScalar(1 + Math.sin(clock.elapsedTime * 4) * 0.05);
    const isInZone = distance <= ZONE_INTERACT_RADIUS;
    if (useGame.getState().isInZone !== isInZone) useGame.setState({ isInZone });
  });

  useEffect(() => () => useGame.setState({ isInZone: false }), []);

  return (
    <group ref={group} position={[x, 0.08, z]} visible={false}>
      <mesh geometry={glow} position-y={COLUMN_HEIGHT / 2}>
        <meshBasicMaterial color={color} vertexColors transparent depthWrite={false} side={DoubleSide} fog={false} />
      </mesh>
      <group ref={ring}>
        <mesh rotation-x={-Math.PI / 2}>
          <ringGeometry args={[ZONE_INTERACT_RADIUS * 0.56, ZONE_INTERACT_RADIUS * 0.66, 48]} />
          <meshBasicMaterial color={color} transparent opacity={0.9} depthWrite={false} fog={false} />
        </mesh>
      </group>
    </group>
  );
}

/** The one active pickup or drop-off spot, drawn only when the rider is within 15 m. */
export function OrderZone({ anchors }: { anchors: Readonly<Record<string, PoiAnchor>> }): JSX.Element | null {
  const target = useGame(({ order }) => {
    if (order.status === OrderStatus.HeadingToShop) return order.shopId;
    return isCarryingFood(order.status) ? order.houseId : '';
  });
  const isPickup = useGame(({ order }) => order.status === OrderStatus.HeadingToShop);
  const anchor = anchors[target];
  return anchor ? <Zone key={target} anchor={anchor} color={isPickup ? '#ff9a2e' : '#38c172'} /> : null;
}
