/**
 * Light painted into a shape: for the dressings that are drawn unlit, so that parts of them can
 * glow (ADR 12).
 */
import { BufferAttribute, Color, Vector3, type BufferGeometry } from 'three';

const UP = new Vector3(0, 1, 0);

/**
 * `geometry` with each face in one colour between `under` and `over` by how far it looks
 * `towards` (a unit vector, straight up unless given), and `lit` added on the faces that look
 * that way most.
 */
export function painted(
  geometry: BufferGeometry,
  under: Color,
  over: Color,
  lit: number,
  towards: Vector3 = UP,
): BufferGeometry {
  const plain = geometry.index ? geometry.toNonIndexed() : geometry;
  plain.computeVertexNormals();
  const normals = plain.getAttribute('normal');
  const count = normals.count;
  const colours = new Float32Array(count * 3);
  const colour = new Color();
  const normal = new Vector3();
  for (let i = 0; i < count; i += 3) {
    normal.set(
      normals.getX(i) + normals.getX(i + 1) + normals.getX(i + 2),
      normals.getY(i) + normals.getY(i + 1) + normals.getY(i + 2),
      normals.getZ(i) + normals.getZ(i + 1) + normals.getZ(i + 2),
    );
    normal.normalize();
    const facing = normal.dot(towards) * 0.5 + 0.5;
    colour.lerpColors(under, over, facing).addScalar(lit * facing * facing);
    for (let j = i; j < i + 3; j++) colours.set([colour.r, colour.g, colour.b], j * 3);
  }
  plain.setAttribute('color', new BufferAttribute(colours, 3));
  return plain;
}
