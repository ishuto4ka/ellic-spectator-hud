export const scenes = [
  'ARENA_CAM_01',
  'ARENA_CAM_02',
  'PILOT_01_POV',
  'PILOT_02_POV',
  'AR_SPECTATOR',
  'SPLIT_REALITY',
  'MATCH_RESULTS',
  'STANDBY',
] as const
export type Scene = (typeof scenes)[number]
export const sources = ['CAM_01', 'CAM_02', 'HMD_01', 'HMD_02', 'UE_AR'] as const
export type Source = (typeof sources)[number]
export type Slot = { source: Source; x: number; y: number; width: number; height: number }
const full = (source: Source): Slot => ({ source, x: 0, y: 0, width: 1920, height: 1080 })
const pov1 = { source: 'HMD_01', x: 48, y: 700, width: 416, height: 234 } as const
const pov2 = { source: 'HMD_02', x: 1456, y: 700, width: 416, height: 234 } as const
export const layout: Record<Scene, Slot[]> = {
  ARENA_CAM_01: [full('CAM_01'), pov1, pov2],
  ARENA_CAM_02: [full('CAM_02'), pov1, pov2],
  PILOT_01_POV: [full('HMD_01'), pov2],
  PILOT_02_POV: [full('HMD_02'), pov1],
  AR_SPECTATOR: [full('UE_AR')],
  SPLIT_REALITY: [
    { ...full('CAM_01'), width: 960 },
    { ...full('UE_AR'), x: 960, width: 960 },
  ],
  MATCH_RESULTS: [],
  STANDBY: [],
}
export const titles: Record<Scene, string> = {
  ARENA_CAM_01: 'Арена 01',
  ARENA_CAM_02: 'Арена 02',
  PILOT_01_POV: 'Шлем 01',
  PILOT_02_POV: 'Шлем 02',
  AR_SPECTATOR: 'AR-наблюдатель',
  SPLIT_REALITY: 'Арена + AR',
  MATCH_RESULTS: 'Итоги матча',
  STANDBY: 'Ожидание',
}
