export type LaunchRequest = { versionId: number; profileId?: number }
export type LaunchStatus =
  | { state: 'idle'; error?: string }
  | { state: 'starting' | 'running'; versionId: number }
export type Profile = { id: number; label: string; available: number }
export type Options = { profiles: Profile[]; defaultId?: number; overrideId?: number }
export type Choice = { key: string; label: string; systems: string[] }
export type Setup = {
  kind: 'native' | 'flatpak'
  executable: string
  directory: string
  choices: Choice[]
  token: string
}
export type Associations = { system: string; ids: number[]; defaultId?: number }
export type SystemSetup = Associations & { profiles: Profile[]; installation?: string }
