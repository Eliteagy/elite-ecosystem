import type { BufferGeometry, Vector3 } from 'three'
export interface CerebroHumano { left: BufferGeometry; right: BufferGeometry; cerebellum: BufferGeometry; stem: BufferGeometry }
export function buildHumanBrain(seg?: number): CerebroHumano
export function samplerFrom(brain: CerebroHumano, rnd: () => number): (zone?: string) => Vector3
export function noise3(x: number, y: number, z: number): number
