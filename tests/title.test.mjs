import {test} from 'node:test'
import assert from 'node:assert/strict'
import { Group, Vector3 } from '../src/geometry.js'
import { boardTitle } from '../src/city.js'

test('the extruded title is centered on the board with both layers registered', () => {
  const scene = new Group()
  const title = boardTitle(scene)
  scene.updateMatrixWorld(true)
  const [edge, cap] = title.children
  assert.equal(title.parent, scene)
  assert.deepEqual(title.position.toArray(), [0, 0.19, -1.46])
  assert.equal(title.rotation.x, -0.43)
  assert.equal(edge.position.x, cap.position.x)
  assert.deepEqual([edge.position.y, cap.position.y], [0, 0])
  assert.deepEqual([edge.position.z, cap.position.z], [-0.014, 0])
  // Measure actual rendered vertices independently of the geometry cache.
  const v = new Vector3()
  const extents = title.children.map(mesh => {
    const positions = mesh.geometry.getAttribute('position')
    let left = Infinity, right = -Infinity
    for (let i = 0; i < positions.count; i++) {
      v.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld)
      left = Math.min(left, v.x)
      right = Math.max(right, v.x)
    }
    return {left, right}
  })
  const [rim, face] = extents
  assert.ok(rim.left < face.left && rim.right > face.right)
  assert.ok(Math.abs(rim.left + rim.right) < 1e-6)
  assert.ok(Math.abs(rim.right - rim.left - 8.116486) < 1e-5)
  assert.ok(Math.abs(face.right - face.left - 8.050793) < 1e-5)
})
